package ch.nokillswit.teamkpis

import ch.nokillswit.authz.ConflictException
import ch.nokillswit.authz.ItemizedProblemException
import ch.nokillswit.authz.ProblemItem
import ch.nokillswit.goals.TargetDirection
import ch.nokillswit.infra.crypto.EncryptedAtRest
import ch.nokillswit.infra.crypto.EncryptedColumns
import ch.nokillswit.infra.crypto.FieldCipher
import ch.nokillswit.infra.crypto.reencryptRows
import ch.nokillswit.infra.db.containsNormalized
import ch.nokillswit.infra.paging.PageRequest
import ch.nokillswit.infra.paging.applyPaging
import ch.nokillswit.notifications.Notification
import ch.nokillswit.teams.TeamService
import ch.nokillswit.teams.isInManagementChain
import ch.nokillswit.teams.managesTeamOrChain as managesTeamOrChainInTx
import ch.nokillswit.teams.transitiveSubordinateIds
import ch.nokillswit.users.UserService
import ch.nokillswit.users.userNameOf
import io.ktor.http.HttpStatusCode
import io.ktor.util.AttributeKey
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.singleOrNull
import kotlinx.coroutines.flow.toList
import java.time.LocalDate
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.core.dao.id.UIntIdTable
import org.jetbrains.exposed.v1.core.vendors.ForUpdateOption
import org.jetbrains.exposed.v1.r2dbc.*
import org.jetbrains.exposed.v1.r2dbc.R2dbcDatabase
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction

val TeamKpiServiceKey = AttributeKey<TeamKpiService>("TeamKpiService")

enum class TeamKpiListView { OWN, MANAGED, ALL }

data class TeamKpiListFilter(
    val teamName: String? = null,
    /** Repeated-key `IN` (API-LIST-004): KPIs of ANY of these teams. */
    val teamIds: Set<UInt>? = null,
    val title: String? = null,
    val type: TeamKpiType? = null,
    /** Repeated-key `IN` (API-LIST-004): rows at ANY of these statuses. */
    val statuses: Set<TeamKpiStatus>? = null,
    val createdAtGte: Long? = null,
    val lastModifiedGte: Long? = null,
)

data class TeamKpiListResult(
    val items: List<TeamKpiListItem>,
    val total: Long,
)

/** The integration API's full-document page (v3.0.0) — see [TeamKpiService.listAllFull]. */
data class TeamKpiFullListResult(
    val items: List<TeamKpiResponse>,
    val total: Long,
)

/** Result of [TeamKpiService.correctValue]: the pre-edit row (for the audit event) + whether anything changed. */
data class TeamKpiValueCorrection(
    val old: TeamKpiValueResponse,
    val changed: Boolean,
)

private val managerUsers = UserService.Users.alias("manager_users")
private val creatorUsers = UserService.Users.alias("creator_users")

private val SORTABLE_COLUMNS: Map<String, Column<*>> = mapOf(
    "id" to TeamKpiService.TeamKpis.id,
    "teamName" to TeamService.Teams.name,
    "managerName" to managerUsers[UserService.Users.name],
    "creatorName" to creatorUsers[UserService.Users.name],
    "title" to TeamKpiService.TeamKpis.title,
    "type" to TeamKpiService.TeamKpis.type,
    "status" to TeamKpiService.TeamKpis.status,
    "targetValue" to TeamKpiService.TeamKpis.targetValue,
    "currentValue" to TeamKpiService.TeamKpis.currentValue,
    "createdAt" to TeamKpiService.TeamKpis.createdAt,
    "lastModified" to TeamKpiService.TeamKpis.lastModified,
)

// description/summary are encrypted at rest (see infra/crypto/FieldCipher.kt): the cipher wraps
// every write and unwraps every read, so nothing above this service ever sees ciphertext. Neither
// column is filtered/sorted/searched in SQL, so queries are unaffected; the title stays plaintext
// on purpose — lists sort and substring-filter on it.
//
// There is no manager_id column: the KPI belongs to the TEAM, and the manager is resolved from
// the teams_current view's current manager at read time — so a reassigned team's new manager takes over its KPIs.
// created_by (V62) is purely INFORMATIONAL — the Creator column; no right ever keys on it
// (a creator who leaves the team's chain loses access, by decision — v2.26.0).
class TeamKpiService(val database: R2dbcDatabase, private val cipher: FieldCipher) : EncryptedAtRest {
    override val encryptedRowLabel = "team KPI"
    override val encryptedColumns get() = listOf(EncryptedColumns(TeamKpis, listOf(TeamKpis.description, TeamKpis.summary)))

