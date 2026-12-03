package ch.nokillswit.teamkpis

import ch.nokillswit.goals.TargetDirection
import ch.nokillswit.infra.paging.PageResponse
import ch.nokillswit.infra.parseIsoDateStrict
import io.ktor.server.plugins.BadRequestException
import java.time.LocalDate
import kotlinx.serialization.Serializable

// No PLAN on purpose: a team KPI is always a measured value, so target/current are non-null
// and there are no milestones (the goals machinery it drops).
@Serializable
enum class TeamKpiType { NUMBER, PERCENTAGE }

// DRAFT <-> ACTIVE <-> ARCHIVED — the goals machine with the terminal state renamed (a KPI is
// archived, not closed). Distinct strings from GoalStatus, so the SPA has its own status badge.
@Serializable
enum class TeamKpiStatus { DRAFT, ACTIVE, ARCHIVED }

const val MAX_TEAM_KPI_TITLE_LENGTH = 200
const val MAX_TEAM_KPI_TEXT_LENGTH = 4000

/**
 * Body of `POST /team-kpis` — the status is always DRAFT, so it is not settable here. The caller
 * must be [teamId]'s current manager (route-checked); [targetValue] stays nullable in the request
 * so a missing target is a validated 400, not a deserialization error (see
 * [validateTeamKpiDefinition]). [targetDirection] defaults to AT_LEAST (v2.41.0 — the shared
 * goals enum: which side of the target is good). Data points are only recordable once ACTIVE.
 */
@Serializable
data class TeamKpiCreateRequest(
    val teamId: UInt,
    val title: String,
    val description: String = "",
    val type: TeamKpiType,
    val targetValue: Double? = null,
    val targetDirection: TargetDirection = TargetDirection.AT_LEAST,
)

/**
 * Body of `PUT /team-kpis/{id}` — the editable representation of a DRAFT KPI (title, description,
 * type, target). The team, status, and the value/summary fields are NOT settable here: status
 * moves through the `POST /team-kpis/{id}/{action}` endpoints, the data points through the
 * `…/{id}/values` sub-resource, and the summary through the archive action.
 */
@Serializable
data class TeamKpiDefinitionUpdate(
    val title: String,
    val description: String = "",
    val type: TeamKpiType,
    val targetValue: Double? = null,
    val targetDirection: TargetDirection = TargetDirection.AT_LEAST,
)

/**
 * Body of `POST /team-kpis/{id}/values` and `PUT /team-kpis/{id}/values/{valueId}` — one data
 * point. [date] is the user-supplied date the value was measured (ISO `YYYY-MM-DD`, today or
 * earlier — never the future); both fields stay nullable in the request so a missing one is a
 * validated 400, not a deserialization error (see [validateTeamKpiValue]). At most one value per
 * date per KPI — a duplicate date is a 409 (unique constraint).
 */
@Serializable
data class TeamKpiValueWrite(
    val date: String? = null,
    val value: Double? = null,
)

/** One collected data point of a team KPI. */
@Serializable
data class TeamKpiValueResponse(
    val id: UInt,
    val date: String,
    val value: Double,
)

@Serializable
data class TeamKpiValueListResponse(
    val items: List<TeamKpiValueResponse>,
)

/** Body of `POST /team-kpis/{id}/archive` — archiving always records a non-blank summary. */
@Serializable
data class TeamKpiArchiveRequest(
    val summary: String,
)

