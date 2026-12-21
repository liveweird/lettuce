package ch.nokillswit

import ch.nokillswit.auth.sso.MAX_SSO_HANDOFF_CODE_LENGTH
import ch.nokillswit.auth.sso.SsoAccountRefusedException
import ch.nokillswit.auth.sso.SsoAccounts
import ch.nokillswit.auth.sso.SsoOutcome
import ch.nokillswit.auth.sso.SsoStateCookie
import ch.nokillswit.auth.sso.SsoStore
import ch.nokillswit.auth.sso.VerifiedIdToken
import ch.nokillswit.auth.sso.ssoCookieName
import ch.nokillswit.infra.crypto.FieldCipher
import ch.nokillswit.users.SsoLookup
import ch.nokillswit.users.User
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking

/**
 * The SSO attempt cookie (pure), the database-backed state/hand-off/session store (against the shared Testcontainers
 * Postgres, rows keyed on fresh users) and the account naming rules (pure, over the [SsoAccounts] seam).
 */
class SsoStoresTest {

    private fun store(
        clock: () -> Long = System::currentTimeMillis,
        handoffCap: Long = 10_000,
        stateCap: Long = 10_000,
        sessionCap: Long = 100_000,
    ) = SsoStore(TestServices.database, TestServices.cipher, clock, handoffCap, stateCap, sessionCap)

    private suspend fun linkedUser(): UInt {
        val subject = "sub-${UUID.randomUUID()}"
        return seedPasswordless(uniqueEmail("sso-store"), issuer = "https://idp.test/store", subject = subject)
    }

    // ---- the attempt cookie ------------------------------------------------------------------------------------------------

    @Test
    fun `a sealed attempt opens until it expires, and carries random secrets`() {
        val clock = MovableClock()
        val cookie = SsoStateCookie("a-secret", clock)
        val attempt = cookie.newAttempt()
        val opened = assertNotNull(cookie.open(cookie.seal(attempt)))
        assertEquals(attempt.state, opened.state)
        assertEquals(attempt.nonce, opened.nonce)
        assertEquals(attempt.verifier, opened.verifier)
        assertEquals(attempt.bind, opened.bind)
        assertEquals(4, setOf(attempt.state, attempt.nonce, attempt.verifier, attempt.bind).size)
        assertNotEquals(attempt.state, cookie.newAttempt().state)
        clock.advanceSeconds(599)
        assertNotNull(cookie.open(cookie.seal(attempt)))
        clock.advanceSeconds(2)
        assertNull(cookie.open(cookie.seal(attempt)))
    }

    @Test
    fun `a cookie only opens under the secret that sealed it and every malformed value opens as null`() {
        val cookie = SsoStateCookie("a-secret")
        val sealed = cookie.seal(cookie.newAttempt())
        assertNull(SsoStateCookie("another-secret").open(sealed))
        assertNull(SsoStateCookie("").open(sealed))
        assertNotNull(SsoStateCookie("").run { open(seal(newAttempt())) }, "an empty secret still works without throwing")
        listOf(null, "", "x", "a.b.c", ".", "a.", ".b", "!!!.@@@", sealed + "x", sealed.substringBefore('.') + ".", "x".repeat(5000))
            .forEach { assertNull(cookie.open(it), "value: ${it?.take(20)}") }
        // The signature check alone rejects any edit of the payload.
        val (payload, signature) = sealed.split('.')
        val edited = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString("{}".toByteArray())
        assertNull(cookie.open("$edited.$signature"))
        assertNotNull(cookie.open("$payload.$signature"))
    }

    @Test
    fun `the cookie is host-prefixed in production only`() {
        assertEquals("__Host-lettuce_sso", ssoCookieName(production = true))
        assertEquals("lettuce_sso", ssoCookieName(production = false))
    }

    // ---- the hand-off store -----------------------------------------------------------------------------------------------