    object TeamKpis : UIntIdTable("team_kpis") {
        val teamId = reference("team_id", TeamService.Teams)
        val createdBy = reference("created_by", UserService.Users)
        val createdAt = long("created_at")
        val title = varchar("title", MAX_TEAM_KPI_TITLE_LENGTH)
        val description = text("description")
        val type = enumerationByName("type", 20, TeamKpiType::class)
        val targetValue = double("target_value")
        val targetDirection = enumerationByName("target_direction", 20, TargetDirection::class)
        val currentValue = double("current_value")
        val currentValueDate = varchar("current_value_date", 10).nullable()
        val status = enumerationByName("status", 20, TeamKpiStatus::class)
        val summary = text("summary").nullable()
        val lastModified = long("last_modified")
        val markedAsDeleted = bool("marked_as_deleted").default(false)
    }

    // The collected data points (V30) — a hard-delete detail table (the 1:1 notes precedent).
    // UNIQUE (team_kpi_id, value_date) in the DB enforces one value per date; a duplicate raises
    // 23505, mapped centrally to 409 (race-free, no pre-check needed).
    object TeamKpiValues : UIntIdTable("team_kpi_values") {
        val kpiId = reference("team_kpi_id", TeamKpis)
        val valueDate = varchar("value_date", 10)
        val value = double("value")
    }

    private fun active(): Op<Boolean> = TeamKpis.markedAsDeleted eq false

    /**
     * Inserts a new KPI, always in DRAFT status, with its current value initialized to 0.0 and
     * [creatorId] stamped as created_by (informational — the Creator column). The route has
     * already verified the caller manages the team or its chain; the definition invariants are
     * validated here. Returns the new id.
     */
    suspend fun create(request: TeamKpiCreateRequest, creatorId: UInt): UInt = suspendTransaction(database) {
        validateTeamKpiDefinition(request.title, request.description, request.type, request.targetValue)
        val now = System.currentTimeMillis()
        TeamKpis.insert {
            it[teamId] = request.teamId
            it[createdBy] = creatorId
            it[createdAt] = now
            it[title] = request.title
            it[description] = cipher.encrypt(request.description)
            it[type] = request.type
            it[targetValue] = request.targetValue!!
            it[targetDirection] = request.targetDirection
            it[currentValue] = 0.0
            it[currentValueDate] = null
            it[status] = TeamKpiStatus.DRAFT
            it[summary] = null
            it[lastModified] = now
        }[TeamKpis.id].value
    }

    suspend fun read(id: UInt): TeamKpiResponse? = suspendTransaction(database) {
        joined()
            .selectAll()
            .where { (TeamKpis.id eq id) and active() }
            .map { it.toResponse() }
            .singleOrNull()
    }

    /**
     * Unscoped full-document page for the integration API (v3.0.0 — no caller, no view
     * scoping, DRAFTs included by design; see integration/). Rows decrypt like [read];
     * capability flags keep their false defaults (the schema never exposes them).
     */
    suspend fun listAllFull(teamId: UInt?, status: TeamKpiStatus?, paging: PageRequest): TeamKpiFullListResult =
        suspendTransaction(database) {
            var predicate: Op<Boolean> = active()
            teamId?.let { predicate = predicate and (TeamKpis.teamId eq it) }
            status?.let { predicate = predicate and (TeamKpis.status eq it) }
            val total = joined().selectAll().where { predicate }.count()
            val items = joined().selectAll()
                .where { predicate }
                .applyPaging(paging, SORTABLE_COLUMNS)
                .map { it.toResponse() }
                .toList()
            TeamKpiFullListResult(items = items, total = total)
        }

    /**
     * Batch for the integration API (v3.0.0): team id → its KPIs (every status), decrypted;
     * teams without KPIs are absent from the map.
     */
    suspend fun listByTeamIds(teamIds: Set<UInt>): Map<UInt, List<TeamKpiResponse>> =
        if (teamIds.isEmpty()) emptyMap()
        else suspendTransaction(database) {
            joined().selectAll()
                .where { (TeamKpis.teamId inList teamIds) and active() }
                .orderBy(TeamKpis.id to SortOrder.ASC)
                .map { it.toResponse() }
                .toList()
                .groupBy { it.teamId }
        }

    /**
     * Batch for the integration API (v3.0.0): KPI id → its data points (date DESC like
     * [listValues]); KPIs without points are absent from the map.
     */
    suspend fun valuesByKpiIds(kpiIds: Set<UInt>): Map<UInt, List<TeamKpiValueResponse>> =
        if (kpiIds.isEmpty()) emptyMap()
        else suspendTransaction(database) {
            TeamKpiValues.selectAll()
                .where { TeamKpiValues.kpiId inList kpiIds }
                .orderBy(TeamKpiValues.valueDate to SortOrder.DESC)
                .map { it[TeamKpiValues.kpiId].value to it.toValueResponse() }
                .toList()
                .groupBy({ it.first }, { it.second })
        }

