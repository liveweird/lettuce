package ch.nokillswit

import ch.nokillswit.authz.ConflictException
import ch.nokillswit.users.Feature
import ch.nokillswit.users.OPT_IN_FEATURES
import ch.nokillswit.users.SsoLookup
import ch.nokillswit.users.User
import ch.nokillswit.users.UserResponse
import ch.nokillswit.users.UserRole
import ch.nokillswit.users.UserUpdateRequest
import io.ktor.client.call.body
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.testApplication
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class SsoUserAccountsTest {
    private val issuer = "https://idp.example.test/oauth2/default"

    @Test
    fun `verified email links only eligible users and keeps the bound subject stable`() = testApplication {
        usePostgresTestcontainer()
        val users = TestServices.users
        val email = "sso-link-${UUID.randomUUID()}@test"
        val id = TestUsers.seed(email, "password-1234", roles = emptySet())
        users.update(id, assertNotNull(users.read(id)), ssoEmailLinkAllowed = true)
        val subject = UUID.randomUUID().toString()

        assertEquals(id, assertIs<SsoLookup.Linked>(users.resolveSsoIdentity(issuer, subject, email.uppercase())).userId)
        assertEquals(id, assertIs<SsoLookup.Existing>(users.resolveSsoIdentity(issuer, subject, "changed@test")).userId)
        assertEquals(SsoLookup.SubjectConflict, users.resolveSsoIdentity(issuer, "another-$subject", email))
        assertEquals(email, assertNotNull(users.read(id)).email)

        users.setDisabledFeatures(id, OPT_IN_FEATURES - Feature.MFA)
        assertEquals(SsoLookup.LinkRefused, users.resolveSsoIdentity(issuer, subject, email))
        users.setDisabledFeatures(id, OPT_IN_FEATURES)
        val eligibleAgain = assertIs<SsoLookup.Existing>(users.resolveSsoIdentity(issuer, subject, email))
        assertEquals(2L, eligibleAgain.authVersion)

        users.setDeactivated(id, true)
        assertEquals(SsoLookup.LinkRefused, users.resolveSsoIdentity(issuer, subject, email))
    }

    @Test
    fun `promotion revokes the existing SSO version and demotion cannot restore it`() = testApplication {
        usePostgresTestcontainer()
        val users = TestServices.users
        val email = uniqueEmail("sso-promoted")
        val subject = UUID.randomUUID().toString()
        val id = TestUsers.seed(email, "password-1234", roles = emptySet())
        users.update(id, assertNotNull(users.read(id)), ssoEmailLinkAllowed = true)
        val original = assertIs<SsoLookup.Linked>(users.resolveSsoIdentity(issuer, subject, email))
        val user = assertNotNull(users.read(id))
        users.update(id, user.copy(roles = setOf(UserRole.HR)))
        assertEquals(SsoLookup.LinkRefused, users.resolveSsoIdentity(issuer, subject, email))
        users.update(id, user)
        val demoted = assertIs<SsoLookup.Existing>(users.resolveSsoIdentity(issuer, subject, email))
        assertEquals(original.authVersion + 2, demoted.authVersion)
    }

    @Test
    fun `a self-service email change clears approval and cannot authorize email linking`() = testApplication {
        usePostgresTestcontainer()
        val users = TestServices.users
        val original = uniqueEmail("sso-original")
        val changed = uniqueEmail("sso-changed")
        val id = TestUsers.seed(original, "password-1234", roles = emptySet())
        users.update(id, assertNotNull(users.read(id)), ssoEmailLinkAllowed = true)
        val client = authedClient(original, "password-1234")
        val request = UserUpdateRequest(name = "Sso user", email = changed, roles = emptyList())
        val path = "/api/v1/users/$id"
        assertEquals(HttpStatusCode.Forbidden, client.put(path) {
            contentType(ContentType.Application.Json)
            setBody(request.copy(ssoEmailLinkAllowed = true))
        }.status)
        assertEquals(HttpStatusCode.NoContent, client.put(path) {
            contentType(ContentType.Application.Json)
            setBody(request)
        }.status)
        val subject = UUID.randomUUID().toString()
        assertEquals(SsoLookup.EmailApprovalRequired, users.resolveSsoIdentity(issuer, subject, changed))
        users.update(id, assertNotNull(users.read(id)), ssoEmailLinkAllowed = true)
        assertEquals(id, assertIs<SsoLookup.Linked>(users.resolveSsoIdentity(issuer, subject, changed)).userId)
    }

    @Test
    fun `passwordless users must acquire a password before adding roles or email MFA`() = testApplication {
        usePostgresTestcontainer()
        val users = TestServices.users
        val subject = UUID.randomUUID().toString()
        val user = User("Passwordless", "sso-$subject@test", null, ssoIssuer = issuer, ssoSubject = subject)
        val id = users.create(user)
        assertNull(assertNotNull(users.read(id)).passwordHash)
        assertFailsWith<ConflictException> { users.update(id, user.copy(roles = setOf(UserRole.HR))) }
        assertFailsWith<ConflictException> { users.setDisabledFeatures(id, OPT_IN_FEATURES - Feature.MFA) }
    }

    @Test
    fun `only an admin releases a soft-deleted linked subject`() = testApplication {
        usePostgresTestcontainer()
        val users = TestServices.users
        val subject = UUID.randomUUID().toString()
        val email = "sso-deleted-$subject@test"
        val id = users.create(User("Sso deleted", email, null, ssoIssuer = issuer, ssoSubject = subject))
        val adminEmail = "sso-admin-$subject@test"
        val adminId = TestUsers.seed(adminEmail, "password-1234", roles = setOf(UserRole.ADMIN))
        val regularEmail = "sso-regular-$subject@test"
        TestUsers.seed(regularEmail, "password-1234", roles = emptySet())
        val admin = authedClient(adminEmail, "password-1234")
        val regular = authedClient(regularEmail, "password-1234")
        val route = "/api/v1/users/$id/sso"

        val profile = admin.get("/api/v1/users/$id").body<UserResponse>()
        assertEquals(true, profile.sso)
        assertEquals(false, profile.hasPassword)
        users.delete(id)
        assertEquals(id, assertIs<SsoLookup.Deleted>(users.resolveSsoIdentity(issuer, subject, email)).userId)
        assertEquals(HttpStatusCode.Forbidden, regular.delete(route).status)
        assertEquals(HttpStatusCode.Forbidden, admin.delete("/api/v1/users/$adminId/sso").status)
        assertEquals(HttpStatusCode.NoContent, admin.delete(route).status)
        assertEquals(HttpStatusCode.NotFound, admin.delete(route).status)
        assertEquals(SsoLookup.Unknown, users.resolveSsoIdentity(issuer, subject, email))
    }
}
