package ch.nokillswit

import ch.nokillswit.notifications.NotificationPageResponse
import ch.nokillswit.notifications.NotificationType
import ch.nokillswit.plugins.ProblemDetail
import ch.nokillswit.teamkpis.TeamKpiCreateRequest
import ch.nokillswit.teamkpis.TeamKpiEventListResponse
import ch.nokillswit.teamkpis.TeamKpiEventType
import ch.nokillswit.teamkpis.TeamKpiResponse
import ch.nokillswit.authz.ConflictException
import ch.nokillswit.teamkpis.TeamKpiService.TeamKpiValues
import ch.nokillswit.teamkpis.TeamKpiService.TeamKpis
import ch.nokillswit.teamkpis.TeamKpiStatus
import ch.nokillswit.teamkpis.TeamKpiType
import ch.nokillswit.teamkpis.TeamKpiValueBatchPlan
import ch.nokillswit.teamkpis.TeamKpiValueResponse
import ch.nokillswit.teamkpis.TeamKpiValueRewrite
import ch.nokillswit.teamkpis.TeamKpiValueBatchEntry
import ch.nokillswit.teamkpis.TeamKpiValueBatchRequest
import ch.nokillswit.teamkpis.TeamKpiValueBatchResponse
import ch.nokillswit.teamkpis.TeamKpiValueBatchResult
import ch.nokillswit.teamkpis.TeamKpiValueListResponse
import ch.nokillswit.teamkpis.TeamKpiValueWrite
import ch.nokillswit.teams.Team
import ch.nokillswit.users.Feature
import ch.nokillswit.users.UserRole
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.jetbrains.exposed.v1.core.eq
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction
import org.jetbrains.exposed.v1.r2dbc.update
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * `POST /api/v1/team-kpis/values/batch` (v4.25.0) — the data-entry grid's atomic save: upsert by
 * date, all-or-nothing, itemized problems, the evaluation order, events and notifications. The
 * pure shape / item / planner rules live in TeamKpiValueBatchPlanTest.
 */
class TeamKpiValueBatchTest {

    private data class KpiTeam(
        val managerId: UInt,
        val managerEmail: String,
        val teamId: UInt,
        val memberEmail: String,
        val member2Email: String,
    )

    private suspend fun seedTeam(): KpiTeam {
        val managerEmail = uniqueEmail("batch-manager")
        val managerId = TestUsers.seed(managerEmail, "pw", name = "Mona Manager", roles = emptySet())
        val memberEmail = uniqueEmail("batch-member")
        val memberId = TestUsers.seed(memberEmail, "pw", name = "Mel Member", roles = emptySet())
        val member2Email = uniqueEmail("batch-member2")
        val member2Id = TestUsers.seed(member2Email, "pw", name = "Mia Member", roles = emptySet())
        val teamId = TestServices.teams.create(
            Team(name = "batch-${UUID.randomUUID()}", managerId = managerId, memberIds = listOf(memberId, member2Id)),
        )
        return KpiTeam(managerId, managerEmail, teamId, memberEmail, member2Email)
    }

    private suspend fun seedGrandManager(team: KpiTeam): String {
        val grandEmail = uniqueEmail("batch-grand")
        val grandId = TestUsers.seed(grandEmail, "pw", name = "Grand Manager", roles = emptySet())
        TestServices.teams.create(
            Team(name = "batch-g-${UUID.randomUUID()}", managerId = grandId, memberIds = listOf(team.managerId)),
        )
        return grandEmail
    }

    private suspend fun HttpClient.draftKpi(
        teamId: UInt,
        title: String,
        type: TeamKpiType = TeamKpiType.NUMBER,
    ): TeamKpiResponse = post("/api/v1/team-kpis") {
        contentType(ContentType.Application.Json)
        setBody(TeamKpiCreateRequest(teamId = teamId, title = title, type = type, targetValue = 50.0))
    }.also { assertEquals(HttpStatusCode.Created, it.status) }.body()

    private suspend fun HttpClient.activeKpi(
        teamId: UInt,
        title: String = "Batch ${UUID.randomUUID()}",
        type: TeamKpiType = TeamKpiType.NUMBER,
    ): TeamKpiResponse = draftKpi(teamId, title, type).also {
        assertEquals(HttpStatusCode.NoContent, post("/api/v1/team-kpis/${it.id}/activate").status)
    }