@Serializable
data class TeamKpiResponse(
    val id: UInt,
    val teamId: UInt,
    // Resolved team display fields; a soft-deleted team keeps its KPIs readable as history for
    // whoever the current manager (teams_current view) still names, flagged via teamDeleted.
    val teamName: String,
    val teamDeleted: Boolean,
    // The team's CURRENT manager, resolved from the teams_current view at read time — never stored on
    // the row. Every write right keys on it (plus the chain above — v2.26.0).
    val managerId: UInt,
    val managerName: String,
    // Who created the KPI (V62) — informational only, no right ever keys on it.
    val creatorId: UInt,
    val creatorName: String,
    val creatorDeleted: Boolean,
    // Server-computed capability flags (v2.26.0 — the SPA cannot walk management chains):
    // canManage = definition edits, delete, and lifecycle transitions (the team's current
    // manager + the chain above); canRecordValues = canManage OR current team member (the
    // data-point rights, exercised while ACTIVE). Stamped by the routes per caller; the
    // service-internal toResponse defaults them false.
    val canManage: Boolean = false,
    val canRecordValues: Boolean = false,
    val createdAt: Long,
    val title: String,
    val description: String,
    val type: TeamKpiType,
    val targetValue: Double,
    // Which side of the target is good (v2.41.0) — always set, AT_LEAST on pre-V67 rows.
    val targetDirection: TargetDirection,
    // Denormalized from the data points: the max-dated value (0.0 when there are none) and its
    // date (null when there are none) — recomputed inside every values-mutation transaction.
    val currentValue: Double,
    val currentValueDate: String?,
    val status: TeamKpiStatus,
    // Non-null once the KPI has been archived at least once (kept on reopen, overwritten at the
    // next archive).
    val summary: String?,
    val lastModified: Long,
    // Document sharing (v4.8.0): true when the caller can read this KPI in their OWN right,
    // independently of any share (the HR role alone does not count) — the share button's gate,
    // never `sharedBy`. Stamped by the route (`.copy`), false on every internal read.
    val canShare: Boolean = false,
    // The sharer's display name when the caller is reading through a share (the "Shared with you
    // by …" banner); null otherwise. Stamped by the route.
    val sharedBy: String? = null,
)

@Serializable
data class TeamKpiListItem(
    val id: UInt,
    val teamId: UInt,
    val teamName: String,
    val teamDeleted: Boolean,
    val managerId: UInt,
    val managerName: String,
    val managerDeleted: Boolean,
    // The stored creator (V62, informational) + the caller's manage right (see TeamKpiResponse).
    val creatorId: UInt,
    val creatorName: String,
    val creatorDeleted: Boolean,
    val canManage: Boolean,
    val title: String,
    val type: TeamKpiType,
    val targetValue: Double,
    val targetDirection: TargetDirection,
    val currentValue: Double,
    val status: TeamKpiStatus,
    val createdAt: Long,
    val lastModified: Long,
)

typealias TeamKpiPageResponse = PageResponse<TeamKpiListItem>

@Serializable
data class TeamKpiEvent(
    val kpiId: UInt,
    // Null = system-originated (no acting user) — see infra/db/EventLog.kt.
    val userId: UInt?,
    val type: TeamKpiEventType,
    val params: Map<String, String> = emptyMap(),
)

@Serializable
data class TeamKpiEventResponse(
    val id: UInt,
    val kpiId: UInt,
    // Null = system-originated (no acting user) — see infra/db/EventLog.kt.
    val userId: UInt?,
    val userName: String?,
    val timestamp: Long,
    val type: TeamKpiEventType,
    val params: Map<String, String> = emptyMap(),
)

@Serializable
data class TeamKpiEventListResponse(
    val items: List<TeamKpiEventResponse>,
)

/**
 * Validates a KPI's definition fields (create and DRAFT edit): title/description bounds plus the
 * type-specific target rule — a finite target is always required (there is no PLAN), and a
 * PERCENTAGE target must be within 0–100.
 */
internal fun validateTeamKpiDefinition(
    title: String,
    description: String,
    type: TeamKpiType,
    targetValue: Double?,
) {
    if (title.isBlank()) throw BadRequestException("Team KPI title must not be blank")
    if (title.length > MAX_TEAM_KPI_TITLE_LENGTH) {
        throw BadRequestException("Team KPI title must be at most $MAX_TEAM_KPI_TITLE_LENGTH characters")
    }
    if (description.length > MAX_TEAM_KPI_TEXT_LENGTH) {
        throw BadRequestException("Team KPI description must be at most $MAX_TEAM_KPI_TEXT_LENGTH characters")
    }
    if (targetValue == null) throw BadRequestException("A team KPI requires a target value")
    if (!targetValue.isFinite()) throw BadRequestException("Target value must be a finite number")
    if (type == TeamKpiType.PERCENTAGE && targetValue !in 0.0..100.0) {
        throw BadRequestException("A PERCENTAGE target value must be between 0 and 100")
    }
}

