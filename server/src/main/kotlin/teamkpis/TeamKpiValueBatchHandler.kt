package ch.nokillswit.teamkpis

import ch.nokillswit.authz.CallerPrincipal
import ch.nokillswit.authz.TEAM_KPI_VALUE_WRITE_DENIED
import ch.nokillswit.authz.ItemizedProblemException
import ch.nokillswit.authz.ProblemItem
import ch.nokillswit.authz.canWriteTeamKpiValues
import ch.nokillswit.notifications.Notification
import ch.nokillswit.notifications.NotificationService
import ch.nokillswit.notifications.NotificationType
import io.ktor.http.HttpStatusCode

/**
 * The request flow of `POST /api/v1/team-kpis/values/batch` (v4.25.0). The route resolves the
 * gated caller (the TEAM_KPIS feature flag, a uniform 403 before anything else) and receives the
 * body (a malformed body is a 400); [save] then evaluates, in this order:
 *
 * 1. [validateTeamKpiValueBatchShape] — a plain `400` before any KPI is read (the list shape is
 *    schema-declared and bounds the reads the next step costs);
 * 2. per entry, in request order: the KPI is read (missing → a `NOT_FOUND` item) and
 *    [canWriteTeamKpiValues] asked (false → a `FORBIDDEN` item). Any `FORBIDDEN` item answers
 *    `403` naming them (the audited `authz.denied` path), else any `NOT_FOUND` answers `404`
 *    (precedence 403 > 404 > 409 > 400 — the read-before-guard idiom of the single routes);
 * 3. [TeamKpiService.applyValueBatch] — ONE transaction: `404`/`409`/`400` itemized problems, or
 *    the applied plans;
 * 4. after the commit, as on every route (the consistency model): ONE
 *    [ch.nokillswit.notifications.NotificationService.createAll] for the whole request — per KPI
 *    one notification per recipient, the per-value type for exactly one change and
 *    `TEAM_KPI_VALUES_UPDATED_TO_MEMBER` from two — and ONE
 *    [TeamKpiEventService.createAll], one event per real change exactly as the single routes mint.
 *
 * No batch-specific `audit(...)` event: the single value routes have none either —
 * `team_kpi_events` is the trail. The only audited path is the 403, as `authz.denied` (with the
 * denied KPI ids in `resourceIds`).
 */
