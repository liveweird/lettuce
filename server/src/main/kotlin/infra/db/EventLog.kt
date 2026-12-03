package ch.nokillswit.infra.db

import ch.nokillswit.users.UserService
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.toList
import org.jetbrains.exposed.v1.core.Column
import org.jetbrains.exposed.v1.core.JoinType
import org.jetbrains.exposed.v1.core.SortOrder
import org.jetbrains.exposed.v1.core.dao.id.EntityID
import org.jetbrains.exposed.v1.core.dao.id.IdTable
import org.jetbrains.exposed.v1.core.dao.id.UIntIdTable
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.r2dbc.R2dbcDatabase
import org.jetbrains.exposed.v1.r2dbc.batchInsert
import org.jetbrains.exposed.v1.r2dbc.insert
import org.jetbrains.exposed.v1.r2dbc.selectAll
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction

/**
 * The shared shape of the eleven audit-event tables — the seven per-record ones (feedback/1:1/goal/
 * team-KPI/performance-review/impact-log/succession-plan `*_events`, all V15/V70 clones) plus the
 * person-keyed days-off and career-position trails (V88 `days_off_events`, V89
 * `career_position_events`, v4.9.0, whose owner FK is the PERSON the action concerns) and the
 * sign-in history (V90 `account_events`, owner = actor, the one PURGED trail) and the
 * team-keyed team-structure trail (V94 `team_structure_events`, v4.18.0, whose owner FK is the TEAM):
 * an FK to the owning record, the acting user, a creation timestamp, and a structured (type + JSON params)
 * event the SPA localizes. Feature packages declare
 * `object XEvents : EventLogTable("x_events", "x_id", XTable)` and keep their typed create/list
 * wrappers; the mechanics live once in [EventLog].
 *
 * **System actor (v3.11.0/V80).** [userId] is nullable: a null actor means the event was
 * system-originated (no human performed it) — e.g. the feedback v3.8.0 REQUEST_EXPIRED lazy
 * expiry sweep. [EventLogRow.userName] is null in lockstep; the SPA renders a generic
 * "Automatic" label for a null actor rather than a resolved name.
 */
abstract class EventLogTable(
    name: String,
    ownerColumn: String,
    ownerTable: IdTable<UInt>,
) : UIntIdTable(name) {
    val ownerId: Column<EntityID<UInt>> = reference(ownerColumn, ownerTable)
    val userId = reference("user_id", UserService.Users).nullable()
    val timestamp = long("created_at")
    // Structured event so the SPA can localize it: the kind plus a JSON params map.
    val eventType = varchar("event_type", 40)
    val params = text("params")

    // Opt-in free-text column (V54, goal_events only so far): params stay content-free by the
    // house invariant, so an event's free text lives in its own column — encrypted at rest by
    // the OWNING feature service (EventLog itself stays cipher-free). A table without the
    // column simply leaves this null.
    open val commentColumn: Column<String?>? = null
}

/** One raw event row with the acting user's name resolved — feature wrappers map it to their typed response. */
data class EventLogRow(
    val id: UInt,
    val ownerId: UInt,
    // Null = system-originated (no acting user) — see EventLogTable's KDoc.
    val userId: UInt?,
    val userName: String?,
    val timestamp: Long,
    val type: String,
    val params: Map<String, String>,
    // Raw column value — encrypted when the owning service encrypts it; null without the column.
    val comment: String? = null,
)

/** One event of a [EventLog.createAll] batch (the arguments of [EventLog.create], minus the comment). */
data class EventLogEntry(
    val ownerId: UInt,
    val actingUserId: UInt?,
    val type: String,
    val params: Map<String, String>,
)

class EventLog(private val database: R2dbcDatabase, private val table: EventLogTable) {
    /**
     * Inserts an audit event. The timestamp is set here, never taken from a caller.
     * [actingUserId] null means system-originated (no human actor). [comment] (already
     * encrypted by the owning service) requires the table to declare
     * [EventLogTable.commentColumn].
     */
    suspend fun create(
        ownerId: UInt,
        actingUserId: UInt?,
        type: String,
        eventParams: Map<String, String>,
        comment: String? = null,
    ): UInt = suspendTransaction(database) {
        val commentColumn = table.commentColumn
        require(comment == null || commentColumn != null) {
            "${table.tableName} has no comment column but a comment was supplied"
        }
        table.insert {
            it[table.ownerId] = ownerId
            it[table.userId] = actingUserId
            it[table.timestamp] = System.currentTimeMillis()
            it[table.eventType] = type
            it[table.params] = encodeParams(eventParams)
            if (commentColumn != null) it[commentColumn] = comment
        }[table.id].value
    }

    /**
     * Inserts several events in ONE transaction with ONE shared timestamp (a batched mutation is
     * a single moment) and one multi-row insert. An empty list opens no transaction. Ids ascend in
     * list order, so [listFor] (`timestamp DESC, id DESC`) reads them as the exact reverse of mint
     * order. No comment support — a comment-carrying event goes through [create].
     */
    suspend fun createAll(entries: List<EventLogEntry>) {
        if (entries.isEmpty()) return
        val stamp = System.currentTimeMillis()
        val events = table // the batchInsert lambda's receiver has its own `table`
        suspendTransaction(database) {
            events.batchInsert(entries) { entry ->
                this[events.ownerId] = entry.ownerId
                this[events.userId] = entry.actingUserId
                this[events.timestamp] = stamp
                this[events.eventType] = entry.type
                this[events.params] = encodeParams(entry.params)
            }
        }
    }

    /**
     * The record's history, newest first, with acting user names. The id tiebreaker is descending
     * too: one mutation mints several events in the same millisecond, and they must read as a true
     * reversal of mint order — not the notifications list's always-ascending-id quirk. A LEFT JOIN
     * (not INNER) — an inner join would silently drop system-originated (null-actor) rows. The
     * join is EXPLICIT on the acting-user column: an implicit `leftJoin` resolves the join key from
     * the FK between the two tables and is ambiguous for a table with two FKs to `users` (v4.9.0's
     * person-keyed event tables carry both an owner and an actor).
     */
    suspend fun listFor(ownerId: UInt): List<EventLogRow> = suspendTransaction(database) {
        table.join(UserService.Users, JoinType.LEFT, onColumn = table.userId, otherColumn = UserService.Users.id)
            .selectAll()
            .where { table.ownerId eq ownerId }
            .orderBy(table.timestamp to SortOrder.DESC, table.id to SortOrder.DESC)
            .map { row ->
                EventLogRow(
                    id = row[table.id].value,
                    ownerId = ownerId,
                    userId = row[table.userId]?.value,
                    userName = row.getOrNull(UserService.Users.name),
                    timestamp = row[table.timestamp],
                    type = row[table.eventType],
                    params = decodeParams(row[table.params]),
                    comment = table.commentColumn?.let { row[it] },
                )
            }
            .toList()
    }
}
