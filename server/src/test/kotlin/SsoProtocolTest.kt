package ch.nokillswit

import ch.nokillswit.auth.sso.SsoConfig
import ch.nokillswit.auth.sso.SsoConfigException
import ch.nokillswit.auth.sso.IdTokenRejectedException
import ch.nokillswit.auth.sso.IdTokenVerifier
import ch.nokillswit.auth.sso.LoginOptionsResponse
import ch.nokillswit.auth.sso.SsoDiscovery
import ch.nokillswit.auth.sso.SsoHttp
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
import com.auth0.jwt.JWT
import com.auth0.jwt.algorithms.Algorithm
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
import kotlinx.coroutines.runBlocking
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
    fun `seen state is cross-instance single use and capacity fails closed`() = testApplication {
        usePostgresTestcontainer()
        startApplication()
        val first = application.attributes[SsoStoreKey]
        val database = application.attributes[R2dbcDatabaseKey]
        val second = SsoStore(database, application.attributes[FieldCipherKey])
        val state = "state-${UUID.randomUUID()}"
        val expiry = System.currentTimeMillis() + 60_000
        assertTrue(first.firstUseState(state, expiry))
        assertFalse(second.firstUseState(state, expiry), "a callback replay routed to another instance is refused")

        val current = suspendTransaction(database) { SsoStore.SeenStates.selectAll().count() }
        val full = SsoStore(database, application.attributes[FieldCipherKey], stateCap = current)
        val failure = runCatching { full.firstUseState("state-${UUID.randomUUID()}", expiry) }.exceptionOrNull()
        assertTrue(failure is SsoStore.CapacityExceededException, "capacity must refuse instead of evicting live replay state")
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

    private class MutableClock(var millis: Long) : Clock() {
        override fun getZone(): ZoneId = ZoneOffset.UTC
        override fun withZone(zone: ZoneId): Clock = this
        override fun instant(): Instant = Instant.ofEpochMilli(millis)
    }
}
