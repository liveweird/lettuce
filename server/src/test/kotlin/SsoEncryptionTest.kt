package ch.nokillswit

import ch.nokillswit.auth.sso.SsoOutcome
import ch.nokillswit.auth.sso.SsoStore
import io.ktor.server.testing.testApplication
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * The provider ID tokens the SSO store keeps (`sso_handoffs.id_token` until the exchange, `sso_sessions.id_token` for the
 * life of the session, for `id_token_hint` at logout) are encrypted at rest like every other registered column: raw-column
 * assertions over the real flow, the legacy-plaintext backfill and the rotation backfill both driven by the boot list.
 */
class SsoEncryptionTest {

    private val envelope = "enc:v1:"

    private suspend fun rawHandoffTokens(userId: UInt) = rawStrings("SELECT id_token FROM sso_handoffs WHERE user_id = $userId")
    private suspend fun rawSessionTokens(userId: UInt) = rawStrings("SELECT id_token FROM sso_sessions WHERE user_id = $userId")

    @Test
    fun `the hand-off and session columns hold only the envelope, never the provider token`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = browser()
        val email = uniqueEmail("sso-enc")
        val signIn = browser.signIn(stub, mapOf("email" to email))
        val code = assertNotNull(signIn.code)
        val userId = assertNotNull(TestServices.users.findWithIdByEmail(email)).first

        val handoff = rawHandoffTokens(userId).single()
        assertNotNull(handoff)
        assertTrue(handoff.startsWith(envelope), "the hand-off stores an envelope")
        assertFalse(handoff.contains("eyJ"), "no JWT header sits in the column")
        val plaintext = TestServices.cipher.decrypt(handoff)
        assertEquals(3, plaintext.split('.').size)
        assertTrue(plaintext.startsWith("eyJ"))

        val session = browser.exchange(code, signIn.attempt.cookie)
        assertEquals(io.ktor.http.HttpStatusCode.OK, session.status)
        assertTrue(rawHandoffTokens(userId).isEmpty(), "the exchange consumed the hand-off row")
        val stored = rawSessionTokens(userId).single()
        assertNotNull(stored)
        assertTrue(stored.startsWith(envelope))
        assertFalse(stored.contains("eyJ"))
        assertEquals(plaintext, TestServices.cipher.decrypt(stored), "the session keeps the very token the callback verified")
        // Each write gets a fresh nonce: the two envelopes of one plaintext differ.
        assertNotEquals(handoff, stored)
    }

    @Test
    fun `a token too long to retain is stored as NULL, never truncated and never plaintext`() = testApplication {
        usePostgresTestcontainer()
        val userId = seedPasswordless(uniqueEmail("sso-enc-long"), issuer = "https://idp.test/enc", subject = "s-${UUID.randomUUID()}")
        val store = SsoStore(TestServices.database, TestServices.cipher)
        val id = UUID.randomUUID().toString()
        assertTrue(store.createSession(id, userId, 0, "h".repeat(64), System.currentTimeMillis() + 60_000, "z".repeat(8193)))
        assertNull(rawSessionToken(id))
    }

    @Test
    fun `a boot encrypts legacy plaintext rows in both tables`() = testApplication {
        configureApp()
        val userId = seedPasswordless(uniqueEmail("sso-enc-legacy"), issuer = "https://idp.test/enc", subject = "s-${UUID.randomUUID()}")
        val store = SsoStore(TestServices.database, TestServices.cipher)
        val sessionId = UUID.randomUUID().toString()
        assertTrue(store.createSession(sessionId, userId, 0, "h".repeat(64), System.currentTimeMillis() + 600_000, "unused"))
        val code = store.issueHandoff(userId, 0, byteArrayOf(1), SsoOutcome.EXISTING, "unused")
        // Rows as a pre-encryption build would have written them.
        rawExec("UPDATE sso_sessions SET id_token = 'plain.session.token' WHERE id = '$sessionId'")
        rawExec("UPDATE sso_handoffs SET id_token = 'plain.handoff.token' WHERE user_id = $userId")
        assertEquals("plain.session.token", rawSessionToken(sessionId))

        startApplication()

        val session = assertNotNull(rawSessionToken(sessionId))
        assertTrue(session.startsWith(envelope), "the boot backfill reached sso_sessions")
        assertEquals("plain.session.token", TestServices.cipher.decrypt(session))
        val handoff = assertNotNull(rawHandoffTokens(userId).single())
        assertTrue(handoff.startsWith(envelope), "the boot backfill reached sso_handoffs")
        assertEquals("plain.handoff.token", TestServices.cipher.decrypt(handoff))
        assertEquals("plain.handoff.token", store.consumeHandoff(code, byteArrayOf(1))?.idToken, "and it is still redeemable")
    }

    /**
     * The rotation list in `configureBootstrap` is THE registry: an entry removed strands that feature's rows under a
     * rotated-away key. (Not driven by a booted rotation: that decrypts EVERY registered service's rows in the shared
     * database, which other tests deliberately leave under their own keys; the rotation itself is pinned at the service
     * level by `SsoStoresTest`.)
     */
    @Test
    fun `the SSO store is registered in the boot-time encrypted-at-rest list`() {
        val bootstrap = java.nio.file.Files.readString(java.nio.file.Path.of("src/main/kotlin/infra/db/Bootstrap.kt"))
        val list = bootstrap.substringAfter("val encryptedAtRest: List<EncryptedAtRest> = listOf(").substringBefore("\n    )")
        assertTrue("attributes[SsoStoreKey]" in list, "SsoStore must stay in the rotation backfill list")
        assertEquals(11, list.lines().count { "attributes[" in it }, "a new encrypted service updates this count AND its own test")
    }
}
