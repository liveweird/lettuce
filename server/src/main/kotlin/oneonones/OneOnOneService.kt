package ch.nokillswit.oneonones

import ch.nokillswit.authz.ConflictException
import ch.nokillswit.infra.crypto.EncryptedAtRest
import ch.nokillswit.infra.crypto.EncryptedColumns
import ch.nokillswit.infra.crypto.FieldCipher
import ch.nokillswit.infra.crypto.reencryptRows
import ch.nokillswit.infra.db.containsNormalized
import ch.nokillswit.infra.paging.PageRequest
import ch.nokillswit.infra.paging.applyPaging
import ch.nokillswit.notifications.Notification
import ch.nokillswit.teams.directSubordinateIds
import ch.nokillswit.teams.isInManagementChain
import ch.nokillswit.teams.transitiveSubordinateIds
import ch.nokillswit.users.UserService
import ch.nokillswit.users.userNameOf
import io.ktor.server.plugins.BadRequestException
import io.ktor.util.AttributeKey
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.singleOrNull
import kotlinx.coroutines.flow.toList
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.core.dao.id.EntityID
import org.jetbrains.exposed.v1.core.dao.id.UIntIdTable
import org.jetbrains.exposed.v1.r2dbc.*
import org.jetbrains.exposed.v1.r2dbc.R2dbcDatabase
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction

val OneOnOneServiceKey = AttributeKey<OneOnOneService>("OneOnOneService")

enum class OneOnOneListView { OWN, MANAGED, TEAM, WITH, USER }

/** Storage discriminator for the shared points/decisions table. */
enum class NoteKind { POINT, DECISION }

/** A list view's scope as a function of the (manager, subordinate) key columns — see [OneOnOneService.list]. */
private typealias PairScope = (Column<EntityID<UInt>>, Column<EntityID<UInt>>) -> Op<Boolean>

/** Types a [PairScope] lambda (a bare `{ … }` after a statement would parse as a trailing lambda). */
private fun pairScope(scope: PairScope): PairScope = scope

data class OneOnOneListFilter(
    val managerName: String? = null,
    val subordinateName: String? = null,
    val meetingDateGte: String? = null,
    val meetingDateLte: String? = null,
    val latestOnly: Boolean = false,
)

/**
 * The caller's side of the pairs `GET /one-on-ones/action-items` lists (v4.24.0): [MANAGED] = the
 * caller ran the meeting (the v4.19.0 behaviour and the default), [OWN] = the caller is the
 * report, [BOTH] = either.
 */
enum class OpenActionItemView { MANAGED, OWN, BOTH }

/**
 * Filters of [OneOnOneService.listOpenActionItems]; all optional. [counterpartId]/[counterpartName]
 * match the OTHER party of the pair (relative to the caller), [ownedByMe] whether the item's
 * owner is the caller's side of the pair.
 */
data class OpenActionItemFilter(
    val owner: ActionItemOwner? = null,
    val subordinateId: UInt? = null,
    val subordinateName: String? = null,
    val counterpartId: UInt? = null,
    val counterpartName: String? = null,
    val ownedByMe: Boolean? = null,
)

data class OpenActionItemListResult(
    val items: List<OneOnOneOpenActionItem>,
    val total: Long,
)

data class OneOnOneListResult(
    val items: List<OneOnOneListItem>,
    val total: Long,
)

data class OneOnOneCreateResult(
    val id: UInt,
    val carriedOver: Int,
    val notifications: List<Notification>,
)

/** The latest directional 1:1 of a (manager, subordinate) pair — see [OneOnOneService.latestMeetingStats]. */
data class OneOnOneLatestStats(
    val meetingDate: String,
    val openActionItemCount: Int,
)

/** An action item's history plus the meeting the queried item belongs to (the authz anchor). */
data class ActionItemHistoryResult(
    val meetingId: UInt,
    val entries: List<ActionItemHistoryEntry>,
)

private val managerUsers = UserService.Users.alias("manager_users")
private val subordinateUsers = UserService.Users.alias("subordinate_users")

private val SORTABLE_COLUMNS: Map<String, Column<*>> = mapOf(
    "id" to OneOnOneService.Meetings.id,
    "meetingDate" to OneOnOneService.Meetings.meetingDate,
    "managerName" to managerUsers[UserService.Users.name],
    "subordinateName" to subordinateUsers[UserService.Users.name],
    "lastModified" to OneOnOneService.Meetings.lastModified,
)

private val OPEN_ITEM_SORTABLE: Map<String, Column<*>> = mapOf(
    "id" to OneOnOneService.ActionItems.id,
    "dueDate" to OneOnOneService.ActionItems.dueDate,
    "meetingDate" to OneOnOneService.Meetings.meetingDate,
    "managerName" to managerUsers[UserService.Users.name],
    "subordinateName" to subordinateUsers[UserService.Users.name],
)

/** The sort fields of `GET /one-on-ones/action-items`: the mapped columns plus the caller-relative `counterpartName`. */
internal val OPEN_ITEM_SORT_FIELDS: Set<String> = OPEN_ITEM_SORTABLE.keys + "counterpartName"

// The note/action-item content columns are encrypted at rest (see infra/crypto/FieldCipher.kt):
// the cipher wraps every write and unwraps every read, so nothing above this service ever sees
// ciphertext. Neither column is filtered/sorted/searched in SQL (lists carry counts, not
// previews), so queries are unaffected — never add a SQL-level filter/sort on them.
class OneOnOneService(val database: R2dbcDatabase, private val cipher: FieldCipher) : EncryptedAtRest {
    override val encryptedRowLabel = "1:1 meeting"
    override val encryptedColumns
        get() = listOf(
            EncryptedColumns(Notes, listOf(Notes.content)),
            EncryptedColumns(ActionItems, listOf(ActionItems.content)),
        )

    object Meetings : UIntIdTable("one_on_one_meetings") {
        val managerId = reference("manager_id", UserService.Users)
        val subordinateId = reference("subordinate_id", UserService.Users)
        // ISO YYYY-MM-DD; lexicographic order == chronological, so SQL sort/range filters work.
        val meetingDate = varchar("meeting_date", 10)
        val lastModified = long("last_modified")
        val markedAsDeleted = bool("marked_as_deleted").default(false)
    }

