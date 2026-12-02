package ch.nokillswit

import ch.nokillswit.auth.PasswordResetRequest
import ch.nokillswit.plugins.ProblemDetail
import ch.nokillswit.users.Feature
import ch.nokillswit.users.OPT_IN_FEATURES
import ch.nokillswit.users.PasswordUpdateRequest
import ch.nokillswit.users.UserFeaturesUpdateRequest
import ch.nokillswit.users.UserResponse
import ch.nokillswit.users.UserRole
import ch.nokillswit.users.UserUpdateRequest
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * An account created by SSO has no local password (`password_hash` NULL). Every password-shaped surface has to treat that as
 * "no credential", never as a crash and never as an oracle. Real routes over the SSO login harness ([SsoTestSupport.kt]).
 */
class SsoPasswordlessTest {

    private suspend fun ApplicationTestBuilder.adminClient(): HttpClient {
        val email = uniqueEmail("sso-pl-admin")
        TestUsers.seed(email, TEST_PASSWORD, roles = setOf(UserRole.ADMIN))
        return authedClient(email, TEST_PASSWORD)
    }

    private fun ApplicationTestBuilder.bearer(token: String): HttpClient = createClient {
        lettuceTestClientDefaults()
        install(io.ktor.client.plugins.DefaultRequest) { header(HttpHeaders.Authorization, "Bearer $token") }
    }

    @Test
    fun `a password reset for a passwordless account is a 202 that audits sso_only and sends no mail, no notification, no hash`() =
        testApplication {
            val stub = StubIdp()
            ssoApp(stub)
            val email = uniqueEmail("sso-pl-reset")
            val session = browser().signInAndExchange(stub, mapOf("email" to email))
            val mail = LogCapture("ch.nokillswit.mail")
            try {
                withAuditCapture { audit ->
                    val response = jsonClient().post("/api/v1/password-reset") {
                        contentType(ContentType.Application.Json)
                        setBody(PasswordResetRequest(email))
                    }
                    assertEquals(HttpStatusCode.Accepted, response.status, "the same uniform answer as any other address")
                    val event = assertNotNull(
                        audit.awaitEvent { it.message == "password_reset.sso_only" && it.hasKeyValue("email", email) },
                    )
                    assertTrue(event.hasKeyValue("userId", session.userId.toString()))
                    assertTrue(audit.events.none { it.message == "password_reset.completed" })
                }
                assertTrue(mail.events.none { "To: $email" in it.formattedMessage }, "no email for an SSO-only account")
                assertNull(assertNotNull(TestServices.users.read(session.userId)).passwordHash, "still passwordless")
                // The live session is untouched: a reset that did nothing must not end it.
                assertEquals(HttpStatusCode.OK, bearerStatus(session.token, "/api/v1/users/${session.userId}"))
            } finally {
                mail.detach()
            }
        }

    @Test
    fun `a self password change is 403 without a hash to verify, audited, and changes nothing`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val session = browser().signInAndExchange(stub)
        val me = bearer(session.token)
        withAuditCapture { audit ->
            for (current in listOf(null, "", TEST_PASSWORD)) {
                val response = me.put("/api/v1/users/${session.userId}/password") {
                    contentType(ContentType.Application.Json)
                    setBody(PasswordUpdateRequest("a-brand-new-password-1", current))
                }
                assertEquals(HttpStatusCode.Forbidden, response.status, "current=$current")
                assertEquals("Current password is missing or incorrect", response.body<ProblemDetail>().detail)
            }
            val denied = audit.events.count {
                it.message == "password.change_denied" && it.hasKeyValue("reason", "wrong_current_password")
            }
            assertEquals(3, denied)
        }
        assertNull(assertNotNull(TestServices.users.read(session.userId)).passwordHash)
        assertEquals(HttpStatusCode.OK, bearerStatus(session.token, "/api/v1/users/${session.userId}"))
    }

    @Test
    fun `a password login for a passwordless account fails exactly like an unknown address and is no oracle`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val email = uniqueEmail("sso-pl-login")
        browser().signInAndExchange(stub, mapOf("email" to email))
        val client = jsonClient()
        val passwordless = client.login(email, TEST_PASSWORD)
        val unknown = client.login(uniqueEmail("sso-pl-nobody"), TEST_PASSWORD)
        assertEquals(HttpStatusCode.Unauthorized, passwordless.status)
        assertEquals(unknown.status, passwordless.status)
        assertEquals(unknown.body<ProblemDetail>().detail, passwordless.body<ProblemDetail>().detail)
        // Whatever is submitted - even an empty-looking or hash-shaped string - cannot match a NULL hash.
        for (guess in listOf("", "null", "NULL", "\$2a\$04\$" + "a".repeat(53))) {
            assertEquals(HttpStatusCode.Unauthorized, client.login(email, guess).status, "guess=$guess")
        }
    }

    @Test
    fun `roles and email MFA cannot be granted to a passwordless account over the API - 409 - until an admin sets a password`() =
        testApplication {
            val stub = StubIdp()
            ssoApp(stub)
            val email = uniqueEmail("sso-pl-409")
            val session = browser().signInAndExchange(stub, mapOf("email" to email))
            val id = session.userId
            val admin = adminClient()

            val grant = admin.put("/api/v1/users/$id") {
                contentType(ContentType.Application.Json)
                setBody(UserUpdateRequest("Sso Person", email, listOf(UserRole.HR)))
            }
            assertEquals(HttpStatusCode.Conflict, grant.status)
            assertEquals("An administrator must set a password for this account first", grant.body<ProblemDetail>().detail)

            val mfa = admin.put("/api/v1/users/$id/features") {
                contentType(ContentType.Application.Json)
                setBody(UserFeaturesUpdateRequest((OPT_IN_FEATURES - Feature.MFA).toList()))
            }
            assertEquals(HttpStatusCode.Conflict, mfa.status)

            // Nothing changed, the session lives, and an unchanged resubmit (no role, MFA still off) is fine.
            val stored = assertNotNull(TestServices.users.read(id))
            assertTrue(stored.roles.isEmpty())
            assertTrue(Feature.MFA in stored.disabledFeatures)
            assertEquals(HttpStatusCode.OK, bearerStatus(session.token, "/api/v1/users/$id"))

            // The administrator's way out: set a password first. That is a credential change, so the SSO session ends ...
            val set = admin.put("/api/v1/users/$id/password") {
                contentType(ContentType.Application.Json)
                setBody(PasswordUpdateRequest("an-admin-set-password-1"))
            }
            assertEquals(HttpStatusCode.NoContent, set.status)
            assertEquals(HttpStatusCode.Unauthorized, bearerStatus(session.token, "/api/v1/users/$id"))
            // ... the account now logs in with it ...
            assertEquals(HttpStatusCode.OK, jsonClient().login(email, "an-admin-set-password-1").status)
            val profile = admin.get("/api/v1/users/$id").body<UserResponse>()
            assertEquals(true, profile.hasPassword)
            assertEquals(true, profile.sso)
            // ... and the same role grant is now allowed (the account is no longer SSO-eligible, which is the point).
            val allowed = admin.put("/api/v1/users/$id") {
                contentType(ContentType.Application.Json)
                setBody(UserUpdateRequest("Sso Person", email, listOf(UserRole.HR)))
            }
            assertEquals(HttpStatusCode.NoContent, allowed.status)
        }
}