    /**
     * Edits a DRAFT KPI's definition (title, description, type, target — never its team, status,
     * data points, or summary). A type change WIPES the collected data points — a NUMBER series
     * is meaningless against a PERCENTAGE target and vice versa — which resets the denormalized
     * current value to 0.0/null via [recomputeCurrent] (the audit events explain the reset).
     * Returns the affected-row count (0 → missing/deleted, mapped to 404 by the route); throws
     * [ConflictException] (→ 409) when the KPI is not in DRAFT.
     */
    suspend fun updateDefinition(id: UInt, update: TeamKpiDefinitionUpdate): Int = suspendTransaction(database) {
        val current = TeamKpis.selectAll()
            .where { (TeamKpis.id eq id) and active() }
            .map { Pair(it[TeamKpis.status], it[TeamKpis.type]) }
            .singleOrNull()
            ?: return@suspendTransaction 0
        if (current.first != TeamKpiStatus.DRAFT) {
            throw ConflictException("Only a DRAFT team KPI's definition may be edited")
        }
        validateTeamKpiDefinition(update.title, update.description, update.type, update.targetValue)
        val typeChanged = current.second != update.type
        // Local capture: inside deleteWhere the table receiver's `id` column would shadow the
        // function parameter (and silently compile as column-eq-column).
        val kpiRowId = id
        if (typeChanged) TeamKpiValues.deleteWhere { kpiId eq kpiRowId }
        val count = TeamKpis.update({ (TeamKpis.id eq id) and (TeamKpis.markedAsDeleted eq false) }) {
            it[title] = update.title
            it[description] = cipher.encrypt(update.description)
            it[type] = update.type
            it[targetValue] = update.targetValue!!
            it[targetDirection] = update.targetDirection
            it[lastModified] = System.currentTimeMillis()
        }
        if (typeChanged) recomputeCurrent(id)
        count
    }

    /** The KPI's collected data points, newest first (`value_date DESC` — one row per date). */
    suspend fun listValues(kpiId: UInt): List<TeamKpiValueResponse> = suspendTransaction(database) {
        TeamKpiValues.selectAll()
            .where { TeamKpiValues.kpiId eq kpiId }
            .orderBy(TeamKpiValues.valueDate to SortOrder.DESC)
            .map { it.toValueResponse() }
            .toList()
    }

    /**
     * Adds a data point to an ACTIVE KPI and recomputes the denormalized current value. Returns
     * the new row's id, or null when the KPI is missing/deleted (→ 404); throws
     * [ConflictException] (→ 409) when the KPI is not ACTIVE, and the DB's unique
     * (kpi, date) constraint raises 23505 → 409 on a duplicate date.
     */
    suspend fun addValue(kpiId: UInt, write: TeamKpiValueWrite): UInt? = suspendTransaction(database) {
        val type = requireActiveKpi(kpiId) ?: return@suspendTransaction null
        validateTeamKpiValue(type, write)
        val targetKpiId = kpiId // the insert lambda's table receiver shadows the parameter
        val newId = TeamKpiValues.insert {
            it[this.kpiId] = targetKpiId
            it[valueDate] = write.date!!
            it[value] = write.value!!
        }[TeamKpiValues.id].value
        recomputeCurrent(kpiId)
        newId
    }

    /**
     * Corrects a data point (date and/or value) of an ACTIVE KPI and recomputes the denormalized
     * current value. Returns the PRE-edit row (for the audit event) plus a changed flag — an
     * exact no-op skips the write entirely (no event, no lastModified bump, still 204). Null when
     * the KPI or the value row is missing, or the row belongs to another KPI (→ 404); not-ACTIVE
     * → [ConflictException]; moving onto an occupied date → 23505 → 409.
     */
    suspend fun correctValue(kpiId: UInt, valueId: UInt, write: TeamKpiValueWrite): TeamKpiValueCorrection? =
        suspendTransaction(database) {
            val type = requireActiveKpi(kpiId) ?: return@suspendTransaction null
            val old = TeamKpiValues.selectAll()
                .where { (TeamKpiValues.id eq valueId) and (TeamKpiValues.kpiId eq kpiId) }
                .map { it.toValueResponse() }
                .singleOrNull()
                ?: return@suspendTransaction null
            validateTeamKpiValue(type, write)
            if (write.date == old.date && write.value == old.value) {
                return@suspendTransaction TeamKpiValueCorrection(old, changed = false)
            }
            TeamKpiValues.update({ TeamKpiValues.id eq valueId }) {
                it[valueDate] = write.date!!
                it[value] = write.value!!
            }
            recomputeCurrent(kpiId)
            TeamKpiValueCorrection(old, changed = true)
        }

