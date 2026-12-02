package ch.nokillswit.users

import ch.nokillswit.authz.ConflictException
import ch.nokillswit.dictionaries.DEFAULT_LANGUAGE
import ch.nokillswit.dictionaries.Dictionary
import ch.nokillswit.dictionaries.DictionaryEntry
import ch.nokillswit.dictionaries.DictionaryService
import ch.nokillswit.infra.db.containsNormalized
import ch.nokillswit.infra.db.decodeParams
import ch.nokillswit.infra.paging.PageRequest
import ch.nokillswit.infra.paging.applyPaging
import ch.nokillswit.teams.TeamRef
import ch.nokillswit.teams.TeamService
import ch.nokillswit.teams.teamMembershipsByUserIds
import ch.nokillswit.teams.transitiveSubordinateIds
import io.ktor.server.plugins.BadRequestException
import io.ktor.util.AttributeKey
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.flow.toSet
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.core.dao.id.UIntIdTable
import org.jetbrains.exposed.v1.core.vendors.ForUpdateOption
import org.jetbrains.exposed.v1.r2dbc.*
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction
import org.jetbrains.exposed.v1.r2dbc.R2dbcDatabase

val UserServiceKey = AttributeKey<UserService>("UserService")

/** One user's resolved career profile — the /teams/members list enrichment payload. */
data class CareerProfile(
    val careerPath: DictionaryEntry?,
    val careerSpecialization: DictionaryEntry?,
    val seniorityLevel: DictionaryEntry?,
)

data class UserListFilter(
    /** Repeated-key `IN` (API-LIST-004): exactly these user ids — the drill-down headings' name lookup (v4.15.0). */
    val ids: Set<UInt>? = null,
    val name: String? = null,
    val email: String? = null,
    /** Has-role filter: only users holding this additional role. */
    val role: UserRole? = null,
    /** Repeated-key `IN` (API-LIST-004): members of ANY of these teams. */
    val teamIds: Set<UInt>? = null,
    /** Strict-boolean status filter: only deactivated (true) or only active (false) accounts. */
    val deactivated: Boolean? = null,
    /**
     * Feature-flag state filter — the pair travels together (the route 400s a lone half):
     * [feature] names the flag, [featureEnabled] picks users who have it enabled (true,
     * no disabled row) or disabled (false, a disabled row exists).
     */
    val feature: Feature? = null,
    val featureEnabled: Boolean? = null,
    /** Substring filter on the unique id (V59), accent-insensitive like name/email. */
    val uniqueId: String? = null,
    /** Strict-boolean presence filter: only users missing a unique id (true) or having one (false). */
    val uniqueIdMissing: Boolean? = null,
)

data class UserListResult(
    val items: List<UserResponse>,
    val total: Long,
)

private val SORTABLE_COLUMNS: Map<String, Column<*>> = mapOf(
    "id" to UserService.Users.id,
    "name" to UserService.Users.name,
    "email" to UserService.Users.email,
    "uniqueId" to UserService.Users.uniqueId,
)

class UserService(val database: R2dbcDatabase) {
    object Users : UIntIdTable() {
        val name = varchar("name", length = 50)
        // Uniqueness is enforced by a partial unique index (active rows only) in migration V18,
        // so a soft-deleted user frees its email. Exposed table defs are query-only (not DDL),
        // so this column carries no `.uniqueIndex()`.
        val email = varchar("email", length = 254)
        val passwordHash = varchar("password_hash", length = 255).nullable()
        val ssoIssuer = varchar("sso_issuer", length = 512).nullable()
        val ssoSubject = varchar("sso_subject", length = 255).nullable()
        val ssoVersion = long("sso_version").default(0)
        val ssoEmailLinkAllowed = bool("sso_email_link_allowed").default(false)
        val markedAsDeleted = bool("marked_as_deleted").default(false)
        // Reversible admin disable (V44) — orthogonal to the soft-delete: blocks login/refresh
        // and NEW assignments, but the user stays fully readable and keeps their email reserved.
        val deactivated = bool("deactivated").default(false)
        val passwordChangedAt = long("password_changed_at").default(0)

        // Epoch millis of the last successful login COMPLETION (V78); 0 = never — the
        // password_changed_at idiom. Stamped only by the two login-completion points in
        // auth/AuthRoutes.kt (non-MFA /login success, /login/mfa code-exchange success) —
        // never /refresh, never the MFA password step.
        val lastLoginAt = long("last_login_at").default(0)

        // The V33 career ref columns were dropped by V57 — the triple now derives from the
        // user's latest career position (users/CareerPositionService.kt).

