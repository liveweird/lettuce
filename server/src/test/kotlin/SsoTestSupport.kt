package ch.nokillswit

import ch.nokillswit.auth.LoginResponse
import ch.nokillswit.auth.sso.SsoClockKey
import ch.nokillswit.auth.sso.SsoExchangeRequest
import ch.nokillswit.auth.sso.SsoHttp
import ch.nokillswit.auth.sso.SsoHttpException
import ch.nokillswit.auth.sso.SsoHttpFailure
import ch.nokillswit.auth.sso.SsoHttpKey
import ch.nokillswit.auth.sso.SsoHttpResponse
import ch.nokillswit.auth.sso.SsoSignOutDeadlineKey
import ch.nokillswit.auth.sso.SsoStore
import ch.nokillswit.users.User
import ch.nokillswit.users.UserRole
import ch.nokillswit.users.UserService
import com.auth0.jwt.JWT
import com.auth0.jwt.algorithms.Algorithm
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.http.setCookie
import io.ktor.server.testing.ApplicationTestBuilder
import java.net.URI
import java.net.URLDecoder
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.interfaces.RSAPrivateKey
import java.security.interfaces.RSAPublicKey
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.time.Duration
import kotlinx.coroutines.flow.toList
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.r2dbc.*
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction

// The SSO test harness shared by the Sso*Test classes: boot the real app against an in-process [StubIdp] (injected
// through `SsoHttpKey`) and play the browser (no redirect following, the attempt cookie carried by hand).
// Rules: `.claude/docs/security-details.md` "SSO login".

internal const val START = "/api/v1/login/sso/start"
internal const val CALLBACK = "/api/v1/login/sso/callback"
internal const val EXCHANGE = "/api/v1/login/sso/exchange"
internal const val COOKIE = "lettuce_sso"
internal const val HOST_COOKIE = "__Host-lettuce_sso"
internal const val TEST_JWT_SECRET = "sso-test-jwt-secret-0123456789abcdef"
internal const val REDIRECT_URI = "http://localhost:8080/api/v1/login/sso/callback"
internal const val TEST_PASSWORD = "password-1234"

/** A clock the test moves by hand (the `SsoClockKey` seam). */
class MovableClock(private var millis: Long = System.currentTimeMillis()) : Clock() {
    fun advanceSeconds(seconds: Long) {
        millis += seconds * 1000
    }

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId?): Clock = this

    override fun instant(): Instant = Instant.ofEpochMilli(millis)
}

/** One RSA signing key the stub publishes (or merely signs with) under [kid]. */
class StubKey(val kid: String, val pair: KeyPair) {
    val publicKey: RSAPublicKey get() = pair.public as RSAPublicKey
    val privateKey: RSAPrivateKey get() = pair.private as RSAPrivateKey

    companion object {
        private fun generate(bits: Int): KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(bits) }.generateKeyPair()

        // RSA key generation dominates a stub's cost; the pairs are test fixtures, so share them across the whole run.
        private val shared2048 = lazy { listOf(generate(2048), generate(2048), generate(2048)) }
        private val shared1024 = lazy { generate(1024) }

        /** One of three distinct shared 2048-bit pairs published as [kid]. */
        fun rsa2048(kid: String, index: Int = 0) = StubKey(kid, shared2048.value[index])

        /** A 1024-bit key: under the verifier's 2048-bit floor. */
        fun rsa1024(kid: String) = StubKey(kid, shared1024.value)
    }
}

/**
 * An in-process OIDC issuer for the SSO tests, injected as the `SsoHttp` seam: it serves discovery, the JWKS and the token
 * endpoint without a socket, plus a tiny ID-token minter. [authorize] plays the identity provider's authorization step: it
 * records the PKCE challenge, mints an ID token carrying the `nonce` of the attempt and hands back the callback query. The
 * token endpoint verifies `client_secret_basic`, the redirect URI, single use of the code and the S256 PKCE verifier, so a
 * mistake in the application's request fails the exchange, not a mock.
 */
