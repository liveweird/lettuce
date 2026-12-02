package ch.nokillswit

import ch.nokillswit.auth.LoginResponse
import ch.nokillswit.auth.hashPassword
import ch.nokillswit.users.Feature
import ch.nokillswit.users.OPT_IN_FEATURES
import ch.nokillswit.users.UserRole
import com.auth0.jwt.JWT
import com.auth0.jwt.algorithms.Algorithm
import io.ktor.client.call.body
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.testApplication
import java.util.Date
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/**
 * The server-side life of an SSO session: the access token is an ordinary bearer plus a live `sso_sessions` row bound to the
 * account's `sso_version` and to the provider (issuer + client id). Anything that changes the account's SSO eligibility or
 * identity ends it on the next bearer request and on refresh. Booted over the real flow ([SsoTestSupport.kt]).
 */
class SsoSessionTest {

    private fun ch.qos.logback.classic.spi.ILoggingEvent.reason() =
        keyValuePairs.orEmpty().firstOrNull { it.key == "reason" }?.value?.toString()

    /** A correctly signed access/refresh token whose SSO claims are fully controlled. */
    private fun mint(
        userId: UInt,
        typ: String,
        extra: (com.auth0.jwt.JWTCreator.Builder) -> Unit,
    ): String = JWT.create()
        .withAudience("lettuce-api").withIssuer("http://0.0.0.0:8080/").withJWTId(UUID.randomUUID().toString())
        .withIssuedAt(Date()).withExpiresAt(Date(System.currentTimeMillis() + 600_000))
        .withClaim("email", "x@example.test").withClaim("userId", userId.toLong()).withClaim("typ", typ)
        .withArrayClaim("roles", arrayOf<String>()).withArrayClaim("disabledFeatures", arrayOf("MFA"))
        .also(extra).sign(Algorithm.HMAC256(TEST_JWT_SECRET))

    // ---- the bearer ------------------------------------------------------------------------------------------------------

    @Test
    fun `an access token is live while its session row is, a refresh keeps the family, and logout ends every token of it`() =
        testApplication {
            val stub = StubIdp()
            ssoApp(stub)
            val client = jsonClient()
            val session = browser().signInAndExchange(stub)
            val path = "/api/v1/users/${session.userId}"
            assertEquals(HttpStatusCode.OK, bearerStatus(session.token, path))

            val renewed = client.refresh(session.refreshToken).body<LoginResponse>()
            assertNotEquals(session.token, renewed.token)
            assertEquals(sessionIdOf(session.token), sessionIdOf(renewed.token), "a refresh renews the same server-side family")
            assertEquals(1, sessionRows(session.userId))
            // Pure-sliding: the superseded token stays valid until its own expiry.
            assertEquals(HttpStatusCode.OK, bearerStatus(session.token, path))
            assertEquals(HttpStatusCode.OK, bearerStatus(renewed.token, path))

            // Logging out with the RENEWED token kills the original login token as well - it is the same session row.
            assertEquals(HttpStatusCode.NoContent, client.logout(renewed).status)
            assertEquals(HttpStatusCode.Unauthorized, bearerStatus(session.token, path), "the original login.token is refused")
            assertEquals(HttpStatusCode.Unauthorized, bearerStatus(renewed.token, path))
            assertEquals(HttpStatusCode.Unauthorized, client.refresh(renewed.refreshToken).status)
            assertEquals(HttpStatusCode.Unauthorized, client.refresh(session.refreshToken).status)
        }