        // (The V38 paid days-off allowance column was moved into days_off_pools by V74 —
        // the per-user paid pools, see daysoff/DaysOffService.kt.)

        // Email-notification opt-out (V51): true = in-app notifications are mirrored by email.
        val emailNotificationsEnabled = bool("email_notifications_enabled").default(true)

        // Optional unique id (V59). Like email, uniqueness is a partial unique index over
        // active rows only (uq_users_unique_id_active) — no `.uniqueIndex()` here.
        val uniqueId = varchar("unique_id", length = 50).nullable()

        // Per-user language (V61): sign-in UI language + the language of every email sent
        // to the user. No CHECK — SUPPORTED_LANGUAGES is the whitelist.
        val language = varchar("language", length = 10).default("en")
    }

    object UserRoles : Table("user_roles") {
        val userId = reference("user_id", Users)
        val role = varchar("role", length = 30)
        override val primaryKey = PrimaryKey(userId, role)
    }

    // Per-user feature flags (V46) — the DISABLED set; no row = enabled.
    object UserDisabledFeatures : Table("user_disabled_features") {
        val userId = reference("user_id", Users)
        val feature = varchar("feature", length = 30)
        override val primaryKey = PrimaryKey(userId, feature)
    }

    suspend fun create(user: User): UInt = suspendTransaction(database) {
        val newRecord = Users.insert {
            it[name] = user.name
            it[email] = user.email
            it[passwordHash] = user.passwordHash
            it[ssoIssuer] = user.ssoIssuer
            it[ssoSubject] = user.ssoSubject
            it[ssoEmailLinkAllowed] = user.ssoEmailLinkAllowed
            it[uniqueId] = user.uniqueId
            it[language] = user.language
        }
        val id = newRecord[Users.id].value
        insertRoles(id, user.roles)
        // MFA and TEAMS_NOTIFICATIONS are the two inverted-default flags (opt-in): every new user
        // starts with both disabled rows present, mirroring the V52/V85 seeds for pre-existing
        // users. All creation paths (admin create, CSV import, test seeds) funnel through here.
        OPT_IN_FEATURES.forEach { feature ->
            UserDisabledFeatures.insert {
                it[UserDisabledFeatures.userId] = id
                it[UserDisabledFeatures.feature] = feature.name
            }
        }
        id
    }

    suspend fun read(id: UInt): User? {
        return suspendTransaction(database) {
            // Materialize the row before the roles query — no nested statement
            // while the row flow is still being consumed.
            Users.selectAll()
                .where { (Users.id eq id) and active() }
                .toList()
                .singleOrNull()
                ?.toUser(rolesOf(id), featuresOf(id))
        }
    }

    suspend fun findWithIdByEmail(email: String): Pair<UInt, User>? {
        return suspendTransaction(database) {
            // Stored emails are canonical (v2.35.0, V64 backfill); folding the argument too is
            // defense-in-depth so a caller that skipped canonicalEmail still matches.
            Users.selectAll()
                .where { (Users.email eq canonicalEmail(email)) and active() }
                .toList()
                .singleOrNull()
                ?.let {
                    val id = it[Users.id].value
                    id to it.toUser(rolesOf(id), featuresOf(id))
                }
        }
    }

    /**
     * Lock the same account row as the SSO linker and session creator before inspecting
     * eligibility. Feature/role writers use this lock before changing their child tables.
     */
    private suspend fun lockedUser(predicate: () -> Op<Boolean>): ResultRow? =
        Users.selectAll()
            .where(predicate)
            .forUpdate(ForUpdateOption.PostgreSQL.ForNoKeyUpdate)
            .toList()
            .singleOrNull()

    internal suspend fun resolveSsoIdentity(issuer: String, subject: String, email: String): SsoLookup =
        suspendTransaction(database) {
            val identity = lockedUser { (Users.ssoIssuer eq issuer) and (Users.ssoSubject eq subject) }
            if (identity != null) {
                val id = identity[Users.id].value
                if (identity[Users.markedAsDeleted]) return@suspendTransaction SsoLookup.Deleted(id)
                return@suspendTransaction if (identity.toUser(rolesOf(id), featuresOf(id)).ssoAllowed) {
                    SsoLookup.Existing(id, identity[Users.ssoVersion])
                } else {
                    SsoLookup.LinkRefused
                }
            }

            val account = lockedUser { (Users.email eq canonicalEmail(email)) and active() }
                ?: return@suspendTransaction SsoLookup.Unknown
            val id = account[Users.id].value
            if (!account.toUser(rolesOf(id), featuresOf(id)).ssoAllowed) return@suspendTransaction SsoLookup.LinkRefused
            if (account[Users.ssoIssuer] != null) {
                // Another callback can link the very same identity while this one waits on the row.
                return@suspendTransaction if (account[Users.ssoIssuer] == issuer && account[Users.ssoSubject] == subject) {
                    SsoLookup.Existing(id, account[Users.ssoVersion])
                } else {
                    SsoLookup.SubjectConflict
                }
            }
            if (!account[Users.ssoEmailLinkAllowed]) return@suspendTransaction SsoLookup.EmailApprovalRequired
            Users.update({ Users.id eq id }) {
                it[ssoIssuer] = issuer
                it[ssoSubject] = subject
            }
            SsoLookup.Linked(id, account[Users.ssoVersion])
        }