class StubIdp(
    val clientId: String = "client-1",
    val clientSecret: String = "s3cret/with:odd+chars %",
) : SsoHttp {
    val issuer = "https://issuer.example.test/oauth2/default"

    private class Pending(val idToken: String, val challenge: String, val redirectUri: String)

    private val pending = java.util.concurrent.ConcurrentHashMap<String, Pending>()

    /** The keys the JWKS publishes; replace to rotate. */
    @Volatile
    var published: List<StubKey> = listOf(StubKey.rsa2048("kid-1"))

    /** Override the discovery document's `issuer` (a mismatch must fail the flow). */
    @Volatile
    var discoveryIssuer: String? = null

    @Volatile
    var discoveryStatus = 200

    /** Anything but 200 makes the JWKS endpoint fail (an outage after the keys were cached). */
    @Volatile
    var jwksStatus = 200

    /** Replaces (or, for null, removes) members of the discovery document, e.g. an http endpoint. */
    @Volatile
    var discoveryOverrides: Map<String, String?> = emptyMap()

    /** When set, the JWKS endpoint answers this body verbatim (crafted key defects) instead of the published keys. */
    @Volatile
    var jwksBodyOverride: String? = null

    /** When set, the token endpoint answers this (status, body) regardless of the code. */
    @Volatile
    var tokenOverride: Pair<Int, String>? = null

    /** An issuer outage: every call fails like a refused connection. */
    @Volatile
    var unreachable = false

    /** Runs at the start of every discovery request (before it answers); may suspend to play a hung issuer. */
    @Volatile
    var onDiscovery: (suspend () -> Unit)? = null

    val tokenRequests = CopyOnWriteArrayList<TokenRequest>()
    val jwksFetches = AtomicInteger()
    val discoveryFetches = AtomicInteger()

    class TokenRequest(val basicAuth: Pair<String, String>, val form: Map<String, String>)

    /** Advertises `end_session_endpoint` (the Okta shape) in the discovery document. */
    fun advertiseEndSession() {
        discoveryOverrides = discoveryOverrides + ("end_session_endpoint" to "$issuer/v1/logout")
    }

    override suspend fun getJson(url: String): SsoHttpResponse {
        failIfUnreachable()
        return when {
            url.endsWith("/.well-known/openid-configuration") -> discovery()
            url == "$issuer/v1/keys" -> jwks()
            else -> SsoHttpResponse(404, """{"error":"not_found"}""")
        }
    }

    override suspend fun postForm(url: String, fields: Map<String, String>, basicAuth: Pair<String, String>): SsoHttpResponse {
        failIfUnreachable()
        if (url != "$issuer/v1/token") return SsoHttpResponse(404, """{"error":"not_found"}""")
        tokenRequests += TokenRequest(basicAuth, fields)
        tokenOverride?.let { (status, body) -> return SsoHttpResponse(status, body) }
        val grant = pending.remove(fields["code"] ?: "")
        val verifierChallenge = fields["code_verifier"]?.let {
            Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(it.toByteArray()))
        }
        val valid = grant != null && basicAuth == (clientId to clientSecret) && fields["grant_type"] == "authorization_code" &&
            fields["redirect_uri"] == grant.redirectUri && verifierChallenge == grant.challenge
        if (grant == null || !valid) return SsoHttpResponse(400, """{"error":"invalid_grant"}""")
        return SsoHttpResponse(200, """{"token_type":"Bearer","access_token":"opaque","id_token":"${grant.idToken}"}""")
    }

    private fun failIfUnreachable() {
        if (unreachable) throw SsoHttpException(SsoHttpFailure.UNAVAILABLE, "https", URI(issuer).host)
    }

    private suspend fun discovery(): SsoHttpResponse {
        discoveryFetches.incrementAndGet()
        onDiscovery?.invoke()
        if (discoveryStatus != 200) return SsoHttpResponse(discoveryStatus, """{"error":"unavailable"}""")
        val fields = linkedMapOf(
            "issuer" to (discoveryIssuer ?: issuer),
            "authorization_endpoint" to "$issuer/v1/authorize",
            "token_endpoint" to "$issuer/v1/token",
            "jwks_uri" to "$issuer/v1/keys",
        )
        discoveryOverrides.forEach { (name, value) -> if (value == null) fields.remove(name) else fields[name] = value }
        return SsoHttpResponse(200, fields.entries.joinToString(",", "{", "}") { "\"${it.key}\":\"${it.value}\"" })
    }

    private fun jwks(): SsoHttpResponse {
        jwksFetches.incrementAndGet()
        if (jwksStatus != 200) return SsoHttpResponse(jwksStatus, """{"error":"unavailable"}""")
        jwksBodyOverride?.let { return SsoHttpResponse(200, it) }
        val enc = Base64.getUrlEncoder().withoutPadding()
        val keys = published.joinToString(",") { key ->
            val modulus = key.publicKey.modulus.toByteArray().let { if (it[0] == 0.toByte()) it.copyOfRange(1, it.size) else it }
            val n = enc.encodeToString(modulus)
            val e = enc.encodeToString(key.publicKey.publicExponent.toByteArray())
            """{"kty":"RSA","alg":"RS256","use":"sig","kid":"${key.kid}","n":"$n","e":"$e"}"""
        }
        return SsoHttpResponse(200, """{"keys":[$keys]}""")
    }

    /**
     * The provider's authorization step for the attempt in [authorizeLocation] (the start redirect): mints an ID token with the
     * attempt's nonce plus [claims] (null removes a default claim) and returns the callback query string the provider would
     * redirect back with.
     */
    fun authorize(
        authorizeLocation: String,
        claims: Map<String, Any?> = emptyMap(),
        signWith: StubKey = published.first(),
        kid: String? = signWith.kid,
        nonce: String? = null,
        rawIdToken: String? = null,
    ): String {
        val query = queryOf(authorizeLocation)
        val code = "code-" + UUID.randomUUID()
        val merged = mutableMapOf<String, Any?>(
            "iss" to issuer,
            "aud" to clientId,
            "sub" to "sub-" + UUID.randomUUID(),
            "email" to uniqueEmail("person"),
            "email_verified" to true,
            "name" to "Sso Person",
            "nonce" to (nonce ?: query.getValue("nonce")),
        )
        merged.putAll(claims)
        pending[code] = Pending(rawIdToken ?: mint(merged, signWith, kid), query.getValue("code_challenge"), query.getValue("redirect_uri"))
        return "code=$code&state=${java.net.URLEncoder.encode(query.getValue("state"), Charsets.UTF_8)}"
    }

    /** Signs [claims] (null values dropped; `iat`/`exp` default to now / +1 h) as an RS256 JWT with header [kid]. */
    fun mint(claims: Map<String, Any?>, signWith: StubKey = published.first(), kid: String? = signWith.kid): String {
        val now = System.currentTimeMillis() / 1000
        val all = mutableMapOf<String, Any?>("iat" to now, "exp" to now + 3600)
        all.putAll(claims)
        val builder = JWT.create().apply { if (kid != null) withKeyId(kid) }
        all.forEach { (name, value) ->
            when (value) {
                null -> Unit
                is String -> builder.withClaim(name, value)
                is Boolean -> builder.withClaim(name, value)
                is Long -> builder.withClaim(name, value)
                is Int -> builder.withClaim(name, value.toLong())
                is List<*> -> builder.withArrayClaim(name, value.map { it.toString() }.toTypedArray())
                else -> error("unsupported claim type for $name")
            }
        }
        return builder.sign(Algorithm.RSA256(null, signWith.privateKey))
    }

    companion object {
        /** The query parameters of an absolute URL or a `?`-led relative one. */
        fun queryOf(url: String): Map<String, String> = (URI(url).rawQuery ?: "").split('&').filter { it.isNotEmpty() }.associate {
            URLDecoder.decode(it.substringBefore('='), Charsets.UTF_8) to URLDecoder.decode(it.substringAfter('=', ""), Charsets.UTF_8)
        }
    }
}

