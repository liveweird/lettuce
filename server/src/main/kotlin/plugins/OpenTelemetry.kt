package ch.nokillswit.plugins

import ch.nokillswit.DEFAULT_TRACES_EXPORTER
import ch.nokillswit.auth.sso.SSO_CALLBACK_PATH
import ch.nokillswit.getOpenTelemetry
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.path
import io.ktor.util.AttributeKey
import io.opentelemetry.api.OpenTelemetry
import io.opentelemetry.instrumentation.ktor.v3_0.KtorServerTelemetry
import io.opentelemetry.instrumentation.logback.appender.v1_0.OpenTelemetryAppender

/**
 * The one OpenTelemetry SDK of the process, published by [configureOpenTelemetry] so later modules (today
 * `infra/db/Database.kt`, which wraps the R2DBC pool for DB spans) share it instead of building a second one.
 */
val OpenTelemetryKey = AttributeKey<OpenTelemetry>("OpenTelemetry")

/**
 * True when the effective `otel.traces.exporter` is anything but `none` — resolved exactly as the SDK
 * autoconfigure does (system property, then `OTEL_TRACES_EXPORTER`, then core's default [DEFAULT_TRACES_EXPORTER]).
 * Gates the DB-span wrapper: it costs CPU per statement even when nothing is exported (FINDINGS F18), so the shipped
 * default path (exporter `none`) must not pay it.
 */
internal fun tracesExporterConfigured(): Boolean {
    val raw = System.getProperty("otel.traces.exporter") ?: System.getenv("OTEL_TRACES_EXPORTER") ?: DEFAULT_TRACES_EXPORTER
    val exporters = raw.split(',').map { it.trim().lowercase() }.filter { it.isNotEmpty() }
    // An explicitly EMPTY value overrides core's default and the SDK then falls back to `otlp` (its own default).
    return exporters.isEmpty() || exporters.any { it != "none" }
}

/** Whether `infra/db/Database.kt` wraps the pool with the R2DBC span instrumentation (see [tracesExporterConfigured]). */
val DbSpansEnabledKey = AttributeKey<Boolean>("DbSpansEnabled")

fun Application.configureOpenTelemetry() {
    val openTelemetry = getOpenTelemetry(serviceName = "lettuce")
    attributes.put(OpenTelemetryKey, openTelemetry)
    attributes.put(DbSpansEnabledKey, tracesExporterConfigured())
    // Wire the Logback OTel appender to this SDK; flushes the pre-install buffer of boot logs.
    OpenTelemetryAppender.install(openTelemetry)

    install(KtorServerTelemetry) {
        setOpenTelemetry(openTelemetry)
        capturedRequestHeaders(HttpHeaders.UserAgent)
        attributesExtractor {
            onStart {
                attributes.put("start-time", System.currentTimeMillis())
            }
            onEnd {
                attributes.put("end-time", System.currentTimeMillis())
                // Overwrite the HTTP extractor's start attribute before the span is exported.
                // The authorization code and state arrive in the OIDC callback query.
                val path = request.path()
                if (path == SSO_CALLBACK_PATH || normalizedCallback(path)) {
                    attributes.put("url.query", "[redacted]")
                }
            }
        }
    }
}

private fun normalizedCallback(path: String): Boolean {
    if ('%' !in path && "//" !in path && !path.endsWith('/')) return false
    val normalized = path.split('/').filter(String::isNotEmpty).joinToString("/", prefix = "/")
    return runCatching { normalized.decodeURLPart() }.getOrNull() == SSO_CALLBACK_PATH
}