    internal suspend fun unlinkSso(id: UInt): UnlinkedSsoIdentity? = suspendTransaction(database) {
        val row = lockedUser { Users.id eq id } ?: return@suspendTransaction null
        val issuer = row[Users.ssoIssuer] ?: return@suspendTransaction null
        val deleted = row[Users.markedAsDeleted]
        if (!deleted && (rolesOf(id).isNotEmpty() || Feature.MFA !in featuresOf(id))) {
            requireLocalPassword(row)
        }
        Users.update({ Users.id eq id }) {
            it[ssoIssuer] = null
            it[ssoSubject] = null
            it[ssoVersion] = row[ssoVersion] + 1
        }
        UnlinkedSsoIdentity(issuer, deleted)
    }

    private fun requireLocalPassword(row: ResultRow) {
        if (row[Users.passwordHash] == null) {
            throw ConflictException("An administrator must set a password for this account first")
        }
    }

    suspend fun update(id: UInt, user: User, ssoEmailLinkAllowed: Boolean? = null): Int = suspendTransaction(database) {
        val existing = lockedUser { (Users.id eq id) and active() } ?: return@suspendTransaction 0
        val rolesChanged = rolesOf(id) != user.roles
        val emailChanged = user.email != existing[Users.email]
        if (user.roles.isNotEmpty()) requireLocalPassword(existing)
        val affected = Users.update({ (Users.id eq id) and (Users.markedAsDeleted eq false) }) {
            it[name] = user.name
            it[email] = user.email
            it[uniqueId] = user.uniqueId
            if (rolesChanged || emailChanged) it[ssoVersion] = existing[ssoVersion] + 1
            if (emailChanged || ssoEmailLinkAllowed != null) {
                it[Users.ssoEmailLinkAllowed] = ssoEmailLinkAllowed ?: false
            }
            // Deliberately NO language write: the whole-user PUT never flips it (V61) —
            // PUT /users/{id}/language via setLanguage is the only writer after create.
            // Likewise nothing about paid days off (v2.32.0/v3.2.0): the per-user pools live
            // in days_off_pools behind PUT /days-off/allowance (a chain-manager right).
        }
        if (affected > 0) {
            // Wholesale replace — the set is tiny and this is idempotent and diff-free.
            UserRoles.deleteWhere { UserRoles.userId eq id }
            insertRoles(id, user.roles)
        }
        affected
    }

    suspend fun updatePassword(id: UInt, passwordHash: String): Int = suspendTransaction(database) {
        Users.update({ (Users.id eq id) and (Users.markedAsDeleted eq false) }) {
            it[this.passwordHash] = passwordHash
            // Invalidates outstanding refresh tokens: /refresh rejects iat < passwordChangedAt.
            it[passwordChangedAt] = System.currentTimeMillis()
            it.update(ssoVersion, ssoVersion + 1L)
        }
    }

    /**
     * Stamp a login COMPLETION (V78) — called only from the three points a login actually
     * completes (auth/AuthRoutes.kt: the non-MFA `/login` success and the `/login/mfa`
     * code-exchange success, plus the SSO code exchange in auth/sso/SsoRoutes.kt), mirroring
     * [updatePassword]. Never called from `/refresh` or the MFA password step.
     */
    suspend fun updateLastLoginAt(id: UInt): Int = suspendTransaction(database) {
        Users.update({ (Users.id eq id) and active() }) {
            it[lastLoginAt] = System.currentTimeMillis()
        }
    }

    /** Bootstrap: rotate a user's password only while they still carry [expectedHash]. */
    suspend fun rotatePasswordIfHashMatches(email: String, expectedHash: String, newHash: String): Int =
        suspendTransaction(database) {
            Users.update({ (Users.email eq email) and (Users.passwordHash eq expectedHash) and active() }) {
                it[passwordHash] = newHash
                it[passwordChangedAt] = System.currentTimeMillis()
                it.update(ssoVersion, ssoVersion + 1L)
            }
        }