    /**
     * Removes a data point of an ACTIVE KPI and recomputes the denormalized current value —
     * removing the latest-dated point rolls Current back to the next-latest (0.0/null when none
     * remain). Returns the removed row (for the audit event); null → 404, not-ACTIVE → 409.
     */
    suspend fun removeValue(kpiId: UInt, valueId: UInt): TeamKpiValueResponse? = suspendTransaction(database) {
        requireActiveKpi(kpiId) ?: return@suspendTransaction null
        val old = TeamKpiValues.selectAll()
            .where { (TeamKpiValues.id eq valueId) and (TeamKpiValues.kpiId eq kpiId) }
            .map { it.toValueResponse() }
            .singleOrNull()
            ?: return@suspendTransaction null
        TeamKpiValues.deleteWhere { TeamKpiValues.id eq valueId }
        recomputeCurrent(kpiId)
        old
    }

    /**
     * The grid's atomic save (v4.25.0): applies every entry of a validated-shape batch in ONE
     * transaction and returns one plan per entry in REQUEST order (the changes really made — see
     * [planTeamKpiValueBatch]; no-ops are dropped, so a replay returns empty plans).
     *
     * Phase 1 (nothing written) reads every KPI's status and type `FOR NO KEY UPDATE`, ordered by
     * id — the locks are taken in ONE order (the deadlock guard between two concurrent batches),
     * serialise writers per KPI (the single value routes lock the same row in [requireActiveKpi])
     * and make the ACTIVE check hold until commit. It throws by precedence: a vanished KPI → `404`
     * (`NOT_FOUND`), a KPI that is not ACTIVE → `409` (`NOT_ACTIVE`), else any invalid item → `400`
     * — each an [ItemizedProblemException] whose pointers index the request as sent. Phase 2 walks
     * the KPIs in the same ascending id order, dates ascending within a KPI, and recomputes the
     * denormalized current value only for a KPI that really changed. Its corrections and removals
     * are written by row id AND the planned date, and an affected-row count short of the plan is a
     * [ConflictException] (belt and braces: a row that moved or vanished since planning rolls the
     * whole batch back as `409` instead of being overwritten); a racing insert on the same
     * (KPI, date) raises 23505 → the central 409.
     */
    internal suspend fun applyValueBatch(
        entries: List<TeamKpiValueBatchEntry>,
        today: LocalDate = LocalDate.now(),
    ): List<TeamKpiValueBatchPlan> = suspendTransaction(database) {
        val byId = entries.withIndex().sortedBy { it.value.kpiId }
        requireBatchApplicable(byId, today)
        byId.map { (index, entry) -> index to applyBatchEntry(entry) }
            .sortedBy { it.first }
            .map { it.second }
    }

    // Phase 1 of [applyValueBatch]: throws the itemized 404 / 409 / 400, or returns when every
    // entry may be applied. Runs inside the caller's transaction.
    private suspend fun requireBatchApplicable(byId: List<IndexedValue<TeamKpiValueBatchEntry>>, today: LocalDate) {
        val known = TeamKpis.selectAll()
            .where { (TeamKpis.id inList byId.map { it.value.kpiId }) and active() }
            .orderBy(TeamKpis.id to SortOrder.ASC)
            .forUpdate(ForUpdateOption.PostgreSQL.ForNoKeyUpdate)
            .map { it[TeamKpis.id].value to Pair(it[TeamKpis.status], it[TeamKpis.type]) }
            .toList()
            .toMap()
        val missing = byId.filter { it.value.kpiId !in known }
        if (missing.isNotEmpty()) {
            throw batchProblem(HttpStatusCode.NotFound, "Some team KPIs do not exist", "NOT_FOUND", "Team KPI not found", missing)
        }
        val inactive = byId.filter { known.getValue(it.value.kpiId).first != TeamKpiStatus.ACTIVE }
        if (inactive.isNotEmpty()) {
            throw batchProblem(
                HttpStatusCode.Conflict,
                "Data points can only be changed while the team KPI is ACTIVE",
                "NOT_ACTIVE",
                "Data points can only be changed while the team KPI is ACTIVE",
                inactive,
            )
        }
        val invalid = byId.flatMap { (index, entry) ->
            teamKpiBatchItemProblems(index, entry, known.getValue(entry.kpiId).second, today)
        }
        if (invalid.isNotEmpty()) {
            throw ItemizedProblemException(HttpStatusCode.BadRequest, "Some data points are invalid", invalid)
        }
    }