internal class Attempt(val cookie: String, val location: String)

internal class SignIn(val attempt: Attempt, val callback: HttpResponse) {
    val location: String get() = callback.headers[HttpHeaders.Location].orEmpty()
    val code: String? get() = location.substringAfter("#code=", "").ifEmpty { null }
    val error: String? get() = location.substringAfter("#sso_error=", "").ifEmpty { null }
}

/** Boots the real app in front of [stub]; [production] flips the mode (the caller supplies the production-only overrides). */
internal suspend fun ApplicationTestBuilder.ssoApp(
    stub: StubIdp,
    vararg overrides: Pair<String, String>,
    clock: Clock? = null,
    signOutDeadline: Duration? = null,
    production: Boolean = false,
) {
    configureApp(
        "sso.enabled" to "true",
        "sso.issuer" to stub.issuer,
        "sso.clientId" to stub.clientId,
        "sso.clientSecret" to stub.clientSecret,
        "sso.redirectUri" to REDIRECT_URI,
        "jwt.secret" to TEST_JWT_SECRET,
        *overrides,
    )
    if (production) serverConfig { developmentMode = false }
    application {
        attributes.put(SsoHttpKey, stub)
        if (clock != null) attributes.put(SsoClockKey, clock)
        if (signOutDeadline != null) attributes.put(SsoSignOutDeadlineKey, signOutDeadline)
    }
    startApplication()
}