    /** Bootstrap: soft-delete every active user whose email is in [emails]. */
    suspend fun softDeleteByEmails(emails: List<String>): Int = suspendTransaction(database) {
        Users.update({ (Users.email inList emails) and active() }) {
            it[markedAsDeleted] = true
        }
    }

    /**
     * Bootstrap: soft-delete every active user whose email is in [emails] AND whose password
     * hash still matches [hash] exactly — unlike [softDeleteByEmails], a real account reusing
     * one of these emails but carrying its OWN password is left completely untouched. Backs the
     * production-mode neutralization of the dev-only HR demo seed (`HR_DEMO_EMAIL` in
     * `infra/db/Bootstrap.kt`), which — unlike the V9 demo accounts — is never inserted by a
     * migration, so an email-only purge would risk soft-deleting a real pre-existing account of
     * the same address.
     */
    suspend fun softDeleteByEmailsWithPasswordHash(emails: List<String>, hash: String): Int =
        suspendTransaction(database) {
            Users.update({ (Users.email inList emails) and (Users.passwordHash eq hash) and active() }) {
                it[markedAsDeleted] = true
            }
        }

    /**
     * Bootstrap: is ANY of [emails] still an active account? The dev-only HR demo seed asks it
     * of the V9 demo accounts — a production boot soft-deletes those, so "none active" marks a
     * database that must not receive the seed.
     */
    suspend fun anyActiveWithEmails(emails: List<String>): Boolean = suspendTransaction(database) {
        Users.selectAll().where { (Users.email inList emails) and active() }.count() > 0
    }

    /** Bootstrap: how many active accounts still carry [hash] (the well-known seed password). */
    suspend fun countActiveWithPasswordHash(hash: String): Long = suspendTransaction(database) {
        Users.selectAll().where { (Users.passwordHash eq hash) and active() }.count()
    }

    /**
     * Bootstrap (dev-only HR demo seed): does ANY row — active OR soft-deleted — already exist
     * for [email]? Lets the dev-mode seed be idempotent without resurrecting an account a
     * developer deliberately deleted, which [findWithIdByEmail] (active-only) cannot answer.
     */
    suspend fun existsWithEmailAnyState(email: String): Boolean = suspendTransaction(database) {
        Users.selectAll().where { Users.email eq canonicalEmail(email) }.count() > 0
    }

    suspend fun delete(id: UInt): Int = suspendTransaction(database) {
        // Roles rows are left in place: users never hard-delete, and a restored
        // account keeps what it had.
        Users.update({ (Users.id eq id) and (Users.markedAsDeleted eq false) }) {
            it[markedAsDeleted] = true
        }
    }

    /**
     * Flip the reversible deactivation flag. Returns the affected-row count — 0 = missing or
     * soft-deleted (the route 404s); the route pre-reads to turn a same-state repeat into 409.
     */
    suspend fun setDeactivated(id: UInt, deactivated: Boolean): Int = suspendTransaction(database) {
        Users.update({ (Users.id eq id) and active() }) {
            it[Users.deactivated] = deactivated
            if (deactivated) {
                // Deactivation ends every outstanding session for good: password_changed_at is
                // the refresh cutoff (/refresh rejects iat < it, compared in whole seconds), so
                // a refresh token minted before deactivation stays dead after a REACTIVATION
                // too — the person signs in again. The cutoff is the START of the next second,
                // so a token minted in the deactivation's own second is cut off as well.
                it[passwordChangedAt] = (System.currentTimeMillis() / 1000 + 1) * 1000
                it.update(ssoVersion, ssoVersion + 1L)
            }
        }
    }

    /**
     * Wholesale-replace the user's disabled-feature set (V46). Returns 1, or 0 when the id is
     * unknown or soft-deleted (the route 404s). Idempotent — a same-set re-PUT is a no-op
     * replace, not a transition (no 409, unlike [setDeactivated]'s route).
     */
    suspend fun setDisabledFeatures(id: UInt, features: Set<Feature>): Int = suspendTransaction(database) {
        val row = lockedUser { (Users.id eq id) and active() } ?: return@suspendTransaction 0
        val mfaDisabled = Feature.MFA in features
        if (!mfaDisabled) requireLocalPassword(row)
        if (mfaDisabled != (Feature.MFA in featuresOf(id))) {
            Users.update({ Users.id eq id }) { it[ssoVersion] = row[ssoVersion] + 1 }
        }
        UserDisabledFeatures.deleteWhere { UserDisabledFeatures.userId eq id }
        features.forEach { f ->
            UserDisabledFeatures.insert {
                it[userId] = id
                it[feature] = f.name
            }
        }
        1
    }