    private fun batchProblem(
        status: HttpStatusCode,
        message: String,
        code: String,
        detail: String,
        entries: List<IndexedValue<TeamKpiValueBatchEntry>>,
    ) = ItemizedProblemException(status, message, entries.map { ProblemItem(code, detail, kpiPointer(it.index)) })

    // Phase 2 of [applyValueBatch] for one KPI: one select of the points on the entry's dates,
    // the planned inserts / updates / deletes, and the recompute when anything really changed.
    private suspend fun applyBatchEntry(entry: TeamKpiValueBatchEntry): TeamKpiValueBatchPlan {
        val target = entry.kpiId // the table lambdas' receivers shadow the property names
        val dates = (entry.set.mapNotNull { it.date } + entry.remove).toSet()
        val existing = TeamKpiValues.selectAll()
            .where { (TeamKpiValues.kpiId eq target) and (TeamKpiValues.valueDate inList dates) }
            .map { it.toValueResponse() }
            .toList()
            .associateBy { it.date }
        val plan = planTeamKpiValueBatch(entry, existing)
        writeBatchPlan(target, plan)
        return plan
    }

    /**
     * Writes one KPI's [plan] (inside the caller's transaction): the inserts, then each correction
     * and the removals addressed by row id AND the planned date. A write that matches fewer rows
     * than planned — the point was re-dated or deleted since it was read — is a
     * [ConflictException] (the whole batch rolls back), never a silent overwrite of another point.
     */
    internal suspend fun writeBatchPlan(target: UInt, plan: TeamKpiValueBatchPlan) {
        if (plan.recorded.isNotEmpty()) {
            TeamKpiValues.batchInsert(plan.recorded, shouldReturnGeneratedValues = false) { (date, newValue) ->
                this[TeamKpiValues.kpiId] = target
                this[TeamKpiValues.valueDate] = date
                this[TeamKpiValues.value] = newValue
            }
        }
        plan.corrected.forEach { rewrite ->
            val rewritten = TeamKpiValues.update({
                (TeamKpiValues.id eq rewrite.old.id) and (TeamKpiValues.valueDate eq rewrite.old.date)
            }) { it[value] = rewrite.newValue }
            if (rewritten != 1) throw pointChangedConflict()
        }
        if (plan.removed.isNotEmpty()) {
            val planned = plan.removed.map { (TeamKpiValues.id eq it.id) and (TeamKpiValues.valueDate eq it.date) }
            val deleted = TeamKpiValues.deleteWhere { planned.compoundOr() }
            if (deleted != plan.removed.size) throw pointChangedConflict()
        }
        if (plan.changeCount > 0) recomputeCurrent(target)
    }

    private fun pointChangedConflict() =
        ConflictException("A data point changed while the batch was being saved; reload and try again")

    /**
     * Values-mutation gate: the KPI's type when it exists (non-deleted) AND is ACTIVE; null when
     * missing (→ 404); [ConflictException] otherwise. Runs inside the caller's transaction. The
     * read locks the KPI row (`FOR NO KEY UPDATE`) so a value write serialises with a concurrent
     * batch save ([applyValueBatch]) and with a status transition until it commits.
     */
    private suspend fun requireActiveKpi(kpiId: UInt): TeamKpiType? {
        val current = TeamKpis.selectAll()
            .where { (TeamKpis.id eq kpiId) and active() }
            .forUpdate(ForUpdateOption.PostgreSQL.ForNoKeyUpdate)
            .map { Pair(it[TeamKpis.status], it[TeamKpis.type]) }
            .singleOrNull()
            ?: return null
        if (current.first != TeamKpiStatus.ACTIVE) {
            throw ConflictException("Data points can only be changed while the team KPI is ACTIVE")
        }
        return current.second
    }

    /**
     * Recomputes the denormalized current value from the data points — the max-dated row wins,
     * 0.0/null when none — and bumps lastModified. Runs inside the caller's transaction so the
     * mutation and the recompute are atomic.
     */
    private suspend fun recomputeCurrent(kpiId: UInt) {
        val latest = TeamKpiValues.selectAll()
            .where { TeamKpiValues.kpiId eq kpiId }
            .orderBy(TeamKpiValues.valueDate to SortOrder.DESC)
            .limit(1)
            .map { Pair(it[TeamKpiValues.value], it[TeamKpiValues.valueDate]) }
            .singleOrNull()
        TeamKpis.update({ TeamKpis.id eq kpiId }) {
            it[currentValue] = latest?.first ?: 0.0
            it[currentValueDate] = latest?.second
            it[lastModified] = System.currentTimeMillis()
        }
    }