    @Test
    fun `a session whose row expired is refused on bearer and cannot be renewed`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val session = browser().signInAndExchange(stub)
        rawExec("UPDATE sso_sessions SET expires_at = 1 WHERE user_id = ${session.userId}")
        assertEquals(HttpStatusCode.Unauthorized, bearerStatus(session.token, "/api/v1/users/${session.userId}"))
        withAuditCapture { audit ->
            assertEquals(HttpStatusCode.Unauthorized, jsonClient().refresh(session.refreshToken).status)
            assertEquals("sso_changed", audit.events.single { it.message == "refresh.rejected" }.reason())
        }
    }

    @Test
    fun `a session minted for another client id is refused on bearer and on refresh, on an app booted with the new client`() {
        lateinit var session: LoginResponse
        testApplication {
            val stub = StubIdp(clientId = "client-1")
            ssoApp(stub)
            session = browser().signInAndExchange(stub)
            assertEquals(HttpStatusCode.OK, bearerStatus(session.token, "/api/v1/users/${session.userId}"))
        }
        testApplication {
            // The same issuer and secret, a different registered client: the provider hash (sha256(issuer NUL clientId)) differs.
            ssoApp(StubIdp(clientId = "client-2"))
            assertEquals(HttpStatusCode.Unauthorized, bearerStatus(session.token, "/api/v1/users/${session.userId}"))
            withAuditCapture { audit ->
                assertEquals(HttpStatusCode.Unauthorized, jsonClient().refresh(session.refreshToken).status)
                assertEquals("sso_changed", audit.events.single { it.message == "refresh.rejected" }.reason())
            }
        }
        // The row is not collateral damage: restoring the original client revives the same session.
        testApplication {
            ssoApp(StubIdp(clientId = "client-1"))
            assertEquals(HttpStatusCode.OK, bearerStatus(session.token, "/api/v1/users/${session.userId}"))
        }
    }

    @Test
    fun `with SSO switched off an SSO token is dead on bearer, and refresh is rejected as sso_disabled`() {
        lateinit var session: LoginResponse
        testApplication {
            val stub = StubIdp()
            ssoApp(stub)
            session = browser().signInAndExchange(stub)
        }
        testApplication {
            configureApp("jwt.secret" to TEST_JWT_SECRET)
            startApplication()
            assertEquals(HttpStatusCode.Unauthorized, bearerStatus(session.token, "/api/v1/users/${session.userId}"))
            withAuditCapture { audit ->
                assertEquals(HttpStatusCode.Unauthorized, jsonClient().refresh(session.refreshToken).status)
                val rejected = audit.events.single { it.message == "refresh.rejected" }
                assertEquals("sso_disabled", rejected.reason())
            }
        }
    }

    // ---- the version bump -------------------------------------------------------------------------------------------------

    private class Change(
        val name: String,
        val refreshReasons: Set<String>,
        /** The writers that need a local password (role, MFA, email) are only open to a linked PASSWORD account. */
        val passwordAccount: Boolean = false,
        val bumpsVersion: Boolean = true,
        val apply: suspend (UInt) -> Unit,
    )

    @Test
    fun `every change to the account's SSO standing ends the live session on bearer and on refresh`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val client = jsonClient()
        val changes = listOf(
            Change("a role is granted", setOf("sso_changed"), passwordAccount = true) { id ->
                TestServices.users.update(id, assertNotNull(TestServices.users.read(id)).copy(roles = setOf(UserRole.HR)))
            },
            Change("MFA is enabled", setOf("sso_changed"), passwordAccount = true) {
                TestServices.users.setDisabledFeatures(it, OPT_IN_FEATURES - Feature.MFA)
            },
            Change("the email changes", setOf("sso_changed"), passwordAccount = true) { id ->
                TestServices.users.update(id, assertNotNull(TestServices.users.read(id)).copy(email = uniqueEmail("sso-moved")))
            },
            Change("a local password is set", setOf("sso_changed", "predates_password_change")) {
                TestServices.users.updatePassword(it, hashPassword("another-password-9", cost = 4))
            },
            Change("the identity is unlinked", setOf("sso_changed")) { TestServices.users.unlinkSso(it) },
            Change("the account is deactivated", setOf("deactivated"), bumpsVersion = false) {
                TestServices.users.setDeactivated(it, true)
            },
            Change("the account is soft-deleted", setOf("user_gone"), bumpsVersion = false) { TestServices.users.delete(it) },
            // Raw writes skip the version bump on purpose: the permanent eligibility policy alone must end the session.
            Change("a role row appears without a version bump", setOf("sso_changed"), bumpsVersion = false) {
                rawExec("INSERT INTO user_roles (user_id, role) VALUES ($it, 'HR')")
            },
            Change("MFA appears without a version bump", setOf("sso_changed"), bumpsVersion = false) {
                rawExec("DELETE FROM user_disabled_features WHERE user_id = $it AND feature = 'MFA'")
            },
        )
        for (change in changes) {
            val email = uniqueEmail("sso-bump")
            if (change.passwordAccount) seedApproved(email)
            val session = browser.signInAndExchange(stub, mapOf("email" to email, "sub" to "sub-${UUID.randomUUID()}"))
            val path = "/api/v1/users/${session.userId}"
            assertEquals(HttpStatusCode.OK, bearerStatus(session.token, path), change.name)
            val before = rawSsoVersion(session.userId)
            change.apply(session.userId)
            if (change.bumpsVersion) assertTrue(rawSsoVersion(session.userId) > before, "${change.name}: version did not advance")
            assertEquals(HttpStatusCode.Unauthorized, bearerStatus(session.token, path), "bearer: ${change.name}")
            withAuditCapture { audit ->
                assertEquals(HttpStatusCode.Unauthorized, client.refresh(session.refreshToken).status, "refresh: ${change.name}")
                val reason = audit.events.single { it.message == "refresh.rejected" }.reason()
                assertTrue(reason in change.refreshReasons, "${change.name}: reason was $reason")
            }
        }
    }

    // ---- malformed claims -------------------------------------------------------------------------------------------------

    @Test
    fun `malformed SSO claims are refused on bearer and on refresh, before any session lookup`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val client = jsonClient()
        val id = browser().signInAndExchange(stub).userId
        val realSid = sessionIdOf(browser().signInAndExchange(stub).token)
        class Case(val name: String, val claims: (com.auth0.jwt.JWTCreator.Builder) -> Unit)
        val cases = listOf(
            Case("sid too short") { it.withClaim("sid", "abc").withClaim("ssoVersion", 0L) },
            Case("sid too long") { it.withClaim("sid", "a".repeat(37)).withClaim("ssoVersion", 0L) },
            Case("sid without a version") { it.withClaim("sid", realSid) },
            Case("a version without a sid") { it.withClaim("ssoVersion", 0L) },
            Case("negative version") { it.withClaim("sid", realSid).withClaim("ssoVersion", -1L) },
            Case("non-numeric version") { it.withClaim("sid", realSid).withClaim("ssoVersion", "one") },
            Case("non-string sid") { it.withClaim("sid", 12345L).withClaim("ssoVersion", 0L) },
        )
        withAuditCapture { audit ->
            for (case in cases) {
                assertEquals(HttpStatusCode.Unauthorized, bearerStatus(mint(id, "access", case.claims), "/api/v1/users/$id"), case.name)
                assertEquals(HttpStatusCode.Unauthorized, client.refresh(mint(id, "refresh", case.claims)).status, case.name)
            }
            assertEquals(cases.size, audit.events.count { it.message == "refresh.rejected" && it.reason() == "malformed" })
        }
    }

    @Test
    fun `a well-formed sid that names no row, or another user's row, is refused`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val mine = browser.signInAndExchange(stub)
        val other = browser.signInAndExchange(stub)
        val version = rawSsoVersion(mine.userId)
        val ghost = mint(mine.userId, "access") { it.withClaim("sid", UUID.randomUUID().toString()).withClaim("ssoVersion", version) }
        assertEquals(HttpStatusCode.Unauthorized, bearerStatus(ghost, "/api/v1/users/${mine.userId}"))
        // Another account's live session id does not authenticate this account.
        val foreign = mint(mine.userId, "access") { it.withClaim("sid", sessionIdOf(other.token)).withClaim("ssoVersion", version) }
        assertEquals(HttpStatusCode.Unauthorized, bearerStatus(foreign, "/api/v1/users/${mine.userId}"))
        // A hand-minted token with the REAL sid and version is accepted: possession of the signing secret is the credential.
        val genuine = mint(mine.userId, "access") { it.withClaim("sid", sessionIdOf(mine.token)).withClaim("ssoVersion", version) }
        assertEquals(HttpStatusCode.OK, bearerStatus(genuine, "/api/v1/users/${mine.userId}"))
        // A password session of the same account (no SSO claims) is the ordinary path and never consults the SSO rows.
        val plain = mint(mine.userId, "access") {}
        assertEquals(HttpStatusCode.OK, bearerStatus(plain, "/api/v1/users/${mine.userId}"))
    }
}