    private suspend fun HttpClient.addValue(kpiId: UInt, date: String, value: Double) {
        val response = post("/api/v1/team-kpis/$kpiId/values") {
            contentType(ContentType.Application.Json)
            setBody(TeamKpiValueWrite(date = date, value = value))
        }
        assertEquals(HttpStatusCode.Created, response.status)
    }

    private suspend fun HttpClient.batch(vararg entries: TeamKpiValueBatchEntry): HttpResponse =
        post("/api/v1/team-kpis/values/batch") {
            contentType(ContentType.Application.Json)
            setBody(TeamKpiValueBatchRequest(entries.toList()))
        }

    private fun entry(kpiId: UInt, set: List<TeamKpiValueWrite> = emptyList(), remove: List<String> = emptyList()) =
        TeamKpiValueBatchEntry(kpiId, set, remove)

    private fun w(date: String, value: Double) = TeamKpiValueWrite(date = date, value = value)

    private suspend fun HttpClient.values(kpiId: UInt) =
        get("/api/v1/team-kpis/$kpiId/values").body<TeamKpiValueListResponse>().items

    private suspend fun HttpClient.kpi(kpiId: UInt) = get("/api/v1/team-kpis/$kpiId").body<TeamKpiResponse>()

    private suspend fun HttpClient.events(kpiId: UInt) =
        get("/api/v1/team-kpis/$kpiId/events").body<TeamKpiEventListResponse>().items

    // The KPI's DATA notifications only (the lifecycle ones — its activation — share the title).
    private suspend fun HttpClient.notesFor(title: String) =
        get("/api/v1/notifications?pageSize=100").body<NotificationPageResponse>().items
            .filter { it.params["title"] == title && it.type.name.contains("VALUE") }

    private suspend fun HttpResponse.problem() = body<ProblemDetail>()

    @Test
    fun `records, corrects and removes points of two KPIs in one call and mints one event per change`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val a = manager.activeKpi(team.teamId)
        val b = manager.activeKpi(team.teamId, type = TeamKpiType.PERCENTAGE)
        manager.addValue(a.id, "2026-10-01", 1.0)
        manager.addValue(a.id, "2026-10-08", 2.0)
        manager.addValue(b.id, "2026-10-01", 50.0)
        val eventsBefore = manager.events(a.id).size

        val response = manager.batch(
            entry(a.id, set = listOf(w("2026-10-01", 1.5), w("2026-10-15", 3.0)), remove = listOf("2026-10-08")),
            entry(b.id, set = listOf(w("2026-10-08", 60.0))),
        )

        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(
            listOf(TeamKpiValueBatchResult(a.id, 1, 1, 1), TeamKpiValueBatchResult(b.id, 1, 0, 0)),
            response.body<TeamKpiValueBatchResponse>().items,
        )
        assertEquals(listOf("2026-10-15" to 3.0, "2026-10-01" to 1.5), manager.values(a.id).map { it.date to it.value })
        // Current is the max-dated point, per KPI.
        manager.kpi(a.id).let { assertEquals(3.0, it.currentValue); assertEquals("2026-10-15", it.currentValueDate) }
        manager.kpi(b.id).let { assertEquals(60.0, it.currentValue); assertEquals("2026-10-08", it.currentValueDate) }

