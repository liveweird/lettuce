package ch.nokillswit

import ch.nokillswit.feedbacks.FeedbackCreateRequest
import ch.nokillswit.feedbacks.FeedbackEvent
import ch.nokillswit.feedbacks.FeedbackEventType
import ch.nokillswit.feedbacks.FeedbackResponse
import ch.nokillswit.feedbacks.FeedbackStatus
import ch.nokillswit.feedbacks.FeedbackVisibility
import ch.nokillswit.teamkpis.TeamKpiCreateRequest
import ch.nokillswit.teamkpis.TeamKpiEvent
import ch.nokillswit.teamkpis.TeamKpiEventType
import ch.nokillswit.teamkpis.TeamKpiResponse
import ch.nokillswit.teamkpis.TeamKpiType
import ch.nokillswit.teams.Team
import io.ktor.client.call.body
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.server.testing.testApplication
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The shared [ch.nokillswit.infra.db.EventLog] mechanics' system-actor support (v3.11.0/V80):
 * a null acting user is a genuine, listable row — `listFor` must LEFT JOIN (never drop it) and
 * resolve its `userName` to null. Exercised via the feedback area's `FeedbackEventService`
 * (`TestFeedbackEvents`), the same shared plumbing every `*_events` table rides.
 */
class EventLogTest {

    @Test
    fun `listFor returns both a user-attributed and a null-actor event, newest first, with a null userName`() = testApplication {
        usePostgresTestcontainer()
        val providerEmail = uniqueEmail("provider")
        val providerId = TestUsers.seed(email = providerEmail, password = "pw", roles = emptySet())
        val subjectId = TestUsers.seed(email = uniqueEmail("subject"), password = "pw", roles = emptySet())
        val provider = authedClient(providerEmail, "pw")

        val created = provider.post("/api/v1/feedbacks") {
            contentType(ContentType.Application.Json)
            setBody(
                FeedbackCreateRequest(
                    subjectId = subjectId, providerId = providerId,
                    visibility = FeedbackVisibility.PROVIDER_SUBJECT,
                    status = FeedbackStatus.DRAFT, content = "draft",
                ),
            )
        }.body<FeedbackResponse>()
        // The route's own CREATED event is a user-attributed row already; add a second,
        // system-originated one directly (mirrors the REQUEST_EXPIRED sweep's persistOutcome).
        TestFeedbackEvents.service.create(
            FeedbackEvent(feedbackId = created.id, userId = null, type = FeedbackEventType.REQUEST_EXPIRED),
        )

        val events = TestFeedbackEvents.service.listForFeedback(created.id)
        assertEquals(2, events.size)
        // Newest first: the system-originated row was minted second.
        val (systemRow, userRow) = events
        assertEquals(FeedbackEventType.REQUEST_EXPIRED, systemRow.type)
        assertNull(systemRow.userId)
        assertNull(systemRow.userName)
        assertEquals(FeedbackEventType.CREATED, userRow.type)
        assertEquals(providerId, userRow.userId)
        assertEquals("Test", userRow.userName)
    }

    private suspend fun io.ktor.client.HttpClient.createKpiFor(teamId: UInt): UInt =
        post("/api/v1/team-kpis") {
            contentType(ContentType.Application.Json)
            setBody(
                TeamKpiCreateRequest(
                    teamId = teamId, title = "EventLog batch", description = "", type = TeamKpiType.NUMBER,
                    targetValue = 10.0,
                ),
            )
        }.body<TeamKpiResponse>().id

    @Test
    fun `createAll writes every row with one shared timestamp and lists them in reverse mint order`() = testApplication {
        usePostgresTestcontainer()
        val managerEmail = uniqueEmail("elog-manager")
        val managerId = TestUsers.seed(managerEmail, "pw", roles = emptySet())
        val team = Team(name = "elog-${java.util.UUID.randomUUID()}", managerId = managerId, memberIds = emptyList())
        val teamId = TestServices.teams.create(team)
        val kpiId = authedClient(managerEmail, "pw").createKpiFor(teamId)
        val before = TestTeamKpiEvents.service.listForKpi(kpiId).size

        TestTeamKpiEvents.service.createAll(
            listOf("2026-01-01", "2026-01-02", "2026-01-03").map {
                TeamKpiEvent(kpiId, managerId, TeamKpiEventType.VALUE_RECORDED, mapOf("date" to it, "value" to "1.0"))
            },
        )

        val added = TestTeamKpiEvents.service.listForKpi(kpiId).take(3)
        assertEquals(before + 3, TestTeamKpiEvents.service.listForKpi(kpiId).size)
        assertEquals(1, added.map { it.timestamp }.distinct().size, "one timestamp for the whole batch")
        // Newest first = the reverse of the list order the events were minted in.
        assertEquals(listOf("2026-01-03", "2026-01-02", "2026-01-01"), added.map { it.params["date"] })
        assertTrue(added.all { it.userId == managerId && it.userName != null })
    }

    @Test
    fun `createAll with an empty list writes nothing`() = testApplication {
        usePostgresTestcontainer()
        val managerEmail = uniqueEmail("elog-manager")
        val managerId = TestUsers.seed(managerEmail, "pw", roles = emptySet())
        val team = Team(name = "elog-${java.util.UUID.randomUUID()}", managerId = managerId, memberIds = emptyList())
        val teamId = TestServices.teams.create(team)
        val kpiId = authedClient(managerEmail, "pw").createKpiFor(teamId)
        val before = TestTeamKpiEvents.service.listForKpi(kpiId).size

        TestTeamKpiEvents.service.createAll(emptyList())

        assertEquals(before, TestTeamKpiEvents.service.listForKpi(kpiId).size)
    }
}
