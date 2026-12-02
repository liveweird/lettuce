package ch.nokillswit

import ch.nokillswit.plugins.ProblemDetail
import ch.nokillswit.users.UserResponse
import ch.nokillswit.users.UserRole
import ch.nokillswit.users.UserService
import ch.nokillswit.users.Feature
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import java.sql.DriverManager
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.core.vendors.ForUpdateOption
import org.jetbrains.exposed.v1.r2dbc.*
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction

/**
 * `DELETE /api/v1/users/{id}/sso` - the administrator's release of an SSO identity - over the real SSO login flow
 * ([SsoTestSupport.kt]). Lettuce keeps the email approval across an unlink (decided), so the same address re-links.
 */
class SsoUnlinkTest {

    private fun ssoPath(id: UInt) = "/api/v1/users/$id/sso"

    private suspend fun ApplicationTestBuilder.adminClient(): Pair<HttpClient, UInt> {
        val email = uniqueEmail("sso-unlink-admin")
        val id = TestUsers.seed(email, TEST_PASSWORD, roles = setOf(UserRole.ADMIN))
        return authedClient(email, TEST_PASSWORD) to id
    }

    private suspend fun HttpClient.userOf(id: UInt): UserResponse = get("/api/v1/users/$id").body()

    @Test
    fun `the status matrix - anonymous 401, non-admin 403, self 403, unknown and not-linked 404`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val anonymous = jsonClient()
        val (admin, adminId) = adminClient()
        val plainEmail = uniqueEmail("sso-unlink-plain")
        TestUsers.seed(plainEmail, TEST_PASSWORD, roles = emptySet())
        val user = authedClient(plainEmail, TEST_PASSWORD)
        val linked = seedPasswordless(uniqueEmail("sso-unlink-target"), issuer = stub.issuer)
        withAuditCapture { audit ->
            assertEquals(HttpStatusCode.Unauthorized, anonymous.delete(ssoPath(linked)).status)
            // 403 wins over everything else, including an unknown id, and leaves the link alone.
            assertEquals(HttpStatusCode.Forbidden, user.delete(ssoPath(linked)).status)
            assertEquals(HttpStatusCode.Forbidden, user.delete(ssoPath(2_000_000_000u)).status)
            assertNotNull(rawSsoSubject(linked))

            // Self: decided before any read, so even an admin whose own row carries a link is refused and keeps it.
            forceSsoIdentity(adminId, stub.issuer, "admin-${UUID.randomUUID()}")
            assertEquals(HttpStatusCode.Forbidden, admin.delete(ssoPath(adminId)).status)
            assertNotNull(rawSsoSubject(adminId))

            val unknown = admin.delete(ssoPath(2_000_000_000u))
            assertEquals(HttpStatusCode.NotFound, unknown.status)
            assertEquals("Linked identity not found", unknown.body<ProblemDetail>().detail)

            val plain = TestUsers.seed(uniqueEmail("sso-unlink-nolink"), TEST_PASSWORD, roles = emptySet())
            val notLinked = admin.delete(ssoPath(plain))
            assertEquals(HttpStatusCode.NotFound, notLinked.status)
            assertEquals("Linked identity not found", notLinked.body<ProblemDetail>().detail)

            val deletedUnlinked = TestUsers.seed(uniqueEmail("sso-unlink-gone"), TEST_PASSWORD, roles = emptySet())
            TestServices.users.delete(deletedUnlinked)
            assertEquals(HttpStatusCode.NotFound, admin.delete(ssoPath(deletedUnlinked)).status)

            assertTrue(audit.events.none { it.message == "user.sso_unlinked" }, "a refusal audits nothing")
        }
    }

    @Test
    fun `an unlink ends the account's sessions at route level, clears the link, audits the host, cannot repeat`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val (admin, adminId) = adminClient()
        val email = uniqueEmail("sso-unlink")
        val claims = mapOf("email" to email, "sub" to "sub-${UUID.randomUUID()}")
        val session = browser.signInAndExchange(stub, claims)
        val id = session.userId
        assertEquals(HttpStatusCode.OK, bearerStatus(session.token, "/api/v1/users/$id"))
        assertEquals(true, admin.userOf(id).sso)
        val client = jsonClient()

        withAuditCapture { audit ->
            assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(id)).status)

            // The SSO version advanced: the access token minted before is dead - on the very next request ...
            assertEquals(HttpStatusCode.Unauthorized, bearerStatus(session.token, "/api/v1/users/$id"))
            // ... and so is the refresh token that would have renewed it.
            assertEquals(HttpStatusCode.Unauthorized, client.refresh(session.refreshToken).status)
            val after = admin.userOf(id)
            assertEquals(false, after.sso)
            assertEquals(false, after.hasPassword, "the account stays passwordless: unlinking touches nothing else")
            assertEquals(email, after.email)
            val stored = assertNotNull(TestServices.users.read(id))
            assertNull(stored.ssoIssuer)
            assertNull(stored.ssoSubject)

            val event = assertNotNull(audit.events.singleOrNull { it.message == "user.sso_unlinked" })
            assertTrue(event.hasKeyValue("byUserId", adminId.toString()))
            assertTrue(event.hasKeyValue("targetUserId", id.toString()))
            assertTrue(event.hasKeyValue("host", "issuer.example.test"))
            assertTrue(event.hasKeyValue("deleted", "false"))
            assertTrue(event.keyValuePairs.none { it.value.toString().contains("https://") }, "the host only, never the URL")

            // A second unlink is a 404, not a silent success, and audits nothing more.
            assertEquals(HttpStatusCode.NotFound, admin.delete(ssoPath(id)).status)
            assertEquals(1, audit.events.count { it.message == "user.sso_unlinked" })
        }
    }

    @Test
    fun `after an unlink the same identity signs in again and is linked by email, not recreated - approval kept`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val (admin, _) = adminClient()
        val claims = mapOf("email" to uniqueEmail("sso-relink"), "sub" to "sub-${UUID.randomUUID()}")
        val first = browser.signInAndExchange(stub, claims)
        assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(first.userId)).status)
        withAuditCapture { audit ->
            val again = browser.signInAndExchange(stub, claims)
            assertEquals(first.userId, again.userId)
            assertTrue(assertNotNull(audit.events.firstOrNull { it.message == "login.sso_success" }).hasKeyValue("outcome", "linked"))
            assertEquals(true, admin.userOf(first.userId).sso)
        }
    }

    @Test
    fun `revoking the approval before an unlink detaches the identity for good`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val (admin, _) = adminClient()
        val claims = mapOf("email" to uniqueEmail("sso-detach"), "sub" to "sub-${UUID.randomUUID()}")
        val first = browser.signInAndExchange(stub, claims)
        // The registered-risk mitigation: revoke the approval (PUT /users/{id} with ssoEmailLinkAllowed=false), then unlink.
        val current = assertNotNull(TestServices.users.read(first.userId))
        TestServices.users.update(first.userId, current, ssoEmailLinkAllowed = false)
        assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(first.userId)).status)
        withAuditCapture { audit ->
            assertRefused(browser.signIn(stub, claims), "not_allowed")
            assertNotNull(failureOf(audit, "email_approval_required"))
        }
    }

    @Test
    fun `a sign-in already past its callback cannot complete once the account is unlinked`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val (admin, _) = adminClient()
        val email = uniqueEmail("sso-inflight")
        val subject = "sub-${UUID.randomUUID()}"
        val first = browser.signInAndExchange(stub, mapOf("email" to email, "sub" to subject))
        // The callback has resolved the account and issued its hand-off ...
        val pending = browser.signIn(stub, mapOf("email" to email, "sub" to subject))
        val code = assertNotNull(pending.code)
        // ... the administrator releases the identity before the browser exchanges it.
        assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(first.userId)).status)
        withAuditCapture { audit ->
            assertEquals(HttpStatusCode.Unauthorized, browser.exchange(code, pending.attempt.cookie).status)
            assertTrue(audit.events.any { it.message == "login.sso_failure" && it.hasKeyValue("reason", "handoff_invalid") })
        }
    }

    @Test
    fun `a soft-deleted account can be released - its identity stays refused until then and signs in as a new account after`() =
        testApplication {
            val stub = StubIdp()
            ssoApp(stub)
            val browser = browser()
            val (admin, adminId) = adminClient()
            val email = uniqueEmail("sso-released")
            val subject = "sub-${UUID.randomUUID()}"
            val claims = mapOf("email" to email, "sub" to subject)
            val id = seedPasswordless(email, issuer = stub.issuer, subject = subject)
            TestServices.users.delete(id)
            withAuditCapture { audit ->
                assertRefused(browser.signIn(stub, claims), "not_allowed")
                // The refusal names the row an administrator releases.
                val refusal = assertNotNull(failureOf(audit, "account_deleted"))
                assertTrue(refusal.hasKeyValue("userId", id.toString()))

                assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(id)).status)
                val event = assertNotNull(audit.events.singleOrNull { it.message == "user.sso_unlinked" })
                assertTrue(event.hasKeyValue("targetUserId", id.toString()) && event.hasKeyValue("byUserId", adminId.toString()))
                assertTrue(event.hasKeyValue("deleted", "true"))
                assertTrue(event.hasKeyValue("host", "issuer.example.test"))
                // The deleted row stays invisible on the ordinary surface, and a second release is a plain 404.
                assertEquals(HttpStatusCode.NotFound, admin.get("/api/v1/users/$id").status)
                assertEquals(HttpStatusCode.NotFound, admin.delete(ssoPath(id)).status)

                val fresh = browser.signInAndExchange(stub, claims)
                assertNotEquals(id, fresh.userId)
                assertTrue(audit.events.any { it.message == "login.sso_success" && it.hasKeyValue("outcome", "created") })
            }
        }

    @Test
    fun `the route works with SSO switched off, for a link made while it was on`() = testApplication {
        usePostgresTestcontainer()
        val (admin, _) = adminClient()
        val id = seedPasswordless(uniqueEmail("sso-off"), issuer = "https://issuer.example.test/oauth2/default")
        assertEquals(true, admin.userOf(id).sso)
        assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(id)).status)
        assertEquals(false, admin.userOf(id).sso)
    }

    @Test
    fun `a passwordless account holding a role or MFA is refused with 409 - a state the API cannot create - a plain one is not`() =
        testApplication {
            val stub = StubIdp()
            ssoApp(stub)
            val (admin, _) = adminClient()
            withAuditCapture { audit ->
                suspend fun assertPasswordRequired(id: UInt) {
                    val response = admin.delete(ssoPath(id))
                    assertEquals(HttpStatusCode.Conflict, response.status)
                    assertNotNull(rawSsoSubject(id), "the refused unlink changes nothing")
                }
                // Hand-built rows (the role/MFA writers all demand a local password, so only raw data gets here).
                val adminRow = seedPasswordless(uniqueEmail("sso-unlink-padmin"), issuer = stub.issuer, roles = setOf(UserRole.ADMIN))
                assertPasswordRequired(adminRow)
                val mfaUser = seedPasswordless(uniqueEmail("sso-unlink-pmfa"), issuer = stub.issuer)
                rawExec("DELETE FROM user_disabled_features WHERE user_id = $mfaUser AND feature = '${Feature.MFA.name}'")
                assertPasswordRequired(mfaUser)

                val plain = seedPasswordless(uniqueEmail("sso-unlink-pplain"), issuer = stub.issuer)
                assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(plain)).status)
                assertEquals(1, audit.events.count { it.message == "user.sso_unlinked" }, "only the allowed unlink audits")
            }
        }

    @Test
    fun `a soft-deleted linked passwordless role-holder or MFA-enabled row is still released with 204`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val (admin, _) = adminClient()
        withAuditCapture { audit ->
            suspend fun assertReleased(id: UInt) {
                TestServices.users.delete(id)
                assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(id)).status)
                assertNull(rawSsoSubject(id), "the deleted row's link is released")
            }
            assertReleased(seedPasswordless(uniqueEmail("sso-unlink-dadmin"), issuer = stub.issuer, roles = setOf(UserRole.ADMIN)))
            val mfaUser = seedPasswordless(uniqueEmail("sso-unlink-dmfa"), issuer = stub.issuer)
            rawExec("DELETE FROM user_disabled_features WHERE user_id = $mfaUser AND feature = '${Feature.MFA.name}'")
            assertReleased(mfaUser)
            assertEquals(2, audit.events.count { it.message == "user.sso_unlinked" && it.hasKeyValue("deleted", "true") })
        }
    }

    @Test
    fun `an administrator with a password can be unlinked, and its next SSO sign-in is link_refused`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val (admin, _) = adminClient()
        val email = uniqueEmail("sso-unlink-padmin2")
        val subject = "sub-${UUID.randomUUID()}"
        val id = TestUsers.seed(email, TEST_PASSWORD, roles = setOf(UserRole.ADMIN))
        forceSsoIdentity(id, stub.issuer, subject)
        withAuditCapture { audit ->
            assertEquals(HttpStatusCode.NoContent, admin.delete(ssoPath(id)).status)
            // The consequence, documented: an ADMIN never re-links by email, so the identity is simply refused now.
            assertRefused(browser.signIn(stub, mapOf("email" to email, "sub" to subject)), "not_allowed")
            assertNotNull(failureOf(audit, "link_refused"))
            assertFalse(admin.userOf(id).sso ?: false)
        }
    }

    @Test
    fun `the identity lookup locks its row and reads the version in its own transaction`() = testApplication {
        usePostgresTestcontainer()
        val email = uniqueEmail("sso-lookup-lock")
        val issuer = "https://idp.test/${UUID.randomUUID()}"
        val subject = "sub-${UUID.randomUUID()}"
        val id = seedPasswordless(email, issuer = issuer, subject = subject, approved = true)
        val before = assertNotNull(TestServices.users.read(id)).ssoVersion
        // The version the hand-off is issued from is the one the lookup itself saw.
        assertEquals(ch.nokillswit.users.SsoLookup.Existing(id, before), TestServices.users.resolveSsoIdentity(issuer, subject, email))

        val locked = CompletableDeferred<Int>()
        val release = CompletableDeferred<Unit>()
        withContext(Dispatchers.Default) {
            // An unlink (the same row-level steps as UserService.unlinkSso), held open mid-transaction.
            val unlink = async {
                suspendTransaction(TestServices.database) {
                    UserService.Users.selectAll().where { UserService.Users.id eq id }
                        .forUpdate(ForUpdateOption.PostgreSQL.ForNoKeyUpdate).toList()
                    val pid = exec("SELECT pg_backend_pid()") { row -> row.get(0, Int::class.javaObjectType) }?.toList()?.first()
                    locked.complete(checkNotNull(pid))
                    release.await()
                    UserService.Users.update({ UserService.Users.id eq id }) {
                        it[UserService.Users.ssoIssuer] = null
                        it[UserService.Users.ssoSubject] = null
                        it[UserService.Users.ssoVersion] = before + 1
                    }
                }
            }
            val holderPid = locked.await()
            val lookup = async { TestServices.users.resolveSsoIdentity(issuer, subject, email) }
            // Observed, not timed: PostgreSQL reports a backend waiting on the unlink's lock (fails without the lookup's FOR UPDATE).
            awaitBlockedWriter(holderPid)
            assertFalse(lookup.isCompleted, "the lookup waits for the unlink's row lock")
            release.complete(Unit)
            unlink.await()
            // The unlink won: the identity no longer matches, so the callback links by the ordinary rule at the NEW version -
            // it can never pair the old hand-off version with an unlinked row.
            assertEquals(ch.nokillswit.users.SsoLookup.Linked(id, before + 1), lookup.await())
        }
        assertNotNull(rawSsoSubject(id))
    }

    private suspend fun awaitBlockedWriter(holderPid: Int) = withContext(Dispatchers.IO) {
        DriverManager.getConnection(PostgresTestSupport.jdbcUrl, PostgresTestSupport.user, PostgresTestSupport.password).use { observer ->
            withTimeout(15_000) {
                observer.prepareStatement(
                    "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE ? = ANY(pg_blocking_pids(pid)))",
                ).use { query ->
                    query.setInt(1, holderPid)
                    while (!query.executeQuery().use { it.next(); it.getBoolean(1) }) delay(25)
                }
            }
        }
    }
}
