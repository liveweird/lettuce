package ch.nokillswit.auth

import ch.nokillswit.activity.AccountEventServiceKey
import ch.nokillswit.activity.AccountEventType
import ch.nokillswit.audit.audit
import ch.nokillswit.authz.ForbiddenException
import ch.nokillswit.authz.TooManyRequestsException
import ch.nokillswit.authz.UnauthorizedException
import ch.nokillswit.auth.sso.SsoRuntimeKey
import ch.nokillswit.auth.sso.SsoStoreKey
import ch.nokillswit.auth.sso.refreshSsoResponse
import ch.nokillswit.infra.config.requireConfigInt
import ch.nokillswit.infra.config.MAX_DURATION_SECONDS
import ch.nokillswit.infra.config.optionalConfigInt
import ch.nokillswit.infra.config.requireConfigLong
import ch.nokillswit.infra.db.R2dbcDatabaseKey
import ch.nokillswit.infra.mail.Mailer
import ch.nokillswit.infra.mail.mailAppUrl
import ch.nokillswit.infra.mail.mailer
import ch.nokillswit.infra.mail.respondMailUnavailable
import ch.nokillswit.integration.INTEGRATION_RATE_LIMIT
import ch.nokillswit.sharing.SHARES_BATCH_RATE_LIMIT
import ch.nokillswit.sharing.SHARES_RATE_LIMIT
import ch.nokillswit.integration.apiKeyHash
import ch.nokillswit.integration.integrationBearerToken
import ch.nokillswit.notifications.Notification
import ch.nokillswit.notifications.NotificationServiceKey
import ch.nokillswit.notifications.NotificationType
import ch.nokillswit.plugins.JwtConfig
import ch.nokillswit.plugins.JwtConfigKey
import ch.nokillswit.users.Feature
import ch.nokillswit.users.MAX_EMAIL_LENGTH
import ch.nokillswit.users.User
import ch.nokillswit.users.UserRole
import ch.nokillswit.users.canonicalEmail
import ch.nokillswit.users.validateEmail
import ch.nokillswit.users.UserServiceKey
import com.auth0.jwt.JWT
import com.auth0.jwt.algorithms.Algorithm
import com.auth0.jwt.exceptions.JWTVerificationException
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.*
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.auth.authenticate
import io.ktor.server.auth.jwt.JWTPrincipal
import io.ktor.server.auth.principal
import io.ktor.server.plugins.origin
import io.ktor.server.plugins.ratelimit.RateLimit
import io.ktor.server.plugins.ratelimit.RateLimitName
import io.ktor.server.plugins.ratelimit.rateLimit
import io.ktor.server.request.receive
import io.ktor.server.request.receiveNullable
import io.ktor.server.response.respond
import io.ktor.server.routing.post
import io.ktor.server.routing.routing
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlin.time.Duration.Companion.seconds

private const val LOGIN_RATE_LIMIT = "login"
private const val REFRESH_RATE_LIMIT = "refresh"
private const val PASSWORD_RESET_RATE_LIMIT = "password-reset"
private const val MFA_RATE_LIMIT = "mfa"
internal const val SSO_RATE_LIMIT = "sso"
private const val DEFAULT_INTEGRATION_RATE_LIMIT = 120
private const val DEFAULT_SHARES_RATE_LIMIT = 60
private const val DEFAULT_SHARES_BATCH_RATE_LIMIT = 10

// The ADMIN telemetry reads' per-user bucket. Declared here, not in telemetry/, because telemetry is the top layer: nothing outside
// it may import it (TelemetryLayeringTest), while the routes there may import this name. A constant, not a knob.
internal const val TELEMETRY_RATE_LIMIT = "telemetry"
private const val TELEMETRY_REQUESTS_PER_MINUTE = 30

@Serializable
data class LoginRequest(val email: String, val password: String)

@Serializable
data class PasswordResetRequest(val email: String)

@Serializable
data class RefreshRequest(val refreshToken: String)

/**
 * The MFA branch of POST /api/v1/login (v2.4.0): credentials verified, second factor pending —
 * no tokens yet. The client sends the emailed 6-digit code with [challengeId] to
 * POST /api/v1/login/mfa to obtain the ordinary [LoginResponse].
 */
