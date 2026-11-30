package ch.nokillswit.plugins

import ch.nokillswit.auth.TOKEN_TYPE_ACCESS
import ch.nokillswit.auth.TokenBlocklistServiceKey
import ch.nokillswit.auth.SsoSessionClaims
import ch.nokillswit.auth.sso.SsoRuntimeKey
import ch.nokillswit.auth.ssoSessionClaims
import ch.nokillswit.infra.catchingFailures
import ch.nokillswit.infra.config.MAX_DURATION_SECONDS
import ch.nokillswit.infra.config.requireConfigLong
import com.auth0.jwt.JWT
import com.auth0.jwt.algorithms.Algorithm
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.*
import io.ktor.server.auth.*
import io.ktor.server.auth.jwt.*
import io.ktor.server.plugins.csrf.*
import io.ktor.util.AttributeKey

data class JwtConfig(
    val secret: String,
    val issuer: String,
    val audience: String,
    val realm: String,
    val accessExpiresInSeconds: Long,
    val refreshExpiresInSeconds: Long,
)

/**
 * Set on the call when the token-blocklist lookup inside `validate` threw: the challenge answers
 * the catch-all's 500 instead of the 401 a missing principal would otherwise produce — an outage
 * must never read as an invalid bearer token (see "Authorization model" in authorization.md).
 */
private val BlocklistFailureKey = AttributeKey<Throwable>("BlocklistFailure")

val JwtConfigKey = AttributeKey<JwtConfig>("JwtConfig")

fun Application.configureSecurity() {
    if (environment.config.propertyOrNull("security.csrf.enabled")?.getString()?.toBoolean() == true) {
        install(CSRF) {
            allowOrigin("http://localhost:8080")
            originMatchesHost()
            checkHeader("X-CSRF-Token")
            // The plugin's default rejection is a text/plain 400 and runs before StatusPages —
            // emit the RFC 7807 body here so every error response stays problem+json.
            onFailure { message ->
                respondProblem(HttpStatusCode.BadRequest, "Cross-site request validation failed: $message")
            }
        }
    }
    val jwtConfig = JwtConfig(
        secret = environment.config.property("jwt.secret").getString(),
        issuer = environment.config.property("jwt.issuer").getString(),
        audience = environment.config.property("jwt.audience").getString(),
        realm = environment.config.property("jwt.realm").getString(),
        // Range-checked (v4.5.2): each is multiplied into milliseconds, so an overflow made tokens
        // effectively never expire (or dead on arrival); the access token stays short-lived.
        accessExpiresInSeconds = requireConfigLong(environment.config, "jwt.accessExpiresInSeconds", min = 1, max = 86_400),
        refreshExpiresInSeconds = requireConfigLong(
            environment.config, "jwt.refreshExpiresInSeconds", min = 1, max = MAX_DURATION_SECONDS,
        ),
    )
    // Fail closed: a blank secret, the placeholder "secret", or the repo-committed demo key lets
    // anyone forge tokens for any user/role. Allowed (with a loud warning) only in development;
    // rejected at startup in production.
    val burnedSecrets = setOf(
        "secret",
        // Committed to docker-compose.yaml for the local clone-&-run demo — public, thus burned.
        "dev-only-9f3c1a7b2e8d4655b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d",
        // The k8s/templates/secret.yaml template placeholder — applying the template verbatim must not boot.
        "CHANGE-ME-openssl-rand-hex-32",
    )
    if (jwtConfig.secret.isBlank() || jwtConfig.secret in burnedSecrets) {
        val message = "JWT secret is unset or a publicly known value — set a strong, private JWT_SECRET."
        if (developmentMode) log.warn("$message (permitted in development only)")
        else error(message)
    }
    attributes.put(JwtConfigKey, jwtConfig)
    authentication {
        jwt {
            realm = jwtConfig.realm
            verifier(
                JWT.require(Algorithm.HMAC256(jwtConfig.secret))
                    .withAudience(jwtConfig.audience)
                    .withIssuer(jwtConfig.issuer)
                    .build()
            )
            validate { credential ->
                val audOk = credential.payload.audience.contains(jwtConfig.audience)
                // Only access tokens authenticate API calls; a refresh token used as a bearer is rejected.
                val typOk = credential.payload.getClaim("typ").asString() == TOKEN_TYPE_ACCESS
                // A structurally invalid token never reaches the database (no outage 500 for junk).
                if (!audOk || !typOk) return@validate null
                // Every token Lettuce mints carries a jti and an exp (auth/Tokens.kt). Without a jti
                // a token could never be blocklisted, so logout could not end it; without an exp
                // (java-jwt checks expiry only when the claim is present) it would never expire,
                // and its blocklist row would be pruned as already expired. Both are rejected like
                // any invalid token (v4.5.2, defence in depth: forging one needs the signing key).
                // Structural, so neither ever reaches the database.
                if (credential.payload.expiresAt == null) return@validate null
                val jti = credential.payload.id ?: return@validate null
                // The userId claim names the account; a token without one is rejected here too
                // (caller() would 401 it anyway). Structural, so it never reaches the database.
                val userId = credential.payload.getClaim("userId").asLong()
                    ?.takeIf { it in 0..UInt.MAX_VALUE.toLong() }?.toUInt()
                    ?: return@validate null
                val ssoClaims = credential.payload.ssoSessionClaims()
                if (ssoClaims == SsoSessionClaims.Malformed) return@validate null
                // ONE lookup: the jti is not revoked AND the account is still active — neither
                // deactivated nor soft-deleted — so deactivation ends a live session on its next
                // request rather than at the access token's expiry. A cancelled call (client
                // gone) mid-lookup unwinds — catchingFailures never swallows cancellation.
                val live = catchingFailures({
                    val blocklist = application.attributes[TokenBlocklistServiceKey]
                    when (ssoClaims) {
                        SsoSessionClaims.Absent -> blocklist.isSessionLive(jti, userId)
                        SsoSessionClaims.Malformed -> false
                        is SsoSessionClaims.Valid -> {
                            val runtime = application.attributes.getOrNull(SsoRuntimeKey)
                            runtime != null && blocklist.isSsoSessionLive(
                                jti, userId, ssoClaims.sessionId, ssoClaims.version, runtime.providerHash,
                            )
                        }
                    }
                }) { cause ->
                    // The lookup itself failed (database unreachable, pool acquire timeout) —
                    // that is an outage, not an invalid token. Ktor's JWT provider turns ANY
                    // throw out of validate into a plain challenge, so the cause is stashed
                    // on the call for the challenge below to answer with the catch-all's 500
                    // (v3.16.2; measured during the v3.16.1 pool work: 7 of a 120-request
                    // burst answered 401 this way, which the SPA reads as session expiry).
                    attributes.put(BlocklistFailureKey, cause)
                    return@validate null
                }
                if (live) JWTPrincipal(credential.payload) else null
            }
            // The challenge runs outside StatusPages, so emit the RFC 7807 body here too.
            challenge { _, _ ->
                val failure = call.attributes.getOrNull(BlocklistFailureKey)
                if (failure != null) {
                    call.respondInternalError(failure)
                } else {
                    call.respondProblem(HttpStatusCode.Unauthorized, "Missing or invalid bearer token")
                }
            }
        }
    }
}
