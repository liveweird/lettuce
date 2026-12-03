package ch.nokillswit.auth.sso

import io.ktor.util.AttributeKey
import java.io.IOException
import java.io.InterruptedIOException
import java.net.HttpURLConnection
import java.net.Proxy
import java.net.URI
import java.net.URLEncoder
import java.time.Duration
import java.util.Base64
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull

val SsoHttpKey = AttributeKey<SsoHttp>("SsoHttp")

internal const val MAX_SSO_HTTP_BODY_BYTES = 1024 * 1024
private const val TIMEOUT_MILLIS = 10_000

/** The whole-call ceiling (connect + request + the entire response), on top of the per-read [TIMEOUT_MILLIS]. */
private const val DEADLINE_MILLIS = 10_000L

enum class SsoHttpFailure { INVALID_URL, TIMEOUT, UNAVAILABLE, TOO_LARGE, BUSY }

/** Safe fields only: never a URL path, query, credential, token or response body. */
class SsoHttpException(val kind: SsoHttpFailure, val scheme: String?, val host: String?) :
    RuntimeException("SSO provider request failed: ${kind.name}")

class SsoHttpResponse(val status: Int, val body: String) {
    override fun toString(): String = "SsoHttpResponse(status=$status)"
}

interface SsoHttp {
    suspend fun getJson(url: String): SsoHttpResponse
    suspend fun postForm(url: String, fields: Map<String, String>, basicAuth: Pair<String, String>): SsoHttpResponse
}

