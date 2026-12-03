package ch.nokillswit

import ch.nokillswit.auth.sso.BoundedSsoHttp
import ch.nokillswit.auth.sso.MAX_SSO_HTTP_BODY_BYTES
import ch.nokillswit.auth.sso.SsoHttpException
import ch.nokillswit.auth.sso.SsoHttpFailure
import ch.nokillswit.auth.sso.newSsoHttpExecutor
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import com.sun.net.httpserver.HttpsConfigurator
import com.sun.net.httpserver.HttpsServer
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.SocketAddress
import java.net.URI
import java.nio.file.Files
import java.nio.file.Path
import java.security.KeyStore
import java.time.Duration
import java.util.Base64
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout

/**
 * The outbound client every provider call goes through (`BoundedSsoHttp`): redirects never followed, the process proxy
 * bypassed, a 1 MiB body cap, per-read and whole-call timeouts, one shared bounded worker pool, https only outside
 * development, and failures that carry the scheme and host and nothing else. In-process plain-HTTP servers on 127.0.0.1
 * (the development-mode `allowHttp`); the untrusted-certificate case uses a throwaway keystore.
 */
// The cancel-while-connecting race test: how many calls, and how late after the launch each one is cancelled.
private const val ROUNDS = 400
private const val MAX_CANCEL_DELAY_NANOS = 2_000_000L

class BoundedSsoHttpTest {

