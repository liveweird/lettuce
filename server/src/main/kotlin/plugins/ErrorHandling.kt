package ch.nokillswit.plugins

import ch.nokillswit.audit.audit
import ch.nokillswit.authz.ConflictException
import ch.nokillswit.authz.ForbiddenException
import ch.nokillswit.authz.ItemizedProblemException
import ch.nokillswit.authz.NotFoundException
import ch.nokillswit.authz.ProblemItem
import ch.nokillswit.authz.TooManyRequestsException
import ch.nokillswit.authz.UnauthorizedException
import ch.nokillswit.auth.sso.SSO_CALLBACK_PATH
import ch.nokillswit.auth.sso.SSO_ERROR_FAILED
import ch.nokillswit.auth.sso.ssoErrorLocation
import io.ktor.server.auth.jwt.JWTPrincipal
import io.ktor.server.auth.principal
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.content.TextContent
import io.ktor.http.URLDecodeException
import io.ktor.http.decodeURLPart
import io.ktor.http.withCharset
import io.ktor.serialization.ContentConvertException
import io.ktor.server.application.*
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.plugins.CannotTransformContentToTypeException
import io.ktor.server.plugins.PayloadTooLargeException
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.request.contentLength
import io.ktor.server.request.path
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondRedirect
import io.ktor.util.cio.ChannelWriteException
import io.ktor.utils.io.ClosedByteChannelException
import io.r2dbc.spi.R2dbcException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.jetbrains.exposed.v1.exceptions.ExposedSQLException

/**
 * RFC 7807 problem detail. Serialized as `application/problem+json`.
 *
 * `type` defaults to `about:blank`, in which case `title` is the standard reason phrase for
 * `status` (per the RFC). `detail` is the occurrence-specific message. `errors` is the optional
 * RFC 7807 extension member of an itemized failure ([ItemizedProblemException]); it is omitted
 * from every other body.
 */
@Serializable
data class ProblemDetail(
    val type: String = "about:blank",
    val title: String,
    val status: Int,
    val detail: String? = null,
    val instance: String? = null,
    val errors: List<ProblemItem>? = null,
)

/** RFC 7807 media type for error bodies. */
val ProblemJson: ContentType = ContentType("application", "problem+json")

private val problemSerializer = Json { encodeDefaults = true; explicitNulls = false }

/**
 * Respond with an RFC 7807 `application/problem+json` body. Goes through [TextContent] explicitly
 * so ContentNegotiation does not relabel it as `application/json`. Usable from anywhere — including
 * the JWT `challenge`, which runs outside [StatusPages].
 */
suspend fun ApplicationCall.respondProblem(
    status: HttpStatusCode,
    detail: String? = null,
    title: String = status.description,
    instance: String? = null,
    errors: List<ProblemItem>? = null,
) {
    val problem = ProblemDetail(
        title = title,
        status = status.value,
        detail = detail,
        instance = instance,
        errors = errors,
    )
    respond(
        TextContent(
            problemSerializer.encodeToString(ProblemDetail.serializer(), problem),
            ProblemJson.withCharset(Charsets.UTF_8),
            status,
        )
    )
}

// Denials are part of the security audit trail: who tried what they may not do.
// [resourceIds] (ids only, comma-joined) names the denied resources of an itemized 403.
private fun ApplicationCall.auditDenied(detail: String?, resourceIds: List<UInt> = emptyList()) {
    val fields = mutableListOf<Pair<String, Any?>>(
        "method" to request.local.method.value,
        "path" to request.path(),
        "userId" to principal<JWTPrincipal>()?.payload?.getClaim("userId")?.asLong(),
        "detail" to detail,
    )
    if (resourceIds.isNotEmpty()) fields += "resourceIds" to resourceIds.joinToString(",")
    audit("authz.denied", *fields.toTypedArray())
}

private const val PG_UNIQUE_VIOLATION = "23505"

