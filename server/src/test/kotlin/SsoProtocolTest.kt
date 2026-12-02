package ch.nokillswit

import ch.nokillswit.auth.sso.SsoConfig
import ch.nokillswit.auth.sso.SsoConfigException
import ch.nokillswit.auth.sso.IdTokenRejectedException
import ch.nokillswit.auth.sso.IdTokenVerifier
import ch.nokillswit.auth.sso.LoginOptionsResponse
import ch.nokillswit.auth.sso.SsoDiscovery
import ch.nokillswit.auth.sso.BoundedSsoHttp
import ch.nokillswit.auth.sso.SsoHttp
import ch.nokillswit.auth.sso.SsoHttpException
import ch.nokillswit.auth.sso.SsoHttpFailure
import ch.nokillswit.auth.sso.SsoHttpResponse
import ch.nokillswit.auth.sso.SsoStateCookie
import ch.nokillswit.auth.sso.SsoStore
import ch.nokillswit.auth.sso.SsoStoreKey
import ch.nokillswit.auth.sso.SsoExchangeRequest
import ch.nokillswit.auth.sso.SsoHttpKey
import ch.nokillswit.auth.LoginResponse
import ch.nokillswit.auth.LogoutRequest
import ch.nokillswit.auth.LogoutResponse
import ch.nokillswit.auth.RefreshRequest
import ch.nokillswit.auth.SsoSessionClaims
import ch.nokillswit.auth.ssoSessionClaims
import ch.nokillswit.infra.crypto.FieldCipherKey
import ch.nokillswit.infra.db.R2dbcDatabaseKey
import ch.nokillswit.users.UserService
import com.auth0.jwt.JWT
import com.auth0.jwt.algorithms.Algorithm
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.config.MapApplicationConfig
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPrivateKey
import java.security.interfaces.RSAPublicKey
import java.net.URI
import java.net.URLDecoder
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.Base64
import java.util.Date
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.toList
import org.jetbrains.exposed.v1.core.*
import org.jetbrains.exposed.v1.r2dbc.*
import org.jetbrains.exposed.v1.r2dbc.transactions.suspendTransaction

class SsoProtocolTest {
    private val base = arrayOf(
        "sso.enabled" to "true",
        "sso.issuer" to "https://tenant.okta.com/oauth2/default",
        "sso.clientId" to "client-1",
        "sso.clientSecret" to "super-secret-value",
    )

    private fun config(
        vararg overrides: Pair<String, String>,
        development: Boolean = true,
        appUrl: String? = "http://localhost:8080",
    ) = SsoConfig.fromConfig(MapApplicationConfig(*base, *overrides), development, appUrl)

    @Test
    fun `disabled SSO reads none of the provider configuration`() {
        assertNull(SsoConfig.fromConfig(MapApplicationConfig(), development = false, appUrl = null))
        assertNull(
            SsoConfig.fromConfig(
                MapApplicationConfig("sso.enabled" to "false", "sso.issuer" to "not a URL"),
                development = false,
                appUrl = null,
            ),
        )
    }

    @Test
    fun `enabled SSO validates URLs and derives callback and logout locations`() {
        val value = assertNotNull(config())
        assertEquals("Okta", value.label)
        assertEquals("openid email profile", value.scopes)
        assertEquals("http://localhost:8080/api/v1/login/sso/callback", value.redirectUri)
        assertEquals("http://localhost:8080/login", value.postLogoutRedirectUri)
        assertTrue(value.allowHttp)

        assertFailsWith<SsoConfigException> {
            config("sso.issuer" to "http://tenant.example.test", development = false, appUrl = "https://lettuce.test")
        }
        assertFailsWith<SsoConfigException> {
            config("sso.redirectUri" to "https://lettuce.test/not-the-callback", development = false)
        }
        assertFailsWith<SsoConfigException> { config("sso.issuer" to "https://user:secret@tenant.example.test") }
    }