/** The overrides a production-mode boot needs on top of the SSO ones (the BootstrapTest recipe). */
internal fun productionOverrides(): Array<Pair<String, String>> = arrayOf(
    "sso.redirectUri" to "https://lettuce.example.com/api/v1/login/sso/callback",
    "http.behindProxy" to "true",
    "bootstrap.adminInitialPassword" to "rotated-${UUID.randomUUID()}",
    "jwt.secret" to "strong-${UUID.randomUUID()}",
    "security.encryption.key" to strongEncryptionKey(),
    "mail.transport" to "disabled",
    "mail.appUrl" to "https://lettuce.example.com",
)

internal fun ApplicationTestBuilder.browser(): HttpClient = createClient {
    followRedirects = false
    lettuceTestClientDefaults()
}

internal suspend fun HttpClient.start(): Attempt {
    val response = get(START)
    assertEquals(HttpStatusCode.Found, response.status)
    val cookie = response.setCookie().first { it.name == COOKIE }.value
    return Attempt(cookie, response.headers[HttpHeaders.Location].orEmpty())
}

internal suspend fun HttpClient.callback(cookie: String?, query: String): HttpResponse = get("$CALLBACK?$query") {
    cookie?.let { header(HttpHeaders.Cookie, "$COOKIE=$it") }
}

internal suspend fun HttpClient.exchange(code: String, cookie: String?): HttpResponse = post(EXCHANGE) {
    contentType(ContentType.Application.Json)
    setBody(SsoExchangeRequest(code))
    cookie?.let { header(HttpHeaders.Cookie, "$COOKIE=$it") }
}

/** start -> provider -> callback, with the claims/overrides of [authorize]. */
internal suspend fun HttpClient.signIn(
    stub: StubIdp,
    claims: Map<String, Any?> = emptyMap(),
    authorize: (Attempt) -> String = { stub.authorize(it.location, claims) },
): SignIn {
    val attempt = start()
    return SignIn(attempt, callback(attempt.cookie, authorize(attempt)))
}

internal suspend fun HttpClient.signInAndExchange(stub: StubIdp, claims: Map<String, Any?> = emptyMap()): LoginResponse {
    val result = signIn(stub, claims)
    val code = assertNotNull(result.code, "expected a success redirect, got ${result.location}")
    val response = exchange(code, result.attempt.cookie)
    assertEquals(HttpStatusCode.OK, response.status)
    return response.body()
}

internal fun assertRefused(result: SignIn, error: String) {
    assertEquals(HttpStatusCode.Found, result.callback.status)
    assertEquals("/login#sso_error=$error", result.location)
    assertNull(result.code)
}

internal fun stateOf(attempt: Attempt): String = StubIdp.queryOf(attempt.location).getValue("state")

internal fun failureOf(capture: LogCapture, reason: String) =
    capture.events.firstOrNull { it.message == "login.sso_failure" && it.hasKeyValue("reason", reason) }

/** Runs [block] with a capture on the audit logger, always detached afterwards. */
internal suspend fun <T> withAuditCapture(block: suspend (LogCapture) -> T): T {
    val capture = LogCapture("ch.nokillswit.audit")
    try {
        return block(capture)
    } finally {
        capture.detach()
    }
}

// ---- accounts ---------------------------------------------------------------------------------------------------------

internal suspend fun approveEmailLink(id: UInt) {
    TestServices.users.update(id, assertNotNull(TestServices.users.read(id)), ssoEmailLinkAllowed = true)
}

