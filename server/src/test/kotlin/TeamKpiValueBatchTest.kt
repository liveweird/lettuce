package ch.nokillswit

import ch.nokillswit.notifications.NotificationPageResponse
import ch.nokillswit.notifications.NotificationType
import ch.nokillswit.plugins.ProblemDetail
import ch.nokillswit.teamkpis.TeamKpiCreateRequest
import ch.nokillswit.teamkpis.TeamKpiEventListResponse
import ch.nokillswit.teamkpis.TeamKpiEventType
import ch.nokillswit.teamkpis.TeamKpiResponse
import ch.nokillswit.teamkpis.TeamKpiType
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
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.testApplication
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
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
}