    /**
     * Flip the email-notification opt-out (V51). Returns 1, or 0 when the id is unknown or
     * soft-deleted (the route 404s). Idempotent like [setDisabledFeatures] — a same-value
     * re-PUT is a no-op write, not a transition.
     */
    suspend fun setEmailNotifications(id: UInt, enabled: Boolean): Int = suspendTransaction(database) {
        Users.update({ (Users.id eq id) and active() }) {
            it[emailNotificationsEnabled] = enabled
        }
    }

    /**
     * Set the per-user language (V61). Returns 1, or 0 when the id is unknown or soft-deleted
     * (the route 404s). Idempotent like [setEmailNotifications]; validated by the route.
     */
    suspend fun setLanguage(id: UInt, language: String): Int = suspendTransaction(database) {
        Users.update({ (Users.id eq id) and active() }) {
            it[Users.language] = language
        }
    }

    /**
     * Which of [ids] are deactivated (active, non-soft-deleted) users — one SELECT, backing the
     * creation-time assignment blocks. Soft-deleted or unknown ids fall through to the existing
     * FK/reference validation.
     */
    suspend fun deactivatedIdsAmong(ids: Collection<UInt>): Set<UInt> {
        if (ids.isEmpty()) return emptySet()
        return suspendTransaction(database) {
            Users.select(Users.id)
                .where { (Users.id inList ids.toSet()) and (Users.deactivated eq true) and active() }
                .map { it[Users.id].value }
                .toSet()
        }
    }

    /**
     * 400 when any of [ids] is a deactivated user (the [requireActiveEntries] sibling). Callers
     * pass only NEWLY-referenced user ids — resubmitting an existing reference (a team member
     * already on the roster, an unchanged manager) is not a change and is never validated.
     */
    suspend fun requireNoDeactivatedUsers(ids: Collection<UInt>) {
        val hit = deactivatedIdsAmong(ids)
        if (hit.isNotEmpty()) {
            throw BadRequestException(
                "User ${hit.sorted().joinToString(", ")} is deactivated and cannot be newly assigned",
            )
        }
    }

    /**
     * Is [uniqueId] already held by an ACTIVE user other than [excludeId]? Backs the route
     * pre-check that turns a clash into a specific 409 detail; the V59 partial unique index
     * stays the race backstop (a concurrent write still lands as the generic 23505 → 409).
     */
    suspend fun uniqueIdInUse(uniqueId: String, excludeId: UInt? = null): Boolean =
        suspendTransaction(database) {
            var predicate: Op<Boolean> = (Users.uniqueId eq uniqueId) and active()
            excludeId?.let { predicate = predicate and (Users.id neq it) }
            Users.select(Users.id).where { predicate }.toList().isNotEmpty()
        }

    /**
     * [callerId]/[callerSeesAllSeniority] drive the v2.25.0 seniority-visibility rule: the
     * resolved `seniorityLevel` is blanked on every row outside the caller's transitive
     * management chain (plus the caller's own row), unless the caller is HR (the route passes
     * `isHr()`). Career path/specialization stay public — only the third field is private.
     */
    suspend fun list(
        filter: UserListFilter,
        paging: PageRequest,
        callerId: UInt,
        callerSeesAllSeniority: Boolean,
    ): UserListResult =
        suspendTransaction(database) {
            // One chain walk per page, same transaction as the row select (the pyramidRows idiom).
            val seniorityVisible: Set<UInt>? =
                if (callerSeesAllSeniority) null else transitiveSubordinateIds(callerId) + callerId
            val predicate: Op<Boolean> = buildPredicate(filter) and active()
            val total = Users.selectAll().where { predicate }.count()
            val rows = Users.selectAll()
                .where { predicate }
                .applyPaging(paging, SORTABLE_COLUMNS)
                .map { row ->
                    ListRow(
                        id = row[Users.id].value,
                        name = row[Users.name],
                        email = row[Users.email],
                        deactivated = row[Users.deactivated],
                        emailNotificationsEnabled = row[Users.emailNotificationsEnabled],
                        uniqueId = row[Users.uniqueId],
                        language = row[Users.language],
                    )
                }
                .toList()
            // One grouped query per aspect for the whole page — no per-row lookups.
            val rolesByUser = rolesByUserIds(rows.map { it.id })
            val featuresByUser = disabledFeaturesByUserIds(rows.map { it.id })
            val teamsByUser = teamRefsByUserIds(rows.map { it.id })
            val profiles = currentProfilesByUserIds(rows.map { it.id }.toSet())
            val items = rows.map { row ->
                UserResponse(
                    id = row.id,
                    name = row.name,
                    email = row.email,
                    roles = rolesByUser[row.id].orEmpty().sortedBy { r -> r.name },
                    careerPath = profiles[row.id]?.careerPath,
                    careerSpecialization = profiles[row.id]?.careerSpecialization,
                    seniorityLevel = profiles[row.id]?.seniorityLevel
                        ?.takeIf { seniorityVisible == null || row.id in seniorityVisible },
                    deactivated = row.deactivated,
                    disabledFeatures = featuresByUser[row.id].orEmpty().sortedBy { f -> f.name },
                    emailNotificationsEnabled = row.emailNotificationsEnabled,
                    uniqueId = row.uniqueId,
                    language = row.language,
                    teams = teamsByUser[row.id].orEmpty(),
                    // Deliberately NOT added to the list endpoint (v3.9.1) — the feature
                    // targets the single-user view/card, not the admin users list.
                    lastLoginAt = null,
                )
            }
            UserListResult(items = items, total = total)
        }

