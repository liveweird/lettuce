package ch.nokillswit

import ch.nokillswit.authz.ItemizedProblemException
import ch.nokillswit.authz.NotFoundException
import ch.nokillswit.authz.ProblemItem
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * The itemized problem body (plugins/ErrorHandling.kt): an [ItemizedProblemException] answers the
 * shared `application/problem+json` document plus the optional `errors` member; a 403 is audited
 * like any denial; every ordinary problem stays byte-identical (no `errors` key). The routes are
 * test-only and not in the OpenAPI spec, so the default client (no conformance plugin) calls them.
 */
class ItemizedProblemTest {
    private val problemItems = listOf(
        ProblemItem("PERCENTAGE_OUT_OF_RANGE", "A PERCENTAGE value must be between 0 and 100", "#/kpis/1/set/0"),
        ProblemItem("DATE_INVALID", "Data point date must be a valid date", "#/kpis/1/set/2"),
    )

    private fun io.ktor.server.testing.ApplicationTestBuilder.mountRoutes() {
        application {
            routing {
                get("/zz-itemized-400") {
                    throw ItemizedProblemException(HttpStatusCode.BadRequest, "Some data points are invalid", problemItems)
                }
                get("/zz-itemized-403") { throw ItemizedProblemException(HttpStatusCode.Forbidden, "Not yours", problemItems.take(1)) }
                get("/zz-plain-404") { throw NotFoundException("Nothing here") }
            }
        }
    }

    @Test
    fun `an itemized problem is problem+json with the errors member`() = testApplication {
        configureApp()
        mountRoutes()
        startApplication()

        val response = client.get("/zz-itemized-400")

        assertEquals(HttpStatusCode.BadRequest, response.status)
        assertEquals(ContentType("application", "problem+json"), response.contentType()?.withoutParameters())
        val body = Json.parseToJsonElement(response.bodyAsText()).jsonObject
        assertEquals("Bad Request", body.getValue("title").jsonPrimitive.content)
        assertEquals("400", body.getValue("status").jsonPrimitive.content)
        assertEquals("Some data points are invalid", body.getValue("detail").jsonPrimitive.content)
        val errors: JsonArray = body.getValue("errors").jsonArray
        assertEquals(2, errors.size)
        val first: JsonObject = errors[0].jsonObject
        assertEquals("PERCENTAGE_OUT_OF_RANGE", first.getValue("code").jsonPrimitive.content)
        assertEquals("#/kpis/1/set/0", first.getValue("pointer").jsonPrimitive.content)
        assertEquals("#/kpis/1/set/2", errors[1].jsonObject.getValue("pointer").jsonPrimitive.content)
    }

    @Test
    fun `an itemized 403 writes the authz denied audit event`() = testApplication {
        configureApp()
        mountRoutes()
        startApplication()
        val appender = LogCapture("ch.nokillswit.audit")
        try {
            val response = client.get("/zz-itemized-403")

            assertEquals(HttpStatusCode.Forbidden, response.status)
            assertNotNull(Json.parseToJsonElement(response.bodyAsText()).jsonObject["errors"])
            val denied = appender.events.single { it.message == "authz.denied" }
            assertEquals("/zz-itemized-403", denied.keyValuePairs.first { it.key == "path" }.value)
            assertEquals("Not yours", denied.keyValuePairs.first { it.key == "detail" }.value)
        } finally {
            appender.detach()
        }
    }

    @Test
    fun `an itemized 400 is not an audited denial`() = testApplication {
        configureApp()
        mountRoutes()
        startApplication()
        val appender = LogCapture("ch.nokillswit.audit")
        try {
            client.get("/zz-itemized-400")
            assertTrue(appender.events.none { it.message == "authz.denied" })
        } finally {
            appender.detach()
        }
    }

    @Test
    fun `an ordinary problem body has no errors key at all`() = testApplication {
        configureApp()
        mountRoutes()
        startApplication()

        val response = client.get("/zz-plain-404")

        assertEquals(HttpStatusCode.NotFound, response.status)
        val raw = response.bodyAsText()
        assertFalse("errors" in raw, raw)
        assertFalse("errors" in Json.parseToJsonElement(raw).jsonObject.keys)
    }
}