    private class Fixture(configure: (HttpServer) -> Unit) : AutoCloseable {
        private val handlers = Executors.newCachedThreadPool { Thread(it).apply { isDaemon = true } }
        val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0).apply {
            executor = handlers
            configure(this)
            start()
        }
        val base = "http://127.0.0.1:${server.address.port}"
        override fun close() {
            server.stop(0)
            handlers.shutdownNow()
        }
    }

    private fun HttpServer.reply(path: String, status: Int, body: String, headers: Map<String, String> = emptyMap()) {
        createContext(path) { exchange ->
            headers.forEach { (name, value) -> exchange.responseHeaders.add(name, value) }
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
    }

    private fun HttpExchange.writeBody(size: Int, chunked: Boolean) {
        try {
            // 0 = chunked transfer encoding (unknown length) in the JDK server.
            sendResponseHeaders(200, if (chunked) 0 else size.toLong())
            responseBody.use { it.write(ByteArray(size) { 'x'.code.toByte() }) }
        } catch (_: IOException) {
            // The client aborts the over-limit exchange; a broken pipe here is the expected outcome.
        }
    }

    private fun failureOf(block: suspend () -> Unit): SsoHttpException = assertFailsWith { runBlocking { block() } }

    // ---- request and response handling -----------------------------------------------------------------------------------

    @Test
    fun `getJson returns the status and body and sends the JSON accept headers, never credentials`() {
        val seen = AtomicReference<Map<String, String?>>()
        Fixture { server ->
            server.createContext("/.well-known/openid-configuration") { exchange ->
                seen.set(
                    mapOf(
                        "method" to exchange.requestMethod,
                        "accept" to exchange.requestHeaders.getFirst("Accept"),
                        "encoding" to exchange.requestHeaders.getFirst("Accept-Encoding"),
                        "authorization" to exchange.requestHeaders.getFirst("Authorization"),
                    ),
                )
                val body = """{"issuer":"x"}""".toByteArray()
                exchange.sendResponseHeaders(200, body.size.toLong())
                exchange.responseBody.use { it.write(body) }
            }
        }.use { fixture ->
            val response = runBlocking { BoundedSsoHttp(allowHttp = true).getJson("${fixture.base}/.well-known/openid-configuration") }
            assertEquals(200, response.status)
            assertEquals("""{"issuer":"x"}""", response.body)
            assertEquals("GET", seen.get()["method"])
            assertEquals("application/json", seen.get()["accept"])
            assertEquals("identity", seen.get()["encoding"])
            assertNull(seen.get()["authorization"])
            assertEquals("SsoHttpResponse(status=200)", response.toString(), "a body never reaches a log through toString")
        }
    }

    @Test
    fun `postForm sends an urlencoded body and a Basic header whose parts are form-encoded before base64`() {
        val seen = AtomicReference<Map<String, String?>>()
        Fixture { server ->
            server.createContext("/token") { exchange ->
                seen.set(
                    mapOf(
                        "method" to exchange.requestMethod,
                        "contentType" to exchange.requestHeaders.getFirst("Content-Type"),
                        "accept" to exchange.requestHeaders.getFirst("Accept"),
                        "authorization" to exchange.requestHeaders.getFirst("Authorization"),
                        "body" to exchange.requestBody.readBytes().toString(Charsets.UTF_8),
                    ),
                )
                val body = """{"id_token":"t"}""".toByteArray()
                exchange.sendResponseHeaders(200, body.size.toLong())
                exchange.responseBody.use { it.write(body) }
            }
        }.use { fixture ->
            val response = runBlocking {
                BoundedSsoHttp(allowHttp = true).postForm(
                    "${fixture.base}/token",
                    linkedMapOf("grant_type" to "authorization_code", "code" to "a b&c=d"),
                    basicAuth = "client:id" to "s:3c+r%t x",
                )
            }
            assertEquals(200, response.status)
            assertEquals("POST", seen.get()["method"])
            assertTrue(seen.get()["contentType"]!!.startsWith("application/x-www-form-urlencoded"))
            assertEquals("application/json", seen.get()["accept"])
            assertEquals("grant_type=authorization_code&code=a+b%26c%3Dd", seen.get()["body"])
            val header = seen.get()["authorization"]!!
            assertTrue(header.startsWith("Basic "))
            // RFC 6749 section 2.3.1: each part is form-urlencoded BEFORE the base64, so a colon inside the id or the secret
            // cannot split the pair.
            val decoded = Base64.getDecoder().decode(header.removePrefix("Basic ")).toString(Charsets.UTF_8)
            assertEquals("client%3Aid:s%3A3c%2Br%25t+x", decoded)
        }
    }

    @Test
    fun `a 400 with a JSON error is a response, not an exception`() {
        Fixture { it.reply("/token", 400, """{"error":"invalid_grant"}""") }.use { fixture ->
            val response = runBlocking {
                BoundedSsoHttp(allowHttp = true).postForm("${fixture.base}/token", mapOf("code" to "x"), "id" to "secret")
            }
            assertEquals(400, response.status)
            assertEquals("""{"error":"invalid_grant"}""", response.body)
        }
    }

    @Test
    fun `a redirect is returned as its status and never followed`() {
        val finalHits = AtomicInteger()
        Fixture { server ->
            server.reply("/moved", 302, "", mapOf("Location" to "/final"))
            server.createContext("/final") { exchange ->
                finalHits.incrementAndGet()
                exchange.sendResponseHeaders(200, -1)
                exchange.close()
            }
        }.use { fixture ->
            val response = runBlocking { BoundedSsoHttp(allowHttp = true).getJson("${fixture.base}/moved") }
            assertEquals(302, response.status)
            assertEquals(0, finalHits.get(), "an issuer-controlled Location is never requested (SSRF)")
        }
    }

    @Test
    fun `the process proxy selector is never consulted`() {
        val selections = AtomicInteger()
        val previous = ProxySelector.getDefault()
        ProxySelector.setDefault(object : ProxySelector() {
            override fun select(uri: URI): List<Proxy> {
                selections.incrementAndGet()
                return listOf(Proxy(Proxy.Type.SOCKS, InetSocketAddress("127.0.0.1", 1)))
            }

            override fun connectFailed(uri: URI?, address: SocketAddress?, failure: IOException?) = Unit
        })
        try {
            Fixture { server ->
                server.createContext("/connection") { exchange ->
                    exchange.sendResponseHeaders(200, 2)
                    exchange.responseBody.use { it.write("ok".toByteArray()) }
                }
            }.use { fixture ->
                val client = BoundedSsoHttp(allowHttp = true)
                runBlocking {
                    assertEquals("ok", client.getJson("${fixture.base}/connection").body)
                    assertEquals("ok", client.getJson("${fixture.base}/connection").body)
                }
            }
            assertEquals(0, selections.get())
        } finally {
            ProxySelector.setDefault(previous)
        }
    }

    // ---- the body cap -----------------------------------------------------------------------------------------------------

    @Test
    fun `the body cap accepts the exact limit and refuses the next byte, declared or chunked`() {
        Fixture { server ->
            server.createContext("/exact") { exchange -> exchange.writeBody(MAX_SSO_HTTP_BODY_BYTES, chunked = false) }
            server.createContext("/declared") { exchange -> exchange.writeBody(MAX_SSO_HTTP_BODY_BYTES + 1, chunked = false) }
            server.createContext("/chunked") { exchange -> exchange.writeBody(MAX_SSO_HTTP_BODY_BYTES + 1, chunked = true) }
        }.use { fixture ->
            val client = BoundedSsoHttp(allowHttp = true)
            assertEquals(MAX_SSO_HTTP_BODY_BYTES, runBlocking { client.getJson("${fixture.base}/exact").body.length })
            assertEquals(SsoHttpFailure.TOO_LARGE, failureOf { client.getJson("${fixture.base}/declared") }.kind)
            val chunked = failureOf { client.getJson("${fixture.base}/chunked") }
            assertEquals(SsoHttpFailure.TOO_LARGE, chunked.kind)
            assertEquals("http", chunked.scheme)
            assertEquals("127.0.0.1", chunked.host)
        }
    }

    // ---- timeouts, cancellation, saturation -------------------------------------------------------------------------------

    @Test
    fun `a server that never answers hits the per-read timeout as a TIMEOUT`() {
        val release = CountDownLatch(1)
        Fixture { server ->
            server.createContext("/slow") { exchange ->
                release.await()
                exchange.close()
            }
        }.use { fixture ->
            try {
                val client = BoundedSsoHttp(allowHttp = true, timeout = Duration.ofMillis(300), deadline = Duration.ofSeconds(30))
                assertEquals(SsoHttpFailure.TIMEOUT, failureOf { client.getJson("${fixture.base}/slow") }.kind)
            } finally {
                release.countDown()
            }
        }
    }

    @Test
    fun `an unreachable endpoint is UNAVAILABLE`() {
        // Nothing listens on the reserved port 1.
        assertEquals(SsoHttpFailure.UNAVAILABLE, failureOf { BoundedSsoHttp(allowHttp = true).getJson("http://127.0.0.1:1/x") }.kind)
    }

    @Test
    fun `an untrusted certificate is UNAVAILABLE`() {
        val directory = Files.createTempDirectory("sso-tls")
        val store = directory.resolve("keystore.p12")
        val keytool = Path.of(System.getProperty("java.home"), "bin", "keytool").toString()
        val process = ProcessBuilder(
            keytool, "-genkeypair", "-alias", "local", "-keyalg", "RSA", "-keysize", "2048", "-validity", "2",
            "-dname", "CN=127.0.0.1", "-ext", "san=ip:127.0.0.1", "-storetype", "PKCS12",
            "-keystore", store.toString(), "-storepass", "changeit",
        ).redirectErrorStream(true).start()
        assertEquals(0, process.waitFor(), process.inputStream.readBytes().toString(Charsets.UTF_8))
        val keys = KeyStore.getInstance("PKCS12").apply { Files.newInputStream(store).use { load(it, "changeit".toCharArray()) } }
        val factory = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(keys, "changeit".toCharArray()) }
        val server = HttpsServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.httpsConfigurator = HttpsConfigurator(SSLContext.getInstance("TLS").apply { init(factory.keyManagers, null, null) })
        server.createContext("/x") { exchange ->
            exchange.sendResponseHeaders(200, 2)
            exchange.responseBody.use { it.write("ok".toByteArray()) }
        }
        server.start()
        try {
            // The default trust store does not know the self-signed certificate: no https request is silently downgraded.
            val failure = failureOf { BoundedSsoHttp(allowHttp = false).getJson("https://127.0.0.1:${server.address.port}/x") }
            assertEquals(SsoHttpFailure.UNAVAILABLE, failure.kind)
            assertEquals("https", failure.scheme)
        } finally {
            server.stop(0)
            directory.toFile().deleteRecursively()
        }
    }

    @Test
    fun `caller cancellation propagates unchanged and returns at once, before the response headers`() {
        val started = CountDownLatch(1)
        val release = CountDownLatch(1)
        Fixture { server ->
            server.createContext("/held") { exchange ->
                started.countDown()
                release.await()
                exchange.close()
            }
        }.use { fixture ->
            try {
                runBlocking {
                    val pending = async { BoundedSsoHttp(allowHttp = true).getJson("${fixture.base}/held") }
                    withContext(Dispatchers.IO) { assertTrue(started.await(2, TimeUnit.SECONDS)) }
                    withTimeout(1_000) { pending.cancelAndJoin() }
                    assertFailsWith<CancellationException> { pending.await() }
                }
            } finally {
                release.countDown()
            }
        }
    }

    @Test
    fun `cancelling a call while its body is being read never blocks the cancelling thread`() {
        val streaming = CountDownLatch(1)
        Fixture { server ->
            server.createContext("/trickle") { exchange ->
                exchange.sendResponseHeaders(200, 100_000)
                runCatching {
                    exchange.responseBody.use { out ->
                        repeat(1_000) {
                            out.write('x'.code)
                            out.flush()
                            streaming.countDown()
                            Thread.sleep(50)
                        }
                    }
                }
            }
        }.use { fixture ->
            runBlocking {
                val client = BoundedSsoHttp(allowHttp = true, timeout = Duration.ofSeconds(5), deadline = Duration.ofSeconds(30))
                val pending = async { client.getJson("${fixture.base}/trickle") }
                withContext(Dispatchers.IO) { assertTrue(streaming.await(2, TimeUnit.SECONDS)) }
                delay(100)
                val started = System.nanoTime()
                withTimeout(2_000) { pending.cancelAndJoin() }
                val elapsed = (System.nanoTime() - started) / 1_000_000
                assertTrue(elapsed < 1_000, "the cancel returned in $elapsed ms, not after a read timeout")
                assertFailsWith<CancellationException> { pending.await() }
            }
        }
    }

    @Test
    fun `a call cancelled while its worker is still connecting never holds that worker until the read timeout`() {
        // The race behind the v4.25.1 CI flake: a cancel that lands after the worker created its connection but before the
        // socket is open finds nothing to disconnect, and the worker used to go on to connect and wait for a reply the
        // provider never sends — held for the whole read timeout. Hundreds of calls cancelled at random instants around that
        // window, against a peer that never answers: afterwards the pool must be idle long before the 30 s read timeout.
        val release = CountDownLatch(1)
        Fixture { server -> server.createContext("/held") { exchange -> release.await(); exchange.close() } }.use { fixture ->
            try {
                runBlocking {
                    val pool = newSsoHttpExecutor()
                    val client = BoundedSsoHttp(
                        allowHttp = true, timeout = Duration.ofSeconds(30), deadline = Duration.ofSeconds(60), executor = pool,
                    )
                    val random = kotlin.random.Random(4251)
                    repeat(ROUNDS) {
                        val call = async(Dispatchers.Default) { runCatching { client.getJson("${fixture.base}/held") } }
                        val until = System.nanoTime() + random.nextLong(MAX_CANCEL_DELAY_NANOS)
                        while (System.nanoTime() < until) Thread.onSpinWait()
                        call.cancelAndJoin()
                    }
                    withTimeout(5_000) { while (pool.activeCount > 0 || pool.queue.isNotEmpty()) delay(20) }
                }
            } finally {
                release.countDown()
            }
        }
    }

    @Test
    fun `a full worker pool and queue is a typed BUSY rejection, and cancelling the held calls frees it`() {
        val running = AtomicInteger()
        val release = CountDownLatch(1)
        Fixture { server ->
            server.createContext("/held") { exchange ->
                running.incrementAndGet()
                release.await()
                exchange.close()
            }
        }.use { fixture ->
            try {
                runBlocking {
                    // A private pool of the production shape (two workers, a queue of eight): ten calls fit, any further one
                    // is rejected. Private so no other test's still-held worker can change the arithmetic (CI flake, v4.23.0).
                    val pool = newSsoHttpExecutor()
                    val client = BoundedSsoHttp(
                        allowHttp = true, timeout = Duration.ofSeconds(30), deadline = Duration.ofSeconds(60), executor = pool,
                    )
                    val held = List(12) { async(Dispatchers.Default) { runCatching { client.getJson("${fixture.base}/held") } } }
                    withContext(Dispatchers.IO) {
                        val limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(5)
                        while (running.get() < 1 && System.nanoTime() < limit) Thread.sleep(10)
                        assertTrue(running.get() >= 1, "a worker is held by the server")
                    }
                    // Wait (bounded) until every call reached a worker, the queue or the rejection.
                    withTimeout(10_000) { while (pool.activeCount + pool.queue.size < 10) delay(20) }
                    delay(200)
                    val rejected = held.count {
                        it.isCompleted && (it.await().exceptionOrNull() as? SsoHttpException)?.kind == SsoHttpFailure.BUSY
                    }
                    assertTrue(rejected >= 2, "the calls beyond the pool and queue were rejected as BUSY (saw $rejected)")
                    val extra = assertFailsWith<SsoHttpException> { client.getJson("${fixture.base}/held") }
                    assertEquals(SsoHttpFailure.BUSY, extra.kind)
                    held.forEach { it.cancel() }
                    held.forEach { it.join() }
                    // The pool drains on its own: a fresh call is served again.
                    withTimeout(30_000) {
                        while (true) {
                            val outcome = runCatching { client.getJson("http://127.0.0.1:1/x") }.exceptionOrNull()
                            if (outcome is SsoHttpException && outcome.kind == SsoHttpFailure.UNAVAILABLE) break
                            delay(50)
                        }
                    }
                }
            } finally {
                release.countDown()
            }
        }
    }

    // ---- the scheme and URL rules -----------------------------------------------------------------------------------------

    @Test
    fun `plain http is refused unless allowHttp is set, and credentials, fragments and malformed URLs are always refused`() {
        Fixture { it.reply("/plain", 200, "ok") }.use { fixture ->
            val plain = "${fixture.base}/plain"
            assertEquals(SsoHttpFailure.INVALID_URL, failureOf { BoundedSsoHttp(allowHttp = false).getJson(plain) }.kind)
            assertEquals("ok", runBlocking { BoundedSsoHttp(allowHttp = true).getJson(plain).body })

            val userinfo = failureOf { BoundedSsoHttp(allowHttp = true).getJson("http://user:hunter2@127.0.0.1/x") }
            assertEquals(SsoHttpFailure.INVALID_URL, userinfo.kind)
            assertTrue(!userinfo.message.orEmpty().contains("hunter2"))
            val client = BoundedSsoHttp(allowHttp = true)
            val malformed = listOf("", "   ", "not a url", "ftp://127.0.0.1/x", "127.0.0.1/x", "https:///x", "https://user@127.0.0.1/x")
            for (bad in malformed + "$plain#frag") {
                assertEquals(SsoHttpFailure.INVALID_URL, failureOf { client.getJson(bad) }.kind, "expected refusal: '$bad'")
                assertEquals(
                    SsoHttpFailure.INVALID_URL,
                    failureOf { client.postForm(bad, emptyMap(), "id" to "secret") }.kind,
                    "expected refusal (post): '$bad'",
                )
            }
        }
    }

    // ---- log and message hygiene ------------------------------------------------------------------------------------------

    @Test
    fun `failures and logs never carry the path, query, form fields or credentials`() {
        val secrets = listOf("hunter2-secret", "path-segment-xyz", "token=abc123", "code-value-777")
        val capture = LogCapture(org.slf4j.Logger.ROOT_LOGGER_NAME)
        try {
            Fixture { it.reply("/token/path-segment-xyz", 400, """{"error":"invalid_grant"}""") }.use { fixture ->
                val url = "${fixture.base}/token/path-segment-xyz?token=abc123"
                val client = BoundedSsoHttp(allowHttp = true)
                val fields = mapOf("code" to "code-value-777")
                val credentials = "id" to "hunter2-secret"
                val response = runBlocking { client.postForm(url, fields, credentials) }
                assertEquals(400, response.status)

                val messages = mutableListOf<String>()
                val failures = listOf(
                    failureOf { client.postForm("http://127.0.0.1:1/token/path-segment-xyz?token=abc123", fields, credentials) },
                    failureOf { BoundedSsoHttp(allowHttp = false).postForm(url, fields, credentials) },
                )
                for (failure in failures) {
                    messages += failure.message.orEmpty()
                    messages += failure.toString()
                    assertNull(failure.cause, "the underlying exception (it names the URL) is dropped")
                    assertTrue(failure.scheme == "http")
                }
                for (event in capture.events) {
                    messages += event.formattedMessage
                    generateSequence(event.throwableProxy) { it.cause }.forEach { messages += it.message.orEmpty() }
                }
                for (secret in secrets) assertTrue(messages.none { it.contains(secret) }, "leaked: $secret")
            }
        } finally {
            capture.detach()
        }
    }
}