    /** Intermediate page row — materialized before the grouped roles/entries queries run. */
    private data class ListRow(
        val id: UInt,
        val name: String,
        val email: String,
        val deactivated: Boolean,
        val emailNotificationsEnabled: Boolean,
        val uniqueId: String?,
        val language: String,
    )

    // Soft-delete ONLY — deactivated users must stay readable everywhere (their historical
    // data renders with unchanged rights); never fold Users.deactivated into this predicate.
    private fun active(): Op<Boolean> = Users.markedAsDeleted eq false

    /** Must run inside a transaction. */
    private suspend fun rolesOf(id: UInt): Set<UserRole> =
        UserRoles.selectAll()
            .where { UserRoles.userId eq id }
            .map { UserRole.valueOf(it[UserRoles.role]) }
            .toSet()

    /** Must run inside a transaction. */
    private suspend fun rolesByUserIds(ids: List<UInt>): Map<UInt, List<UserRole>> =
        if (ids.isEmpty()) emptyMap()
        else UserRoles.selectAll()
            .where { UserRoles.userId inList ids }
            .toList()
            .groupBy({ it[UserRoles.userId].value }, { UserRole.valueOf(it[UserRoles.role]) })

    /** `Feature.valueOf` would throw on an unrecognized stored name (a rolled-back deployment
     *  reading a row a newer build wrote, or a removed feature never migrated away) — see
     *  "the RULE" in `.claude/docs/features/migrations.md` (v3.25.3). */
    private fun knownFeatureOrNull(name: String): Feature? = Feature.entries.firstOrNull { it.name == name }

    /** Must run inside a transaction. The open-set rule (v3.25.3): [UserDisabledFeatures.feature]
     *  holds the enum's NAME, so a row seeded/PUT under a name a later build removed drops
     *  silently here (never a fatal `IllegalArgumentException` on the next boot/rollback) rather
     *  than failing every read of that user. */
    private suspend fun featuresOf(id: UInt): Set<Feature> =
        UserDisabledFeatures.selectAll()
            .where { UserDisabledFeatures.userId eq id }
            .mapNotNull { knownFeatureOrNull(it[UserDisabledFeatures.feature]) }
            .toSet()

    /** Must run inside a transaction. See [featuresOf]'s open-set doc. */
    private suspend fun disabledFeaturesByUserIds(ids: List<UInt>): Map<UInt, List<Feature>> =
        if (ids.isEmpty()) emptyMap()
        else UserDisabledFeatures.selectAll()
            .where { UserDisabledFeatures.userId inList ids }
            .toList()
            .mapNotNull { row ->
                val feature = knownFeatureOrNull(row[UserDisabledFeatures.feature]) ?: return@mapNotNull null
                row[UserDisabledFeatures.userId].value to feature
            }
            .groupBy({ it.first }, { it.second })

    /**
     * (userId → member-of team refs) for a page of ids: non-deleted teams only, name-ascending
     * per user. Membership only (roster semantics — managing a team does not list it here).
     * Must run inside a transaction.
     */
    private suspend fun teamRefsByUserIds(ids: List<UInt>): Map<UInt, List<TeamRef>> =
        teamMembershipsByUserIds(ids.toSet()).mapValues { (_, edges) -> edges.map { it.team } }

    /** Must run inside a transaction. */
    private suspend fun insertRoles(id: UInt, roles: Set<UserRole>) {
        roles.forEach { r ->
            UserRoles.insert {
                it[UserRoles.userId] = id
                it[UserRoles.role] = r.name
            }
        }
    }