    @Test
    fun `enabled SSO requires provider credentials without exposing the secret`() {
        val failure = assertFailsWith<SsoConfigException> { config("sso.clientSecret" to " ") }
        assertTrue("sso.clientSecret" in failure.message.orEmpty())
        assertFalse("super-secret-value" in assertNotNull(config()).toString())
    }

    @Test
    fun `allowed email domains are exact and normalized`() {
        val value = assertNotNull(config("sso.allowedEmailDomains" to " @Example.com, corp.example.com "))
        assertTrue(value.isEmailAllowed("person@example.com"))
        assertTrue(value.isEmailAllowed("person@corp.example.com"))
        assertFalse(value.isEmailAllowed("person@sub.example.com"))
        assertFalse(value.isEmailAllowed("person@evil.test"))
    }

    @Test
    fun `attempt cookie is signed bound to its key and expires`() {
        val clock = MutableClock(1_000)
        val cookie = SsoStateCookie("jwt-secret", clock)
        val attempt = cookie.newAttempt()
        val sealed = cookie.seal(attempt)
        assertEquals(attempt.state, assertNotNull(cookie.open(sealed)).state)
        assertNull(SsoStateCookie("another-secret", clock).open(sealed))
        assertNull(cookie.open(sealed + "x"))
        clock.millis += 10 * 60 * 1000 + 1
        assertNull(cookie.open(sealed))
    }

    @Test
    fun `disabled SSO exposes null options and no flow routes`() = testApplication {
        usePostgresTestcontainer()
        val options = jsonClient().get("/api/v1/login/options")
        assertEquals(HttpStatusCode.OK, options.status)
        assertNull(options.body<LoginOptionsResponse>().sso)
        assertEquals(HttpStatusCode.NotFound, client.get("/api/v1/login/sso/start").status)
        assertEquals(HttpStatusCode.NotFound, client.get("/api/v1/login/sso/callback?state=x").status)
        assertEquals(HttpStatusCode.NotFound, client.post("/api/v1/login/sso/exchange").status)
    }

    @Test
    fun `ID token rejects an extra audience even when the configured client is present`() = runBlocking {
        val keyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
        val publicKey = keyPair.public as RSAPublicKey
        val issuer = "https://issuer.example.test"
        val value = assertNotNull(
            config(
                "sso.issuer" to issuer,
                "sso.redirectUri" to "https://lettuce.test/api/v1/login/sso/callback",
                development = false,
            ),
        )
        val encoder = Base64.getUrlEncoder().withoutPadding()
        val modulus = publicKey.modulus.toByteArray().let { if (it.first() == 0.toByte()) it.copyOfRange(1, it.size) else it }
        val jwks = """{"keys":[{"kty":"RSA","use":"sig","kid":"key-1","n":"${encoder.encodeToString(modulus)}","e":"${
            encoder.encodeToString(publicKey.publicExponent.toByteArray())
        }"}]}"""
        val http = object : SsoHttp {
            override suspend fun getJson(url: String): SsoHttpResponse = if (url.endsWith("openid-configuration")) {
                SsoHttpResponse(
                    200,
                    """{"issuer":"$issuer","authorization_endpoint":"$issuer/auth","token_endpoint":"$issuer/token","jwks_uri":"${
                        "$issuer/keys"
                    }"}""",
                )
            } else {
                SsoHttpResponse(200, jwks)
            }
            override suspend fun postForm(
                url: String,
                fields: Map<String, String>,
                basicAuth: Pair<String, String>,
            ) = error("not used")
        }
        val discovery = SsoDiscovery(value, { http })
        val verifier = IdTokenVerifier(value, discovery, { http })
        val now = System.currentTimeMillis()
        val token = JWT.create().withKeyId("key-1").withIssuer(issuer)
            .withAudience("client-1", "untrusted-client").withSubject("subject-1")
            .withClaim("email", "person@example.test").withClaim("email_verified", true)
            .withClaim("nonce", "nonce-1").withIssuedAt(Date(now)).withExpiresAt(Date(now + 60_000))
            .sign(Algorithm.RSA256(null, keyPair.private as RSAPrivateKey))
        assertEquals(
            "id_token_invalid",
            assertFailsWith<IdTokenRejectedException> { verifier.verify(token, "nonce-1") }.reason,
        )
    }

