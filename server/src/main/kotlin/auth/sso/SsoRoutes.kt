package ch.nokillswit.auth.sso

import ch.nokillswit.activity.AccountEventServiceKey
import ch.nokillswit.activity.AccountEventType
import ch.nokillswit.audit.audit
import ch.nokillswit.auth.*
import ch.nokillswit.authz.UnauthorizedException
import ch.nokillswit.infra.mail.mailAppUrl
import ch.nokillswit.plugins.JwtConfig
import ch.nokillswit.plugins.JwtConfigKey
import ch.nokillswit.plugins.normalizedPath
import ch.nokillswit.plugins.respondProblem
import ch.nokillswit.users.User
import ch.nokillswit.users.UserServiceKey
import ch.nokillswit.users.ssoAllowed
import io.ktor.http.Cookie
import io.ktor.http.CookieEncoding
import io.ktor.http.HttpStatusCode
import io.ktor.http.URLDecodeException
import io.ktor.server.application.*
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.plugins.origin
import io.ktor.server.plugins.ratelimit.RateLimitName
import io.ktor.server.plugins.ratelimit.rateLimit
import io.ktor.server.request.receive
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondRedirect
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.routing
import io.ktor.util.AttributeKey
import io.ktor.util.date.GMTDate
import java.security.MessageDigest
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.util.UUID
import kotlin.time.Duration

val SsoRuntimeKey = AttributeKey<SsoRuntime>("SsoRuntime")
class SsoRuntime(val providerHash: String)

/** Test seam for the flow's clock (cookie expiry, discovery/JWKS cache age, ID-token `exp`); production never sets it. */
val SsoClockKey = AttributeKey<Clock>("SsoClock")

/** Test seam for the logout's provider-step deadline; production never sets it ([SIGN_OUT_DEADLINE]). */
val SsoSignOutDeadlineKey = AttributeKey<Duration>("SsoSignOutDeadline")

/** Delegates to the clock a test published (read per call, after the module loaded); the system UTC clock otherwise. */
private class SeamClock(private val application: Application) : Clock() {
    private fun delegate(): Clock = application.attributes.getOrNull(SsoClockKey) ?: systemUTC()

    override fun getZone(): ZoneId = delegate().zone

    override fun withZone(zone: ZoneId): Clock = delegate().withZone(zone)

    override fun instant(): Instant = delegate().instant()
}

private const val COOKIE_MAX_AGE_SECONDS = 10 * 60
private val NO_STORE_PATHS = setOf(LOGIN_OPTIONS_PATH, SSO_START_PATH, SSO_CALLBACK_PATH, SSO_EXCHANGE_PATH)

private fun providerHash(config: SsoConfig): String = MessageDigest.getInstance("SHA-256")
    .digest("${config.issuer}\u0000${config.clientId}".toByteArray())
    .joinToString("") { "%02x".format(it) }

private suspend fun JwtConfig.issueSsoResponse(
    userId: UInt,
    user: User,
    store: SsoStore,
    runtime: SsoRuntime,
    existingSessionId: String? = null,
    idToken: String? = null,
): LoginResponse {
    val session = SsoSessionClaims.Valid(existingSessionId ?: UUID.randomUUID().toString(), user.ssoVersion)
    val access = issueAccessToken(userId, user.email, user.roles, user.disabledFeatures, session)
    val refresh = issueRefreshToken(userId, user.email, user.roles, user.disabledFeatures, session)
    val expiry = maxOf(access.expiresAt, refresh.expiresAt)
    val active = if (existingSessionId == null) {
        store.createSession(session.sessionId, userId, session.version, runtime.providerHash, expiry, idToken)
    } else {
        store.renewSession(session.sessionId, userId, session.version, runtime.providerHash, expiry)
    }
    if (!active) throw UnauthorizedException("Session expired or revoked — sign in again")
    return LoginResponse(
        access.token, access.expiresAt, refresh.token, refresh.expiresAt, userId,
        user.roles.sortedBy { it.name }, user.disabledFeatures.sortedBy { it.name }, user.language,
        hasPassword = user.passwordHash != null,
    )
}