        val newEvents = manager.events(a.id).take(manager.events(a.id).size - eventsBefore)
        assertEquals(3, newEvents.size)
        assertEquals(
            mapOf("date" to "2026-10-15", "value" to "3.0"),
            newEvents.single { it.type == TeamKpiEventType.VALUE_RECORDED }.params,
        )
        assertEquals(
            mapOf("fromDate" to "2026-10-01", "fromValue" to "1.0", "toDate" to "2026-10-01", "toValue" to "1.5"),
            newEvents.single { it.type == TeamKpiEventType.VALUE_CORRECTED }.params,
        )
        assertEquals(
            mapOf("date" to "2026-10-08", "value" to "2.0"),
            newEvents.single { it.type == TeamKpiEventType.VALUE_REMOVED }.params,
        )
        assertTrue(newEvents.all { it.userId == team.managerId })
    }

    @Test
    fun `a replay is a no-op - zeros, no event, no notification, lastModified untouched`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId, title = "Replay ${UUID.randomUUID()}")
        manager.addValue(kpi.id, "2026-10-01", 4.0)
        val body = entry(kpi.id, set = listOf(w("2026-10-01", 4.0)), remove = listOf("2026-10-20"))
        val member = authedClient(team.memberEmail, "pw")
        val eventsBefore = manager.events(kpi.id).size
        val notesBefore = member.notesFor(kpi.title).size
        val modified = manager.kpi(kpi.id).lastModified

        val response = manager.batch(body)

        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(listOf(TeamKpiValueBatchResult(kpi.id, 0, 0, 0)), response.body<TeamKpiValueBatchResponse>().items)
        assertEquals(eventsBefore, manager.events(kpi.id).size)
        assertEquals(notesBefore, member.notesFor(kpi.title).size)
        assertEquals(modified, manager.kpi(kpi.id).lastModified)
    }

    @Test
    fun `one invalid item rejects everything - 400 with its pointer, nothing written or notified`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val good = manager.activeKpi(team.teamId)
        val pct = manager.activeKpi(team.teamId, type = TeamKpiType.PERCENTAGE)
        val member = authedClient(team.memberEmail, "pw")
        val notesBefore = member.notesFor(good.title).size

        val response = manager.batch(
            entry(good.id, set = listOf(w("2026-10-01", 7.0))),
            entry(pct.id, set = listOf(w("2026-10-01", 101.0))),
        )

        assertEquals(HttpStatusCode.BadRequest, response.status)
        val problem = response.problem()
        assertEquals("Some data points are invalid", problem.detail)
        assertEquals(1, problem.errors?.size)
        val item = problem.errors!!.single()
        assertEquals("PERCENTAGE_OUT_OF_RANGE", item.code)
        assertEquals("#/kpis/1/set/0", item.pointer)
        assertEquals("A PERCENTAGE value must be between 0 and 100", item.detail)
        assertTrue(manager.values(good.id).isEmpty())
        assertTrue(manager.events(good.id).none { it.type == TeamKpiEventType.VALUE_RECORDED })
        assertEquals(notesBefore, member.notesFor(good.title).size)
    }

    @Test
    fun `every item code is reported at its pointer in one response`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId)

        val response = manager.batch(
            entry(
                kpi.id,
                set = listOf(
                    TeamKpiValueWrite(date = "2026-10-01", value = null),
                    TeamKpiValueWrite(date = null, value = 1.0),
                    w("2026-10-32", 1.0),
                    w("2099-01-01", 1.0),
                    w("2026-10-05", 1.0),
                ),
                remove = listOf("2026-10-05", "garbage"),
            ),
        )

        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertEquals(
            listOf(
                "VALUE_REQUIRED" to "#/kpis/0/set/0",
                "DATE_REQUIRED" to "#/kpis/0/set/1",
                "DATE_INVALID" to "#/kpis/0/set/2",
                "DATE_IN_FUTURE" to "#/kpis/0/set/3",
                "DUPLICATE_DATE" to "#/kpis/0/remove/0",
                "DATE_INVALID" to "#/kpis/0/remove/1",
            ),
            response.problem().errors!!.map { it.code to it.pointer },
        )
    }

    @Test
    fun `a KPI the caller may not write is a 403 naming it - 403 outranks 404, a missing one alone is 404`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val other = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val mine = manager.activeKpi(team.teamId)
        val foreign = authedClient(other.managerEmail, "pw").activeKpi(other.teamId)
        val missing = 999_999_999u

        val point = listOf(w("2026-10-01", 1.0))
        val forbidden = manager.batch(entry(mine.id, set = point), entry(foreign.id, set = point))
        assertEquals(HttpStatusCode.Forbidden, forbidden.status)
        assertEquals(listOf("FORBIDDEN" to "#/kpis/1"), forbidden.problem().errors!!.map { it.code to it.pointer })

        // The readable-but-foreign and the missing one together: 403 wins.
        val both = manager.batch(entry(missing, set = point), entry(foreign.id, set = point))
        assertEquals(HttpStatusCode.Forbidden, both.status)
        assertEquals(listOf("#/kpis/1"), both.problem().errors!!.map { it.pointer })

        val onlyMissing = manager.batch(entry(mine.id, set = point), entry(missing, set = point))
        assertEquals(HttpStatusCode.NotFound, onlyMissing.status)
        assertEquals(listOf("NOT_FOUND" to "#/kpis/1"), onlyMissing.problem().errors!!.map { it.code to it.pointer })
        // Nothing was applied by the refused calls.
        assertTrue(manager.values(mine.id).isEmpty())
    }

    @Test
    fun `a DRAFT and an ARCHIVED KPI are 409 NOT_ACTIVE at their pointers, nothing applied`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val active = manager.activeKpi(team.teamId)
        val draft = manager.draftKpi(team.teamId, "Draft ${UUID.randomUUID()}")
        val archived = manager.activeKpi(team.teamId)
        manager.post("/api/v1/team-kpis/${archived.id}/archive") {
            contentType(ContentType.Application.Json)
            setBody(ch.nokillswit.teamkpis.TeamKpiArchiveRequest(summary = "done"))
        }

        val response = manager.batch(
            entry(active.id, set = listOf(w("2026-10-01", 1.0))),
            entry(draft.id, set = listOf(w("2026-10-01", 1.0))),
            entry(archived.id, remove = listOf("2026-10-01")),
        )

        assertEquals(HttpStatusCode.Conflict, response.status)
        assertEquals(
            listOf("NOT_ACTIVE" to "#/kpis/1", "NOT_ACTIVE" to "#/kpis/2"),
            response.problem().errors!!.map { it.code to it.pointer },
        )
        assertTrue(manager.values(active.id).isEmpty())
    }

    @Test
    fun `the manager, a member and a chain manager may save - an HR-only and an ADMIN-only caller may not`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId)
        val grandEmail = seedGrandManager(team)
        val hrEmail = uniqueEmail("batch-hr")
        TestUsers.seed(hrEmail, "pw", roles = setOf(UserRole.HR))
        val adminEmail = uniqueEmail("batch-admin")
        TestUsers.seed(adminEmail, "pw", roles = setOf(UserRole.ADMIN))

        val dates = listOf("2026-09-01", "2026-09-02", "2026-09-03")
        listOf(team.managerEmail, team.memberEmail, grandEmail).zip(dates).forEach { (email, date) ->
            val response = authedClient(email, "pw").batch(entry(kpi.id, set = listOf(w(date, 1.0))))
            assertEquals(HttpStatusCode.OK, response.status, email)
        }
        assertEquals(dates.reversed(), manager.values(kpi.id).map { it.date })
        for (email in listOf(hrEmail, adminEmail)) {
            val refused = authedClient(email, "pw").batch(entry(kpi.id, set = listOf(w("2026-09-10", 1.0))))
            assertEquals(HttpStatusCode.Forbidden, refused.status, email)
        }
    }

    @Test
    fun `shape limits are plain 400s before any KPI is read`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val oneChange = listOf(w("2026-10-01", 1.0))
        val shapes = listOf(
            emptyArray<TeamKpiValueBatchEntry>(),
            (1..21).map { entry(999_000_000u + it.toUInt(), set = oneChange) }.toTypedArray(),
            arrayOf(entry(999_000_001u, set = oneChange), entry(999_000_001u, set = oneChange)),
            arrayOf(entry(999_000_001u)),
            arrayOf(entry(999_000_001u, set = (0..1000).map { w("2026-10-01", it.toDouble()) })),
        )
        for (shape in shapes) {
            val response = manager.batch(*shape)
            assertEquals(HttpStatusCode.BadRequest, response.status)
            assertNull(response.problem().errors, "a shape error is a plain problem")
        }
    }

    @Test
    fun `the feature flag wins, no token is 401 and a body-less POST is 400`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val flagged = uniqueEmail("batch-flagged")
        val flaggedId = TestUsers.seed(flagged, "pw", roles = emptySet())
        // MFA stays disabled too, or the login would answer a challenge instead of tokens.
        TestServices.users.setDisabledFeatures(flaggedId, setOf(Feature.TEAM_KPIS, Feature.MFA))
        // Even an empty (invalid) body is the feature 403 — it runs before the body is read.
        assertEquals(HttpStatusCode.Forbidden, authedClient(flagged, "pw").batch().status)

        assertEquals(HttpStatusCode.Unauthorized, jsonClient().batch(entry(1u, set = listOf(w("2026-10-01", 1.0)))).status)
        assertEquals(
            HttpStatusCode.BadRequest,
            authedClient(team.managerEmail, "pw").post("/api/v1/team-kpis/values/batch").status,
        )
    }

    @Test
    fun `two or more changes notify each member once with the summary - one change keeps the per-value type`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val many = manager.activeKpi(team.teamId, title = "Many ${UUID.randomUUID()}", type = TeamKpiType.PERCENTAGE)
        val single = manager.activeKpi(team.teamId, title = "Single ${UUID.randomUUID()}")
        manager.addValue(many.id, "2026-10-01", 10.0)

        manager.batch(
            entry(many.id, set = listOf(w("2026-10-01", 11.0), w("2026-10-02", 12.0)), remove = listOf("2026-09-01")),
            entry(single.id, set = listOf(w("2026-10-03", 5.0))),
        ).also { assertEquals(HttpStatusCode.OK, it.status) }

        for (email in listOf(team.memberEmail, team.member2Email)) {
            val member = authedClient(email, "pw")
            val summary = member.notesFor(many.title).single { it.type == NotificationType.TEAM_KPI_VALUES_UPDATED_TO_MEMBER }
            assertEquals(
                mapOf(
                    "manager" to "Mona Manager", "title" to many.title, "team" to many.teamName, "kpiType" to "PERCENTAGE",
                    "count" to "2", "recorded" to "1", "corrected" to "1", "removed" to "0",
                ),
                summary.params,
            )
            assertEquals("/team-kpis/${many.id}/view", summary.link)
            val one = member.notesFor(single.title).single()
            assertEquals(NotificationType.TEAM_KPI_VALUE_RECORDED_TO_MEMBER, one.type)
            assertEquals(mapOf("date" to "2026-10-03", "value" to "5.0"), one.params.filterKeys { it == "date" || it == "value" })
        }
        // The acting manager hears nothing.
        assertTrue(manager.notesFor(many.title).isEmpty())
    }

    @Test
    fun `a member saving notifies the manager and the other member - never themselves`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId, title = "Member batch ${UUID.randomUUID()}")
        val member = authedClient(team.memberEmail, "pw")

        member.batch(entry(kpi.id, set = listOf(w("2026-10-01", 1.0), w("2026-10-02", 2.0)))).also {
            assertEquals(HttpStatusCode.OK, it.status)
        }

        assertEquals(1, manager.notesFor(kpi.title).size)
        assertEquals(1, authedClient(team.member2Email, "pw").notesFor(kpi.title).size)
        assertTrue(member.notesFor(kpi.title).isEmpty())
        assertEquals("Mel Member", manager.notesFor(kpi.title).single().params["manager"])
    }

    @Test
    fun `a corrected point and a removed point alone keep the per-value notification types`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId, title = "Singles ${UUID.randomUUID()}")
        manager.addValue(kpi.id, "2026-10-01", 1.0)
        manager.addValue(kpi.id, "2026-10-02", 2.0)
        val member = authedClient(team.memberEmail, "pw")

        manager.batch(entry(kpi.id, set = listOf(w("2026-10-01", 9.0)))).also { assertEquals(HttpStatusCode.OK, it.status) }
        manager.batch(entry(kpi.id, remove = listOf("2026-10-02"))).also { assertEquals(HttpStatusCode.OK, it.status) }

        val notes = member.notesFor(kpi.title)
        val corrected = notes.single { it.type == NotificationType.TEAM_KPI_VALUE_CORRECTED_TO_MEMBER }
        assertEquals(
            mapOf("fromDate" to "2026-10-01", "fromValue" to "1.0", "toDate" to "2026-10-01", "toValue" to "9.0"),
            corrected.params.filterKeys { it.startsWith("from") || it.startsWith("to") },
        )
        val removed = notes.last { it.type == NotificationType.TEAM_KPI_VALUE_REMOVED_TO_MEMBER }
        assertEquals("2026-10-02", removed.params["date"])
        assertEquals("2.0", removed.params["value"])
    }

    @Test
    fun `a refused batch emits one authz denied audit event naming the denied KPI ids and nothing else`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val other = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val mine = manager.activeKpi(team.teamId)
        val foreign = authedClient(other.managerEmail, "pw").activeKpi(other.teamId)
        val foreign2 = authedClient(other.managerEmail, "pw").activeKpi(other.teamId)
        val audit = LogCapture("ch.nokillswit.audit")
        try {
            val point = listOf(w("2026-10-01", 1.0))
            val response = manager.batch(
                entry(foreign.id, set = point),
                entry(mine.id, set = point),
                entry(foreign2.id, set = point),
            )
            assertEquals(HttpStatusCode.Forbidden, response.status)

            val denied = audit.requireEvent("authz.denied for the batch") {
                it.message == "authz.denied" && it.hasKeyValue("path", "/api/v1/team-kpis/values/batch")
            }
            assertTrue(denied.hasKeyValue("method", "POST"))
            assertTrue(denied.hasKeyValue("userId", team.managerId.toString()))
            assertTrue(denied.hasKeyValue("resourceIds", "${foreign.id},${foreign2.id}"))
            assertEquals(1, audit.events.count { it.message == "authz.denied" })
            // Ids only: the writable KPI is not named.
            assertFalse(denied.keyValuePairs.any { it.key == "resourceIds" && it.value.toString().contains(mine.id.toString()) })
        } finally {
            audit.detach()
        }
        assertTrue(manager.values(mine.id).isEmpty())
    }

    @Test
    fun `a member of team A sending KPIs of teams A and B is a 403 listing only B and writes nothing`() = testApplication {
        usePostgresTestcontainer()
        val teamA = seedTeam()
        val teamB = seedTeam()
        val kpiA = authedClient(teamA.managerEmail, "pw").activeKpi(teamA.teamId)
        val kpiB = authedClient(teamB.managerEmail, "pw").activeKpi(teamB.teamId)
        val member = authedClient(teamA.memberEmail, "pw")
        val point = listOf(w("2026-10-01", 1.0))

        val onlyA = member.batch(entry(kpiA.id, set = point))
        assertEquals(HttpStatusCode.OK, onlyA.status)
        val both = member.batch(entry(kpiA.id, set = listOf(w("2026-10-02", 2.0))), entry(kpiB.id, set = point))
        assertEquals(HttpStatusCode.Forbidden, both.status)
        assertEquals(listOf("FORBIDDEN" to "#/kpis/1"), both.problem().errors!!.map { it.code to it.pointer })
        assertEquals(listOf("2026-10-01"), member.values(kpiA.id).map { it.date })
        assertTrue(authedClient(teamB.managerEmail, "pw").values(kpiB.id).isEmpty())
    }

    @Test
    fun `a soft-deleted KPI is NOT_FOUND at its pointer - alone a 404, and the service reports it too`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val live = manager.activeKpi(team.teamId)
        val gone = manager.draftKpi(team.teamId, "Gone ${UUID.randomUUID()}")
        assertEquals(HttpStatusCode.NoContent, manager.delete("/api/v1/team-kpis/${gone.id}").status)
        val point = listOf(w("2026-10-01", 1.0))

        val response = manager.batch(entry(live.id, set = point), entry(gone.id, set = point))

        assertEquals(HttpStatusCode.NotFound, response.status)
        assertEquals(listOf("NOT_FOUND" to "#/kpis/1"), response.problem().errors!!.map { it.code to it.pointer })
        assertTrue(manager.values(live.id).isEmpty())
        // The service's own phase 1 (a KPI that vanishes after the route's read) says the same.
        val thrown = assertFailsWith<ch.nokillswit.authz.ItemizedProblemException> {
            TestServices.teamKpis.applyValueBatch(listOf(entry(gone.id, set = point)))
        }
        assertEquals(HttpStatusCode.NotFound, thrown.status)
        assertEquals(listOf("NOT_FOUND" to "#/kpis/0"), thrown.errors.map { it.code to it.pointer })
    }

    @Test
    fun `a 409 outranks a 400 - a DRAFT KPI next to an invalid item on an ACTIVE one`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val active = manager.activeKpi(team.teamId, type = TeamKpiType.PERCENTAGE)
        val draft = manager.draftKpi(team.teamId, "Draft ${UUID.randomUUID()}")

        val response = manager.batch(
            entry(active.id, set = listOf(w("2026-10-01", 101.0))),
            entry(draft.id, set = listOf(w("2026-10-01", 1.0))),
        )

        assertEquals(HttpStatusCode.Conflict, response.status)
        assertEquals(listOf("NOT_ACTIVE" to "#/kpis/1"), response.problem().errors!!.map { it.code to it.pointer })
        assertTrue(manager.values(active.id).isEmpty())
    }

    @Test
    fun `a batch spanning two teams notifies each team's people only about their own KPI`() = testApplication {
        usePostgresTestcontainer()
        val teamA = seedTeam()
        val manager = authedClient(teamA.managerEmail, "pw")
        val memberBEmail = uniqueEmail("batch-memberb")
        val memberBId = TestUsers.seed(memberBEmail, "pw", name = "Bo Member", roles = emptySet())
        val teamBId = TestServices.teams.create(
            Team(name = "batch-b-${UUID.randomUUID()}", managerId = teamA.managerId, memberIds = listOf(memberBId)),
        )
        val kpiA = manager.activeKpi(teamA.teamId, title = "Team A KPI ${UUID.randomUUID()}")
        val kpiB = manager.activeKpi(teamBId, title = "Team B KPI ${UUID.randomUUID()}")

        val response = manager.batch(
            entry(kpiA.id, set = listOf(w("2026-10-01", 1.0), w("2026-10-02", 2.0))),
            entry(kpiB.id, set = listOf(w("2026-10-01", 7.0))),
        )

        assertEquals(HttpStatusCode.OK, response.status)
        val memberA = authedClient(teamA.memberEmail, "pw")
        val memberB = authedClient(memberBEmail, "pw")
        assertEquals(listOf(NotificationType.TEAM_KPI_VALUES_UPDATED_TO_MEMBER), memberA.notesFor(kpiA.title).map { it.type })
        assertTrue(memberA.notesFor(kpiB.title).isEmpty())
        assertEquals(listOf(NotificationType.TEAM_KPI_VALUE_RECORDED_TO_MEMBER), memberB.notesFor(kpiB.title).map { it.type })
        assertTrue(memberB.notesFor(kpiA.title).isEmpty())
        // The acting manager (manager of both) hears about neither.
        assertTrue(manager.notesFor(kpiA.title).isEmpty())
        assertTrue(manager.notesFor(kpiB.title).isEmpty())
    }

    @Test
    fun `the limits are inclusive - 20 KPIs and 1000 changes save, 21 KPIs or 1001 changes are 400`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpis = (1..21).map { manager.activeKpi(team.teamId) }
        val start = java.time.LocalDate.of(2025, 1, 1)
        fun changes(count: Int) = (0 until count).map { w(start.plusDays(it.toLong()).toString(), it.toDouble()) }

        val tooMany = manager.batch(*kpis.map { entry(it.id, set = changes(1)) }.toTypedArray())
        assertEquals(HttpStatusCode.BadRequest, tooMany.status)
        assertNull(tooMany.problem().errors)
        val firstTwenty = kpis.take(20)
        val oneOver = manager.batch(
            *firstTwenty.mapIndexed { i, kpi -> entry(kpi.id, set = changes(if (i == 0) 51 else 50)) }.toTypedArray(),
        )
        assertEquals(HttpStatusCode.BadRequest, oneOver.status)
        assertNull(oneOver.problem().errors)
        assertTrue(firstTwenty.all { manager.values(it.id).isEmpty() })

        val exact = manager.batch(*firstTwenty.map { entry(it.id, set = changes(50)) }.toTypedArray())
        assertEquals(HttpStatusCode.OK, exact.status)
        assertEquals(List(20) { 50 }, exact.body<TeamKpiValueBatchResponse>().items.map { it.recorded })
        assertEquals(50, manager.values(firstTwenty.first().id).size)
    }

    // The KPI row is the per-KPI write lock: a transaction holding it makes a batch wait for the
    // commit and then act on the committed state.
    private suspend fun <T> whileHoldingKpiRow(kpiId: UInt, hold: suspend () -> Unit, during: suspend () -> T): T =
        coroutineScope {
            val locked = CompletableDeferred<Unit>()
            val release = CompletableDeferred<Unit>()
            val holder = async(Dispatchers.IO) {
                suspendTransaction(TestServices.database) {
                    TeamKpis.update({ TeamKpis.id eq kpiId }) { it[lastModified] = System.currentTimeMillis() }
                    hold()
                    locked.complete(Unit)
                    release.await()
                }
            }
            try {
                locked.await()
                val waiting = async(Dispatchers.IO) { during() }
                withContext(Dispatchers.IO) { delay(500) }
                assertFalse(waiting.isCompleted, "the batch must wait for the transaction holding the KPI row")
                release.complete(Unit)
                holder.await()
                waiting.await()
            } finally {
                release.complete(Unit)
            }
        }

    @Test
    fun `a concurrent archive cannot slip past the ACTIVE check - the batch waits for it and answers 409`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId)

        val response = whileHoldingKpiRow(
            kpi.id,
            hold = { TeamKpis.update({ TeamKpis.id eq kpi.id }) { it[status] = TeamKpiStatus.ARCHIVED } },
        ) { manager.batch(entry(kpi.id, set = listOf(w("2026-10-01", 1.0)))) }

        assertEquals(HttpStatusCode.Conflict, response.status)
        assertEquals(listOf("NOT_ACTIVE" to "#/kpis/0"), response.problem().errors!!.map { it.code to it.pointer })
        assertTrue(manager.values(kpi.id).isEmpty())
    }

    @Test
    fun `a point re-dated concurrently is never overwritten - the batch plans against the committed state`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId)
        manager.addValue(kpi.id, "2026-10-01", 1.0)
        val rowId = manager.values(kpi.id).single().id

        val response = whileHoldingKpiRow(
            kpi.id,
            hold = {
                TeamKpiValues.update({ TeamKpiValues.id eq rowId }) { it[valueDate] = "2026-10-02" }
            },
        ) { manager.batch(entry(kpi.id, set = listOf(w("2026-10-01", 5.0)))) }

        assertEquals(HttpStatusCode.OK, response.status)
        // The re-dated point kept its value; the batch's 10-01 value is a NEW point, not a correction.
        assertEquals(
            listOf("2026-10-02" to 1.0, "2026-10-01" to 5.0),
            manager.values(kpi.id).map { it.date to it.value },
        )
        assertEquals(TeamKpiValueBatchResult(kpi.id, 1, 0, 0), response.body<TeamKpiValueBatchResponse>().items.single())
    }

    @Test
    fun `a correction or removal whose stored date no longer matches the plan is a conflict that writes nothing`() = testApplication {
        usePostgresTestcontainer()
        val team = seedTeam()
        val manager = authedClient(team.managerEmail, "pw")
        val kpi = manager.activeKpi(team.teamId)
        manager.addValue(kpi.id, "2026-10-01", 1.0)
        val stored = manager.values(kpi.id).single()
        // The plan believes the point sits on 2026-10-09 (it was re-dated since it was read).
        val stale = TeamKpiValueResponse(stored.id, "2026-10-09", stored.value)
        val corrected = TeamKpiValueBatchPlan(kpi.id, emptyList(), listOf(TeamKpiValueRewrite(stale, 5.0)), emptyList())
        val removed = TeamKpiValueBatchPlan(kpi.id, emptyList(), emptyList(), listOf(stale))

        for (plan in listOf(corrected, removed)) {
            assertFailsWith<ConflictException> {
                suspendTransaction(TestServices.database) { TestServices.teamKpis.writeBatchPlan(kpi.id, plan) }
            }
        }
        // A removal of a row that is already gone is short of its plan too.
        assertFailsWith<ConflictException> {
            suspendTransaction(TestServices.database) {
                TestServices.teamKpis.writeBatchPlan(
                    kpi.id,
                    TeamKpiValueBatchPlan(
                        kpi.id,
                        emptyList(),
                        emptyList(),
                        listOf(stored, TeamKpiValueResponse(999_999_999u, "2026-10-02", 1.0)),
                    ),
                )
            }
        }
        assertEquals(listOf("2026-10-01" to 1.0), manager.values(kpi.id).map { it.date to it.value })
        // The matching plan still writes.
        suspendTransaction(TestServices.database) {
            TestServices.teamKpis.writeBatchPlan(
                kpi.id,
                TeamKpiValueBatchPlan(kpi.id, emptyList(), listOf(TeamKpiValueRewrite(stored, 5.0)), emptyList()),
            )
        }
        assertEquals(listOf("2026-10-01" to 5.0), manager.values(kpi.id).map { it.date to it.value })
    }
}