    object Notes : UIntIdTable("one_on_one_notes") {
        val meetingId = reference("meeting_id", Meetings)
        val kind = enumerationByName("kind", 10, NoteKind::class)
        val position = integer("position")
        val content = text("content")
    }

    object ActionItems : UIntIdTable("one_on_one_action_items") {
        val meetingId = reference("meeting_id", Meetings)
        val position = integer("position")
        val content = text("content")
        val owner = enumerationByName("owner", 20, ActionItemOwner::class)
        val dueDate = varchar("due_date", 10).nullable()
        val resolved = bool("resolved").default(false)
        val copiedFromId = reference("copied_from_id", ActionItems).nullable()
    }

    private fun active(): Op<Boolean> = Meetings.markedAsDeleted eq false

    /**
     * The pair's latest non-deleted meeting — `(id, meetingDate)` by the canonical
     * `(meeting_date DESC, id DESC)` ordering shared by carry-over, the dashboard stats, the
     * latest-only write rule, and the chronological-order rule. [excludeId] lets read() find
     * the PREVIOUS meeting relative to the one being read. Runs in the caller's transaction.
     */
    private suspend fun latestMeetingOfPair(
        managerId: UInt,
        subordinateId: UInt,
        excludeId: UInt? = null,
    ): Pair<UInt, String>? = Meetings.select(Meetings.id, Meetings.meetingDate)
        .where {
            (Meetings.managerId eq managerId) and
                (Meetings.subordinateId eq subordinateId) and
                (if (excludeId == null) Op.TRUE else Meetings.id neq excludeId) and
                active()
        }
        .orderBy(Meetings.meetingDate to SortOrder.DESC, Meetings.id to SortOrder.DESC)
        .limit(1)
        .map { it[Meetings.id].value to it[Meetings.meetingDate] }
        .singleOrNull()

    /** The (managerId, subordinateId) pair of a live meeting, or null if missing/deleted. In-txn. */
    private suspend fun pairOf(id: UInt): Pair<UInt, UInt>? =
        Meetings.select(Meetings.managerId, Meetings.subordinateId)
            .where { (Meetings.id eq id) and active() }
            .map { it[Meetings.managerId].value to it[Meetings.subordinateId].value }
            .singleOrNull()

    /**
     * The latest-only + chronological write rules, checked INSIDE the write transaction so they
     * validate atomically with the mutation — no TOCTOU gap against the route's prior read(). Pass
     * the incoming date as [newMeetingDate] on replace (enforces the below-previous rule); pass null
     * on delete (latest-only only). Throws [ConflictException] (→ 409) on violation.
     */
    private suspend fun requireWritableMeeting(
        id: UInt,
        managerId: UInt,
        subordinateId: UInt,
        newMeetingDate: String?,
    ) {
        // Latest-only: older meetings of the pair are immutable records.
        val latest = latestMeetingOfPair(managerId, subordinateId)
        if (latest != null && latest.first != id) {
            throw ConflictException(
                "Only the pair's latest 1:1 meeting can be modified — older meetings are immutable records",
            )
        }
        // Chronological (replace only): the latest meeting's date may not drop below the previous one.
        if (newMeetingDate != null) {
            val previous = latestMeetingOfPair(managerId, subordinateId, excludeId = id)
            if (previous != null && newMeetingDate < previous.second) {
                throw ConflictException(
                    "An earlier 1:1 with this person is already documented (${previous.second}) — " +
                        "meetings are recorded in chronological order",
                )
            }
        }
    }

    /** Whether [managerId] is anywhere in [subordinateId]'s transitive management chain — the
     * read rule and, since v2.33.0 (the chain rule), the create-time rule. */
    suspend fun managesSubordinate(managerId: UInt, subordinateId: UInt): Boolean =
        suspendTransaction(database) { isInManagementChain(managerId, subordinateId) }

    /**
     * For each manager in [managerIds], the latest non-deleted 1:1 they ran with [subordinateId]
     * (directional: the manager is the meeting's manager) plus its unresolved action-item count.
     * Managers with no such meeting are absent from the map. Counts only — nothing is decrypted.
     */
    suspend fun latestMeetingStats(
        managerIds: Set<UInt>,
        subordinateId: UInt,
    ): Map<UInt, OneOnOneLatestStats> =
        if (managerIds.isEmpty()) emptyMap()
        else latestStatsByKey(
            Meetings.managerId,
            (Meetings.subordinateId eq subordinateId) and (Meetings.managerId inList managerIds),
        )

    /**
     * The mirror of [latestMeetingStats]: for each subordinate in [subordinateIds], the latest
     * non-deleted 1:1 [managerId] ran with them (directional: the caller is the meeting's
     * manager) plus its unresolved action-item count, keyed by subordinate. Subordinates with no
     * such meeting are absent from the map. Counts only — nothing is decrypted.
     */
    suspend fun latestMeetingStatsBySubordinate(
        managerId: UInt,
        subordinateIds: Set<UInt>,
    ): Map<UInt, OneOnOneLatestStats> =
        if (subordinateIds.isEmpty()) emptyMap()
        else latestStatsByKey(
            Meetings.subordinateId,
            (Meetings.managerId eq managerId) and (Meetings.subordinateId inList subordinateIds),
        )

    private suspend fun latestStatsByKey(
        keyColumn: Column<EntityID<UInt>>,
        predicate: Op<Boolean>,
    ): Map<UInt, OneOnOneLatestStats> = suspendTransaction(database) {
        val latest = latestPerKey(keyColumn, predicate)
        val meetingIds = latest.values.map { it.first }
        val openCounts: Map<UInt, Int> = if (meetingIds.isEmpty()) emptyMap() else {
            val count = ActionItems.id.count()
            ActionItems.select(ActionItems.meetingId, count)
                .where { (ActionItems.meetingId inList meetingIds) and (ActionItems.resolved eq false) }
                .groupBy(ActionItems.meetingId)
                .map { it[ActionItems.meetingId].value to it[count].toInt() }
                .toList()
                .toMap()
        }
        latest.mapValues { (_, meeting) ->
            OneOnOneLatestStats(meeting.second, openCounts[meeting.first] ?: 0)
        }
    }

