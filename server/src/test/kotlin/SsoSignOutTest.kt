package ch.nokillswit

import ch.nokillswit.auth.LoginResponse
import ch.nokillswit.auth.LogoutResponse
import com.auth0.jwt.JWT
import io.ktor.client.call.body
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.log
import io.ktor.server.testing.testApplication
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.milliseconds
import kotlinx.coroutines.CompletableDeferred

/**
 * Provider sign-out (OIDC RP-initiated logout): `POST /api/v1/logout` for an SSO session answers the provider's end-session
 * location, every other logout stays `204`, and the session is revoked first in every case. Uses the SSO login harness
 * ([SsoTestSupport.kt]) against the in-process [StubIdp].
 */
class SsoSignOutTest {

    private fun logoutEventOf(audit: LogCapture, userId: UInt) =
        assertNotNull(audit.events.singleOrNull { it.message == "logout" && it.hasKeyValue("userId", userId.toString()) })

    private fun ch.qos.logback.classic.spi.ILoggingEvent.ssoValue() = keyValuePairs.orEmpty().firstOrNull { it.key == "sso" }?.value

    private fun assertNoLeak(audit: LogCapture, vararg secrets: String) {
        audit.events.forEach { event ->
            val text = event.formattedMessage + event.keyValuePairs.orEmpty().joinToString { "${it.key}=${it.value}" }
            secrets.forEach { assertFalse(it in text, "audit leaked ${it.take(12)}") }
            assertFalse("id_token_hint" in text)
        }
    }

    @Test
    fun `an SSO logout revokes the session and answers the provider's end-session location with the retained ID token`() = testApplication {
        val stub = StubIdp()
        stub.advertiseEndSession()
        ssoApp(stub)
        val browser = browser()
        val client = jsonClient()
        val session = browser.signInAndExchange(stub, mapOf("email" to uniqueEmail("sso-signout")))
        val sessionId = sessionIdOf(session.token)
        val retained = assertNotNull(storedSessionToken(sessionId), "the sign-in stored the provider's ID token with the session")
        assertEquals(3, retained.split('.').size)
        assertEquals(stub.issuer, JWT.decode(retained).issuer)

        // A refresh keeps the row, so it keeps the token.
        val renewed = client.refresh(session.refreshToken).body<LoginResponse>()
        assertEquals(sessionId, sessionIdOf(renewed.token))
        assertEquals(retained, storedSessionToken(sessionId))

        withAuditCapture { audit ->
            val response = client.logout(renewed, withRefresh = true)
            assertEquals(HttpStatusCode.OK, response.status)
            assertEquals("no-store", response.headers[HttpHeaders.CacheControl])
            val url = response.body<LogoutResponse>().endSessionUrl
            assertTrue(url.startsWith("${stub.issuer}/v1/logout?"))
            val query = StubIdp.queryOf(url)
            assertEquals(retained, query["id_token_hint"])
            assertEquals("http://localhost:8080/login", query["post_logout_redirect_uri"])
            assertEquals(setOf("id_token_hint", "post_logout_redirect_uri"), query.keys, "no state, nothing else")

            // Revoked: the row (and the token with it) is gone, every token of the family is dead.
            assertEquals(0, sessionRows(session.userId))
            assertEquals(HttpStatusCode.Unauthorized, client.logout(session).status, "the ORIGINAL login token is refused too")
            assertEquals(HttpStatusCode.Unauthorized, client.logout(renewed).status)
            assertEquals(HttpStatusCode.Unauthorized, client.refresh(renewed.refreshToken).status)
            assertEquals(HttpStatusCode.Unauthorized, client.refresh(session.refreshToken).status)

            val event = logoutEventOf(audit, session.userId)
            assertTrue(event.hasKeyValue("sso", "redirected"))
            assertNoLeak(audit, retained, url)
        }
    }

    @Test
    fun `the post-logout redirect URI is configurable`() = testApplication {
        val stub = StubIdp()
        stub.advertiseEndSession()
        ssoApp(stub, "sso.postLogoutRedirectUri" to "http://localhost:8080/signed-out")
        val session = browser().signInAndExchange(stub)
        val url = jsonClient().logout(session).body<LogoutResponse>().endSessionUrl
        assertEquals("http://localhost:8080/signed-out", StubIdp.queryOf(url)["post_logout_redirect_uri"])
    }