    /**
     * Moves a KPI [from] one status to [target] via the status state machine (DRAFT <-> ACTIVE
     * <-> ARCHIVED, never skipping ACTIVE) and returns the notifications the transition should
     * produce (the caller persists them) — one per current team member, resolved inside this
     * transaction, minus the acting manager. Each action endpoint names its whole edge — [from]
     * as well as [target] — because activate and reopen share the ACTIVE target and would
     * otherwise be interchangeable. Archiving records [summary] (required — the route validates
     * it non-blank); reopening keeps the stored summary, to be overwritten at the next archive.
     * Returns null when the row is missing (→ 404); throws [ConflictException] (→ 409) when the
     * KPI is not at [from] or the edge is not in the machine.
     */
    suspend fun transition(
        id: UInt,
        from: TeamKpiStatus,
        target: TeamKpiStatus,
        actorId: UInt,
        summary: String? = null,
    ): List<Notification>? {
        return suspendTransaction(database) {
            val current = joined()
                .selectAll()
                .where { (TeamKpis.id eq id) and active() }
                .map { it.toResponse() }
                .singleOrNull()
                ?: return@suspendTransaction null
            // Each endpoint names a whole edge of the DRAFT <-> ACTIVE <-> ARCHIVED machine, so
            // the from-status check alone gates it; the summary was validated by the route
            // (validateTeamKpiSummary) before the transaction.
            if (current.status != from) {
                throw ConflictException("Invalid status transition: ${current.status} -> $target")
            }
            TeamKpis.update({ (TeamKpis.id eq id) and (TeamKpis.markedAsDeleted eq false) }) {
                it[status] = target
                if (target == TeamKpiStatus.ARCHIVED) it[this.summary] = cipher.encrypt(summary!!)
                it[lastModified] = System.currentTimeMillis()
            }
            teamKpiTransitionNotifications(
                kpiId = id,
                from = current.status,
                to = target,
                memberIds = memberIdsOf(current.teamId),
                teamManagerId = current.managerId,
                actorId = actorId,
                actorName = userNameOf(actorId) ?: current.managerName,
                title = current.title,
                teamName = current.teamName,
            )
        }
    }

    /** Public wrapper for the values routes' notification fan-out (own transaction). */
    suspend fun actorName(userId: UInt): String? = suspendTransaction(database) { userNameOf(userId) }

    suspend fun delete(id: UInt): Int = suspendTransaction(database) {
        TeamKpis.update({ (TeamKpis.id eq id) and (TeamKpis.markedAsDeleted eq false) }) {
            it[markedAsDeleted] = true
        }
    }