    /**
     * The set-at-a-time form of [latestMeetingOfPair]: ONE `DISTINCT ON ([keyColumn])` statement
     * returning, per key, the latest non-deleted meeting matching [predicate] as `(id, meetingDate)`
     * — the same canonical `(meeting_date DESC, id DESC)` ordering [latestMeetingOfPair] uses
     * (PostgreSQL requires the ORDER BY to start with the DISTINCT ON column). Keys with no match
     * are absent. The predicate must pin the other side of the pair to a single value, so the key
     * alone identifies a pair. In-txn; the result is drained before it returns (R2DBC never nests
     * a query inside an open flow).
     */
    private suspend fun latestPerKey(
        keyColumn: Column<EntityID<UInt>>,
        predicate: Op<Boolean>,
    ): Map<UInt, Pair<UInt, String>> =
        Meetings.select(Meetings.id, keyColumn, Meetings.meetingDate)
            .where { predicate and active() }
            .withDistinctOn(keyColumn)
            .orderBy(
                keyColumn to SortOrder.ASC,
                Meetings.meetingDate to SortOrder.DESC,
                Meetings.id to SortOrder.DESC,
            )
            .map { it[keyColumn].value to (it[Meetings.id].value to it[Meetings.meetingDate]) }
            .toList()
            .toMap()

    /**
     * The set-at-a-time form of [latestMeetingOfPair] for a page of `(managerId, subordinateId)`
     * pairs: ONE `DISTINCT ON (manager_id, subordinate_id)` statement over a tuple `IN`, the same
     * canonical `(meeting_date DESC, id DESC)` ordering, returning each pair's latest meeting id
     * (a pair with no live meeting is absent). In-txn; drained before it returns.
     */
    private suspend fun latestMeetingIdByPair(pairs: Set<Pair<UInt, UInt>>): Map<Pair<UInt, UInt>, UInt> {
        if (pairs.isEmpty()) return emptyMap()
        val pairKeys = pairs.map { (m, s) -> EntityID(m, UserService.Users) to EntityID(s, UserService.Users) }
        return Meetings.select(Meetings.id, Meetings.managerId, Meetings.subordinateId)
            .where { ((Meetings.managerId to Meetings.subordinateId) inList pairKeys) and active() }
            .withDistinctOn(Meetings.managerId, Meetings.subordinateId)
            .orderBy(
                Meetings.managerId to SortOrder.ASC,
                Meetings.subordinateId to SortOrder.ASC,
                Meetings.meetingDate to SortOrder.DESC,
                Meetings.id to SortOrder.DESC,
            )
            .map { (it[Meetings.managerId].value to it[Meetings.subordinateId].value) to it[Meetings.id].value }
            .toList()
            .toMap()
    }

    /**
     * Inserts the meeting, copies the unresolved action items of the pair's previous meeting
     * (latest non-deleted one by meeting date, id as tiebreaker) ahead of any items supplied in
     * the request, and returns the id, the carried-over count, and the subordinate's creation
     * notification (the caller persists it). 1:1s are documented chronologically: a meeting
     * dated STRICTLY earlier than the pair's latest is rejected with 409 (same date is fine —
     * a same-day follow-up; the pair's first meeting accepts any date).
     */
    suspend fun create(managerId: UInt, request: OneOnOneCreateRequest): OneOnOneCreateResult =
        suspendTransaction(database) {
            // Resolved BEFORE the insert: it both enforces the chronological rule and is the
            // carry-over source. ISO dates compare chronologically as strings.
            val previous = latestMeetingOfPair(managerId, request.subordinateId)
            if (previous != null && request.meetingDate < previous.second) {
                throw ConflictException(
                    "A later 1:1 with this person is already documented (${previous.second}) — " +
                        "meetings are recorded in chronological order",
                )
            }

            val meetingId = Meetings.insert {
                it[this.managerId] = managerId
                it[subordinateId] = request.subordinateId
                it[meetingDate] = request.meetingDate
                it[lastModified] = System.currentTimeMillis()
            }[Meetings.id].value

            val previousId = previous?.first

            var carried = 0
            if (previousId != null) {
                val open = ActionItems.selectAll()
                    .where { (ActionItems.meetingId eq previousId) and (ActionItems.resolved eq false) }
                    .orderBy(ActionItems.position to SortOrder.ASC, ActionItems.id to SortOrder.ASC)
                    .toList()
                open.forEach { source ->
                    ActionItems.insert {
                        it[this.meetingId] = meetingId
                        it[position] = carried
                        // Re-encrypt through the normal write path (fresh nonce per copy).
                        it[content] = cipher.encrypt(cipher.decrypt(source[ActionItems.content]))
                        it[owner] = source[ActionItems.owner]
                        it[dueDate] = source[ActionItems.dueDate]
                        it[resolved] = false
                        it[copiedFromId] = source[ActionItems.id].value
                    }
                    carried++
                }
            }

            insertNotes(meetingId, NoteKind.POINT, request.points)
            insertNotes(meetingId, NoteKind.DECISION, request.decisions)
            request.actionItems.forEachIndexed { index, item ->
                ActionItems.insert {
                    it[this.meetingId] = meetingId
                    it[position] = carried + index
                    it[content] = cipher.encrypt(item.content)
                    it[owner] = item.owner
                    it[dueDate] = item.dueDate
                    it[resolved] = item.resolved
                }
            }

            val managerName = userNameOf(managerId) ?: "#$managerId"
            val subordinateName = userNameOf(request.subordinateId) ?: "#${request.subordinateId}"
            OneOnOneCreateResult(
                id = meetingId,
                carriedOver = carried,
                notifications = oneOnOneCreationNotifications(
                    meetingId = meetingId,
                    managerId = managerId,
                    subordinateId = request.subordinateId,
                    managerName = managerName,
                    subordinateName = subordinateName,
                    meetingDate = request.meetingDate,
                ),
            )
        }