    @Test
    fun `a hand-off is single-use, expires, keeps its binding, and a wrong binding does not burn it`() = runBlocking<Unit> {
        var now = System.currentTimeMillis()
        val handoffs = store(clock = { now })
        val userId = linkedUser()
        val bind = byteArrayOf(1, 2, 3)
        val code = handoffs.issueHandoff(userId, 3, bind, SsoOutcome.LINKED, "raw.id.token")
        assertEquals(MAX_SSO_HANDOFF_CODE_LENGTH, code.length, "the exchange's length bound is exactly the issued length")
        assertNull(handoffs.consumeHandoff(code, byteArrayOf(9)), "another browser's bind")
        val got = assertNotNull(handoffs.consumeHandoff(code, bind), "a bind mismatch did not burn the code (decided, pinned)")
        assertEquals(userId, got.userId)
        assertEquals(3L, got.ssoVersion)
        assertEquals(SsoOutcome.LINKED, got.outcome)
        assertEquals("raw.id.token", got.idToken)
        assertNull(handoffs.consumeHandoff(code, bind), "consumed once")
        assertNull(handoffs.consumeHandoff("unknown", bind))

        val late = handoffs.issueHandoff(userId, 0, bind, SsoOutcome.EXISTING, "t")
        now += 60_001
        assertNull(handoffs.consumeHandoff(late, bind), "expired")
        assertNotEquals(
            handoffs.issueHandoff(userId, 0, bind, SsoOutcome.CREATED, "t"),
            handoffs.issueHandoff(userId, 0, bind, SsoOutcome.CREATED, "t"),
        )
    }

    @Test
    fun `hand-off admission is capped, and an existing hand-off stays usable at capacity`() = runBlocking<Unit> {
        val userId = linkedUser()
        val bind = byteArrayOf(4)
        val code = store().issueHandoff(userId, 0, bind, SsoOutcome.CREATED, "t")
        assertFailsWith<SsoStore.CapacityExceededException> { store(handoffCap = 0).issueHandoff(userId, 0, bind, SsoOutcome.CREATED, "t") }
        assertNotNull(store(handoffCap = 0).consumeHandoff(code, bind))
    }

    @Test
    fun `a token over the retention cap is not stored, a normal one is stored enveloped and read back`() = runBlocking<Unit> {
        val userId = linkedUser()
        val bind = byteArrayOf(5)
        val handoffs = store()
        val long = handoffs.issueHandoff(userId, 0, bind, SsoOutcome.CREATED, "x".repeat(8193))
        assertNull(assertNotNull(handoffs.consumeHandoff(long, bind)).idToken)
        val exact = handoffs.issueHandoff(userId, 0, bind, SsoOutcome.CREATED, "y".repeat(8192))
        assertEquals("y".repeat(8192), assertNotNull(handoffs.consumeHandoff(exact, bind)).idToken)
    }

    // ---- single-use state ----------------------------------------------------------------------------------------------------

    @Test
    fun `a state is accepted once, forgotten when its cookie expires, and the set is bounded by evicting the oldest`() = runBlocking<Unit> {
        rawExec("DELETE FROM sso_seen_states")
        var now = 0L
        val seen = store(clock = { now }, stateCap = 3)
        assertTrue(seen.firstUseState("a", 600))
        assertFalse(seen.firstUseState("a", 600), "a repeat is refused")
        assertTrue(seen.firstUseState("b", 601))
        assertTrue(seen.firstUseState("c", 602))
        // Full: the next distinct state evicts the oldest ("a") instead of failing; eviction never refuses a login.
        assertTrue(seen.firstUseState("d", 603))
        assertTrue(seen.firstUseState("a", 604), "the evicted entry is the oldest")
        assertFalse(seen.firstUseState("d", 603))
        now = 700
        assertTrue(seen.firstUseState("d", 1300), "every entry expired with its cookie")
        rawExec("DELETE FROM sso_seen_states")
    }

    @Test
    fun `an expired state queued behind a live one is swept, so the live one is not evicted and cannot replay`() = runBlocking<Unit> {
        rawExec("DELETE FROM sso_seen_states")
        var now = 0L
        val seen = store(clock = { now }, stateCap = 2)
        assertTrue(seen.firstUseState("a", 1_000))
        assertTrue(seen.firstUseState("b", 100))
        now = 200
        assertTrue(seen.firstUseState("c", 1_000))
        assertFalse(seen.firstUseState("a", 1_000), "the live state is still remembered")
        rawExec("DELETE FROM sso_seen_states")
    }

    // ---- sessions ----------------------------------------------------------------------------------------------------------