/** A password account (no role, MFA off like every new user) whose address an admin approved for email linking. */
internal suspend fun seedApproved(email: String, password: String = TEST_PASSWORD, name: String = "Test"): UInt =
    TestUsers.seed(email, password, name = name, roles = emptySet()).also { approveEmailLink(it) }

/** An account without a local password, linked to [issuer]/[subject] when [issuer] is given. */
internal suspend fun seedPasswordless(
    email: String,
    issuer: String? = null,
    subject: String? = issuer?.let { "sub-${UUID.randomUUID()}" },
    roles: Set<UserRole> = emptySet(),
    approved: Boolean = false,
): UInt = TestServices.users.create(
    User(
        "Passwordless", email, null, roles = roles, ssoIssuer = issuer, ssoSubject = subject,
        ssoEmailLinkAllowed = approved,
    ),
)

internal suspend fun forceSsoIdentity(id: UInt, issuer: String, subject: String) {
    suspendTransaction(TestServices.database) {
        UserService.Users.update({ UserService.Users.id eq id }) {
            it[UserService.Users.ssoIssuer] = issuer
            it[UserService.Users.ssoSubject] = subject
        }
    }
}

internal suspend fun rawSsoSubject(id: UInt): String? = suspendTransaction(TestServices.database) {
    UserService.Users.selectAll().where { UserService.Users.id eq id }.toList().single()[UserService.Users.ssoSubject]
}

internal suspend fun rawSsoVersion(id: UInt): Long = suspendTransaction(TestServices.database) {
    UserService.Users.selectAll().where { UserService.Users.id eq id }.toList().single()[UserService.Users.ssoVersion]
}

/** The `sid` claim of an SSO-issued token. */
internal fun sessionIdOf(token: String): String =
    assertNotNull(JWT.decode(token).getClaim("sid").asString(), "an SSO token carries sid")

internal suspend fun sessionRows(userId: UInt): Long = suspendTransaction(TestServices.database) {
    SsoStore.Sessions.selectAll().where { SsoStore.Sessions.userId eq userId }.count()
}

/** The `id_token` column exactly as stored (an `enc:v1:` envelope). */
internal suspend fun rawSessionToken(sessionId: String): String? = suspendTransaction(TestServices.database) {
    SsoStore.Sessions.selectAll().where { SsoStore.Sessions.id eq sessionId }.toList().single()[SsoStore.Sessions.idToken]
}

/** The retained provider ID token of a session, decrypted with the dev-default key the booted test app uses. */
internal suspend fun storedSessionToken(sessionId: String): String? = rawSessionToken(sessionId)?.let(TestServices.cipher::decrypt)

internal suspend fun rawExec(sql: String) {
    suspendTransaction(TestServices.database) { exec(sql) }
}

internal suspend fun rawStrings(sql: String): List<String?> = suspendTransaction(TestServices.database) {
    exec(sql) { row -> row.get(0, String::class.java) }?.toList().orEmpty()
}

// ---- session endpoints ------------------------------------------------------------------------------------------------

internal suspend fun HttpClient.logout(session: LoginResponse, withRefresh: Boolean = false): HttpResponse =
    post("/api/v1/logout") {
        header(HttpHeaders.Authorization, "Bearer ${session.token}")
        if (withRefresh) {
            contentType(ContentType.Application.Json)
            setBody(ch.nokillswit.auth.LogoutRequest(session.refreshToken))
        }
    }

internal suspend fun HttpClient.refresh(refreshToken: String): HttpResponse = post("/api/v1/refresh") {
    contentType(ContentType.Application.Json)
    setBody(ch.nokillswit.auth.RefreshRequest(refreshToken))
}

/** GET [path] with a bearer [token]; a plain conformance client, no redirects. */
internal suspend fun ApplicationTestBuilder.bearerStatus(token: String, path: String): HttpStatusCode =
    createClient { lettuceTestClientDefaults() }.get(path) { header(HttpHeaders.Authorization, "Bearer $token") }.status

internal suspend fun HttpClient.login(email: String, password: String): HttpResponse = post("/api/v1/login") {
    contentType(ContentType.Application.Json)
    setBody(ch.nokillswit.auth.LoginRequest(email, password))
}