    /** The full meeting document (party names resolved, children in position order), or null. */
    suspend fun read(id: UInt): OneOnOneResponse? = suspendTransaction(database) {
        val row = Meetings
            .join(
                managerUsers,
                JoinType.INNER,
                onColumn = Meetings.managerId,
                otherColumn = managerUsers[UserService.Users.id],
            )
            .join(
                subordinateUsers,
                JoinType.INNER,
                onColumn = Meetings.subordinateId,
                otherColumn = subordinateUsers[UserService.Users.id],
            )
            .select(
                Meetings.id,
                Meetings.managerId,
                Meetings.subordinateId,
                Meetings.meetingDate,
                Meetings.lastModified,
                managerUsers[UserService.Users.name],
                subordinateUsers[UserService.Users.name],
            )
            .where { (Meetings.id eq id) and active() }
            .map { it }
            .singleOrNull()
            ?: return@suspendTransaction null

        val notes = Notes.selectAll()
            .where { Notes.meetingId eq id }
            .orderBy(Notes.position to SortOrder.ASC, Notes.id to SortOrder.ASC)
            .toList()
        val items = ActionItems.selectAll()
            .where { ActionItems.meetingId eq id }
            .orderBy(ActionItems.position to SortOrder.ASC, ActionItems.id to SortOrder.ASC)
            .toList()
        val firstAppearances = firstAppearanceDates(items.associate { it[ActionItems.id].value to it[ActionItems.copiedFromId]?.value })
        // The latest-only write rule: PUT/DELETE reject non-latest meetings, the SPA hides
        // their edit affordances.
        val managerId = row[Meetings.managerId].value
        val subordinateId = row[Meetings.subordinateId].value
        val isLatest = latestMeetingOfPair(managerId, subordinateId)?.first == id
        // The chronological floor for edits: the date of the pair's latest OTHER meeting — the
        // previous one, for the latest (only editable) meeting (the edit form sets it as the date
        // input's `min`; the PUT route rejects anything below it).
        val minMeetingDate = latestMeetingOfPair(managerId, subordinateId, excludeId = id)?.second

        OneOnOneResponse(
            id = id,
            managerId = row[Meetings.managerId].value,
            managerName = row[managerUsers[UserService.Users.name]],
            subordinateId = row[Meetings.subordinateId].value,
            subordinateName = row[subordinateUsers[UserService.Users.name]],
            meetingDate = row[Meetings.meetingDate],
            lastModified = row[Meetings.lastModified],
            isLatest = isLatest,
            minMeetingDate = minMeetingDate,
            points = notes.filter { it[Notes.kind] == NoteKind.POINT }.map { it.toItemResponse() },
            decisions = notes.filter { it[Notes.kind] == NoteKind.DECISION }.map { it.toItemResponse() },
            actionItems = items.map { it.toActionItemResponse(firstAppearances[it[ActionItems.id].value]) },
        )
    }

    /**
     * Full-document replace: updates the meeting date, reconciles each list against the payload
     * (id present → update in place, id absent → insert, row missing → hard-delete), and rewrites
     * positions from payload order. Ids that don't belong to this meeting (or duplicates) → 400.
     * Returns the affected meeting count (0 → missing/deleted, mapped to 404 by the route).
     */
    suspend fun replace(id: UInt, request: OneOnOneUpdateRequest): Int = suspendTransaction(database) {
        // Missing/deleted → 0 (route maps to 404) BEFORE the write-rule checks, so a stale id never
        // masquerades as a 409.
        val pair = pairOf(id) ?: return@suspendTransaction 0
        requireWritableMeeting(id, pair.first, pair.second, request.meetingDate)

        val updated = Meetings.update({ (Meetings.id eq id) and (Meetings.markedAsDeleted eq false) }) {
            it[meetingDate] = request.meetingDate
            it[lastModified] = System.currentTimeMillis()
        }
        if (updated == 0) return@suspendTransaction 0
        replaceNotes(id, NoteKind.POINT, request.points)
        replaceNotes(id, NoteKind.DECISION, request.decisions)
        replaceActionItems(id, request.actionItems)
        1
    }

    suspend fun delete(id: UInt): Int = suspendTransaction(database) {
        val pair = pairOf(id) ?: return@suspendTransaction 0
        requireWritableMeeting(id, pair.first, pair.second, null)
        Meetings.update({ (Meetings.id eq id) and (Meetings.markedAsDeleted eq false) }) {
            it[markedAsDeleted] = true
        }
    }

    /**
     * The view's scope as a function of the two pair-key columns: the outer query applies it to the
     * meetings table, the latestOnly subquery to its alias (the scope decides whole pairs, so it
     * never changes WHICH row is a pair's latest — it only bounds the subquery's scan).
     */
    private suspend fun listScope(
        view: OneOnOneListView,
        callerUserId: UInt,
        includeIndirect: Boolean,
        counterpartId: UInt?,
        targetUserId: UInt?,
    ): PairScope = when (view) {
        OneOnOneListView.OWN -> pairScope { _, subordinate -> subordinate eq callerUserId }
        OneOnOneListView.MANAGED -> pairScope { manager, _ -> manager eq callerUserId }
        OneOnOneListView.USER -> {
            // Auditor view (HR-only, gated route-side via requireAuditListAccess): every
            // meeting the target is a party to, either role direction. The route guarantees
            // a non-null userId.
            val target = requireNotNull(targetUserId) { "view=user requires userId" }
            pairScope { manager, subordinate -> (manager eq target) or (subordinate eq target) }
        }
        OneOnOneListView.WITH -> {
            // Every 1:1 between the caller and one counterpart, either role direction (the
            // pair may have switched manager/subordinate roles over time). The caller is a
            // party to every row, so this adds no new read surface. The route guarantees a
            // non-null counterpartId.
            val other = requireNotNull(counterpartId) { "view=with requires counterpartId" }
            pairScope { manager, subordinate ->
                ((manager eq callerUserId) and (subordinate eq other)) or
                    ((manager eq other) and (subordinate eq callerUserId))
            }
        }
        OneOnOneListView.TEAM -> {
            // Meetings run BY the caller's subordinates as managers — direct reports by
            // default, the whole transitive chain with includeIndirect. A narrower slice of
            // the single-GET's transitive manager read right (the subordinate of such a
            // meeting is always in the caller's chain too) — not a separate authorization.
            val managerIds =
                if (includeIndirect) transitiveSubordinateIds(callerUserId)
                else directSubordinateIds(callerUserId)
            if (managerIds.isEmpty()) pairScope { _, _ -> Op.FALSE }
            else pairScope { manager, _ -> manager inList managerIds }
        }
    }