fun Application.configureSso() {
    val config = SsoConfig.fromConfig(environment.config, developmentMode, mailAppUrl())
    intercept(ApplicationCallPipeline.Setup) {
        if (call.request.normalizedPath() in NO_STORE_PATHS) call.response.header("Cache-Control", "no-store")
    }
    routing {
        get(LOGIN_OPTIONS_PATH) { call.respond(LoginOptionsResponse(config?.let { SsoOption(it.label) })) }
    }
    if (config == null) {
        log.info("SSO login disabled (sso.enabled=false)")
        return
    }
    config.bootWarnings().forEach(log::warn)
    val runtime = SsoRuntime(providerHash(config))
    attributes.put(SsoRuntimeKey, runtime)
    val store = attributes[SsoStoreKey]
    val users = attributes[UserServiceKey]
    val jwt = attributes[JwtConfigKey]
    val http by lazy { attributes.getOrNull(SsoHttpKey) ?: BoundedSsoHttp(config.allowHttp) }
    val clock = SeamClock(this)
    val discovery = SsoDiscovery(config, { http }, onWarn = log::warn, clock = clock::millis)
    val stateCookie = SsoStateCookie(jwt.secret, clock)
    val flow = SsoFlow(
        config, { http }, discovery, IdTokenVerifier(config, discovery, { http }, clock), stateCookie,
        store, SsoAccounts(users), onUnexpected = { log.warn("SSO flow failed unexpectedly ({})", it.javaClass.name) },
        signOutDeadline = { attributes.getOrNull(SsoSignOutDeadlineKey) ?: SIGN_OUT_DEADLINE },
    )
    attributes.put(ProviderSignOutKey, ProviderSignOut(flow::endSessionUrl))

    val secure = !developmentMode
    val cookieName = ssoCookieName(secure)
    fun attemptCookie(value: String, maxAge: Int, expires: GMTDate? = null) = Cookie(
        name = cookieName, value = value, maxAge = maxAge, expires = expires, path = "/",
        secure = secure, httpOnly = true, extensions = mapOf("SameSite" to "Lax"),
    )
    fun ApplicationCall.setAttemptCookie(value: String) = response.cookies.append(attemptCookie(value, COOKIE_MAX_AGE_SECONDS))
    fun ApplicationCall.clearAttemptCookie() = response.cookies.append(attemptCookie("", 0, GMTDate.START))
    // RAW, never Ktor's default URI decoding: the signed value is base64url (nothing to decode), and a client-sent `%`
    // would otherwise throw URLDecodeException outside the SSO failure handling (ported from Toadie).
    fun ApplicationCall.readAttemptCookie(): String? = request.cookies[cookieName, CookieEncoding.RAW]

    routing {
        rateLimit(RateLimitName(SSO_RATE_LIMIT)) {
            get(SSO_START_PATH) {
                val attempt = flow.newAttempt()
                try {
                    val location = flow.authorizationUrl(attempt)
                    call.setAttemptCookie(flow.seal(attempt))
                    call.respondRedirect(location)
                } catch (failure: SsoFlowException) {
                    audit("login.sso_failure", "reason" to failure.reason, "host" to failure.host, "ip" to call.request.origin.remoteHost)
                    call.respondRedirect(ssoErrorLocation(failure.error))
                }
            }
            get(SSO_CALLBACK_PATH) {
                suspend fun ApplicationCall.failCallback(failure: SsoFlowException) {
                    audit(
                        "login.sso_failure", "reason" to failure.reason, "email" to failure.email,
                        "sub" to failure.subject, "host" to failure.host, "userId" to failure.userId?.toLong(),
                        "ip" to request.origin.remoteHost,
                    )
                    if (failure.clearCookie) clearAttemptCookie()
                    respondRedirect(ssoErrorLocation(failure.error))
                }
                try {
                    val query = call.request.queryParameters
                    val result = flow.callback(
                        call.readAttemptCookie(), query["code"], query["state"], query["error"],
                    )
                    call.respondRedirect("/login/sso#code=${result.code}")
                } catch (failure: SsoFlowException) {
                    call.failCallback(failure)
                } catch (_: URLDecodeException) {
                    // An undecodable query string (hand-crafted: a provider never sends one) is one more failed attempt
                    // — this operation answers a 302 for EVERY outcome (the spec's registered deviation), never a 400.
                    // A net only: today routing decodes the query first and ErrorHandling's URLDecodeException handler
                    // answers the same redirect (pinned by MalformedEscapeTest).
                    // Like the other state-check failures it leaves the valid cookie alone: a hostile page must not end a victim's attempt.
                    call.failCallback(SsoFlowException("state_invalid", SSO_ERROR_FAILED, clearCookie = false))
                }
            }
            post(SSO_EXCHANGE_PATH) {
                val request = call.receive<SsoExchangeRequest>()
                if (request.code.length > MAX_SSO_HANDOFF_CODE_LENGTH) {
                    throw BadRequestException("code must be at most $MAX_SSO_HANDOFF_CODE_LENGTH characters")
                }
                val ip = call.request.origin.remoteHost
                fun reject(): Nothing {
                    audit("login.sso_failure", "reason" to "handoff_invalid", "ip" to ip)
                    throw UnauthorizedException("Invalid or expired sign-in code")
                }
                val attempt = flow.open(call.readAttemptCookie()) ?: reject()
                val handoff = store.consumeHandoff(request.code, bindHash(attempt.bind)) ?: reject()
                call.clearAttemptCookie()
                val user = users.read(handoff.userId)
                if (user == null || user.ssoVersion != handoff.ssoVersion || !user.ssoAllowed) reject()
                val response = try {
                    jwt.issueSsoResponse(handoff.userId, user, store, runtime, idToken = handoff.idToken)
                } catch (_: SsoStore.CapacityExceededException) {
                    audit("login.sso_failure", "reason" to "session_capacity", "userId" to handoff.userId.toLong(), "ip" to ip)
                    call.respondProblem(HttpStatusCode.ServiceUnavailable, "Single sign-on is temporarily unavailable")
                    return@post
                } catch (_: UnauthorizedException) {
                    // createSession's eligibility lock: the account lost eligibility (role, deactivation, MFA flag,
                    // a version bump) between the hand-off read above and the session insert.
                    audit("login.sso_failure", "reason" to "session_ineligible", "userId" to handoff.userId.toLong(), "ip" to ip)
                    throw UnauthorizedException("Invalid or expired sign-in code")
                }
                users.updateLastLoginAt(handoff.userId)
                call.application.attributes[AccountEventServiceKey]
                    .record(handoff.userId, AccountEventType.SIGNED_IN, mapOf("sso" to "true"))
                audit("login.sso_success", "userId" to handoff.userId.toLong(), "outcome" to handoff.outcome.wire)
                call.respond(HttpStatusCode.OK, response)
            }
        }
    }
}

/** Used by `/refresh` to preserve an SSO family without exposing route-private issuance details. */
internal suspend fun JwtConfig.refreshSsoResponse(
    userId: UInt,
    user: User,
    sessionId: String,
    store: SsoStore,
    runtime: SsoRuntime,
): LoginResponse = issueSsoResponse(userId, user, store, runtime, existingSessionId = sessionId)