class BoundedSsoHttp(
    private val allowHttp: Boolean,
    timeout: Duration = Duration.ofMillis(TIMEOUT_MILLIS.toLong()),
    deadline: Duration = Duration.ofMillis(DEADLINE_MILLIS),
    // The process-wide bounded pool; a test passes its own (newSsoHttpExecutor()) so no other test's held worker leaks in.
    private val executor: ThreadPoolExecutor = sharedExecutor,
) : SsoHttp {
    private val timeoutMillis = timeout.toMillis().coerceIn(1, Int.MAX_VALUE.toLong()).toInt()
    private val deadlineMillis = deadline.toMillis().coerceAtLeast(1)

    override suspend fun getJson(url: String): SsoHttpResponse = execute(url, "GET", null, null)

    override suspend fun postForm(
        url: String,
        fields: Map<String, String>,
        basicAuth: Pair<String, String>,
    ): SsoHttpResponse {
        val body = fields.entries.joinToString("&") { "${formEncode(it.key)}=${formEncode(it.value)}" }.toByteArray()
        val credentials = "${formEncode(basicAuth.first)}:${formEncode(basicAuth.second)}".toByteArray()
        return execute(url, "POST", body, "Basic ${Base64.getEncoder().encodeToString(credentials)}")
    }

    private suspend fun execute(raw: String, method: String, body: ByteArray?, authorization: String?): SsoHttpResponse {
        val target = parse(raw)
        // The per-read timeouts below never end a peer that trickles one byte per interval: this whole-call deadline
        // does: cancelling the coroutine releases the caller at once, and the worker frees itself at its next read (or
        // when its disconnect lands), so a worker is held for at most this deadline plus one read timeout.
        // withTimeoutOrNull returns null only for THIS deadline, so a caller's own deadline (the sign-out one) still
        // propagates as itself.
        return withTimeoutOrNull(deadlineMillis) { exchange(target, method, body, authorization) }
            ?: throw failure(target, SsoHttpFailure.TIMEOUT)
    }

    private suspend fun exchange(target: URI, method: String, body: ByteArray?, authorization: String?): SsoHttpResponse =
        suspendCancellableCoroutine { continuation ->
            val active = AtomicReference<HttpURLConnection?>()
            val cancelled = AtomicBoolean(false)
            val reading = AtomicBoolean(false)
            val future = try {
                executor.submit {
                    try {
                        val connection = target.toURL().openConnection(Proxy.NO_PROXY) as HttpURLConnection
                        active.set(connection)
                        val response = try {
                            connection.send(method, body, authorization, cancelled)
                            val status = connection.responseCode
                            reading.set(true)
                            val declared = connection.contentLengthLong
                            if (declared > MAX_SSO_HTTP_BODY_BYTES) throw failure(target, SsoHttpFailure.TOO_LARGE)
                            val input = if (status >= 400) connection.errorStream else connection.inputStream
                            val bytes = input?.use { stream ->
                                val output = java.io.ByteArrayOutputStream()
                                val buffer = ByteArray(8192)
                                while (true) {
                                    if (cancelled.get()) throw InterruptedIOException("SSO provider call cancelled")
                                    val read = stream.read(buffer)
                                    if (read < 0) break
                                    if (output.size() + read > MAX_SSO_HTTP_BODY_BYTES) throw failure(target, SsoHttpFailure.TOO_LARGE)
                                    output.write(buffer, 0, read)
                                }
                                output.toByteArray()
                            } ?: ByteArray(0)
                            SsoHttpResponse(status, bytes.toString(Charsets.UTF_8))
                        } finally {
                            active.set(null)
                            connection.disconnect()
                        }
                        if (continuation.isActive) continuation.resume(response)
                    } catch (problem: Exception) {
                        val mapped = when (problem) {
                            is SsoHttpException -> problem
                            is java.net.SocketTimeoutException -> failure(target, SsoHttpFailure.TIMEOUT)
                            is IOException -> failure(target, SsoHttpFailure.UNAVAILABLE)
                            else -> problem
                        }
                        if (continuation.isActive) continuation.resumeWithException(mapped)
                    }
                }
            } catch (_: java.util.concurrent.RejectedExecutionException) {
                continuation.resumeWithException(failure(target, SsoHttpFailure.BUSY))
                null
            }
            continuation.invokeOnCancellation {
                cancelled.set(true)
                // disconnect() can block for as long as a trickling peer keeps the reader inside the stream's monitor, and
                // the `reading` flag is only a hint (the worker can flip it right after this check) — so it never runs on
                // the cancelling thread (the withTimeout dispatcher): a throwaway daemon thread takes it. The worker also
                // sees the cancelled flag between reads and frees itself at its next read.
                if (!reading.get()) {
                    val connection = active.getAndSet(null)
                    if (connection != null) Thread({ connection.disconnect() }, "sso-http-disconnect").apply { isDaemon = true }.start()
                }
                future?.cancel(true)
            }
        }

    /**
     * Configures the request, opens the socket and writes the body. The socket is opened after every request property
     * (a connected request is frozen) and BEFORE the cancel check: a cancel that lands before the socket exists finds nothing
     * to disconnect, and the worker used to go on and wait out the whole read timeout for a reply nobody reads (the v4.25.1
     * CI flake). The canceller sets the flag before it reads `active`; the worker sets `active` before calling this — so
     * either the check below sees the flag, or the canceller disconnects an open socket.
     */
    private fun HttpURLConnection.send(method: String, body: ByteArray?, authorization: String?, cancelled: AtomicBoolean) {
        instanceFollowRedirects = false
        connectTimeout = timeoutMillis
        readTimeout = timeoutMillis
        requestMethod = method
        setRequestProperty("Accept", "application/json")
        setRequestProperty("Accept-Encoding", "identity")
        if (authorization != null) setRequestProperty("Authorization", authorization)
        if (body != null) {
            doOutput = true
            setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
            setFixedLengthStreamingMode(body.size)
        }
        connect()
        if (cancelled.get()) throw InterruptedIOException("SSO provider call cancelled")
        if (body != null) outputStream.use { it.write(body) }
    }

    private fun parse(raw: String): URI {
        val uri = runCatching { URI(raw.trim()) }.getOrNull()
        val valid = uri != null && !uri.host.isNullOrBlank() && uri.rawUserInfo == null && uri.rawFragment == null &&
            (uri.scheme == "https" || (allowHttp && uri.scheme == "http"))
        if (!valid) throw SsoHttpException(SsoHttpFailure.INVALID_URL, uri?.scheme, uri?.host)
        return checkNotNull(uri)
    }

    private fun failure(uri: URI, kind: SsoHttpFailure) = SsoHttpException(kind, uri.scheme, uri.host)
    private fun formEncode(value: String) = URLEncoder.encode(value, Charsets.UTF_8)

    private companion object {
        val sharedExecutor = newSsoHttpExecutor()
    }
}

/** Two workers and a queue of eight; anything beyond is a typed BUSY rejection (AbortPolicy). */
internal fun newSsoHttpExecutor(): ThreadPoolExecutor = ThreadPoolExecutor(
    2, 2, 0, TimeUnit.MILLISECONDS, ArrayBlockingQueue(8),
    { runnable -> Thread(runnable, "sso-http").apply { isDaemon = true } },
    ThreadPoolExecutor.AbortPolicy(),
)