// character_not_in_repertoire: PostgreSQL rejects NUL (0x00) inside text values — a client
// error (nothing legitimate contains NUL), not a server fault.
private const val PG_CHARACTER_NOT_IN_REPERTOIRE = "22021"

private fun Throwable.hasSqlState(state: String): Boolean {
    var cur: Throwable? = this
    while (cur != null) {
        if (cur is R2dbcException && cur.sqlState == state) return true
        cur = cur.cause
    }
    return false
}

private const val MAX_LOGGED_CAUSE_DEPTH = 16

/**
 * Stand-in logged INSTEAD of a database failure. `ExposedR2dbcException.getMessage()` appends the
 * statements that failed and the driver's own message can quote the offending row, so a database
 * message may carry document contents — the never-log-document-contents rule
 * (`.claude/docs/observability.md`) therefore never lets one through. It carries only the exception
 * classes along the cause chain and the SQLSTATE, plus the ORIGINAL stack trace (so the failing
 * call site stays diagnosable), and never a message.
 */
internal class DatabaseFailureLogged(description: String, original: Throwable) : RuntimeException(description) {
    init {
        stackTrace = original.stackTrace
    }
}

/**
 * What to hand a logger for this throwable: itself, unless a database exception (R2DBC or Exposed) sits
 * in its cause chain, in which case a [DatabaseFailureLogged] with the classes and the SQLSTATE only.
 * Sites that log a throwable which may come from a query go through this (the telemetry sampler's
 * failure log, `.claude/docs/features/telemetry.md`).
 */
internal fun Throwable.safeForLog(): Throwable {
    val classes = ArrayList<String>()
    var sqlState: String? = null
    var hasDatabaseException = false
    var cur: Throwable? = this
    while (cur != null && classes.size < MAX_LOGGED_CAUSE_DEPTH) {
        classes += cur.javaClass.name
        if (cur is R2dbcException) {
            hasDatabaseException = true
            sqlState = sqlState ?: cur.sqlState
        }
        if (cur is ExposedSQLException) {
            hasDatabaseException = true
            sqlState = sqlState ?: cur.sqlState
        }
        cur = cur.cause
    }
    if (!hasDatabaseException) return this
    return DatabaseFailureLogged("database failure (sqlState=${sqlState ?: "none"}, causes=${classes.joinToString(" <- ")})", this)
}

// Internal (not private): the user-import loop classifies per-row duplicates with it.
internal fun Throwable.isUniqueViolation(): Boolean = hasSqlState(PG_UNIQUE_VIOLATION)

private const val PG_FOREIGN_KEY_VIOLATION = "23503"

/** A client-supplied id that references no row (the requireValidReferences 400 class). */
internal fun Throwable.isForeignKeyViolation(): Boolean = hasSqlState(PG_FOREIGN_KEY_VIOLATION)

internal fun Throwable.isCharacterNotInRepertoire(): Boolean = hasSqlState(PG_CHARACTER_NOT_IN_REPERTOIRE)

private suspend fun ApplicationCall.respondConflict() =
    respondProblem(HttpStatusCode.Conflict, "Resource already exists")

private const val MAX_LOGGED_PATH_CHARS = 200

/**
 * [raw] made safe for a log line: every char outside printable ASCII (0x20..0x7E) becomes `?` —
 * Netty hands a request-line path through with ESC/DEL/CR/LF intact, and an anonymous caller must
 * not be able to forge or colour log lines — and the length is capped.
 */
internal fun sanitizeForLog(raw: String, maxChars: Int = MAX_LOGGED_PATH_CHARS): String {
    val clean = raw.take(maxChars).map { if (it.code in 0x20..0x7E) it else '?' }.joinToString("")
    return if (raw.length > maxChars) "$clean..." else clean
}