    suspend fun list(
        view: OneOnOneListView,
        callerUserId: UInt,
        filter: OneOnOneListFilter,
        paging: PageRequest,
        includeIndirect: Boolean = false,
        counterpartId: UInt? = null,
        targetUserId: UInt? = null,
    ): OneOnOneListResult = suspendTransaction(database) {
        val scopeOn = listScope(view, callerUserId, includeIndirect, counterpartId, targetUserId)
        val scope: Op<Boolean> = scopeOn(Meetings.managerId, Meetings.subordinateId)
        val predicate: Op<Boolean> = scope and buildPredicate(filter, scopeOn) and active()
        val join = Meetings
            .join(
                managerUsers,
                JoinType.INNER,
                onColumn = Meetings.managerId,
                otherColumn = managerUsers[UserService.Users.id],
            )
            .join(
                subordinateUsers,
                JoinType.INNER,
                onColumn = Meetings.subordinateId,
                otherColumn = subordinateUsers[UserService.Users.id],
            )
        val total = join.selectAll().where { predicate }.count()
        val rows = join
            .select(
                Meetings.id,
                Meetings.managerId,
                Meetings.subordinateId,
                Meetings.meetingDate,
                Meetings.lastModified,
                managerUsers[UserService.Users.name],
                managerUsers[UserService.Users.markedAsDeleted],
                subordinateUsers[UserService.Users.name],
                subordinateUsers[UserService.Users.markedAsDeleted],
            )
            .where { predicate }
            .applyPaging(paging, SORTABLE_COLUMNS)
            .map { it }
            .toList()

        // Child counts for the page's meetings only — grouped queries, no per-row subselects and
        // no decryption (lists never carry content).
        val meetingIds = rows.map { it[Meetings.id].value }
        val noteCounts: Map<Pair<UInt, NoteKind>, Int> = if (meetingIds.isEmpty()) emptyMap() else {
            val count = Notes.id.count()
            Notes.select(Notes.meetingId, Notes.kind, count)
                .where { Notes.meetingId inList meetingIds }
                .groupBy(Notes.meetingId, Notes.kind)
                .map { (it[Notes.meetingId].value to it[Notes.kind]) to it[count].toInt() }
                .toList()
                .toMap()
        }
        val actionItemCounts: Map<Pair<UInt, Boolean>, Int> = if (meetingIds.isEmpty()) emptyMap() else {
            val count = ActionItems.id.count()
            ActionItems.select(ActionItems.meetingId, ActionItems.resolved, count)
                .where { ActionItems.meetingId inList meetingIds }
                .groupBy(ActionItems.meetingId, ActionItems.resolved)
                .map { (it[ActionItems.meetingId].value to it[ActionItems.resolved]) to it[count].toInt() }
                .toList()
                .toMap()
        }

        // The latest-only write rule needs each row flagged so the table offers Edit only where a
        // PUT would succeed. A latestOnly page needs no special case — every row is its pair's
        // latest and the statement is cheap.
        val latestByPair = latestMeetingIdByPair(
            rows.map { it[Meetings.managerId].value to it[Meetings.subordinateId].value }.toSet(),
        )

        val items = rows.map { row ->
            val meetingId = row[Meetings.id].value
            val open = actionItemCounts[meetingId to false] ?: 0
            val closed = actionItemCounts[meetingId to true] ?: 0
            OneOnOneListItem(
                id = meetingId,
                managerId = row[Meetings.managerId].value,
                managerName = row[managerUsers[UserService.Users.name]],
                managerDeleted = row[managerUsers[UserService.Users.markedAsDeleted]],
                subordinateId = row[Meetings.subordinateId].value,
                subordinateName = row[subordinateUsers[UserService.Users.name]],
                subordinateDeleted = row[subordinateUsers[UserService.Users.markedAsDeleted]],
                meetingDate = row[Meetings.meetingDate],
                lastModified = row[Meetings.lastModified],
                pointCount = noteCounts[meetingId to NoteKind.POINT] ?: 0,
                decisionCount = noteCounts[meetingId to NoteKind.DECISION] ?: 0,
                actionItemCount = open + closed,
                openActionItemCount = open,
                isLatest = latestByPair[row[Meetings.managerId].value to row[Meetings.subordinateId].value] == meetingId,
            )
        }
        OneOnOneListResult(items = items, total = total)
    }

    /** [listOpenActionItems]' optional filters, ANDed (`Op.TRUE` when none is set). The caller is a
     * party to every row, so "the other party" is the subordinate where the caller manages and the
     * manager otherwise. */
    private fun openItemFilters(callerUserId: UInt, filter: OpenActionItemFilter): Op<Boolean> {
        val managerName = managerUsers[UserService.Users.name]
        val subordinateName = subordinateUsers[UserService.Users.name]
        val callerManages = Meetings.managerId eq callerUserId
        var result: Op<Boolean> = Op.TRUE
        filter.owner?.let { result = result and (ActionItems.owner eq it) }
        filter.subordinateId?.let { result = result and (Meetings.subordinateId eq it) }
        filter.subordinateName?.takeIf { it.isNotBlank() }?.let {
            result = result and subordinateName.containsNormalized(it)
        }
        filter.counterpartId?.let {
            result = result and (
                (callerManages and (Meetings.subordinateId eq it)) or
                    ((Meetings.subordinateId eq callerUserId) and (Meetings.managerId eq it))
                )
        }
        filter.counterpartName?.takeIf { it.isNotBlank() }?.let {
            result = result and (
                (callerManages and subordinateName.containsNormalized(it)) or
                    ((Meetings.subordinateId eq callerUserId) and managerName.containsNormalized(it))
                )
        }
        filter.ownedByMe?.let { mine ->
            val callersItem = (callerManages and (ActionItems.owner eq ActionItemOwner.MANAGER)) or
                ((Meetings.subordinateId eq callerUserId) and (ActionItems.owner eq ActionItemOwner.SUBORDINATE))
            result = result and (if (mine) callersItem else not(callersItem))
        }
        return result
    }

