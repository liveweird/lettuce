package ch.nokillswit.infra.crypto

import org.jetbrains.exposed.v1.core.Column
import org.jetbrains.exposed.v1.core.dao.id.UIntIdTable

/** The encrypted text [columns] of one [table]. */
data class EncryptedColumns(val table: UIntIdTable, val columns: List<Column<out String?>>)

/**
 * A service owning columns encrypted at rest ([FieldCipher]). The bootstrap iterates every
 * implementation (the list in infra/db/Bootstrap.kt) at each boot: legacy plaintext rows are
 * encrypted once, and while a rotation previousKey is configured every row is re-encrypted
 * under the current key. Adding a newly encrypted feature = implement this and register the
 * service in the bootstrap list — do NOT remove any registration (a key rotation would strand
 * that feature's rows under the previous key; see "Encryption at rest" in
 * `.claude/docs/security.md`).
 */
interface EncryptedAtRest {
    /** A short noun for the bootstrap log line, e.g. "feedback". */
    val encryptedRowLabel: String

    /**
     * Every encrypted column the service owns — the one list both the backfill below and the
     * startup key check ([unreadableColumns]) work from. Only `SsoStore` returns none: its tables
     * are not UIntIdTables, and it runs its own backfill.
     */
    val encryptedColumns: List<EncryptedColumns>

    /**
     * Encrypt plaintext legacy rows (or, with [reencryptAll], re-encrypt every value not
     * yet under the current key). Returns the number of rows touched.
     */
    suspend fun encryptLegacyRows(reencryptAll: Boolean = false): Int
}