    @Test
    fun `seen state is cross-instance single use and a full table evicts the oldest instead of refusing`() = testApplication {
        usePostgresTestcontainer()
        startApplication()
        val first = application.attributes[SsoStoreKey]
        val database = application.attributes[R2dbcDatabaseKey]
        val cipher = application.attributes[FieldCipherKey]
        val second = SsoStore(database, cipher)
        val state = "state-${UUID.randomUUID()}"
        val expiry = System.currentTimeMillis() + 60_000
        assertTrue(first.firstUseState(state, expiry))
        assertFalse(second.firstUseState(state, expiry), "a callback replay routed to another instance is refused")

        // The soonest-expiring row (every other test's rows live for a minute or more) is the one that must go.
        val oldest = "state-oldest-${UUID.randomUUID()}"
        assertTrue(first.firstUseState(oldest, System.currentTimeMillis() + 5_000))
        suspend fun count() = suspendTransaction(database) { SsoStore.SeenStates.selectAll().count() }
        suspend fun present(raw: String) = suspendTransaction(database) {
            SsoStore.SeenStates.selectAll().where { SsoStore.SeenStates.stateHash eq sha256Hex(raw) }.count() == 1L
        }
        val current = count()
        val full = SsoStore(database, cipher, stateCap = current)
        val fresh = "state-${UUID.randomUUID()}"
        assertTrue(full.firstUseState(fresh, expiry), "a full table still admits a new state (no anonymous lockout)")
        assertEquals(current, count(), "one row was evicted for the one admitted")
        assertFalse(present(oldest), "the oldest row is the one evicted")
        assertTrue(present(fresh))
        assertFalse(full.firstUseState(fresh, expiry), "the admitted state is single use")
    }