    suspend fun list(
        view: TeamKpiListView,
        callerUserId: UInt,
        filter: TeamKpiListFilter,
        paging: PageRequest,
        includeIndirect: Boolean = false,
    ): TeamKpiListResult = suspendTransaction(database) {
        // One chain walk per request (the pyramidRows idiom): the manager ids whose teams the
        // caller may manage — feeds both the includeIndirect scope and the per-row canManage.
        val manageableManagerIds = transitiveSubordinateIds(callerUserId) + callerUserId
        val scope: Op<Boolean> = when (view) {
            // The member view: KPIs of the (non-deleted) teams the caller belongs to, once out
            // of DRAFT — a draft stays private to the manager+chain, mirroring the single-GET
            // rule so every listed row is openable.
            TeamKpiListView.OWN -> {
                val memberTeams = TeamService.TeamMembers
                    .join(
                        TeamService.Teams,
                        JoinType.INNER,
                        onColumn = TeamService.TeamMembers.teamId,
                        otherColumn = TeamService.Teams.id,
                    )
                    .select(TeamService.TeamMembers.teamId)
                    .where {
                        (TeamService.TeamMembers.userId eq callerUserId) and
                            (TeamService.Teams.markedAsDeleted eq false)
                    }
                (TeamKpis.teamId inSubQuery memberTeams) and (TeamKpis.status neq TeamKpiStatus.DRAFT)
            }
            // The manager view: KPIs of the teams whose CURRENT manager the caller is — or,
            // with includeIndirect (v2.26.0), any manager in the caller's transitive subtree
            // (the TeamService managed-view idiom) — at every status, DRAFTs included (the
            // chain reads drafts since v2.26.0, so every row stays openable); soft-deleted
            // teams included, so managers keep the history (flagged via teamDeleted).
            TeamKpiListView.MANAGED -> {
                val managerScope: Op<Boolean> =
                    if (includeIndirect) TeamService.Teams.managerId inList manageableManagerIds
                    else TeamService.Teams.managerId eq callerUserId
                val managedTeams = TeamService.Teams
                    .select(TeamService.Teams.id)
                    .where { managerScope }
                TeamKpis.teamId inSubQuery managedTeams
            }
            // The HR auditor view (v3.24.0): every team's KPIs, org-wide, every status
            // (DRAFTs included), soft-deleted teams included too — the same reach as MANAGED,
            // minus the caller-relative scoping. The route guards this view HR-only
            // (requireAuditScopeListAccess); the teamIds filter still composes on top for a
            // per-team drill-down.
            TeamKpiListView.ALL -> Op.TRUE
        }
        val predicate: Op<Boolean> = scope and buildPredicate(filter) and active()
        val join = joined()
        val total = join.selectAll().where { predicate }.count()
        val rows = join
            .select(
                TeamKpis.id,
                TeamKpis.teamId,
                TeamKpis.title,
                TeamKpis.type,
                TeamKpis.targetValue,
                TeamKpis.targetDirection,
                TeamKpis.currentValue,
                TeamKpis.status,
                TeamKpis.createdAt,
                TeamKpis.lastModified,
                TeamService.Teams.name,
                TeamService.Teams.markedAsDeleted,
                TeamService.Teams.managerId,
                managerUsers[UserService.Users.name],
                managerUsers[UserService.Users.markedAsDeleted],
                TeamKpis.createdBy,
                creatorUsers[UserService.Users.name],
                creatorUsers[UserService.Users.markedAsDeleted],
            )
            .where { predicate }
            .applyPaging(paging, SORTABLE_COLUMNS)
            .map { row ->
                TeamKpiListItem(
                    id = row[TeamKpis.id].value,
                    teamId = row[TeamKpis.teamId].value,
                    teamName = row[TeamService.Teams.name],
                    teamDeleted = row[TeamService.Teams.markedAsDeleted],
                    managerId = row[TeamService.Teams.managerId].value,
                    managerName = row[managerUsers[UserService.Users.name]],
                    managerDeleted = row[managerUsers[UserService.Users.markedAsDeleted]],
                    creatorId = row[TeamKpis.createdBy].value,
                    creatorName = row[creatorUsers[UserService.Users.name]],
                    creatorDeleted = row[creatorUsers[UserService.Users.markedAsDeleted]],
                    // The definition/lifecycle right (manager + chain) — computed off the one
                    // per-request walk above, so the SPA never reasons about chains.
                    canManage = row[TeamService.Teams.managerId].value in manageableManagerIds,
                    title = row[TeamKpis.title],
                    type = row[TeamKpis.type],
                    targetValue = row[TeamKpis.targetValue],
                    targetDirection = row[TeamKpis.targetDirection],
                    currentValue = row[TeamKpis.currentValue],
                    status = row[TeamKpis.status],
                    createdAt = row[TeamKpis.createdAt],
                    lastModified = row[TeamKpis.lastModified],
                )
            }
            .toList()
        TeamKpiListResult(items = rows, total = total)
    }

    /** True iff [userId] is currently a member of [teamId] and the team is not soft-deleted. */
    suspend fun isTeamMember(userId: UInt, teamId: UInt): Boolean = suspendTransaction(database) {
        TeamService.TeamMembers
            .join(
                TeamService.Teams,
                JoinType.INNER,
                onColumn = TeamService.TeamMembers.teamId,
                otherColumn = TeamService.Teams.id,
            )
            .select(TeamService.TeamMembers.userId)
            .where {
                (TeamService.TeamMembers.teamId eq teamId) and
                    (TeamService.TeamMembers.userId eq userId) and
                    (TeamService.Teams.markedAsDeleted eq false)
            }
            .count() > 0
    }

    /**
     * The POST gate (v2.26.0): true iff [userId] manages the non-deleted team [teamId] directly
     * OR sits in the chain above its current manager — a KPI may be set anywhere in the
     * caller's subtree. False for a missing/soft-deleted team, so the route's 403 stays
     * uniform (no existence disclosure through the create probe).
     */
    suspend fun managesTeamOrChain(userId: UInt, teamId: UInt): Boolean = suspendTransaction(database) {
        managesTeamOrChainInTx(userId, teamId)
    }

    /**
     * True iff [callerId] is in [managerId]'s management chain — the chain-read rule for team
     * KPIs: the managers ABOVE the team's current manager (transitively) may read a KPI once it
     * has left DRAFT. Backs [ch.nokillswit.authz.requireTeamKpiReadAllowingChain]'s lazy check;
     * the walk itself lives in teams/ManagementChain.kt and is shared with the other features.
     */
    suspend fun managesManagerOf(callerId: UInt, managerId: UInt): Boolean =
        suspendTransaction(database) { isInManagementChain(callerId, managerId) }

