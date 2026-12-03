package ch.nokillswit.authz

import io.ktor.http.HttpStatusCode
import kotlinx.serialization.Serializable

class UnauthorizedException(message: String = "Authentication required") : RuntimeException(message)

class ForbiddenException(message: String = "Forbidden") : RuntimeException(message)

/**
 * Addressed resource does not exist (or is soft-deleted / lives under a different parent path)
 * → 404 with the given detail. Routes throw it from read preambles and zero-row mutation
 * results instead of hand-rolling a respondProblem + return.
 */
class NotFoundException(message: String = "Resource not found") : RuntimeException(message)

/**
 * Requested action conflicts with the resource's current state (e.g. an invalid status
 * transition, or a duplicate of an in-progress resource). [instance] optionally points at the
 * conflicting resource (an API path) and rides the ProblemDetail `instance` field, so clients
 * can link to it.
 */
class ConflictException(
    message: String = "Conflict",
    val instance: String? = null,
) : RuntimeException(message)

/**
 * Caller-specific throttling (e.g. the per-account login lockout) → 429 with the given detail.
 * Distinct from the per-IP RateLimit plugin's bodiless 429, which the StatusPages
 * `status(TooManyRequests)` handler completes with a generic problem body.
 */
class TooManyRequestsException(message: String = "Too many requests") : RuntimeException(message)

/**
 * One entry of an itemized problem body (the optional `errors` extension member of the shared
 * RFC 7807 problem document). [code] is a stable machine-readable token, [detail] the
 * occurrence-specific message, [pointer] a JSON Pointer in URI-fragment form to the request member
 * the entry is about (e.g. `#/kpis/0/set/2`).
 */
@Serializable
data class ProblemItem(val code: String, val detail: String, val pointer: String)

/**
 * A failure that names the offending request items one by one: answers [status] with [message] as
 * the detail and [errors] as the problem body's `errors` member (in [ProblemDetail]). A 403 is
 * audited exactly like [ForbiddenException] (`authz.denied`), plus the denied resources'
 * [deniedIds] (ids only) as the event's `resourceIds` field.
 */
class ItemizedProblemException(
    val status: HttpStatusCode,
    message: String,
    val errors: List<ProblemItem>,
    val deniedIds: List<UInt> = emptyList(),
) : RuntimeException(message)