    @Test
    fun `the outbound client has a whole-call deadline that a trickling endpoint cannot outlast`() = runBlocking {
        val server = com.sun.net.httpserver.HttpServer.create(java.net.InetSocketAddress(java.net.InetAddress.getLoopbackAddress(), 0), 0)
        server.createContext("/") { exchange ->
            // One byte every 100 ms stays inside any per-read timeout while the body never ends.
            exchange.sendResponseHeaders(200, 100_000)
            runCatching {
                exchange.responseBody.use { out ->
                    repeat(1_000) {
                        out.write('x'.code)
                        out.flush()
                        Thread.sleep(100)
                    }
                }
            }
        }
        server.start()
        try {
            val http = BoundedSsoHttp(
                allowHttp = true,
                timeout = java.time.Duration.ofSeconds(5),
                deadline = java.time.Duration.ofMillis(600),
            )
            val started = System.nanoTime()
            val failure = assertFailsWith<SsoHttpException> { http.getJson("http://127.0.0.1:${server.address.port}/trickle") }
            assertEquals(SsoHttpFailure.TIMEOUT, failure.kind)
            val elapsed = (System.nanoTime() - started) / 1_000_000
            assertTrue(elapsed < 3_000, "the deadline, not the per-read timeout, ended the call (took $elapsed ms)")
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun `the SSO rate limit is its own configurable bucket`() = testApplication {
        val idp = Idp()
        ssoApp(idp, "security.rateLimit.ssoPerMinute" to "2")
        startApplication()
        val browser = createClient { followRedirects = false }
        assertEquals(HttpStatusCode.Found, browser.get("/api/v1/login/sso/start").status)
        assertEquals(HttpStatusCode.Found, browser.get("/api/v1/login/sso/start").status)
        assertEquals(HttpStatusCode.TooManyRequests, browser.get("/api/v1/login/sso/start").status)
    }

    @Test
    fun `an ID token is verified up to 16 KiB while retention stays at 8 KiB`() = runBlocking {
        val idp = Idp()
        val value = assertNotNull(config("sso.issuer" to idp.issuer))
        val discovery = SsoDiscovery(value, { idp.http })
        val verifier = IdTokenVerifier(value, discovery, { idp.http })
        val nine = idp.sign("nonce-1", "person@example.test", padding = 9_000)
        assertTrue(nine.length > 8192 && nine.length <= 16 * 1024, "fixture sits between the two caps (${nine.length})")
        assertEquals("person@example.test", verifier.verify(nine, "nonce-1").email)
        val failure = assertFailsWith<IdTokenRejectedException> { verifier.verify("x".repeat(16 * 1024 + 1), "nonce-1") }
        assertEquals("id_token_invalid", failure.reason)
    }

    @Test
    fun `a token above the retention cap signs in but is not retained so logout is local only`() = testApplication {
        val idp = Idp()
        ssoApp(idp)
        startApplication()
        val browser = createClient { followRedirects = false }
        val attempt = browser.beginSso()
        idp.idToken = idp.sign(attempt.nonce, "big-${UUID.randomUUID()}@example.test", padding = 9_000)
        val handoff = browser.completeSsoCallback(attempt)
        val exchange = jsonClient().exchangeSso(attempt, handoff)
        assertEquals(HttpStatusCode.OK, exchange.status)
        val login = exchange.body<LoginResponse>()
        val sessionId = (JWT.decode(login.token).ssoSessionClaims() as SsoSessionClaims.Valid).sessionId
        val database = application.attributes[R2dbcDatabaseKey]
        val stored = suspendTransaction(database) {
            SsoStore.Sessions.selectAll().where { SsoStore.Sessions.id eq sessionId }.toList().single()[SsoStore.Sessions.idToken]
        }
        assertNull(stored, "an over-cap token is verified and accepted but never retained")
        val logout = jsonClient().post("/api/v1/logout") {
            header(HttpHeaders.Authorization, "Bearer ${login.token}")
            contentType(ContentType.Application.Json)
            setBody(LogoutRequest(login.refreshToken))
        }
        assertEquals(HttpStatusCode.NoContent, logout.status, "no id_token_hint: the local logout is all there is")
    }

    @Test
    fun `a malformed percent in the attempt cookie is a failed attempt, never a 500`() = testApplication {
        val idp = Idp()
        ssoApp(idp)
        startApplication()
        val browser = createClient { followRedirects = false }
        val attempt = browser.beginSso()
        for (cookie in listOf("%", "%zz", "a%2", "%E0%A4%A")) {
            val callback = browser.get("/api/v1/login/sso/callback?code=c&state=${attempt.state}") {
                header(HttpHeaders.Cookie, "lettuce_sso=$cookie")
            }
            assertEquals(HttpStatusCode.Found, callback.status, "cookie '$cookie'")
            assertEquals("/login#sso_error=expired", callback.headers[HttpHeaders.Location])
            val exchange = jsonClient().post("/api/v1/login/sso/exchange") {
                header(HttpHeaders.Cookie, "lettuce_sso=$cookie")
                contentType(ContentType.Application.Json)
                setBody(SsoExchangeRequest("code"))
            }
            assertEquals(HttpStatusCode.Unauthorized, exchange.status, "cookie '$cookie'")
        }
    }

    @Test
    fun `an encoded or doubled-slash path still gets the no-store header`() = testApplication {
        val idp = Idp()
        ssoApp(idp)
        startApplication()
        val browser = createClient { followRedirects = false }
        for (path in listOf("/api/v1/login/sso/start", "/api/v1/login/%73so/start", "/api/v1//login/sso/start")) {
            val response = browser.get(path)
            assertEquals(HttpStatusCode.Found, response.status, path)
            assertEquals("no-store", response.headers[HttpHeaders.CacheControl], path)
        }
    }

    @Test
    fun `a full session table answers 503 and audits the capacity`() = testApplication {
        val idp = Idp()
        ssoApp(idp)
        startApplication()
        val database = application.attributes[R2dbcDatabaseKey]
        val browser = createClient { followRedirects = false }
        val attempt = browser.beginSso()
        idp.idToken = idp.sign(attempt.nonce, "cap-${UUID.randomUUID()}@example.test")
        val handoff = browser.completeSsoCallback(attempt)
        val filler = "f".repeat(64)
        val capture = LogCapture("ch.nokillswit.audit")
        try {
            suspendTransaction(database) {
                val current = SsoStore.Sessions.selectAll().count()
                val missing = 100_000L - current
                if (missing > 0) {
                    exec(
                        "INSERT INTO sso_sessions (id, user_id, sso_version, provider_hash, id_token, expires_at) " +
                            "SELECT gen_random_uuid()::text, (SELECT min(id) FROM users), 0, '$filler', NULL, " +
                            "${System.currentTimeMillis() + 3_600_000} FROM generate_series(1, $missing)",
                    )
                }
            }
            val exchange = jsonClient().exchangeSso(attempt, handoff)
            assertEquals(HttpStatusCode.ServiceUnavailable, exchange.status)
            val event = capture.events.single { e ->
                e.message == "login.sso_failure" && e.keyValuePairs.any { it.value == "session_capacity" }
            }
            assertTrue(event.keyValuePairs.any { it.key == "ip" && it.value != null }, "the failure carries the client ip")
            // The hand-off was consumed: the code cannot be replayed once capacity frees up.
            assertEquals(HttpStatusCode.Unauthorized, jsonClient().exchangeSso(attempt, handoff).status)
        } finally {
            capture.detach()
            suspendTransaction(database) { SsoStore.Sessions.deleteWhere { SsoStore.Sessions.providerHash eq filler } }
        }
    }

    @Test
    fun `an account that loses eligibility during the session insert is an audited 401`() = testApplication {
        val idp = Idp()
        ssoApp(idp)
        startApplication()
        val database = application.attributes[R2dbcDatabaseKey]
        val browser = createClient { followRedirects = false }
        val attempt = browser.beginSso()
        val email = "race-${UUID.randomUUID()}@example.test"
        idp.idToken = idp.sign(attempt.nonce, email)
        val handoff = browser.completeSsoCallback(attempt)
        val userId = assertNotNull(TestServices.users.findWithIdByEmail(email)).first
        val capture = LogCapture("ch.nokillswit.audit")
        try {
            val status = coroutineScope {
                val locked = kotlinx.coroutines.CompletableDeferred<Unit>()
                // Holds the user's row lock, lets the exchange read the (still-eligible) user and queue behind the
                // lock in createSession, then commits an SSO-version bump: the queued insert re-checks and refuses.
                val holder = launch {
                    suspendTransaction(database) {
                        UserService.Users.select(UserService.Users.id).where { UserService.Users.id eq userId }.forUpdate().toList()
                        locked.complete(Unit)
                        // Deterministic hand-off: wait until some connection is queued behind our row lock.
                        var polls = 0
                        while (true) {
                            val waiting = exec(
                                "SELECT count(*) FROM pg_stat_activity WHERE application_name = 'lettuce' AND wait_event_type = 'Lock'",
                            ) { row -> row.get(0, Long::class.javaObjectType) }?.toList()?.firstOrNull() ?: 0L
                            if (waiting > 0L) break
                            check(++polls < 200) { "the exchange never queued behind the user row lock" }
                            delay(50)
                        }
                        UserService.Users.update({ UserService.Users.id eq userId }) { it.update(ssoVersion, ssoVersion + 1L) }
                    }
                }
                locked.await()
                val exchange = async { jsonClient().exchangeSso(attempt, handoff).status }
                holder.join()
                exchange.await()
            }
            assertEquals(HttpStatusCode.Unauthorized, status)
            assertTrue(
                capture.events.any { e ->
                    e.message == "login.sso_failure" && e.keyValuePairs.any { it.key == "reason" && it.value == "session_ineligible" }
                },
                "the lost-eligibility refusal is audited, not silent",
            )
        } finally {
            capture.detach()
        }
    }

    @Test
    fun `SSO failures carry the client ip and a first link carries the provider subject`() = testApplication {
        val idp = Idp()
        ssoApp(idp)
        startApplication()
        val browser = createClient { followRedirects = false }
        val capture = LogCapture("ch.nokillswit.audit")
        try {
            val email = "link-${UUID.randomUUID()}@example.test"
            val id = TestUsers.seed(email, "password-1234", roles = emptySet())
            TestServices.users.update(id, assertNotNull(TestServices.users.read(id)), ssoEmailLinkAllowed = true)
            val subject = "subject-${UUID.randomUUID()}"
            val attempt = browser.beginSso()
            idp.idToken = idp.sign(attempt.nonce, email, subject = subject)
            browser.completeSsoCallback(attempt)

            val linked = capture.events.single { it.message == "user.sso_linked" }
            assertEquals(subject, linked.keyValuePairs.first { it.key == "subject" }.value)

            browser.get("/api/v1/login/sso/callback?code=c&state=nope")
            val failure = capture.events.last { it.message == "login.sso_failure" }
            assertTrue(failure.keyValuePairs.any { it.key == "ip" && it.value != null })
        } finally {
            capture.detach()
        }
    }

    @Test
    fun `authorization callback and exchange return the existing Lettuce login response`() = testApplication {
        val keyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
        val issuer = "https://issuer.example.test"
        val publicKey = keyPair.public as RSAPublicKey
        val encoder = Base64.getUrlEncoder().withoutPadding()
        val modulus = publicKey.modulus.toByteArray().let { if (it.first() == 0.toByte()) it.copyOfRange(1, it.size) else it }
        val jwks = """{"keys":[{"kty":"RSA","use":"sig","kid":"key-1","n":"${encoder.encodeToString(modulus)}","e":"${
            encoder.encodeToString(publicKey.publicExponent.toByteArray())
        }"}]}"""
        var idToken = ""
        val provider = object : SsoHttp {
            override suspend fun getJson(url: String): SsoHttpResponse = if (url.endsWith("openid-configuration")) {
                SsoHttpResponse(
                    200,
                    """{"issuer":"$issuer","authorization_endpoint":"$issuer/auth","token_endpoint":"$issuer/token","jwks_uri":"${
                        "$issuer/keys"
                    }","end_session_endpoint":"$issuer/logout"}""",
                )
            } else {
                SsoHttpResponse(200, jwks)
            }
            override suspend fun postForm(
                url: String,
                fields: Map<String, String>,
                basicAuth: Pair<String, String>,
            ) = SsoHttpResponse(200, """{"id_token":"$idToken"}""")
        }
        configureApp(
            "sso.enabled" to "true",
            "sso.issuer" to issuer,
            "sso.clientId" to "client-1",
            "sso.clientSecret" to "provider-secret",
            "sso.redirectUri" to "http://localhost:8080/api/v1/login/sso/callback",
            "sso.allowedEmailDomains" to "example.test",
        )
        application { attributes.put(SsoHttpKey, provider) }
        startApplication()
        val browser = createClient { followRedirects = false }
        val start = browser.get("/api/v1/login/sso/start")
        assertEquals(HttpStatusCode.Found, start.status)
        val location = assertNotNull(start.headers[HttpHeaders.Location])
        val query = URI(location).rawQuery.split('&').associate {
            URLDecoder.decode(it.substringBefore('='), Charsets.UTF_8) to
                URLDecoder.decode(it.substringAfter('='), Charsets.UTF_8)
        }
        val now = System.currentTimeMillis()
        idToken = JWT.create().withKeyId("key-1").withIssuer(issuer).withAudience("client-1")
            .withSubject("subject-${UUID.randomUUID()}").withClaim("email", "person-${UUID.randomUUID()}@example.test")
            .withClaim("email_verified", true).withClaim("nonce", query.getValue("nonce"))
            .withIssuedAt(Date(now)).withExpiresAt(Date(now + 60_000))
            .sign(Algorithm.RSA256(null, keyPair.private as RSAPrivateKey))
        val cookie = assertNotNull(start.headers[HttpHeaders.SetCookie]).substringBefore(';').substringAfter('=')
        val callback = browser.get(
            "/api/v1/login/sso/callback?code=provider-code&state=${query.getValue("state")}",
        ) { header(HttpHeaders.Cookie, "lettuce_sso=$cookie") }
        assertEquals(HttpStatusCode.Found, callback.status)
        val handoff = assertNotNull(callback.headers[HttpHeaders.Location]).substringAfter("#code=")
        val exchange = jsonClient().post("/api/v1/login/sso/exchange") {
            header(HttpHeaders.Cookie, "lettuce_sso=$cookie")
            contentType(ContentType.Application.Json)
            setBody(SsoExchangeRequest(handoff))
        }
        assertEquals(HttpStatusCode.OK, exchange.status)
        val login = exchange.body<LoginResponse>()
        assertFalse(login.hasPassword)
        val originalSession = JWT.decode(login.token).ssoSessionClaims()
        assertTrue(originalSession is SsoSessionClaims.Valid)

        suspend fun refresh(token: String) = jsonClient().post("/api/v1/refresh") {
            contentType(ContentType.Application.Json)
            setBody(RefreshRequest(token))
        }
        val renewed = refresh(login.refreshToken)
        assertEquals(HttpStatusCode.OK, renewed.status)
        val renewedPair = renewed.body<LoginResponse>()
        assertEquals(originalSession, JWT.decode(renewedPair.token).ssoSessionClaims())

        val logout = jsonClient().post("/api/v1/logout") {
            header(HttpHeaders.Authorization, "Bearer ${renewedPair.token}")
            contentType(ContentType.Application.Json)
            setBody(LogoutRequest(login.refreshToken))
        }
        assertEquals(HttpStatusCode.OK, logout.status)
        val endSession = URI(logout.body<LogoutResponse>().endSessionUrl)
        val logoutQuery = endSession.rawQuery.split('&').associate {
            URLDecoder.decode(it.substringBefore('='), Charsets.UTF_8) to
                URLDecoder.decode(it.substringAfter('='), Charsets.UTF_8)
        }
        assertEquals(idToken, logoutQuery["id_token_hint"])
        assertEquals("http://localhost:8080/login", logoutQuery["post_logout_redirect_uri"])
        assertEquals(HttpStatusCode.Unauthorized, refresh(login.refreshToken).status)
        assertEquals(HttpStatusCode.Unauthorized, refresh(renewedPair.refreshToken).status)
    }

    private class Attempt(val cookie: String, val state: String, val nonce: String)

    /** A stub identity provider: discovery, JWKS and a token endpoint answering whatever [idToken] currently holds. */
    private class Idp {
        val issuer = "https://issuer.example.test"
        var idToken = ""
        private val keyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
        private val jwks: String

        init {
            val publicKey = keyPair.public as RSAPublicKey
            val encoder = Base64.getUrlEncoder().withoutPadding()
            val modulus = publicKey.modulus.toByteArray().let { if (it.first() == 0.toByte()) it.copyOfRange(1, it.size) else it }
            jwks = """{"keys":[{"kty":"RSA","use":"sig","kid":"key-1","n":"${encoder.encodeToString(modulus)}","e":"${
                encoder.encodeToString(publicKey.publicExponent.toByteArray())
            }"}]}"""
        }

        val http = object : SsoHttp {
            override suspend fun getJson(url: String): SsoHttpResponse = if (url.endsWith("openid-configuration")) {
                SsoHttpResponse(
                    200,
                    """{"issuer":"$issuer","authorization_endpoint":"$issuer/auth","token_endpoint":"$issuer/token",""" +
                        """"jwks_uri":"$issuer/keys","end_session_endpoint":"$issuer/logout"}""",
                )
            } else {
                SsoHttpResponse(200, jwks)
            }

            override suspend fun postForm(url: String, fields: Map<String, String>, basicAuth: Pair<String, String>) =
                SsoHttpResponse(200, """{"id_token":"$idToken"}""")
        }

        fun sign(nonce: String, email: String, subject: String = "subject-${UUID.randomUUID()}", padding: Int = 0): String {
            val now = System.currentTimeMillis()
            val builder = JWT.create().withKeyId("key-1").withIssuer(issuer).withAudience("client-1")
                .withSubject(subject).withClaim("email", email).withClaim("email_verified", true)
                .withClaim("nonce", nonce).withIssuedAt(Date(now)).withExpiresAt(Date(now + 60_000))
            if (padding > 0) builder.withClaim("padding", "x".repeat(padding))
            return builder.sign(Algorithm.RSA256(null, keyPair.private as RSAPrivateKey))
        }
    }

    private fun ApplicationTestBuilder.ssoApp(idp: Idp, vararg extra: Pair<String, String>) {
        configureApp(
            "sso.enabled" to "true",
            "sso.issuer" to idp.issuer,
            "sso.clientId" to "client-1",
            "sso.clientSecret" to "provider-secret",
            "sso.redirectUri" to "http://localhost:8080/api/v1/login/sso/callback",
            "sso.allowedEmailDomains" to "example.test",
            *extra,
        )
        application { attributes.put(SsoHttpKey, idp.http) }
    }

    private suspend fun HttpClient.beginSso(): Attempt {
        val start = get("/api/v1/login/sso/start")
        assertEquals(HttpStatusCode.Found, start.status)
        val query = URI(assertNotNull(start.headers[HttpHeaders.Location])).rawQuery.split('&').associate {
            URLDecoder.decode(it.substringBefore('='), Charsets.UTF_8) to URLDecoder.decode(it.substringAfter('='), Charsets.UTF_8)
        }
        val cookie = assertNotNull(start.headers[HttpHeaders.SetCookie]).substringBefore(';').substringAfter('=')
        return Attempt(cookie, query.getValue("state"), query.getValue("nonce"))
    }

    /** Runs the callback with the attempt's cookie and returns the one-time hand-off code. */
    private suspend fun HttpClient.completeSsoCallback(attempt: Attempt): String {
        val callback = get("/api/v1/login/sso/callback?code=provider-code&state=${attempt.state}") {
            header(HttpHeaders.Cookie, "lettuce_sso=${attempt.cookie}")
        }
        assertEquals(HttpStatusCode.Found, callback.status)
        return assertNotNull(callback.headers[HttpHeaders.Location]).substringAfter("#code=")
    }

    private suspend fun HttpClient.exchangeSso(attempt: Attempt, handoff: String) = post("/api/v1/login/sso/exchange") {
        header(HttpHeaders.Cookie, "lettuce_sso=${attempt.cookie}")
        contentType(ContentType.Application.Json)
        setBody(SsoExchangeRequest(handoff))
    }

    private fun sha256Hex(value: String): String = java.security.MessageDigest.getInstance("SHA-256")
        .digest(value.toByteArray()).joinToString("") { "%02x".format(it) }

    private class MutableClock(var millis: Long) : Clock() {
        override fun getZone(): ZoneId = ZoneOffset.UTC
        override fun withZone(zone: ZoneId): Clock = this
        override fun instant(): Instant = Instant.ofEpochMilli(millis)
    }
}