@Serializable
data class MfaChallengeResponse(
    // Literal discriminator against LoginResponse in the login 200 oneOf; @EncodeDefault
    // keeps the defaulted value on the wire.
    @OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
    @kotlinx.serialization.EncodeDefault
    val mfaRequired: Boolean = true,
    val challengeId: String,
    /** Epoch millis when the challenge (and its code) expires. */
    val expiresAt: Long,
)

@Serializable
data class MfaVerifyRequest(val challengeId: String, val code: String)

@Serializable
data class LogoutRequest(val refreshToken: String? = null)

@Serializable
class LogoutResponse(val endSessionUrl: String) {
    override fun toString(): String = "LogoutResponse"
}

@Serializable
data class LoginResponse(
    val token: String,
    val expiresAt: Long,
    val refreshToken: String,
    val refreshExpiresAt: Long,
    val userId: UInt,
    /** Additional roles of the authenticated user — empty for a regular user. */
    val roles: List<UserRole>,
    /** Per-user feature flags (V46) — the admin-disabled set; empty = full access. */
    val disabledFeatures: List<Feature>,
    /** The user's stored language (V61) — the SPA applies it to the UI on login/refresh. */
    val language: String,
    val hasPassword: Boolean = true,
)

/** Ceiling for the configurable per-minute rate-limit buckets — far above any real need. */
private const val MAX_RATE_LIMIT_PER_MINUTE = 100_000

// The refresh rejection detail per audited reason — data beside the handler, not control flow
// in it. Unlisted reasons fall through to the password-change wording (see the handler).
private val REFRESH_REJECT_MESSAGES = mapOf(
    "invalid_or_expired" to "Invalid or expired refresh token",
    "wrong_token_type" to "Not a refresh token",
    "revoked" to "Refresh token revoked",
    "malformed" to "Malformed refresh token",
    "user_gone" to "User no longer exists",
    "deactivated" to "Account is deactivated",
    "sso_disabled" to "Single sign-on is disabled",
    "sso_changed" to "Single sign-on session expired or revoked",
)

private fun JwtConfig.authResponse(
    userId: UInt,
    email: String,
    roles: Set<UserRole>,
    disabledFeatures: Set<Feature>,
    language: String,
): LoginResponse {
    val access = issueAccessToken(userId, email, roles, disabledFeatures)
    val refresh = issueRefreshToken(userId, email, roles, disabledFeatures)
    return LoginResponse(
        token = access.token,
        expiresAt = access.expiresAt,
        refreshToken = refresh.token,
        refreshExpiresAt = refresh.expiresAt,
        userId = userId,
        roles = roles.sortedBy { it.name },
        disabledFeatures = disabledFeatures.sortedBy { it.name },
        language = language,
    )
}

