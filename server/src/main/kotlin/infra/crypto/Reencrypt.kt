package ch.nokillswit.infra.crypto

import kotlinx.coroutines.flow.toList
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.core.dao.id.UIntIdTable
import org.jetbrains.exposed.v1.r2dbc.*
import java.security.GeneralSecurityException

// The columns parameter mixes NOT NULL (Column<String>) and nullable (Column<String?>) text
// columns; reads and writes both go through the nullable view, which only ever narrows.
@Suppress("UNCHECKED_CAST")
private fun Column<out String?>.asNullable(): Column<String?> = this as Column<String?>

/**
 * The shared encrypt-at-rest backfill body (see infra/db/Bootstrap.kt and "Encryption at
 * rest" in `.claude/docs/security.md`): a one-time wrap of the legacy plaintext values in
 * [columns] of [table], or with [reencryptAll] (key rotation) a re-wrap of every value not yet
 * under the current key. Runs INSIDE the caller's transaction (services with two encrypted
 * tables keep both backfills atomic), so callers wrap it in their own `suspendTransaction`.
 * Idempotent; returns the rewritten row count.
 *
 * Values already under the current key are left alone, so an interrupted rotation continues
 * where it stopped and a boot with a leftover previous key writes nothing. The plaintext pass
 * selects only rows where some column holds non-enveloped text (the registered content-neutral
 * `notLike "enc:v1:%"` marker predicate) and never decrypts.
 */
suspend fun FieldCipher.reencryptRows(
    table: UIntIdTable,
    columns: List<Column<out String?>>,
    reencryptAll: Boolean,
): Int {
    val scope = columns
        .map { column ->
            val c = column.asNullable()
            if (reencryptAll) c.isNotNull() else c.isNotNull() and (c notLike "${FieldCipher.PREFIX}%")
        }
        .reduce<Op<Boolean>, Op<Boolean>> { acc, op -> acc or op }
    val rows = table
        .select(listOf(table.id) + columns)
        .where { scope }
        .toList()
    return rows.count { row ->
        val rewritten = columns.map { it.asNullable() }.mapNotNull { column ->
            row[column]
                ?.takeUnless { if (reencryptAll) isUnderCurrentKey(it) else it.startsWith(FieldCipher.PREFIX) }
                ?.let { value -> column to encrypt(decrypt(value)) }
        }
        if (rewritten.isNotEmpty()) {
            table.update({ table.id eq row[table.id] }) { statement ->
                rewritten.forEach { (column, value) -> statement[column] = value }
            }
        }
        rewritten.isNotEmpty()
    }
}

/** [reencryptRows] over every table of a service; returns the total rewritten row count. */
suspend fun FieldCipher.reencryptRows(encrypted: List<EncryptedColumns>, reencryptAll: Boolean): Int =
    encrypted.sumOf { reencryptRows(it.table, it.columns, reencryptAll) }

/**
 * The startup key check (see infra/db/Bootstrap.kt): the `table.column` names among [encrypted]
 * holding a value this cipher cannot decrypt. A SAMPLE, not a full scan — the oldest and the newest
 * enveloped value of each column — so no value set is loaded, at worst one walk of the table for a
 * column that is empty throughout; that catches a wrong key and a key changed without the rotation
 * procedure, not a stray row in the middle. Runs INSIDE the caller's transaction and never returns
 * or logs a value.
 */
suspend fun FieldCipher.unreadableColumns(encrypted: List<EncryptedColumns>): List<String> =
    encrypted.flatMap { (table, columns) ->
        columns
            .filter { column -> sampleEnvelopes(table, column.asNullable()).any { !canDecrypt(it) } }
            .map { "${table.tableName}.${it.name}" }
    }

private suspend fun sampleEnvelopes(table: UIntIdTable, column: Column<String?>): List<String> {
    suspend fun first(order: SortOrder): String? = table
        .select(column)
        .where { column like "${FieldCipher.PREFIX}%" }
        .orderBy(table.id to order)
        .limit(1)
        .toList()
        .firstNotNullOfOrNull { it[column] }
    val oldest = first(SortOrder.ASC) ?: return emptyList()
    return listOfNotNull(oldest, first(SortOrder.DESC))
}

private fun FieldCipher.canDecrypt(value: String): Boolean =
    try {
        decrypt(value)
        true
    } catch (_: GeneralSecurityException) {
        false
    } catch (_: IllegalArgumentException) {
        false // not a well-formed envelope: broken base64 or truncated
    }
