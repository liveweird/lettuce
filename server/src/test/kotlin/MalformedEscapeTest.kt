package ch.nokillswit

import io.ktor.client.HttpClient
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.netty.EngineMain
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import java.net.Socket
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking

/**
 * A malformed percent-escape a client sends in a query string or a cookie is the client's doing: a fixed-text `400` or the
 * route's own refusal, never a `500` and never an ERROR line carrying the raw input. Ktor decodes both lazily, wherever a
 * handler first reads them, so the mapping is one `URLDecodeException` handler (`plugins/ErrorHandling.kt`); the SSO attempt
 * cookie is read RAW, and on the SSO callback (a 302 for every outcome) that handler answers the failed redirect instead.
 */
class MalformedEscapeTest {
    // Netty's own start-up noise (the macOS native DNS resolver it cannot load) is not a request's ERROR line.
    private fun errorLines(capture: LogCapture) = capture.events
        .filter { it.level.isGreaterOrEqual(ch.qos.logback.classic.Level.ERROR) && !it.loggerName.startsWith("io.netty") }
        .map { it.formattedMessage }

    /**
     * A client WITHOUT the OpenAPI conformance plugin: the plugin's request validator reads the cookies itself. (A malformed
     * QUERY cannot go through any Ktor client: building the request decodes its parameters and throws before anything is sent -
     * hence the raw-socket test below.)
     */
    private fun ApplicationTestBuilder.rawClient(): HttpClient = createClient {
        followRedirects = false
        install(ContentNegotiation) { json() }
    }

    @Test
    fun `a malformed SSO attempt cookie is refused like any foreign one, never a 500`() = testApplication {
        val stub = StubIdp()
        ssoApp(stub)
        val browser = rawClient()
        val capture = LogCapture(org.slf4j.Logger.ROOT_LOGGER_NAME)
        try {
            for (cookie in listOf("%", "%zz", "abc%2")) {
                val callback = browser.get("$CALLBACK?code=c&state=s") { header(HttpHeaders.Cookie, "$COOKIE=$cookie") }
                assertEquals(HttpStatusCode.Found, callback.status, "callback, cookie $cookie")
                assertTrue(callback.headers[HttpHeaders.Location].orEmpty().startsWith("/login#sso_error="))
                val exchange = browser.exchange("x".repeat(8), cookie)
                assertEquals(HttpStatusCode.Unauthorized, exchange.status, "exchange, cookie $cookie")
            }
            assertEquals(emptyList(), errorLines(capture))
        } finally {
            capture.detach()
        }
    }

    @Test
    fun `a malformed escape in a query string is a fixed 400, and the SSO callback keeps the attempt cookie`() {
        val server = EngineMain.createServer(
            arrayOf(
                "-port=0",
                "-P:telemetry.enabled=false",
                // The shared container holds rows under other keys (see configureApp).
                "-P:security.encryption.verifyExisting=false",
                "-P:ktor.development=true",
                "-P:postgres.jdbcUrl=${PostgresTestSupport.jdbcUrl}",
                "-P:postgres.r2dbcUrl=${PostgresTestSupport.r2dbcUrl}",
                "-P:postgres.user=${PostgresTestSupport.user}",
                "-P:postgres.password=${PostgresTestSupport.password}",
                "-P:security.csrf.enabled=false",
                "-P:jwt.secret=$TEST_JWT_SECRET",
                "-P:sso.enabled=true",
                "-P:sso.issuer=https://issuer.example.test/oauth2/default",
                "-P:sso.clientId=client-1",
                "-P:sso.clientSecret=s3cret",
                "-P:sso.redirectUri=$REDIRECT_URI",
            ),
        )
        val capture = LogCapture(org.slf4j.Logger.ROOT_LOGGER_NAME)
        try {
            server.start(wait = false)
            val port = runBlocking { server.engine.resolvedConnectors().first().port }

            // A plain endpoint: the URLDecodeException handler's fixed-text 400, nothing echoed.
            for (target in listOf("/api/v1/users?page=%zz", "/api/v1/users?q=%", "/api/v1/login/options?x=a%2")) {
                val response = rawGet(port, target)
                assertTrue(response.status in listOf(400, 401), "$target answered ${response.status}")
                assertTrue("%zz" !in response.body, "no raw input echoed: $target")
            }

            // The SSO callback: routing decodes the query before the handler runs, so error handling answers (Ktor wraps
            // the URLDecodeException in a BadRequestException) — with the callback's failed redirect, keeping its
            // every-outcome-is-a-302 contract. The attempt cookie is neither cleared nor replaced: a hostile page must
            // not end a victim's attempt.
            val cookie = "$COOKIE=attempt-cookie-value"
            for (target in listOf("$CALLBACK?code=c&state=%zz", "$CALLBACK?state=%", "$CALLBACK?error=access_denied&state=a%2")) {
                val response = rawGet(port, target, cookie)
                assertEquals(302, response.status, "$target answered ${response.status}")
                assertEquals("/login#sso_error=failed", response.header("Location"), target)
                assertEquals(null, response.header("Set-Cookie"), "the attempt cookie must survive: $target")
                assertTrue("%zz" !in response.raw, "no raw input echoed: $target")
            }
            assertEquals(emptyList(), errorLines(capture))
        } finally {
            capture.detach()
            server.stop(100, 1000)
        }
    }

    private class RawResponse(val raw: String) {
        val status: Int = raw.lineSequence().first().split(" ")[1].toInt()
        val body: String = raw.substringAfter("\r\n\r\n")
        fun header(name: String): String? = raw.substringBefore("\r\n\r\n").lineSequence().drop(1)
            .firstOrNull { it.startsWith("$name:", ignoreCase = true) }?.substringAfter(':')?.trim()
    }

    /** A GET whose request line is written by hand: no client would send a lone `%`. */
    private fun rawGet(port: Int, target: String, cookie: String? = null): RawResponse = Socket("127.0.0.1", port).use { socket ->
        socket.soTimeout = 10_000
        val cookieLine = cookie?.let { "Cookie: $it\r\n" }.orEmpty()
        socket.getOutputStream().write(
            "GET $target HTTP/1.1\r\nHost: 127.0.0.1:$port\r\n${cookieLine}Connection: close\r\n\r\n".toByteArray(Charsets.US_ASCII),
        )
        socket.getOutputStream().flush()
        RawResponse(socket.getInputStream().readBytes().toString(Charsets.UTF_8))
    }
}