fun Application.configureAuthRoutes() {
    val jwtConfig = attributes[JwtConfigKey]
    val userService = attributes[UserServiceKey]
    val blocklist = attributes[TokenBlocklistServiceKey]
    // The connected R2dbcDatabase (published by configureDatabase) — reused rather than
    // opening a second connection for the DB-backed auth-state stores below (V81).
    val database = attributes[R2dbcDatabaseKey]
    // For the password-changed notification on reset (published by configureDatabase).
    val notificationService = attributes[NotificationServiceKey]
    val mailer = mailer()
    // Read per request, not captured: the sign-in history is best-effort (it never fails a login) and a
    // test replaces the service with a failing one to prove exactly that.
    fun accountEvents() = attributes[AccountEventServiceKey]

    // Per-account lockout, complementing the per-IP RateLimit below (which rotating hosts
    // sidestep): N consecutive failures for one email → locked for the configured window.
    // DB-backed since V81: replicas share the counters and a restart no longer resets them.
    val loginThrottle = LoginThrottle(
        database = database,
        threshold = requireConfigInt(environment.config, "security.lockout.threshold", min = 1),
        lockoutMillis = requireConfigLong(
            environment.config, "security.lockout.durationSeconds", min = 1, max = MAX_DURATION_SECONDS,
        ) * 1000,
    )

    // Self-service password reset: one request per submitted email per interval, uniformly
    // whether or not the account exists (the 429 carries no enumeration signal). DB-backed
    // since V81, like the lockout above.
    val resetThrottle = PasswordResetThrottle(
        database = database,
        minIntervalMillis = requireConfigLong(
            environment.config, "security.passwordReset.minIntervalSeconds", min = 1, max = MAX_DURATION_SECONDS,
        ) * 1000,
    )
    val mailAppUrl = mailAppUrl()

    // Email MFA (v2.4.0): pending challenges for MFA-enabled accounts mid-login. DB-backed
    // since V81, like the lockout above (a restart no longer invalidates a pending challenge).
    val mfaTtlSeconds = requireConfigLong(
        environment.config, "security.mfa.codeTtlSeconds", min = 1, max = MAX_DURATION_SECONDS,
    )
    val mfaChallenges = MfaChallenges(
        database = database,
        ttlMillis = mfaTtlSeconds * 1000,
        attemptCap = requireConfigInt(environment.config, "security.mfa.maxAttempts", min = 1, max = 100),
        maxPendingChallenges = requireConfigInt(
            environment.config, "security.mfa.maxPendingChallenges", min = 1, max = 100,
        ),
    )
    val mfaTtlMinutes = (mfaTtlSeconds + 59) / 60

    // Verifies signature/issuer/audience/expiry of a presented refresh token. Same secret as the
    // access-token verifier in configureSecurity; the `typ` claim is checked separately below.
    val refreshVerifier = JWT.require(Algorithm.HMAC256(jwtConfig.secret))
        .withAudience(jwtConfig.audience)
        .withIssuer(jwtConfig.issuer)
        .build()

    // The MFA half of the login handler (v2.4.0): correct credentials answered with a
    // challenge instead of tokens. Responds itself (503 fail-closed on a mail-less
    // deployment, else the challenge); the login handler returns right after calling it.
    suspend fun issueMfaChallenge(call: ApplicationCall, userId: UInt, user: User) {
        if (mailer == null) {
            // Fail closed (the password-reset 503 precedent): silently skipping the
            // second factor would downgrade security on a config change. The
            // features PUT still works, so an admin can always flip the flag back.
            audit("login.mfa_unavailable", "email" to user.email, "userId" to userId.toLong())
            call.respondMailUnavailable("multi-factor login")
            return
        }
        val challenge = when (val outcome = mfaChallenges.issue(userId)) {
            is MfaChallenges.IssueOutcome.Throttled -> {
                // Checkup #36 Tier D: too many live challenges already pending for this
                // account — no email is sent, and login.mfa_challenge is deliberately NOT
                // emitted (thrown, not respondProblem'ed — the StatusPages 429 rule).
                audit(
                    "login.mfa_throttled",
                    "ip" to call.request.origin.remoteHost,
                    "email" to user.email,
                    "userId" to userId.toLong(),
                )
                throw TooManyRequestsException(
                    "Too many pending sign-in codes for this account — wait for them to expire and try again",
                )
            }
            is MfaChallenges.IssueOutcome.Issued -> outcome.challenge
        }
        audit("login.mfa_challenge", "email" to user.email, "userId" to userId.toLong())
        // Challenge stored BEFORE responding (the user submits the code right away);
        // only the delivery is fire-and-forget, like the password-reset email.
        val app = call.application
        app.launch {
            try {
                mailer.send(
                    to = user.email,
                    subject = MFA_EMAIL_SUBJECT.of(user.language),
                    body = mfaEmailBody(user.name, challenge.code, mfaTtlMinutes, user.language),
                )
            } catch (e: Exception) {
                audit("login.mfa_send_failed", "email" to user.email, "error" to e.message)
                app.log.error("MFA code email delivery failed for ${user.email}", e)
            }
        }
        call.respond(
            MfaChallengeResponse(
                challengeId = challenge.challengeId,
                expiresAt = challenge.expiresAt,
            ),
        )
    }

    // The password-reset work that runs AFTER the uniform 202 (no timing oracle): lookup,
    // deactivated skip, generate, send-before-store, the owner notification, and the
    // completion/failure audits. Launched fire-and-forget by the handler.
    suspend fun processPasswordReset(app: Application, resetMailer: Mailer, email: String) {
        try {
            val record = userService.findWithIdByEmail(email)
            if (record == null) {
                audit("password_reset.unknown_email", "email" to email)
                return
            }
            // A deactivated account is treated like an unknown address: no new
            // password, no email. The uniform 202 already went out.
            if (record.second.deactivated) {
                audit("password_reset.deactivated", "email" to email)
                return
            }
            if (record.second.passwordHash == null) {
                audit("password_reset.sso_only", "email" to email, "userId" to record.first.toLong())
                return
            }
            val (userId, user) = record
            val newPassword = generatePassword()
            // Send FIRST, then store: a delivery failure leaves the old password
            // working; a storage failure after delivery is recoverable by retrying.
            resetMailer.send(
                to = user.email,
                subject = PASSWORD_RESET_EMAIL_SUBJECT.of(user.language),
                body = passwordResetEmailBody(user.name, newPassword, mailAppUrl, user.language),
            )
            userService.updatePassword(userId, hashPassword(newPassword))
            // The owner sees the confirmation once they sign in with the new
            // password; the `self` param drives the "reset via email" wording.
            // Minted BEFORE the completion audit so the audit event is a reliable
            // "everything happened" barrier (tests await it).
            notificationService.create(
                Notification(
                    recipientId = userId,
                    type = NotificationType.PASSWORD_CHANGED,
                    params = mapOf("self" to "reset"),
                ),
            )
            audit("password_reset.completed", "email" to user.email, "userId" to userId.toLong())
        } catch (e: Exception) {
            audit("password_reset.send_failed", "email" to email, "error" to e.message)
            app.log.error("Password-reset email delivery failed for $email", e)
        }
    }

    // Blank follows the mode (see application.yaml): production keeps the 10/min login bucket,
    // development lifts it so a single host driving many logins — the e2e suite — is not
    // throttled. The per-account lockout above is the brute-force defence in both modes.
    // Range-checked (v4.5.2): 0 or a negative value would answer every request 429.
    val loginLimit = optionalConfigInt(environment.config, "security.rateLimit.loginPerMinute", min = 1, max = MAX_RATE_LIMIT_PER_MINUTE)
        ?: if (developmentMode) 1000 else 10
    val integrationLimit = optionalConfigInt(environment.config, "integration.rateLimitPerMinute", min = 1, max = MAX_RATE_LIMIT_PER_MINUTE)
        ?: DEFAULT_INTEGRATION_RATE_LIMIT
    val sharesLimit = optionalConfigInt(environment.config, "sharing.rateLimitPerMinute", min = 1, max = MAX_RATE_LIMIT_PER_MINUTE)
        ?: DEFAULT_SHARES_RATE_LIMIT
    val sharesBatchLimit = optionalConfigInt(
        environment.config, "sharing.batchRateLimitPerMinute", min = 1, max = MAX_RATE_LIMIT_PER_MINUTE,
    ) ?: DEFAULT_SHARES_BATCH_RATE_LIMIT
    // The SSO start/callback/exchange bucket: same blank-follows-the-mode shape and range check as the login bucket.
    val ssoLimit = optionalConfigInt(environment.config, "security.rateLimit.ssoPerMinute", min = 1, max = MAX_RATE_LIMIT_PER_MINUTE)
        ?: if (developmentMode) 1000 else 30

    // Throttle login to blunt password brute-forcing, and refresh to blunt token abuse: a token
    // bucket per client host.
    install(RateLimit) {
        register(RateLimitName(LOGIN_RATE_LIMIT)) {
            rateLimiter(limit = loginLimit, refillPeriod = 60.seconds)
            requestKey { call -> call.request.origin.remoteHost }
        }
        register(RateLimitName(REFRESH_RATE_LIMIT)) {
            rateLimiter(limit = 30, refillPeriod = 60.seconds)
            requestKey { call -> call.request.origin.remoteHost }
        }
        register(RateLimitName(PASSWORD_RESET_RATE_LIMIT)) {
            rateLimiter(limit = 5, refillPeriod = 60.seconds)
            requestKey { call -> call.request.origin.remoteHost }
        }
        register(RateLimitName(MFA_RATE_LIMIT)) {
            rateLimiter(limit = 10, refillPeriod = 60.seconds)
            requestKey { call -> call.request.origin.remoteHost }
        }
        register(RateLimitName(SSO_RATE_LIMIT)) {
            rateLimiter(limit = ssoLimit, refillPeriod = 60.seconds)
            requestKey { call -> call.request.origin.remoteHost }
        }
        // The integration API's per-key bucket (v3.0.0) lives in this install because RateLimit
        // is a single application-level plugin — the routes it throttles are registered by
        // configureIntegration (which runs after this module; see integration/Integration.kt).
        // Keyed on the SHA-256 of the NORMALIZED bearer token — the same parse the auth guard
        // uses (checkup #30, A-H1: hashing the raw header let every rotated garbage header mint
        // its own fresh bucket, a limit bypass plus unbounded limiter-registry growth, while
        // case/whitespace variants of one valid key multiplied its quota). Anything that does
        // not parse to a lettuce_int_ token shares the per-host bucket.
        register(RateLimitName(INTEGRATION_RATE_LIMIT)) {
            rateLimiter(limit = integrationLimit, refillPeriod = 60.seconds)
            requestKey { call ->
                integrationBearerToken(call)?.let { apiKeyHash(it) }
                    ?: call.request.origin.remoteHost
            }
        }
        // Document sharing's single mutations (v4.8.0 — POST /shares and POST /shares/{id}/withdraw): a
        // per-CALLER bucket, since both routes are authenticated and a share fans out a
        // notification (and an email) per call. Keyed on the verified principal's userId; an
        // unauthenticated request never reaches the handler, and shares the per-host bucket here.
        register(RateLimitName(SHARES_RATE_LIMIT)) {
            rateLimiter(limit = sharesLimit, refillPeriod = 60.seconds)
            requestKey { call ->
                call.principal<JWTPrincipal>()?.payload?.getClaim("userId")?.asLong()
                    ?: call.request.origin.remoteHost
            }
        }
        // The mass share's own per-caller bucket (v4.10.0 — POST /shares/batch): one call fans out up
        // to 20 summary notices (+ email + Teams), so it gets a far smaller limit than the single
        // share and never consumes its tokens. Same keying as "shares".
        register(RateLimitName(SHARES_BATCH_RATE_LIMIT)) {
            rateLimiter(limit = sharesBatchLimit, refillPeriod = 60.seconds)
            requestKey { call ->
                call.principal<JWTPrincipal>()?.payload?.getClaim("userId")?.asLong()
                    ?: call.request.origin.remoteHost
            }
        }
        // The ADMIN telemetry reads (telemetry/TelemetryRoutes.kt), 30/min PER USER: the routes mount it INSIDE `authenticate`, so the
        // verified principal's userId is the key, as for "shares". The host fallback is unreachable there and only keeps a
        // mis-mounted bucket from throwing.
        register(RateLimitName(TELEMETRY_RATE_LIMIT)) {
            rateLimiter(limit = TELEMETRY_REQUESTS_PER_MINUTE, refillPeriod = 60.seconds)
            requestKey { call ->
                call.principal<JWTPrincipal>()?.payload?.getClaim("userId")?.asLong()
                    ?: call.request.origin.remoteHost
            }
        }
    }

    routing {
        rateLimit(RateLimitName(LOGIN_RATE_LIMIT)) {
            post("/api/v1/login") {
                val req = call.receive<LoginRequest>()
                // Canonical identity (v2.35.0, MT-001): accounts are stored under the folded
                // email, so the login lookup folds the same way — a padded or case-variant
                // submission matches its account (and keeps sharing one lockout bucket, which
                // was already folding its keys).
                val email = canonicalEmail(req.email)
                // An email longer than any account can hold (checkup #37 C1) is a 400, BEFORE the
                // reservation: `login_lockouts.email` is VARCHAR(254), so reserving one 500'd with
                // an ERROR stack. Length alone says nothing about whether an account exists, so this
                // is no enumeration signal — uniform and early like the 71-byte password rule (which answers
                // the uniform 401 instead). Only the length:
                // other malformed input (no '@', …) stays the uniform 401.
                if (email.length > MAX_EMAIL_LENGTH) {
                    throw BadRequestException("Email must be at most $MAX_EMAIL_LENGTH characters")
                }
                // Reserved BEFORE password verification (checkup #36 M1): a concurrent burst of
                // wrong-password attempts for one email must not all pass a stale "not locked
                // yet" read while every one of them is off doing its own ~100ms bcrypt — the
                // reservation is the atomic, single-upsert admission check.
                val reservation = loginThrottle.reserveAttempt(email)
                if (reservation.locked) {
                    if (reservation.tripped) audit("login.lockout", "email" to email)
                    audit("login.rejected_locked", "ip" to call.request.origin.remoteHost, "email" to email)
                    // Thrown (not respondProblem) so StatusPages marks the call handled and its
                    // generic 429 status handler cannot replace this specific detail.
                    throw TooManyRequestsException(
                        "Too many failed login attempts for this account — try again later",
                    )
                }
                val record = userService.findWithIdByEmail(email)
                // Always run one bcrypt verification for an eligible attempt. Unknown accounts
                // use the default-cost dummy hash, then still fail because no record exists.
                val passwordVerified = verifyLoginPassword(req.password, record?.second?.passwordHash)
                if (record == null || !passwordVerified) {
                    audit(
                        "login.failure",
                        "ip" to call.request.origin.remoteHost,
                        "email" to email,
                        "reason" to if (record == null) "unknown_email" else "wrong_password",
                    )
                    // This reservation's own incremented count already IS the failure count —
                    // trip the lock once it reaches the threshold (reserveAttempt's own backstop
                    // only catches a burst that overruns the threshold before this point).
                    if (reservation.failures >= loginThrottle.threshold && loginThrottle.lock(email)) {
                        audit("login.lockout", "email" to email)
                    }
                    throw UnauthorizedException("Unknown email or wrong password")
                }
                val (userId, user) = record
                // Correct password, disabled account: a distinct 403 — only reachable AFTER the
                // password verified, so it is no enumeration oracle. The reservation taken above
                // is released rather than left standing (correct credentials must not feed the
                // lockout) and rather than cleared outright (recordSuccess resets to zero, which
                // would erase prior failures a 403 attempt did not earn); a locked account still
                // answers 429 first, above.
                if (user.deactivated) {
                    loginThrottle.release(email)
                    audit("login.failure", "ip" to call.request.origin.remoteHost, "email" to email, "reason" to "deactivated")
                    throw ForbiddenException("Account is deactivated")
                }
                loginThrottle.recordSuccess(email)
                // Email MFA (opt-in via the MFA feature flag, read straight off the DB record —
                // no JWT exists yet): correct credentials answer with a challenge, not tokens.
                if (Feature.MFA !in user.disabledFeatures) {
                    issueMfaChallenge(call, userId, user)
                    return@post
                }
                audit("login.success", "ip" to call.request.origin.remoteHost, "email" to user.email, "userId" to userId.toLong())
                // A login COMPLETES here (V78, v3.9.1) — never at the MFA challenge/password
                // step above, and never on a silent /refresh.
                userService.updateLastLoginAt(userId)
                // The activity-log sign-in event, same completion point (best-effort — never fails the login).
                accountEvents().record(userId, AccountEventType.SIGNED_IN, mapOf("mfa" to "false"))
                call.respond(jwtConfig.authResponse(userId, user.email, user.roles, user.disabledFeatures, user.language))
            }
        }
        rateLimit(RateLimitName(MFA_RATE_LIMIT)) {
            // Second login step for MFA-enabled accounts: exchange the challenge id + the
            // emailed code for the ordinary token pair. Not behind `authenticate` — there is
            // no token yet.
            post("/api/v1/login/mfa") {
                val req = call.receive<MfaVerifyRequest>()
                when (val outcome = mfaChallenges.verify(req.challengeId, req.code)) {
                    is MfaChallenges.Outcome.Failure -> {
                        audit("login.mfa_failure", "ip" to call.request.origin.remoteHost, "reason" to outcome.reason)
                        // Uniform for every failure mode — a guesser learns nothing about
                        // whether the challenge exists, expired, or the code was wrong.
                        throw UnauthorizedException("Invalid or expired sign-in code")
                    }
                    is MfaChallenges.Outcome.Success -> {
                        val userId = outcome.userId
                        // One read (the /refresh precedent): the user must still exist and be
                        // active, and the pair is minted from their current roles/flags.
                        val user = userService.read(userId)
                        if (user == null) {
                            audit(
                                "login.mfa_failure",
                                "ip" to call.request.origin.remoteHost,
                                "reason" to "user_gone",
                                "userId" to userId.toLong(),
                            )
                            throw UnauthorizedException("Invalid or expired sign-in code")
                        }
                        if (user.deactivated) {
                            audit("login.failure", "ip" to call.request.origin.remoteHost, "email" to user.email, "reason" to "deactivated")
                            throw ForbiddenException("Account is deactivated")
                        }
                        audit("login.mfa_success", "email" to user.email, "userId" to userId.toLong())
                        // The MFA login COMPLETES here (V78, v3.9.1) — the password step above
                        // only issued a challenge, not a completed login.
                        userService.updateLastLoginAt(userId)
                        accountEvents().record(userId, AccountEventType.SIGNED_IN, mapOf("mfa" to "true"))
                        call.respond(jwtConfig.authResponse(userId, user.email, user.roles, user.disabledFeatures, user.language))
                    }
                }
            }
        }
        rateLimit(RateLimitName(REFRESH_RATE_LIMIT)) {
            // Not behind `authenticate`: the access token may already be expired here. Pure-sliding —
            // a fresh pair is minted and the old tokens are left to expire on their own (not revoked).
            post("/api/v1/refresh") {
                val req = call.receive<RefreshRequest>()
                fun reject(reason: String, userId: Long? = null): Nothing {
                    audit("refresh.rejected", "reason" to reason, "userId" to userId)
                    throw UnauthorizedException(
                        REFRESH_REJECT_MESSAGES[reason] ?: "Refresh token predates a password change",
                    )
                }

                val decoded = try {
                    refreshVerifier.verify(req.refreshToken)
                } catch (_: JWTVerificationException) {
                    reject("invalid_or_expired")
                }
                if (decoded.getClaim("typ").asString() != TOKEN_TYPE_REFRESH) {
                    reject("wrong_token_type")
                }
                val rawUserId = decoded.getClaim("userId").asLong()
                val ssoClaims = decoded.ssoSessionClaims()
                if (ssoClaims is SsoSessionClaims.Malformed) reject("malformed", rawUserId)
                // A refresh token without a jti could never be revoked by logout, and one without an
                // exp would never expire (v4.5.2, the bearer-side rule in plugins/Security.kt) —
                // Lettuce never mints either.
                if (decoded.expiresAt == null) reject("malformed", rawUserId)
                val jti = decoded.id ?: reject("malformed", rawUserId)
                if (blocklist.isRevoked(jti)) {
                    reject("revoked", rawUserId)
                }
                // Range-checked like the bearer side (plugins/Security.kt): a negative claim
                // must not wrap to a huge UInt.
                val userId = rawUserId?.takeIf { it in 0..UInt.MAX_VALUE.toLong() }?.toUInt()
                    ?: reject("malformed", rawUserId)
                // One read: confirm the user still exists and isn't soft-deleted, and pick up their
                // current roles/email/feature flags so changes take effect on the next refresh.
                val user = userService.read(userId)
                    ?: reject("user_gone", rawUserId)
                // read() deliberately keeps returning deactivated users (their data stays
                // readable), so deactivation needs its own rejection here — still a 401, the
                // SPA signs out on any refresh failure.
                if (user.deactivated) {
                    reject("deactivated", rawUserId)
                }
                // A password change invalidates all refresh tokens minted before it (tokens
                // without an iat claim predate this scheme and count as minted at epoch 0).
                // JWT iat has SECOND precision, so compare both sides truncated to seconds —
                // otherwise a token minted in the same second as the change is falsely rejected.
                val issuedAtSec = (decoded.issuedAt?.time ?: 0) / 1000
                if (issuedAtSec < user.passwordChangedAt / 1000) {
                    reject("predates_password_change", rawUserId)
                }
                when (ssoClaims) {
                    SsoSessionClaims.Absent -> call.respond(
                        jwtConfig.authResponse(userId, user.email, user.roles, user.disabledFeatures, user.language),
                    )
                    SsoSessionClaims.Malformed -> error("handled above")
                    is SsoSessionClaims.Valid -> {
                        val runtime = call.application.attributes.getOrNull(SsoRuntimeKey)
                            ?: reject("sso_disabled", rawUserId)
                        if (ssoClaims.version != user.ssoVersion) reject("sso_changed", rawUserId)
                        val response = try {
                            jwtConfig.refreshSsoResponse(
                                userId, user, ssoClaims.sessionId, call.application.attributes[SsoStoreKey], runtime,
                            )
                        } catch (_: UnauthorizedException) {
                            reject("sso_changed", rawUserId)
                        }
                        call.respond(response)
                    }
                }
            }
        }
        rateLimit(RateLimitName(PASSWORD_RESET_RATE_LIMIT)) {
            // Self-service reset: generate a new password and email it. Always 202 for a
            // well-formed request — existence of the account must not be observable, so the
            // actual work happens asynchronously after the response (uniform latency, no
            // timing oracle: the lookup, bcrypt hash, and SMTP round-trip all take place
            // off the request).
            post("/api/v1/password-reset") {
                // Canonical identity (v2.35.0, MT-001): fold like login, so a case-variant
                // reset request reaches its account (and keeps its one throttle bucket).
                val email = canonicalEmail(call.receive<PasswordResetRequest>().email)
                validateEmail(email)
                if (mailer == null) {
                    // mail.transport=disabled — the deployment cannot send email at all.
                    call.respondMailUnavailable("password reset")
                    return@post
                }
                if (!resetThrottle.tryAcquire(email)) {
                    audit("password_reset.throttled", "email" to email)
                    throw TooManyRequestsException(
                        "Only one password reset per minute per address — try again shortly",
                    )
                }
                audit("password_reset.requested", "email" to email)
                val app = call.application
                // Application scope, NOT the call: the (variable-cost) lookup + mail work must stay off the
                // request's coroutine context, so it neither delays the uniform 202 nor lands in the request's
                // DB metrics — the Server-Timing header is additionally never sent on anonymous responses.
                app.launch { processPasswordReset(app, mailer, email) }
                call.respond(HttpStatusCode.Accepted)
            }
        }
        authenticate {
            post("/api/v1/logout") {
                val principal = call.principal<JWTPrincipal>()!!
                val userId = principal.payload.getClaim("userId").asLong()
                    ?.takeIf { it in 0..UInt.MAX_VALUE.toLong() }?.toUInt()
                val jti = principal.payload.id
                val exp = principal.payload.expiresAt?.time ?: System.currentTimeMillis()
                if (jti != null) {
                    blocklist.revoke(jti, exp)
                }
                // Also revoke the refresh token, if the client sent it, so an explicit logout kills it
                // too (rotation leaves superseded tokens alive, but logout is a deliberate revoke).
                val body = runCatching { call.receiveNullable<LogoutRequest>() }.getOrNull()
                body?.refreshToken?.let { rt ->
                    runCatching { refreshVerifier.verify(rt) }.getOrNull()?.let { decoded ->
                        val rjti = decoded.id
                        val rexp = decoded.expiresAt?.time ?: System.currentTimeMillis()
                        if (rjti != null) blocklist.revoke(rjti, rexp)
                    }
                }
                val idToken = when (val claims = principal.payload.ssoSessionClaims()) {
                    is SsoSessionClaims.Valid -> userId?.let {
                        call.application.attributes[SsoStoreKey].revokeSession(claims.sessionId, it)
                    }
                    else -> null
                }
                val signOut = if (idToken != null) {
                    call.application.attributes.getOrNull(ProviderSignOutKey)?.endSessionUrl(idToken)
                        ?: ProviderSignOutResult.Unsupported
                } else {
                    null
                }
                audit(
                    "logout",
                    "userId" to userId?.toLong(),
                    "email" to principal.payload.getClaim("email").asString(),
                    "sso" to signOut?.auditWire,
                )
                // The activity-log sign-out event (best-effort — never fails the logout).
                // Null-safe: a token without the claim must not 500 AFTER the revoke above.
                userId?.let {
                    accountEvents().record(it, AccountEventType.SIGNED_OUT)
                }
                if (signOut is ProviderSignOutResult.Redirect) {
                    call.respond(HttpStatusCode.OK, LogoutResponse(signOut.url))
                } else {
                    call.respond(HttpStatusCode.NoContent)
                }
            }
        }
    }
}