    private fun buildPredicate(filter: UserListFilter): Op<Boolean> {
        var op: Op<Boolean> = Op.TRUE
        filter.ids?.let { op = op and (Users.id inList it) }
        filter.name?.takeIf { it.isNotBlank() }?.let {
            op = op and (Users.name.containsNormalized(it))
        }
        filter.email?.takeIf { it.isNotBlank() }?.let {
            op = op and (Users.email.containsNormalized(it))
        }
        filter.role?.let {
            val holders = UserRoles.select(UserRoles.userId).where { UserRoles.role eq it.name }
            op = op and (Users.id inSubQuery holders)
        }
        filter.teamIds?.let {
            val memberUserIds = TeamService.TeamMembers
                .select(TeamService.TeamMembers.userId)
                .where { TeamService.TeamMembers.teamId inList it }
            op = op and (Users.id inSubQuery memberUserIds)
        }
        filter.deactivated?.let {
            op = op and (Users.deactivated eq it)
        }
        filter.uniqueId?.takeIf { it.isNotBlank() }?.let {
            op = op and (Users.uniqueId.containsNormalized(it))
        }
        filter.uniqueIdMissing?.let {
            op = op and if (it) Users.uniqueId.isNull() else Users.uniqueId.isNotNull()
        }
        filter.feature?.let { f ->
            // The route guarantees featureEnabled is non-null whenever feature is set.
            val disabled = UserDisabledFeatures
                .select(UserDisabledFeatures.userId)
                .where { UserDisabledFeatures.feature eq f.name }
            op = op and if (filter.featureEnabled == false) {
                Users.id inSubQuery disabled
            } else {
                Users.id notInSubQuery disabled
            }
        }
        return op
    }

    private fun ResultRow.toUser(roles: Set<UserRole>, disabledFeatures: Set<Feature>) = User(
        name = this[Users.name],
        email = this[Users.email],
        passwordHash = this[Users.passwordHash],
        roles = roles,
        disabledFeatures = disabledFeatures,
        deactivated = this[Users.deactivated],
        passwordChangedAt = this[Users.passwordChangedAt],
        lastLoginAt = this[Users.lastLoginAt],
        emailNotificationsEnabled = this[Users.emailNotificationsEnabled],
        uniqueId = this[Users.uniqueId],
        language = this[Users.language],
        ssoIssuer = this[Users.ssoIssuer],
        ssoSubject = this[Users.ssoSubject],
        ssoVersion = this[Users.ssoVersion],
        ssoEmailLinkAllowed = this[Users.ssoEmailLinkAllowed],
    )

    /**
     * Resolve career-profile refs to their entries (route-side, own transaction — kept out of
     * [read] to avoid a nested statement on the row flow and to keep /refresh cheap).
     * Soft-deleted entries are INCLUDED on purpose: a referenced entry keeps resolving to its
     * retained (possibly renamed) value.
     */
    suspend fun resolveEntryRefs(vararg ids: UInt?): Map<UInt, DictionaryEntry> =
        suspendTransaction(database) { entriesByIds(ids.filterNotNull().toSet()) }

    /**
     * Batch career-profile resolution for a set of user ids (route-side enrichment — the
     * /teams/members rows and the single-user GET). Since v2.15.0 the triple derives from each
     * user's CURRENT career position — the latest active `user_career_positions` row (future
     * starts are rejected on write, so latest == current; users with no positions are absent
     * from the map). Two queries total: the position rows, then one [entriesByIds] over every
     * referenced entry. Soft-deleted entries resolve as everywhere.
     */
    suspend fun careerProfilesByUserIds(ids: Set<UInt>): Map<UInt, CareerProfile> {
        if (ids.isEmpty()) return emptyMap()
        return suspendTransaction(database) { currentProfilesByUserIds(ids) }
    }

    /**
     * Batch team memberships for the integration API (v3.0.0 — unscoped by design, see
     * integration/): the users-list `teams` enrichment exposed as its own transaction. Users
     * with no memberships are absent from the map.
     */
    suspend fun teamsByUserIds(ids: Set<UInt>): Map<UInt, List<TeamRef>> =
        if (ids.isEmpty()) emptyMap()
        else suspendTransaction(database) { teamRefsByUserIds(ids.toList()) }

