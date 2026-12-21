package ch.nokillswit

import ch.nokillswit.impactlog.ImpactEntryResponse
import ch.nokillswit.infra.crypto.FieldCipher
import ch.nokillswit.infra.db.HR_DEMO_EMAIL
import ch.nokillswit.perf.ENCRYPTED_COLUMNS
import ch.nokillswit.perf.ScratchDatabase
import ch.nokillswit.perf.runSeed
import ch.nokillswit.perf.smokeSeedConfig
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.http.HttpStatusCode
import io.ktor.server.config.ApplicationConfig
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The key-rotation runbook (`.claude/docs/key-rotation.md`) as whole application boots, plus the
 * startup key check of `infra/db/Bootstrap.kt`. Runs against a database of its own, filled by the
 * perf generator so that every encrypted column holds data: a rotation rewrites EVERY row of a
 * table, which must not happen to the shared container.
 */
class KeyRotationBootTest {

    @Test
    fun `a rotation re-encrypts everything, and a key that cannot read the data refuses to start`() {
        val oldKey = strongEncryptionKey()
        val newKey = strongEncryptionKey()
        val scratch = ScratchDatabase()
        scratch.create()
        try {
            runBlocking { runSeed(smokeSeedConfig(scratch, oldKey), log = {}) }
            val entryId = scratch.query("SELECT min(id)::text FROM impact_log_entries").single()
            val evidence = FieldCipher(oldKey)
                .decrypt(scratch.query("SELECT evidence FROM impact_log_entries WHERE id = $entryId").single())

            // The mistake the check exists for: the key replaced without naming the old one.
            boot(scratch, newKey) {
                assertStartupFails("DATA_ENCRYPTION_KEY does not decrypt the data already stored") { startApplication() }
            }
            assertOpensWith(oldKey, scratch)

            // Neither key opens the data: the rotation stops, and nothing is rewritten.
            boot(scratch, newKey, previous = strongEncryptionKey()) {
                assertStartupFails("Key rotation stopped") { startApplication() }
            }
            assertOpensWith(oldKey, scratch)

            // The rotation boot: reads work, and the new key ALONE opens every stored value.
            boot(scratch, newKey, previous = oldKey) {
                startApplication()
                assertEquals(evidence, readEvidence(entryId))
            }
            assertOpensWith(newKey, scratch)

            // A second boot with the leftover previous key has nothing to rewrite.
            val rotated = scratch.query("SELECT evidence FROM impact_log_entries ORDER BY id")
            boot(scratch, newKey, previous = oldKey) { startApplication() }
            assertEquals(rotated, scratch.query("SELECT evidence FROM impact_log_entries ORDER BY id"))

            // The previous key is retired.
            boot(scratch, newKey) {
                startApplication()
                assertEquals(evidence, readEvidence(entryId))
            }

            // Going back to the old key alone is refused, unless the operator turns the check off.
            boot(scratch, oldKey) {
                assertStartupFails("DATA_ENCRYPTION_KEY does not decrypt the data already stored") { startApplication() }
            }
            boot(scratch, oldKey, verify = false) { startApplication() }

            // Rolling back is a rotation in the other direction.
            boot(scratch, oldKey, previous = newKey) { startApplication() }
            assertOpensWith(oldKey, scratch)
        } finally {
            scratch.drop()
        }
    }

    @Test
    fun `the startup check names each column whose newest or oldest value does not open`() {
        val key = strongEncryptionKey()
        val foreign = FieldCipher(strongEncryptionKey()).encrypt("written under another key")
        val scratch = ScratchDatabase()
        scratch.create()
        try {
            runBlocking { runSeed(smokeSeedConfig(scratch, key), log = {}) }
            scratch.execute("UPDATE goals SET summary = '$foreign' WHERE id = (SELECT max(id) FROM goals)")
            scratch.execute("UPDATE team_kpis SET description = 'enc:v1:AAAA' WHERE id = (SELECT min(id) FROM team_kpis)")
            boot(scratch, key) {
                assertStartupFails("already stored in goals.summary, team_kpis.description.") { startApplication() }
            }
            // A malformed envelope stops a rotation with the same explanation as a foreign one.
            scratch.execute("UPDATE goals SET summary = NULL WHERE id = (SELECT max(id) FROM goals)")
            boot(scratch, key, previous = strongEncryptionKey()) {
                assertStartupFails("at least one team KPI row opens with neither") { startApplication() }
            }
            // The opt-out also gets past a legacy plaintext value beside one that does not open.
            scratch.execute(
                "UPDATE team_kpis SET summary = 'legacy plaintext' WHERE id = (SELECT min(id) FROM team_kpis)",
            )
            boot(scratch, key, verify = false) { startApplication() }
            assertEquals(emptyList(), scratch.query("SELECT summary FROM team_kpis WHERE summary NOT LIKE 'enc:v1:%'"))
        } finally {
            scratch.drop()
        }
    }

    @Test
    fun `startup gets longer than Ktor's ten seconds, so a rotation can finish`() {
        val key = "ktor.application.startupTimeoutMillis"
        val timeout = ApplicationConfig("application.yaml").property(key).getString().toLong()
        assertTrue(timeout >= 150_000, "must cover the k8s startup probe (30 x 5 s), was $timeout ms")
        // The setting is the one Ktor reads: an absurdly short one cancels the boot.
        testApplication {
            configureApp(key to "1")
            assertStartupFails("Timed out") { startApplication() }
        }
    }

    @Test
    fun `an unusable verifyExisting value names the setting`() = testApplication {
        configureApp("security.encryption.verifyExisting" to "maybe")
        assertStartupFails("DATA_ENCRYPTION_VERIFY_EXISTING") { startApplication() }
    }

    private fun boot(
        scratch: ScratchDatabase,
        key: String,
        previous: String = "",
        verify: Boolean = true,
        block: suspend ApplicationTestBuilder.() -> Unit,
    ) = testApplication {
        configureApp(
            "postgres.jdbcUrl" to scratch.jdbcUrl,
            "postgres.r2dbcUrl" to scratch.r2dbcUrl,
            "security.encryption.key" to key,
            "security.encryption.previousKey" to previous,
            "security.encryption.verifyExisting" to verify.toString(),
        )
        block()
    }

    /** An encrypted text through the API, as the HR auditor the development-mode boot seeds. */
    private suspend fun ApplicationTestBuilder.readEvidence(entryId: String): String {
        val response = authedClient(HR_DEMO_EMAIL, "changeme").get("/api/v1/impact-log/$entryId")
        assertEquals(HttpStatusCode.OK, response.status)
        return response.body<ImpactEntryResponse>().evidence
    }

    /** Every value of every encrypted column the generator fills opens with [key] alone. */
    private fun assertOpensWith(key: String, scratch: ScratchDatabase) {
        val cipher = FieldCipher(key)
        val opened = ENCRYPTED_COLUMNS.flatMap { (table, columns) -> columns.map { table to it } }.sumOf { (table, column) ->
            val values = scratch.query("SELECT $column FROM $table WHERE $column IS NOT NULL")
            values.forEach { value ->
                assertTrue(value.startsWith(FieldCipher.PREFIX), "$table.$column holds plaintext")
                assertTrue(runCatching { cipher.decrypt(value) }.isSuccess, "$table.$column holds a value under another key")
            }
            values.size
        }
        assertTrue(opened > 0, "the generator must have filled the encrypted columns")
    }
}