    /**
     * The caller's open action items (`GET /one-on-ones/action-items`): the UNRESOLVED items of
     * the absolute latest non-deleted meeting of every pair the caller belongs to on the [view]'s
     * side — as the manager (`MANAGED`, the v4.19.0 list and the default), as the report (`OWN`,
     * v4.24.0 — every manager the caller has 1:1s with, skip-levels included) or either (`BOTH`).
     * [latestOnlyPredicate] over the view's scope, reused as-is, so pair-latest semantics and the
     * V92 index-only scan come for free; carried copies in older meetings are history and never
     * appear. Pairs whose OTHER party is soft-deleted or deactivated are excluded (open items with
     * someone who has left are noise; the caller is active by construction, so the predicate
     * checks both parties). One transaction: count + page + the batched [firstAppearanceDates]
     * walk; content is decrypted per page row only (never filtered or sorted in SQL). Sorting
     * puts items without a due date LAST in both directions.
     */
    suspend fun listOpenActionItems(
        callerUserId: UInt,
        filter: OpenActionItemFilter,
        paging: PageRequest,
        view: OpenActionItemView = OpenActionItemView.MANAGED,
    ): OpenActionItemListResult = suspendTransaction(database) {
        val scopeOn: PairScope = when (view) {
            OpenActionItemView.MANAGED -> listScope(OneOnOneListView.MANAGED, callerUserId, false, null, null)
            OpenActionItemView.OWN -> listScope(OneOnOneListView.OWN, callerUserId, false, null, null)
            OpenActionItemView.BOTH ->
                pairScope { manager, subordinate -> (manager eq callerUserId) or (subordinate eq callerUserId) }
        }
        val managerName = managerUsers[UserService.Users.name]
        val subordinateName = subordinateUsers[UserService.Users.name]
        val callerManages = Meetings.managerId eq callerUserId
        var predicate: Op<Boolean> = scopeOn(Meetings.managerId, Meetings.subordinateId) and
            active() and
            latestOnlyPredicate(scopeOn) and
            (ActionItems.resolved eq false) and
            (managerUsers[UserService.Users.markedAsDeleted] eq false) and
            (managerUsers[UserService.Users.deactivated] eq false) and
            (subordinateUsers[UserService.Users.markedAsDeleted] eq false) and
            (subordinateUsers[UserService.Users.deactivated] eq false)
        predicate = predicate and openItemFilters(callerUserId, filter)
        val join = ActionItems
            .join(Meetings, JoinType.INNER, onColumn = ActionItems.meetingId, otherColumn = Meetings.id)
            .join(
                managerUsers,
                JoinType.INNER,
                onColumn = Meetings.managerId,
                otherColumn = managerUsers[UserService.Users.id],
            )
            .join(
                subordinateUsers,
                JoinType.INNER,
                onColumn = Meetings.subordinateId,
                otherColumn = subordinateUsers[UserService.Users.id],
            )
        val total = join.selectAll().where { predicate }.count()
        val counterpartName: Expression<String> = Case()
            .When(callerManages, subordinateName)
            .Else(managerName)
        val order = paging.sort.map { sf ->
            val expression: Expression<*> = if (sf.name == "counterpartName") counterpartName else {
                OPEN_ITEM_SORTABLE[sf.name]
                    ?: error("Sort field '${sf.name}' has no mapped column (paging helper invariant violated)")
            }
            // Explicit NULLS LAST both ways: PostgreSQL's DESC default would put undated items first.
            expression to when {
                sf.name == "dueDate" && sf.descending -> SortOrder.DESC_NULLS_LAST
                sf.name == "dueDate" -> SortOrder.ASC_NULLS_LAST
                sf.descending -> SortOrder.DESC
                else -> SortOrder.ASC
            }
        }
        val rows = join
            .select(
                ActionItems.id,
                ActionItems.content,
                ActionItems.owner,
                ActionItems.dueDate,
                ActionItems.copiedFromId,
                Meetings.id,
                Meetings.meetingDate,
                Meetings.managerId,
                Meetings.subordinateId,
                managerName,
                subordinateName,
            )
            .where { predicate }
            .orderBy(*order.toTypedArray())
            .limit(paging.pageSize)
            .offset(((paging.page - 1).toLong()) * paging.pageSize)
            .map { it }
            .toList()
        val firstAppearances = firstAppearanceDates(
            rows.associate { it[ActionItems.id].value to it[ActionItems.copiedFromId]?.value },
        )
        OpenActionItemListResult(
            items = rows.map { row ->
                val itemId = row[ActionItems.id].value
                OneOnOneOpenActionItem(
                    id = itemId,
                    content = cipher.decrypt(row[ActionItems.content]),
                    owner = row[ActionItems.owner],
                    dueDate = row[ActionItems.dueDate],
                    firstAppearedOn = firstAppearances[itemId],
                    meetingId = row[Meetings.id].value,
                    meetingDate = row[Meetings.meetingDate],
                    managerId = row[Meetings.managerId].value,
                    managerName = row[managerName],
                    subordinateId = row[Meetings.subordinateId].value,
                    subordinateName = row[subordinateName],
                )
            },
            total = total,
        )
    }