    /**
     * Batch last-login lookup for the `/teams/members` enrichment (V78, v3.9.1): a page of user
     * ids to their last successful login completion (epoch ms). Users who have never logged in
     * are absent from the map — the batched-enrichment "no value" idiom, like
     * [careerProfilesByUserIds]. The route gates this the same way as `seniorityLevel`.
     */
    suspend fun lastLoginAtByUserIds(ids: Set<UInt>): Map<UInt, Long> {
        if (ids.isEmpty()) return emptyMap()
        return suspendTransaction(database) {
            Users.select(Users.id, Users.lastLoginAt)
                .where { (Users.id inList ids) and (Users.lastLoginAt neq 0L) }
                .toList()
                .associate { it[Users.id].value to it[Users.lastLoginAt] }
        }
    }

    /**
     * 400 unless every (dictionary, id) pair is an ACTIVE entry of exactly that dictionary.
     * Callers pass only NEWLY-assigned ids — resubmitting a user's current (possibly
     * soft-deleted) id is not a change and is never validated.
     */
    suspend fun requireActiveEntries(refs: List<Pair<Dictionary, UInt>>) {
        if (refs.isEmpty()) return
        suspendTransaction(database) {
            val rows = DictionaryService.Entries.selectAll()
                .where { DictionaryService.Entries.id inList refs.map { it.second }.toSet() }
                .toList()
                .associateBy { it[DictionaryService.Entries.id].value }
            refs.forEach { (dict, entryId) ->
                val row = rows[entryId]
                if (row == null ||
                    row[DictionaryService.Entries.dictionary] != dict.name ||
                    row[DictionaryService.Entries.markedAsDeleted]
                ) {
                    throw BadRequestException("$entryId is not an active ${dict.name} dictionary entry")
                }
            }
        }
    }
}

/**
 * The in-transaction core of [UserService.careerProfilesByUserIds] (a top-level `internal` since
 * v4.10.0 so the review share-candidates read can resolve the career triple inside its OWN
 * transaction — the cross-feature table-read rule). **Must run inside a transaction.**
 */
internal suspend fun currentProfilesByUserIds(ids: Set<UInt>): Map<UInt, CareerProfile> {
    if (ids.isEmpty()) return emptyMap()
    val positions = CareerPositionService.CareerPositions
        .select(
            CareerPositionService.CareerPositions.userId,
            CareerPositionService.CareerPositions.startDate,
            CareerPositionService.CareerPositions.careerPathId,
            CareerPositionService.CareerPositions.careerSpecializationId,
            CareerPositionService.CareerPositions.seniorityLevelId,
        )
        .where {
            (CareerPositionService.CareerPositions.userId inList ids) and
                (CareerPositionService.CareerPositions.markedAsDeleted eq false)
        }
        .map {
            CurrentPositionRefs(
                userId = it[CareerPositionService.CareerPositions.userId].value,
                startDate = it[CareerPositionService.CareerPositions.startDate],
                careerPathId = it[CareerPositionService.CareerPositions.careerPathId],
                careerSpecializationId = it[CareerPositionService.CareerPositions.careerSpecializationId],
                seniorityLevelId = it[CareerPositionService.CareerPositions.seniorityLevelId],
            )
        }
        .toList()
    // Latest start per user == current (strict ISO keeps the VARCHAR comparison chronological).
    val current = positions.groupBy { it.userId }.mapValues { (_, rows) -> rows.maxBy { it.startDate } }
    val entries = entriesByIds(
        current.values
            .flatMap { listOfNotNull(it.careerPathId, it.careerSpecializationId, it.seniorityLevelId) }
            .toSet(),
    )
    return current.mapValues { (_, r) ->
        CareerProfile(
            careerPath = r.careerPathId?.let { entries[it] },
            careerSpecialization = r.careerSpecializationId?.let { entries[it] },
            seniorityLevel = r.seniorityLevelId?.let { entries[it] },
        )
    }
}

private data class CurrentPositionRefs(
    val userId: UInt,
    val startDate: String,
    val careerPathId: UInt?,
    val careerSpecializationId: UInt?,
    val seniorityLevelId: UInt?,
)

/** Must run inside a transaction. Soft-deleted included — see [resolveEntryRefs]. */
private suspend fun entriesByIds(ids: Set<UInt>): Map<UInt, DictionaryEntry> =
    if (ids.isEmpty()) emptyMap()
    else DictionaryService.Entries.selectAll()
        .where { DictionaryService.Entries.id inList ids }
        .toList()
        .associate {
            it[DictionaryService.Entries.id].value to DictionaryEntry(
                id = it[DictionaryService.Entries.id].value,
                values = mapOf(DEFAULT_LANGUAGE to it[DictionaryService.Entries.valueEn]) +
                    decodeParams(it[DictionaryService.Entries.translations]),
            )
        }