/**
 * The size cap's 413 (plugins/BodyLimit.kt): one DEBUG line (method, sanitized route path without
 * the query string, declared length or "chunked", the cap) — CallLogging is not installed, so
 * without it a rejection would be invisible when someone looks; DEBUG, not INFO, because the
 * rejection is anonymous and un-rate-limited, so an INFO line would be a free log sink — and the
 * fixed problem body. Deliberately not audited: a malformed-request class like the 400s, with no
 * principal and no mutation.
 */
private suspend fun ApplicationCall.respondPayloadTooLarge() {
    val limit = requestBodyLimit()
    application.log.debug(
        "Request body rejected as too large: {} {} (Content-Length {}, cap {} bytes)",
        sanitizeForLog(request.local.method.value, maxChars = 16),
        sanitizeForLog(request.path()),
        request.contentLength() ?: "chunked",
        limit,
    )
    // The honest signal: a conforming client closes after reading it. The server deliberately does NOT
    // force the close — closing while the client is still uploading makes the OS send a RST that can
    // destroy this very 413, and under pipelining it would truncate an earlier in-flight response.
    response.header(HttpHeaders.Connection, "close")
    respondProblem(HttpStatusCode.PayloadTooLarge, "Request body must not exceed $limit bytes")
}

private suspend fun ApplicationCall.respondDbFailure(cause: Throwable) = when {
    cause.isUniqueViolation() -> respondConflict()
    cause.isCharacterNotInRepertoire() ->
        respondProblem(HttpStatusCode.BadRequest, "Text must not contain the NUL character")
    else -> respondInternalError(cause)
}

/** The catch-all's 500: logged with the cause, answered with the fixed problem body. Module-visible
 *  because the JWT challenge in plugins/Security.kt reuses it for a failed blocklist lookup. */
internal suspend fun ApplicationCall.respondInternalError(cause: Throwable) {
    application.log.error("Unhandled exception while processing ${request.local.method.value} ${request.path()}", cause)
    respondProblem(HttpStatusCode.InternalServerError, "An unexpected error occurred")
}

// ContentNegotiation wraps every converter failure in BadRequestException("Failed to convert
// request body to class ch.nokillswit...", JsonConvertException) — the FQCN is internal
// structure in a client-facing body (MT-007; API-ERR-003) and the text is Ktor-version
// -dependent, so it is replaced with fixed vocabulary. The wrap always carries a
// ContentConvertException in its cause chain; our own validators throw BadRequestException
// with no such cause, so their intentional messages pass through untouched.
private fun Throwable.hasContentConvertCause(): Boolean = cause?.findCause<ContentConvertException>() != null

/** The first [T] in this throwable's cause chain, starting at the throwable itself. */
private inline fun <reified T : Throwable> Throwable.findCause(): T? {
    var cur: Throwable? = this
    while (cur != null) {
        if (cur is T) return cur
        cur = cur.cause
    }
    return null
}

// The Resources plugin's path/query decode failures arrive as BadRequestException with this
// exact message (an overflowing id, a non-numeric segment) — equally internal vocabulary.
private const val RESOURCE_DECODE_MESSAGE = "Can't transform call to resource"

private fun clientSafeBadRequestDetail(cause: BadRequestException): String = when {
    cause.hasContentConvertCause() -> "Request body is invalid or does not match the expected schema"
    cause.message == RESOURCE_DECODE_MESSAGE -> "Path or query parameter is malformed"
    else -> cause.message ?: "Bad request"
}

// Path ids are unsigned (UInt) end-to-end, but the Resources plugin's parameter decoder maps a
// UInt via decodeInt().toUInt() — a negative segment like /users/-1 silently WRAPPED to
// 4294967295 and flowed into the normal lookup instead of failing (MT-005), contradicting the
// spec's `minimum: 0`. No legitimate /api/ path has a negative-integer segment. JSON BODIES are
// unaffected: kotlinx-serialization's JSON decoder rejects a negative or overflowing UInt
// outright (the MT-007 400; pinned in PayloadValidationTest), so no body-side intercept exists.
private val NEGATIVE_ID_SEGMENT = Regex("""^-\d+$""")