    /**
     * The full history of an action item: every appearance across the chain of carried-over
     * copies — ancestors via `copied_from_id`, descendants (including branches off ancestors) via
     * a frontier walk — newest meeting first. Entries whose meeting is soft-deleted are
     * skipped but walked *through*, so history survives a deleted intermediate meeting. Returns
     * null when the item is missing or its own meeting is soft-deleted (route → 404).
     */
    suspend fun actionItemHistory(itemId: UInt): ActionItemHistoryResult? = suspendTransaction(database) {
        val origin = ActionItems.selectAll()
            .where { ActionItems.id eq itemId }
            .map { it }
            .singleOrNull()
            ?: return@suspendTransaction null
        val originMeetingId = origin[ActionItems.meetingId].value

        // id → row, insertion-ordered for the cycle-safe walk (a well-formed chain has no cycles,
        // but the visited set makes malformed data terminate rather than loop).
        val collected = linkedMapOf(itemId to origin)

        var ancestorId = origin[ActionItems.copiedFromId]?.value
        while (ancestorId != null && ancestorId !in collected) {
            val row = ActionItems.selectAll()
                .where { ActionItems.id eq ancestorId!! }
                .map { it }
                .singleOrNull()
                ?: break
            collected[ancestorId!!] = row
            ancestorId = row[ActionItems.copiedFromId]?.value
        }

        var frontier = collected.keys.toSet()
        while (frontier.isNotEmpty()) {
            val children = ActionItems.selectAll()
                .where { ActionItems.copiedFromId inList frontier }
                .toList()
            val fresh = children.filter { it[ActionItems.id].value !in collected }
            fresh.forEach { collected[it[ActionItems.id].value] = it }
            frontier = fresh.map { it[ActionItems.id].value }.toSet()
        }

        val meetingIds = collected.values.map { it[ActionItems.meetingId].value }.toSet()
        val meetings = Meetings
            .select(Meetings.id, Meetings.meetingDate, Meetings.markedAsDeleted)
            .where { Meetings.id inList meetingIds }
            .map { it[Meetings.id].value to (it[Meetings.meetingDate] to it[Meetings.markedAsDeleted]) }
            .toList()
            .toMap()

        if (meetings[originMeetingId]?.second != false) return@suspendTransaction null

        val entries = collected.values
            .mapNotNull { row ->
                val meetingId = row[ActionItems.meetingId].value
                val (meetingDate, meetingDeleted) = meetings[meetingId] ?: return@mapNotNull null
                if (meetingDeleted) return@mapNotNull null
                ActionItemHistoryEntry(
                    actionItemId = row[ActionItems.id].value,
                    meetingId = meetingId,
                    meetingDate = meetingDate,
                    content = cipher.decrypt(row[ActionItems.content]),
                    owner = row[ActionItems.owner],
                    dueDate = row[ActionItems.dueDate],
                    resolved = row[ActionItems.resolved],
                )
            }
            .sortedWith(compareByDescending<ActionItemHistoryEntry> { it.meetingDate }.thenByDescending { it.meetingId })
        ActionItemHistoryResult(meetingId = originMeetingId, entries = entries)
    }

    /**
     * Startup backfill mirroring FeedbackService.encryptLegacyRows: encrypts any rows still
     * holding plaintext, and with [reencryptAll] (set while a rotation previousKey is configured)
     * rewrites every note/action-item content under the current key. Idempotent; returns the
     * rewritten count. New rows are always written encrypted, so the legacy branch is defensive.
     */
    override suspend fun encryptLegacyRows(reencryptAll: Boolean): Int = suspendTransaction(database) {
        // Both detail tables in ONE transaction — the whole document backfills atomically.
        cipher.reencryptRows(encryptedColumns, reencryptAll)
    }

    private fun ResultRow.toItemResponse() = OneOnOneItemResponse(
        id = this[Notes.id].value,
        content = cipher.decrypt(this[Notes.content]),
    )

    private fun ResultRow.toActionItemResponse(firstAppearedOn: String? = null) = OneOnOneActionItemResponse(
        id = this[ActionItems.id].value,
        content = cipher.decrypt(this[ActionItems.content]),
        owner = this[ActionItems.owner],
        dueDate = this[ActionItems.dueDate],
        resolved = this[ActionItems.resolved],
        copiedFromId = this[ActionItems.copiedFromId]?.value,
        firstAppearedOn = firstAppearedOn,
    )

    /**
     * itemId → ISO date of each carried item's earliest surviving appearance, for [copiedFrom]
     * (itemId → its `copied_from_id`, null for an item authored in its own meeting — those are
     * skipped: their first appearance IS their meeting). A batched frontier walk: ONE
     * `ActionItems.id IN (frontier)` select per hop depth for ALL items together (ancestor rows
     * are cached, a malformed cycle is cut per item like [actionItemHistory]; a missing row ends
     * that item's walk), then one batched meeting lookup picks the smallest non-soft-deleted
     * meeting date — the same meeting the history modal shows first. So the statement count grows
     * with the deepest carry-over chain in [copiedFrom] (one select per hop), never with the number of items. Items whose every
     * ancestor meeting is soft-deleted drop out (null, like a broken chain). In-txn.
     */
    private suspend fun firstAppearanceDates(copiedFrom: Map<UInt, UInt?>): Map<UInt, String> {
        // itemId → the ancestor id to fetch next; an item leaves the map when its walk ends.
        var next: Map<UInt, UInt> = copiedFrom.mapNotNull { (itemId, from) -> from?.let { itemId to it } }.toMap()
        if (next.isEmpty()) return emptyMap()

        val visited = next.keys.associateWith { mutableSetOf(it) }
        val ancestorMeetingIds = mutableMapOf<UInt, MutableSet<UInt>>()
        // ancestor id → (its meeting id, its own copied_from_id); a null value = no such row.
        val rowCache = mutableMapOf<UInt, Pair<UInt, UInt?>?>()
        while (next.isNotEmpty()) {
            // Cycle guard: an ancestor this item already visited ends its walk (malformed data).
            next = next.filter { (itemId, ancestorId) -> visited.getValue(itemId).add(ancestorId) }
            val missing = next.values.toSet() - rowCache.keys
            if (missing.isNotEmpty()) {
                val found = ActionItems.select(ActionItems.id, ActionItems.meetingId, ActionItems.copiedFromId)
                    .where { ActionItems.id inList missing }
                    .map { it[ActionItems.id].value to (it[ActionItems.meetingId].value to it[ActionItems.copiedFromId]?.value) }
                    .toList()
                    .toMap()
                missing.forEach { rowCache[it] = found[it] }
            }
            val advanced = mutableMapOf<UInt, UInt>()
            for ((itemId, ancestorId) in next) {
                val (meetingId, parentId) = rowCache[ancestorId] ?: continue
                ancestorMeetingIds.getOrPut(itemId) { mutableSetOf() } += meetingId
                if (parentId != null) advanced[itemId] = parentId
            }
            next = advanced
        }
        if (ancestorMeetingIds.isEmpty()) return emptyMap()

        val activeDates = Meetings
            .select(Meetings.id, Meetings.meetingDate)
            .where { (Meetings.id inList ancestorMeetingIds.values.flatten().toSet()) and active() }
            .map { it[Meetings.id].value to it[Meetings.meetingDate] }
            .toList()
            .toMap()

        // ISO dates: lexicographic min == chronological min.
        return ancestorMeetingIds
            .mapNotNull { (itemId, meetingIds) ->
                meetingIds.mapNotNull { activeDates[it] }.minOrNull()?.let { itemId to it }
            }
            .toMap()
    }