    @Test
    fun `a session is created only for a currently eligible account at the version it was issued for`() = runBlocking<Unit> {
        val userId = linkedUser()
        val sessions = store()
        val expiry = System.currentTimeMillis() + 60_000
        assertFalse(sessions.createSession(UUID.randomUUID().toString(), userId, 5, "p".repeat(64), expiry, null), "wrong version")
        val id = UUID.randomUUID().toString()
        assertTrue(sessions.createSession(id, userId, 0, "p".repeat(64), expiry, "tok"))
        assertFailsWith<SsoStore.CapacityExceededException> {
            store(sessionCap = 0).createSession(UUID.randomUUID().toString(), userId, 0, "p".repeat(64), expiry, null)
        }
        // Eligibility is re-read under the row lock: an unlinked account cannot get one.
        val plain = TestUsers.seed(uniqueEmail("sso-store-plain"), TEST_PASSWORD, roles = emptySet())
        assertFalse(sessions.createSession(UUID.randomUUID().toString(), plain, 0, "p".repeat(64), expiry, null))
        val admin = seedPasswordless(
            uniqueEmail("sso-store-admin"), "https://idp.test/store", "a-${UUID.randomUUID()}",
            roles = setOf(ch.nokillswit.users.UserRole.ADMIN),
        )
        assertFalse(sessions.createSession(UUID.randomUUID().toString(), admin, 0, "p".repeat(64), expiry, null))
        assertEquals("tok", sessions.revokeSession(id, userId))
        assertNull(sessions.revokeSession(id, userId), "revoking twice finds nothing")
    }

    @Test
    fun `a renewal only updates a live matching row, never shortens it and can never resurrect a revoked one`() = runBlocking<Unit> {
        val userId = linkedUser()
        val sessions = store()
        val hash = "q".repeat(64)
        val expiry = System.currentTimeMillis() + 600_000
        val id = UUID.randomUUID().toString()
        assertTrue(sessions.createSession(id, userId, 0, hash, expiry, null))
        assertFalse(sessions.renewSession(id, userId, 0, "z".repeat(64), expiry + 1), "another provider")
        assertFalse(sessions.renewSession(id, userId, 1, hash, expiry + 1), "another version")
        assertTrue(sessions.renewSession(id, userId, 0, hash, expiry - 100_000))
        assertEquals(expiry, suspendRaw(id), "an earlier expiry never shortens the family")
        assertTrue(sessions.renewSession(id, userId, 0, hash, expiry + 100_000))
        assertEquals(expiry + 100_000, suspendRaw(id))
        sessions.revokeSession(id, userId)
        assertFalse(sessions.renewSession(id, userId, 0, hash, expiry + 200_000), "a revoked family stays revoked")
    }

    private suspend fun suspendRaw(id: String): Long =
        rawStrings("SELECT expires_at::text FROM sso_sessions WHERE id = '$id'").single()!!.toLong()

    // ---- the encrypted columns' backfill -------------------------------------------------------------------------------------

    @Test
    fun `a non-rotating backfill only purges expired rows, a rotating one rewrites every row under the current key`() = runBlocking<Unit> {
        wipeKeyedSsoRows()
        val userId = linkedUser()
        val oldKey = ch.nokillswit.infra.crypto.DEV_DATA_ENCRYPTION_KEY
        val newKey = "0000000000000000000000000000000000000000000000000000000000000007"
        val sessions = store()
        val id = UUID.randomUUID().toString()
        assertTrue(sessions.createSession(id, userId, 0, "r".repeat(64), System.currentTimeMillis() + 600_000, "rotate-me"))
        val code = sessions.issueHandoff(userId, 0, byteArrayOf(7), SsoOutcome.EXISTING, "rotate-me-too")
        val before = assertNotNull(rawSessionToken(id))
        assertEquals(0, sessions.encryptLegacyRows(reencryptAll = false))
        assertEquals(before, rawSessionToken(id))

        val rotating = SsoStore(TestServices.database, FieldCipher(newKey, previousKeyHex = oldKey))
        try {
            assertTrue(rotating.encryptLegacyRows(reencryptAll = true) >= 2)
            // The new key ALONE now decrypts both columns - the old key can be retired.
            assertEquals("rotate-me", FieldCipher(newKey).decrypt(assertNotNull(rawSessionToken(id))))
            val handoffRaw = rawStrings("SELECT id_token FROM sso_handoffs WHERE user_id = $userId").single()
            assertEquals("rotate-me-too", FieldCipher(newKey).decrypt(assertNotNull(handoffRaw)))
            assertNotNull(rotating.consumeHandoff(code, byteArrayOf(7)))
            // A token under a third key is dropped (a local-only sign-out), never a failed rotation.
            val foreign = FieldCipher("0000000000000000000000000000000000000000000000000000000000000008").encrypt("lost")
            rawExec("UPDATE sso_sessions SET id_token = '$foreign' WHERE id = '$id'")
            rotating.encryptLegacyRows(reencryptAll = true)
            assertEquals(null, rawSessionToken(id))
        } finally {
            // The tables are shared with every other test: put EVERY row back under the dev key (a leftover row under another
            // key would fail the next boot-time backfill's decrypt for all later tests).
            SsoStore(TestServices.database, FieldCipher(oldKey, previousKeyHex = newKey)).encryptLegacyRows(reencryptAll = true)
        }
    }