private fun ApplicationCall.hasNegativeIdSegment(): Boolean {
    // isApiPath() normalizes like the router (a leading `//api/…` still reaches the handler).
    return isApiPath() &&
        request.path().split('/').any { NEGATIVE_ID_SEGMENT.matches(it.decodeURLPart()) }
}

// A client disconnecting mid-response (a browser aborting a static-asset download, e.g.) is not
// a server fault — the response channel is already gone by the time this fires, so there is
// nothing left to write a body to. Seen twice per e2e run on `/assets/*.js` GETs (checkup #36,
// C10) as [ClosedByteChannelException] ("Cannot write to channel"); its sibling
// [ChannelWriteException] wraps the same failure on the CIO engine's other write paths. Kept to
// these two NAMED Ktor types (the two `exception<…>` handlers in [configureErrorHandling]) rather
// than a generic IOException-with-closed-cause heuristic, which would risk swallowing a genuine
// server-side write fault under the same DEBUG line.
private fun ApplicationCall.logClientDisconnect(cause: Throwable) {
    application.log.debug(
        "Client disconnected mid-response ({}): {} {}",
        cause.message,
        request.local.method.value,
        request.path(),
    )
}

/**
 * The SSO callback answers a 302 for EVERY outcome (the spec's registered deviation). Routing decodes its query before the
 * handler runs, so a malformed escape surfaces here — as Ktor's `BadRequestException("Unable to decode query parameters")`
 * wrapping the `URLDecodeException`, or the bare exception — and is answered with the failed redirect, leaving the attempt
 * cookie alone (a hostile page must not end a victim's attempt). Pinned by `MalformedEscapeTest`.
 */
private suspend fun ApplicationCall.respondSsoCallbackFailure(): Boolean {
    if (request.normalizedPath() != SSO_CALLBACK_PATH) return false
    respondRedirect(ssoErrorLocation(SSO_ERROR_FAILED))
    return true
}