    @Test
    fun `a provider that advertises no end-session endpoint is a plain 204 audited as unsupported, with no warning`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val appLog = LogCapture(application.log.name)
        try {
            val session = browser().signInAndExchange(stub)
            withAuditCapture { audit ->
                val response = jsonClient().logout(session)
                assertEquals(HttpStatusCode.NoContent, response.status)
                assertTrue(logoutEventOf(audit, session.userId).hasKeyValue("sso", "unsupported"))
                assertEquals(0, sessionRows(session.userId))
                assertEquals(HttpStatusCode.Unauthorized, jsonClient().logout(session).status)
            }
            assertTrue(
                appLog.events.none { "end_session_endpoint" in it.formattedMessage },
                "an absent optional member is not warned about",
            )
        } finally {
            appLog.detach()
        }
    }

    @Test
    fun `an unusable end-session endpoint never fails sign-in or logout, and its one warning names only the field`() = testApplication {
        val stub = StubIdp()
        stub.discoveryOverrides = mapOf("end_session_endpoint" to "https://user:pw@idp.example.com/secret-logout-path")
        ssoApp(stub)
        val appLog = LogCapture(application.log.name)
        try {
            val session = browser().signInAndExchange(stub)
            withAuditCapture { audit ->
                assertEquals(HttpStatusCode.NoContent, jsonClient().logout(session).status)
                assertTrue(logoutEventOf(audit, session.userId).hasKeyValue("sso", "unsupported"))
                assertEquals(0, sessionRows(session.userId))
            }
            val warnings = appLog.events.filter { "end_session_endpoint" in it.formattedMessage }
            assertEquals(1, warnings.size)
            assertTrue(warnings.all { "secret-logout-path" !in it.formattedMessage && "idp.example.com" !in it.formattedMessage })
        } finally {
            appLog.detach()
        }
    }

    @Test
    fun `a password session logs out as before - 204, no sso audit value`() = testApplication {
        val stub = StubIdp()
        stub.advertiseEndSession()
        ssoApp(stub)
        val email = uniqueEmail("signout-password")
        val id = TestUsers.seed(email, "pw")
        val client = jsonClient()
        val session = client.login(email, "pw").body<LoginResponse>()
        withAuditCapture { audit ->
            val response = client.logout(session)
            assertEquals(HttpStatusCode.NoContent, response.status)
            assertNull(logoutEventOf(audit, id).ssoValue())
        }
    }

    @Test
    fun `the session is revoked before discovery is read, and a stale discovery still serves the redirect`() = testApplication {
        val stub = StubIdp()
        stub.advertiseEndSession()
        val clock = MovableClock()
        ssoApp(stub, clock = clock)
        val browser = browser()
        val session = browser.signInAndExchange(stub)
        val second = browser.signInAndExchange(stub)
        val client = jsonClient()
        val rowsDuringDiscovery = AtomicInteger(-1)
        stub.onDiscovery = { rowsDuringDiscovery.set(sessionRows(session.userId).toInt()) }
        val fetchesBefore = stub.discoveryFetches.get()

        // Past the one-hour TTL the logout itself needs a fresh discovery document: the row must already be gone then.
        clock.advanceSeconds(2 * 3600)
        val response = client.logout(session)
        assertEquals(HttpStatusCode.OK, response.status)
        assertEquals(fetchesBefore + 1, stub.discoveryFetches.get())
        assertEquals(0, rowsDuringDiscovery.get(), "revocation precedes the provider read")

        // The issuer goes down: the last good document keeps serving (bounded staleness), so the redirect still works.
        stub.onDiscovery = null
        stub.discoveryStatus = 503
        clock.advanceSeconds(2 * 3600)
        val stale = client.logout(second)
        assertEquals(HttpStatusCode.OK, stale.status)
        assertTrue(stale.body<LogoutResponse>().endSessionUrl.startsWith("${stub.issuer}/v1/logout?"))
    }

    @Test
    fun `an unreadable discovery document is a 204 audited as unavailable after revocation, leaking nothing`() = testApplication {
        val stub = StubIdp()
        stub.advertiseEndSession()
        val clock = MovableClock()
        ssoApp(stub, clock = clock)
        val session = browser().signInAndExchange(stub)
        val retained = assertNotNull(storedSessionToken(sessionIdOf(session.token)))
        val client = jsonClient()
        stub.discoveryStatus = 503
        // Beyond the TTL plus the 24 h staleness bound: no usable copy is left.
        clock.advanceSeconds(26 * 3600)
        withAuditCapture { audit ->
            val response = client.logout(session)
            assertEquals(HttpStatusCode.NoContent, response.status)
            assertTrue(logoutEventOf(audit, session.userId).hasKeyValue("sso", "unavailable"))
            assertNoLeak(audit, retained)
        }
        assertEquals(0, sessionRows(session.userId))
        assertEquals(HttpStatusCode.Unauthorized, client.logout(session).status)
    }

    @Test
    fun `an unreachable provider at logout is a 204 audited as unavailable, never a failed logout`() = testApplication {
        val stub = StubIdp()
        stub.advertiseEndSession()
        val clock = MovableClock()
        ssoApp(stub, clock = clock)
        val session = browser().signInAndExchange(stub)
        stub.unreachable = true
        clock.advanceSeconds(26 * 3600)
        withAuditCapture { audit ->
            assertEquals(HttpStatusCode.NoContent, jsonClient().logout(session).status)
            assertTrue(logoutEventOf(audit, session.userId).hasKeyValue("sso", "unavailable"))
        }
        assertEquals(0, sessionRows(session.userId))
    }

    @Test
    fun `a hung identity provider inside the stale window still redirects with the cached endpoint and holds the retry spacing`() =
        testApplication {
            val stub = StubIdp()
            stub.advertiseEndSession()
            val clock = MovableClock()
            ssoApp(stub, clock = clock, signOutDeadline = 300.milliseconds)
            val browser = browser()
            val session = browser.signInAndExchange(stub)
            val second = browser.signInAndExchange(stub)
            val retained = assertNotNull(storedSessionToken(sessionIdOf(session.token)))
            val client = jsonClient()
            // The cached document expires (inside the 24 h staleness bound), and the refresh never answers until the test lets it.
            clock.advanceSeconds(2 * 3600)
            val release = CompletableDeferred<Unit>()
            val answered = AtomicInteger()
            stub.onDiscovery = {
                release.await()
                answered.incrementAndGet()
            }
            val fetchesBefore = stub.discoveryFetches.get()
            try {
                withAuditCapture { audit ->
                    val response = client.logout(session)
                    // The response came while the provider was still holding the request: the deadline ended it.
                    assertEquals(0, answered.get())
                    assertEquals(HttpStatusCode.OK, response.status)
                    assertTrue(response.body<LogoutResponse>().endSessionUrl.startsWith("${stub.issuer}/v1/logout?"))
                    assertTrue(logoutEventOf(audit, session.userId).hasKeyValue("sso", "redirected"))
                    assertNoLeak(audit, retained)
                }
                assertEquals(0, sessionRows(session.userId))
                assertEquals(fetchesBefore + 1, stub.discoveryFetches.get())
                // The deadline-abandoned refresh counted as an attempt: the next logout inside the interval does not ask again.
                assertEquals(HttpStatusCode.OK, client.logout(second).status)
                assertEquals(fetchesBefore + 1, stub.discoveryFetches.get(), "a hung issuer is not re-asked per logout")
            } finally {
                release.complete(Unit)
            }
        }

    @Test
    fun `a hung identity provider past the stale window ends the provider step at the deadline - a 204 audited as unavailable`() =
        testApplication {
            val stub = StubIdp()
            stub.advertiseEndSession()
            val clock = MovableClock()
            ssoApp(stub, clock = clock, signOutDeadline = 300.milliseconds)
            val session = browser().signInAndExchange(stub)
            val retained = assertNotNull(storedSessionToken(sessionIdOf(session.token)))
            val client = jsonClient()
            // Beyond the TTL plus the 24 h staleness bound: no usable copy, and the refresh never answers until the test lets it.
            clock.advanceSeconds(26 * 3600)
            val release = CompletableDeferred<Unit>()
            val answered = AtomicInteger()
            stub.onDiscovery = {
                release.await()
                answered.incrementAndGet()
            }
            try {
                withAuditCapture { audit ->
                    val response = client.logout(session)
                    assertEquals(0, answered.get(), "the deadline ended the step, not the provider's answer")
                    assertEquals(HttpStatusCode.NoContent, response.status)
                    assertTrue(logoutEventOf(audit, session.userId).hasKeyValue("sso", "unavailable"))
                    assertNoLeak(audit, retained)
                }
                assertEquals(0, sessionRows(session.userId))
                assertEquals(HttpStatusCode.Unauthorized, client.logout(session).status)
            } finally {
                release.complete(Unit)
            }
        }

    @Test
    fun `with SSO switched off an SSO session's token is dead - logout answers 401 and its row stays for the expiry purge`() {
        val stub = StubIdp()
        lateinit var session: LoginResponse
        testApplication {
            ssoApp(stub)
            session = browser().signInAndExchange(stub)
        }
        testApplication {
            configureApp("jwt.secret" to TEST_JWT_SECRET)
            startApplication()
            // Documented, accepted: the bearer check needs the SSO runtime, so disabling SSO kills SSO tokens - logout included.
            assertEquals(HttpStatusCode.Unauthorized, jsonClient().logout(session).status)
        }
    }
}
