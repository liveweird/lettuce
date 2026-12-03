package ch.nokillswit.teamkpis

import ch.nokillswit.authz.ProblemItem
import ch.nokillswit.infra.parseIsoDateStrict
import io.ktor.server.plugins.BadRequestException
import java.time.LocalDate
import kotlinx.serialization.Serializable

// The batch save of data points (v4.25.0) — `POST /team-kpis/values/batch`, the data-entry grid's
// one atomic Save. This file holds the wire DTOs plus the PURE parts (shape validation, item
// validation, the planner); the transaction is TeamKpiService.applyValueBatch and the request
// flow is TeamKpiValueBatchHandler.

/** At most this many KPIs in one batch. */
const val MAX_BATCH_KPIS = 20

/** At most this many changes (`set` + `remove` entries) in one batch, across all KPIs. */
const val MAX_BATCH_CHANGES = 1000

/** Body of `POST /team-kpis/values/batch`. */
@Serializable
data class TeamKpiValueBatchRequest(
    val kpis: List<TeamKpiValueBatchEntry>,
)

/**
 * The changes to ONE KPI: [set] upserts points by date (a new date is recorded, a different value
 * on an existing date is a correction, the same value is a no-op), [remove] deletes the points on
 * the given ISO dates (a date without a point is a no-op). A date may appear only once across
 * `set` and `remove`.
 */
@Serializable
data class TeamKpiValueBatchEntry(
    val kpiId: UInt,
    val set: List<TeamKpiValueWrite> = emptyList(),
    val remove: List<String> = emptyList(),
)

/** The `200` body: one result per request entry, in request order; no-ops are not counted. */
@Serializable
data class TeamKpiValueBatchResponse(
    val items: List<TeamKpiValueBatchResult>,
)

@Serializable
data class TeamKpiValueBatchResult(
    val kpiId: UInt,
    val recorded: Int,
    val corrected: Int,
    val removed: Int,
)

/**
 * The malformed-body class of 400 (the list shape is schema-declared — the `validateShareBatchShape`
 * precedent): 1..[MAX_BATCH_KPIS] entries, no `kpiId` twice, every entry carries at least one
 * change, at most [MAX_BATCH_CHANGES] changes in total. Plain `400`s, run BEFORE any KPI is read.
 */
internal fun validateTeamKpiValueBatchShape(request: TeamKpiValueBatchRequest) {
    val entries = request.kpis
    if (entries.isEmpty()) throw BadRequestException("A batch needs at least one team KPI")
    if (entries.size > MAX_BATCH_KPIS) {
        throw BadRequestException("A batch may change at most $MAX_BATCH_KPIS team KPIs")
    }
    if (entries.map { it.kpiId }.toSet().size != entries.size) {
        throw BadRequestException("A team KPI may appear only once per batch")
    }
    if (entries.any { it.set.isEmpty() && it.remove.isEmpty() }) {
        throw BadRequestException("Every team KPI in a batch needs at least one change")
    }
    if (entries.sumOf { it.set.size + it.remove.size } > MAX_BATCH_CHANGES) {
        throw BadRequestException("A batch may carry at most $MAX_BATCH_CHANGES changes")
    }
}

/** The pointer of a whole KPI entry (`#/kpis/{i}`). */
internal fun kpiPointer(index: Int) = "#/kpis/$index"

private fun setPointer(index: Int, j: Int) = "#/kpis/$index/set/$j"

private fun removePointer(index: Int, j: Int) = "#/kpis/$index/remove/$j"

private const val DUPLICATE_DATE_DETAIL = "A date may appear only once per team KPI in a batch"

/**
 * Every problem of one entry of a [type] KPI, as pointer-addressed items: each `set` item through
 * [teamKpiValueProblem] (the single routes' rules and messages), each `remove` date only for
 * `DATE_INVALID`, and `DUPLICATE_DATE` on every later occurrence of a date across `set` then
 * `remove`. [index] is the entry's index in the request as sent.
 */
internal fun teamKpiBatchItemProblems(
    index: Int,
    entry: TeamKpiValueBatchEntry,
    type: TeamKpiType,
    today: LocalDate,
): List<ProblemItem> {
    val seen = mutableSetOf<String>()
    // A later occurrence of a date is a DUPLICATE_DATE even when it also has its own problem.
    fun items(problem: TeamKpiValueProblem?, date: String?, pointer: String): List<ProblemItem> {
        val duplicate = date != null && !seen.add(date)
        return listOfNotNull(
            problem?.let { ProblemItem(it.code, it.message, pointer) },
            if (duplicate) ProblemItem("DUPLICATE_DATE", DUPLICATE_DATE_DETAIL, pointer) else null,
        )
    }
    val setItems = entry.set.flatMapIndexed { j, write ->
        items(teamKpiValueProblem(type, write, today), write.date, setPointer(index, j))
    }
    val removeItems = entry.remove.flatMapIndexed { j, date ->
        items(teamKpiRemoveDateProblem(date), date, removePointer(index, j))
    }
    return setItems + removeItems
}

private fun teamKpiRemoveDateProblem(date: String): TeamKpiValueProblem? = try {
    parseIsoDateStrict(date, "Data point date")
    null
} catch (e: BadRequestException) {
    TeamKpiValueProblem("DATE_INVALID", e.message.orEmpty())
}

/** A planned correction: the existing point (with its old value) and the value it becomes. */
internal data class TeamKpiValueRewrite(val old: TeamKpiValueResponse, val newValue: Double)

/**
 * What one KPI's entry really changes against the existing points: new points ([recorded], date
 * ascending), value changes ([corrected]) and deletions ([removed] — the old rows). No-ops are
 * dropped, so a replay plans nothing. Doubles as the outcome the service returns.
 */
internal data class TeamKpiValueBatchPlan(
    val kpiId: UInt,
    val recorded: List<Pair<String, Double>>,
    val corrected: List<TeamKpiValueRewrite>,
    val removed: List<TeamKpiValueResponse>,
) {
    val changeCount: Int get() = recorded.size + corrected.size + removed.size
}

/** The pure planner: [existing] is the KPI's points among the entry's dates, keyed by ISO date. */
internal fun planTeamKpiValueBatch(
    entry: TeamKpiValueBatchEntry,
    existing: Map<String, TeamKpiValueResponse>,
): TeamKpiValueBatchPlan {
    val writes = entry.set.sortedBy { it.date }
    val recorded = writes.filter { it.date !in existing }.map { it.date!! to it.value!! }
    val corrected = writes.mapNotNull { write ->
        val old = existing[write.date]
        if (old != null && old.value != write.value) TeamKpiValueRewrite(old, write.value!!) else null
    }
    val removed = entry.remove.sorted().mapNotNull { existing[it] }
    return TeamKpiValueBatchPlan(entry.kpiId, recorded, corrected, removed)
}

/** The `200` item of a plan. */
internal fun TeamKpiValueBatchPlan.toResult() =
    TeamKpiValueBatchResult(kpiId, recorded.size, corrected.size, removed.size)