    private suspend fun insertNotes(meetingId: UInt, kind: NoteKind, items: List<OneOnOneItemInput>) {
        items.forEachIndexed { index, item ->
            Notes.insert {
                it[this.meetingId] = meetingId
                it[this.kind] = kind
                it[position] = index
                it[content] = cipher.encrypt(item.content)
            }
        }
    }

    private suspend fun replaceNotes(meetingId: UInt, kind: NoteKind, items: List<OneOnOneItemInput>) {
        val existingIds = Notes.select(Notes.id)
            .where { (Notes.meetingId eq meetingId) and (Notes.kind eq kind) }
            .map { it[Notes.id].value }
            .toList()
            .toSet()
        requirePayloadIds(items.mapNotNull { it.id }, existingIds)
        val toDelete = existingIds - items.mapNotNull { it.id }.toSet()
        if (toDelete.isNotEmpty()) Notes.deleteWhere { Notes.id inList toDelete }
        items.forEachIndexed { index, item ->
            if (item.id != null) {
                Notes.update({ Notes.id eq item.id }) {
                    it[position] = index
                    it[content] = cipher.encrypt(item.content)
                }
            } else {
                Notes.insert {
                    it[this.meetingId] = meetingId
                    it[this.kind] = kind
                    it[position] = index
                    it[content] = cipher.encrypt(item.content)
                }
            }
        }
    }

    private suspend fun replaceActionItems(meetingId: UInt, items: List<OneOnOneActionItemInput>) {
        val existingIds = ActionItems.select(ActionItems.id)
            .where { ActionItems.meetingId eq meetingId }
            .map { it[ActionItems.id].value }
            .toList()
            .toSet()
        requirePayloadIds(items.mapNotNull { it.id }, existingIds)
        val toDelete = existingIds - items.mapNotNull { it.id }.toSet()
        if (toDelete.isNotEmpty()) ActionItems.deleteWhere { ActionItems.id inList toDelete }
        items.forEachIndexed { index, item ->
            if (item.id != null) {
                // copiedFromId is deliberately untouched: the carry-over link is server-managed.
                ActionItems.update({ ActionItems.id eq item.id }) {
                    it[position] = index
                    it[content] = cipher.encrypt(item.content)
                    it[owner] = item.owner
                    it[dueDate] = item.dueDate
                    it[resolved] = item.resolved
                }
            } else {
                ActionItems.insert {
                    it[this.meetingId] = meetingId
                    it[position] = index
                    it[content] = cipher.encrypt(item.content)
                    it[owner] = item.owner
                    it[dueDate] = item.dueDate
                    it[resolved] = item.resolved
                }
            }
        }
    }

    private fun requirePayloadIds(payloadIds: List<UInt>, existingIds: Set<UInt>) {
        if (payloadIds.size != payloadIds.toSet().size) {
            throw BadRequestException("Duplicate item id in payload")
        }
        val foreign = payloadIds.filterNot { it in existingIds }
        if (foreign.isNotEmpty()) {
            throw BadRequestException("Unknown item id(s) for this meeting: ${foreign.joinToString()}")
        }
    }

    private fun buildPredicate(filter: OneOnOneListFilter, scopeOn: PairScope): Op<Boolean> {
        var op: Op<Boolean> = Op.TRUE
        filter.managerName?.takeIf { it.isNotBlank() }?.let {
            op = op and (managerUsers[UserService.Users.name].containsNormalized(it))
        }
        filter.subordinateName?.takeIf { it.isNotBlank() }?.let {
            op = op and (subordinateUsers[UserService.Users.name].containsNormalized(it))
        }
        filter.meetingDateGte?.let { op = op and (Meetings.meetingDate greaterEq it) }
        filter.meetingDateLte?.let { op = op and (Meetings.meetingDate lessEq it) }
        if (filter.latestOnly) op = op and latestOnlyPredicate(scopeOn)
        return op
    }

    /**
     * `latestOnly=true`: keeps only each (manager, subordinate) pair's absolute latest
     * non-deleted meeting — `id IN (SELECT DISTINCT ON (manager_id, subordinate_id) id … ORDER BY
     * manager_id, subordinate_id, meeting_date DESC, id DESC)`, so it composes with `total` and
     * the page in the SAME query (the same canonical `meeting_date DESC, id DESC` ordering as
     * [latestMeetingOfPair] and the write rules). The view's scope rides inside the subquery (it
     * decides whole pairs, so it bounds the scan to the caller's index range without changing which
     * row is a pair's latest); the name and date filters deliberately do NOT — the latest is never
     * computed against the other filters. V92's pair-latest index serves the subquery index-only,
     * in order (measured on the perf dataset: the CEO's managed page took 40 ms / 347 k buffers
     * with the former correlated `NOT EXISTS`, 0.2 ms now).
     */
    private fun latestOnlyPredicate(scopeOn: PairScope): Op<Boolean> {
        val latest = Meetings.alias("latest_one_on_one_meeting")
        return Meetings.id inSubQuery latest
            .select(latest[Meetings.id])
            .where {
                scopeOn(latest[Meetings.managerId], latest[Meetings.subordinateId]) and
                    (latest[Meetings.markedAsDeleted] eq false)
            }
            // The Column-vararg overload: the Pair overload would put every listed column into DISTINCT ON.
            .withDistinctOn(latest[Meetings.managerId], latest[Meetings.subordinateId])
            .orderBy(
                latest[Meetings.managerId] to SortOrder.ASC,
                latest[Meetings.subordinateId] to SortOrder.ASC,
                latest[Meetings.meetingDate] to SortOrder.DESC,
                latest[Meetings.id] to SortOrder.DESC,
            )
    }
}