internal class TeamKpiValueBatchHandler(
    private val kpiService: TeamKpiService,
    private val kpiEventService: TeamKpiEventService,
    private val notificationService: NotificationService,
) {
    suspend fun save(caller: CallerPrincipal, request: TeamKpiValueBatchRequest): TeamKpiValueBatchResponse {
        validateTeamKpiValueBatchShape(request)
        val kpis = requireWritable(caller, request.kpis)
        val plans = kpiService.applyValueBatch(request.kpis)
        val notifications = notificationsFor(caller, kpis, plans)
        if (notifications.isNotEmpty()) notificationService.createAll(notifications)
        kpiEventService.createAll(plans.flatMap { eventsFor(caller.userId, it) })
        return TeamKpiValueBatchResponse(plans.map { it.toResult() })
    }

    /** Step 2: the KPIs by id, or the itemized 403 / 404. */
    private suspend fun requireWritable(
        caller: CallerPrincipal,
        entries: List<TeamKpiValueBatchEntry>,
    ): Map<UInt, TeamKpiResponse> {
        val read = entries.map { kpiService.read(it.kpiId) }
        // KPIs of one team share both answers, so each is asked once per distinct team / manager.
        val isMember = mutableMapOf<UInt, Boolean>()
        val inChain = mutableMapOf<UInt, Boolean>()
        val forbidden = mutableListOf<ProblemItem>()
        val forbiddenIds = mutableListOf<UInt>()
        val missing = mutableListOf<ProblemItem>()
        read.forEachIndexed { index, kpi ->
            val pointer = kpiPointer(index)
            when {
                kpi == null -> missing += ProblemItem("NOT_FOUND", "Team KPI not found", pointer)
                !canWriteTeamKpiValues(
                    caller,
                    kpi,
                    isTeamMember = { isMember.getOrPut(kpi.teamId) { kpiService.isTeamMember(caller.userId, kpi.teamId) } },
                    managesTeamManager = {
                        inChain.getOrPut(kpi.managerId) { kpiService.managesManagerOf(caller.userId, kpi.managerId) }
                    },
                ) -> {
                    forbidden += ProblemItem("FORBIDDEN", TEAM_KPI_VALUE_WRITE_DENIED, pointer)
                    forbiddenIds += kpi.id
                }
            }
        }
        if (forbidden.isNotEmpty()) {
            throw ItemizedProblemException(
                HttpStatusCode.Forbidden,
                "You may not record data for some of these team KPIs",
                forbidden,
                deniedIds = forbiddenIds,
            )
        }
        if (missing.isNotEmpty()) {
            throw ItemizedProblemException(HttpStatusCode.NotFound, "Some team KPIs do not exist", missing)
        }
        return read.filterNotNull().associateBy { it.id }
    }

    /** Step 4a: one notification per recipient per KPI that really changed. */
    private suspend fun notificationsFor(
        caller: CallerPrincipal,
        kpis: Map<UInt, TeamKpiResponse>,
        plans: List<TeamKpiValueBatchPlan>,
    ): List<Notification> {
        val changed = plans.filter { it.changeCount > 0 }
        if (changed.isEmpty()) return emptyList()
        val actorName = kpiService.actorName(caller.userId)
        val members = mutableMapOf<UInt, Set<UInt>>()
        return changed.flatMap { plan ->
            val kpi = kpis.getValue(plan.kpiId)
            val audience = members.getOrPut(kpi.teamId) { kpiService.memberIds(kpi.teamId) }
            val name = actorName ?: kpi.managerName
            if (plan.changeCount == 1) {
                val (type, valueParams) = singleChange(plan)
                teamKpiValueNotifications(
                    kpiId = kpi.id, type = type, memberIds = audience, teamManagerId = kpi.managerId,
                    actorId = caller.userId, actorName = name, title = kpi.title, teamName = kpi.teamName,
                    kpiType = kpi.type, valueParams = valueParams,
                )
            } else {
                teamKpiValueBatchNotifications(
                    kpiId = kpi.id, memberIds = audience, teamManagerId = kpi.managerId,
                    actorId = caller.userId, actorName = name, title = kpi.title, teamName = kpi.teamName,
                    kpiType = kpi.type, recorded = plan.recorded.size, corrected = plan.corrected.size,
                    removed = plan.removed.size,
                )
            }
        }
    }

    /** The per-value type and exactly the params the single routes send, for a plan of ONE change. */
    private fun singleChange(plan: TeamKpiValueBatchPlan): Pair<NotificationType, Map<String, String>> {
        plan.recorded.singleOrNull()?.let { (date, value) ->
            return NotificationType.TEAM_KPI_VALUE_RECORDED_TO_MEMBER to mapOf("date" to date, "value" to value.toString())
        }
        plan.corrected.singleOrNull()?.let { (old, newValue) ->
            return NotificationType.TEAM_KPI_VALUE_CORRECTED_TO_MEMBER to mapOf(
                "fromDate" to old.date,
                "fromValue" to old.value.toString(),
                "toDate" to old.date,
                "toValue" to newValue.toString(),
            )
        }
        val removed = plan.removed.single()
        return NotificationType.TEAM_KPI_VALUE_REMOVED_TO_MEMBER to
            mapOf("date" to removed.date, "value" to removed.value.toString())
    }

    /** Step 4b: one event per real change, through the single routes' builders (a correction keeps its date). */
    private fun eventsFor(actorId: UInt, plan: TeamKpiValueBatchPlan): List<TeamKpiEvent> {
        val descriptors = plan.recorded.map { (date, value) -> teamKpiValueRecordedEvent(date, value) } +
            plan.corrected.map { teamKpiValueCorrectedEvent(it.old, it.old.date, it.newValue) } +
            plan.removed.map { teamKpiValueRemovedEvent(it) }
        return descriptors.map { TeamKpiEvent(kpiId = plan.kpiId, userId = actorId, type = it.type, params = it.params) }
    }
}