fun Application.configureErrorHandling() {
    install(StatusPages) {
        // The per-IP RateLimit plugin rejects with a bodiless 429; give it the same RFC 7807
        // body every other error carries. NOTE: this status handler intercepts EVERY 429 that
        // StatusPages itself didn't produce — so caller-specific 429s (the login lockout) must
        // go through TooManyRequestsException below (handled calls are marked and skipped),
        // never a direct respondProblem, or their specific detail would be replaced.
        status(HttpStatusCode.TooManyRequests) { call, status ->
            if (call.request.normalizedPath() == SSO_CALLBACK_PATH) {
                call.respondRedirect(ssoErrorLocation(SSO_ERROR_FAILED))
                return@status
            }
            call.respondProblem(status, "Rate limit exceeded — retry later")
        }
        // Routing's wrong-method-on-an-existing-path rejection is a bodiless 405; give it the
        // RFC 7807 body every other error carries (MT-004; API-ERR-001). No `Allow` header —
        // Ktor does not surface the allowed-method set at this point (noted in the guidelines).
        status(HttpStatusCode.MethodNotAllowed) { call, status ->
            call.respondProblem(status, "Method not allowed for this resource")
        }
        exception<TooManyRequestsException> { call, cause ->
            call.respondProblem(HttpStatusCode.TooManyRequests, cause.message ?: "Too many requests")
        }
        // A body cut off by the size cap while streaming surfaces WRAPPED: ContentNegotiation
        // rethrows every converter failure as BadRequestException("Failed to convert request
        // body…", cause) with the PayloadTooLargeException as the cause — so it is checked BEFORE
        // the converter-failure vocabulary, or a chunked oversized body would answer a 400.
        exception<BadRequestException> { call, cause ->
            if (call.respondSsoCallbackFailure()) return@exception
            if (cause.findCause<PayloadTooLargeException>() != null) {
                call.respondPayloadTooLarge()
            } else {
                call.respondProblem(HttpStatusCode.BadRequest, clientSafeBadRequestDetail(cause))
            }
        }
        // A malformed percent-escape in a query string or a cookie (`?q=%zz`, a cookie value `%`) is thrown by Ktor's lazy
        // decoding wherever a handler first reads it: the client's doing, so a fixed-text 400 — never a 500 with an ERROR
        // stack that would carry the raw input. (The path's own escapes are `normalizedPath()`'s, plugins/RequestPaths.kt.)
        exception<URLDecodeException> { call, _ ->
            if (call.respondSsoCallbackFailure()) return@exception
            call.respondProblem(HttpStatusCode.BadRequest, "Request contains a malformed percent-encoding")
        }
        // The raw shape: the body limit's Content-Length precheck throws it before routing.
        exception<PayloadTooLargeException> { call, _ -> call.respondPayloadTooLarge() }
        // A POST/PUT with NO Content-Type (a truly body-less request) never enters
        // ContentNegotiation (no converter matches ContentType.Any), so `call.receive` throws
        // this instead of the BadRequestException the converter path wraps malformed JSON in —
        // and it used to escape to the 500 catch-all (v2.34.0; the 22021 central-mapping
        // precedent). Deliberately NOT the abstract ContentTransformationException parent:
        // that would mislabel the PayloadTooLarge (413, handled above since v4.14.1) / a future
        // UnsupportedMediaType (415).
        exception<CannotTransformContentToTypeException> { call, _ ->
            call.respondProblem(HttpStatusCode.BadRequest, "Request body is missing or not JSON")
        }
        exception<UnauthorizedException> { call, cause ->
            call.respondProblem(HttpStatusCode.Unauthorized, cause.message ?: "Unauthorized")
        }
        exception<ForbiddenException> { call, cause ->
            call.auditDenied(cause.message)
            call.respondProblem(HttpStatusCode.Forbidden, cause.message ?: "Forbidden")
        }
        // An itemized failure (the optional `errors` member); a 403 is audited like any denial.
        exception<ItemizedProblemException> { call, cause ->
            if (cause.status == HttpStatusCode.Forbidden) call.auditDenied(cause.message, cause.deniedIds)
            call.respondProblem(cause.status, cause.message, errors = cause.errors)
        }
        exception<NotFoundException> { call, cause ->
            call.respondProblem(HttpStatusCode.NotFound, cause.message ?: "Resource not found")
        }
        exception<ConflictException> { call, cause ->
            call.respondProblem(HttpStatusCode.Conflict, cause.message ?: "Conflict", instance = cause.instance)
        }
        // Non-unique DB failures fall through to a 500 problem (logged) instead of rethrowing,
        // which would escape StatusPages and yield a bodiless default 500.
        exception<ExposedSQLException> { call, cause ->
            call.respondDbFailure(cause)
        }
        exception<R2dbcException> { call, cause ->
            call.respondDbFailure(cause)
        }
        // Registered BEFORE the catch-all (checkup #36, C10) — a client-disconnect write
        // failure logs at DEBUG (no stack) and attempts no response; the channel is already gone.
        exception<ClosedByteChannelException> { call, cause -> call.logClientDisconnect(cause) }
        exception<ChannelWriteException> { call, cause -> call.logClientDisconnect(cause) }
        exception<Throwable> { call, cause ->
            call.respondInternalError(cause)
        }
    }
    // The negative-id rejection (MT-005) runs before routing, so no handler ever sees the
    // silently wrapped value; StatusPages above turns the throw into the problem body.
    intercept(ApplicationCallPipeline.Plugins) {
        if (call.hasNegativeIdSegment()) {
            throw BadRequestException("Path id must be a non-negative integer")
        }
    }
}