/** A data point rejected by [teamKpiValueProblem]: the stable [code] (batch `errors`) and the single routes' [message]. */
internal data class TeamKpiValueProblem(val code: String, val message: String)

/**
 * The non-throwing core of [validateTeamKpiValue]: the first problem of a data point, or null.
 * [TeamKpiValueWrite.value] is always required (there is no PLAN flavor), finite, and 0–100 for a
 * PERCENTAGE KPI; [TeamKpiValueWrite.date] is required, strict zero-padded ISO `YYYY-MM-DD`
 * (anything else would break the VARCHAR column's lexicographic == chronological ordering), and
 * not after [today] **plus one day of timezone tolerance** (v2.26.1): the SPA submits the
 * BROWSER-local date while the server clock runs UTC, so a user ahead of UTC (up to +14h)
 * legitimately sends "tomorrow" between local and UTC midnight — one day of forward slack covers
 * every such zone, and a behind-UTC user's local today is never ahead. [today] is injectable for
 * tests, the validateGoalDueDate idiom. The codes are the batch endpoint's item codes.
 */
internal fun teamKpiValueProblem(
    type: TeamKpiType,
    write: TeamKpiValueWrite,
    today: LocalDate = LocalDate.now(),
): TeamKpiValueProblem? = valueProblem(type, write.value) ?: dateProblem(write.date, today)

private fun valueProblem(type: TeamKpiType, value: Double?): TeamKpiValueProblem? = when {
    value == null -> TeamKpiValueProblem("VALUE_REQUIRED", "A team KPI data point requires 'value'")
    !value.isFinite() -> TeamKpiValueProblem("VALUE_NOT_FINITE", "Value must be a finite number")
    type == TeamKpiType.PERCENTAGE && value !in 0.0..100.0 ->
        TeamKpiValueProblem("PERCENTAGE_OUT_OF_RANGE", "A PERCENTAGE value must be between 0 and 100")
    else -> null
}

private fun dateProblem(date: String?, today: LocalDate): TeamKpiValueProblem? {
    if (date == null) return TeamKpiValueProblem("DATE_REQUIRED", "A team KPI data point requires 'date'")
    val parsed = try {
        parseIsoDateStrict(date, "Data point date")
    } catch (e: BadRequestException) {
        return TeamKpiValueProblem("DATE_INVALID", e.message.orEmpty())
    }
    return if (parsed > today.plusDays(1)) {
        TeamKpiValueProblem("DATE_IN_FUTURE", "Data point date must not be in the future")
    } else {
        null
    }
}

/** Validates a data point (add and correct) — the throwing form of [teamKpiValueProblem], messages unchanged. */
internal fun validateTeamKpiValue(
    type: TeamKpiType,
    write: TeamKpiValueWrite,
    today: LocalDate = LocalDate.now(),
) {
    teamKpiValueProblem(type, write, today)?.let { throw BadRequestException(it.message) }
}

/**
 * Validates the archive action's summary: required non-blank, bounded like the description. The
 * single home of the rule — the service trusts the route to have run it (see transitionTo).
 */
internal fun validateTeamKpiSummary(summary: String?) {
    if (summary.isNullOrBlank()) throw BadRequestException("Archiving a team KPI requires a non-blank summary")
    if (summary.length > MAX_TEAM_KPI_TEXT_LENGTH) {
        throw BadRequestException("Team KPI summary must be at most $MAX_TEAM_KPI_TEXT_LENGTH characters")
    }
}