    /**
     * Startup backfill (see infra/db/Bootstrap.kt): encrypts rows still holding legacy plaintext
     * — including soft-deleted ones. With [reencryptAll] (set during key rotation) every row is
     * decrypted (current or previous key) and rewritten under the current key. Idempotent;
     * returns the rewritten count.
     */
    override suspend fun encryptLegacyRows(reencryptAll: Boolean): Int = suspendTransaction(database) {
        cipher.reencryptRows(encryptedColumns, reencryptAll)
    }

    // KPI ⋈ its team (INNER — the team row always exists, soft-deleted or not; the manager is
    // resolved through it) ⋈ the team's current manager ⋈ the stored creator (V62).
    private fun joined() = TeamKpis
        .join(
            TeamService.Teams,
            JoinType.INNER,
            onColumn = TeamKpis.teamId,
            otherColumn = TeamService.Teams.id,
        )
        .join(
            managerUsers,
            JoinType.INNER,
            onColumn = TeamService.Teams.managerId,
            otherColumn = managerUsers[UserService.Users.id],
        )
        .join(
            creatorUsers,
            JoinType.INNER,
            onColumn = TeamKpis.createdBy,
            otherColumn = creatorUsers[UserService.Users.id],
        )

    // Row → full document, from the joined() select (team + manager fields come from the join).
    private fun ResultRow.toResponse(): TeamKpiResponse = TeamKpiResponse(
        id = this[TeamKpis.id].value,
        teamId = this[TeamKpis.teamId].value,
        teamName = this[TeamService.Teams.name],
        teamDeleted = this[TeamService.Teams.markedAsDeleted],
        managerId = this[TeamService.Teams.managerId].value,
        managerName = this[managerUsers[UserService.Users.name]],
        creatorId = this[TeamKpis.createdBy].value,
        creatorName = this[creatorUsers[UserService.Users.name]],
        creatorDeleted = this[creatorUsers[UserService.Users.markedAsDeleted]],
        createdAt = this[TeamKpis.createdAt],
        title = this[TeamKpis.title],
        description = cipher.decrypt(this[TeamKpis.description]),
        type = this[TeamKpis.type],
        targetValue = this[TeamKpis.targetValue],
        targetDirection = this[TeamKpis.targetDirection],
        currentValue = this[TeamKpis.currentValue],
        currentValueDate = this[TeamKpis.currentValueDate],
        status = this[TeamKpis.status],
        summary = this[TeamKpis.summary]?.let(cipher::decrypt),
        lastModified = this[TeamKpis.lastModified],
    )

    private fun ResultRow.toValueResponse(): TeamKpiValueResponse = TeamKpiValueResponse(
        id = this[TeamKpiValues.id].value,
        date = this[TeamKpiValues.valueDate],
        value = this[TeamKpiValues.value],
    )

    /**
     * The team's current member ids — the transition path resolves them inside its own
     * transaction (via the private overload below); the values routes call this public wrapper
     * right after their mutation to fan out the data-point notifications (no authorization
     * hangs on the tiny window, and a notification to a just-removed member is harmless).
     */
    suspend fun memberIds(teamId: UInt): Set<UInt> = suspendTransaction(database) { memberIdsOf(teamId) }

    private suspend fun memberIdsOf(teamId: UInt): Set<UInt> =
        TeamService.TeamMembers
            .select(TeamService.TeamMembers.userId)
            .where { TeamService.TeamMembers.teamId eq teamId }
            .map { it[TeamService.TeamMembers.userId].value }
            .toList()
            .toSet()

    private fun buildPredicate(filter: TeamKpiListFilter): Op<Boolean> {
        var op: Op<Boolean> = Op.TRUE
        filter.teamName?.takeIf { it.isNotBlank() }?.let {
            op = op and (TeamService.Teams.name.containsNormalized(it))
        }
        filter.teamIds?.let { op = op and (TeamKpis.teamId inList it) }
        filter.title?.takeIf { it.isNotBlank() }?.let {
            op = op and (TeamKpis.title.containsNormalized(it))
        }
        filter.type?.let { op = op and (TeamKpis.type eq it) }
        filter.statuses?.let { op = op and (TeamKpis.status inList it) }
        filter.createdAtGte?.let { op = op and (TeamKpis.createdAt greaterEq it) }
        filter.lastModifiedGte?.let { op = op and (TeamKpis.lastModified greaterEq it) }
        return op
    }
}