    /**
     * A rotation decrypts EVERY row of the tables, so a row another test left under a different key (the production-mode boots
     * run with a random strong key) would fail it: the key-sensitive tests own the two tables, like the telemetry tests do.
     */
    private suspend fun wipeKeyedSsoRows() {
        rawExec("DELETE FROM sso_handoffs")
        rawExec("DELETE FROM sso_sessions")
    }

    // ---- account creation rules --------------------------------------------------------------------------------------------

    private fun accounts(created: MutableList<User>, creator: suspend (User) -> UInt = { created += it; 42u }) =
        SsoAccounts({ _, _, _ -> SsoLookup.Unknown }, creator)

    private fun resolve(accounts: SsoAccounts, email: String = "ada.lovelace@example.test", name: String?) =
        runBlocking { accounts.resolve("https://idp.test", VerifiedIdToken("sub-1", email, name)) }

    @Test
    fun `a created account is a passwordless approved USER named from the claim, or the email local part`() {
        val created = mutableListOf<User>()
        val accounts = accounts(created)
        val resolved = resolve(accounts, name = "  Ada Lovelace  ")
        assertEquals(42u, resolved.userId)
        assertEquals(SsoOutcome.CREATED, resolved.outcome)
        with(created.single()) {
            assertEquals("Ada Lovelace", name)
            assertNull(passwordHash)
            assertTrue(roles.isEmpty())
            assertEquals("https://idp.test", ssoIssuer)
            assertEquals("sub-1", ssoSubject)
            assertEquals("ada.lovelace@example.test", email)
            assertTrue(ssoEmailLinkAllowed)
        }
        listOf(null, "", "   ", "Bad\u0000Name", "Tab\there").forEach { resolve(accounts, name = it) }
        assertEquals(List(5) { "ada.lovelace" }, created.drop(1).map { it.name })
        resolve(accounts, name = "N".repeat(80))
        assertEquals(50, created.last().name.length)
        resolve(accounts, email = "${"l".repeat(80)}@example.test", name = null)
        assertEquals(50, created.last().name.length)
    }

    @Test
    fun `a rejected account is a refusal, and each lookup verdict maps to its audit reason`() {
        // The name/email rules run BEFORE the insert (an over-long address the verifier did not catch), and never reach the creator.
        val invalid = assertFailsWith<SsoAccountRefusedException> {
            resolve(accounts(mutableListOf()) { error("must not create") }, email = "${"l".repeat(260)}@example.test", name = null)
        }
        assertEquals("account_invalid", invalid.reason)
        mapOf(
            SsoLookup.Deleted(7u) to "account_deleted",
            SsoLookup.LinkRefused to "link_refused",
            SsoLookup.EmailApprovalRequired to "email_approval_required",
            SsoLookup.SubjectConflict to "subject_conflict",
        ).forEach { (verdict, reason) ->
            val failure = assertFailsWith<SsoAccountRefusedException> {
                resolve(SsoAccounts({ _, _, _ -> verdict }) { error("must not create") }, name = null)
            }
            assertEquals(reason, failure.reason)
            // Only the deleted-account refusal names its row (the id an admin releases with DELETE /users/{id}/sso).
            assertEquals(if (verdict is SsoLookup.Deleted) 7u else null, failure.userId)
        }
        // The hand-off's version is the one the lookup returned, never a later read.
        resolve(SsoAccounts({ _, _, _ -> SsoLookup.Existing(1u, 5L) }) { error("no") }, name = null).let {
            assertEquals(SsoOutcome.EXISTING, it.outcome)
            assertEquals(5L, it.authVersion)
        }
        resolve(SsoAccounts({ _, _, _ -> SsoLookup.Linked(1u, 6L) }) { error("no") }, name = null).let {
            assertEquals(SsoOutcome.LINKED, it.outcome)
            assertEquals(6L, it.authVersion)
        }
    }
}
