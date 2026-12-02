package ch.nokillswit

import ch.nokillswit.auth.sso.IdTokenRejectedException
import ch.nokillswit.auth.sso.IdTokenVerifier
import ch.nokillswit.auth.sso.SsoConfig
import ch.nokillswit.auth.sso.SsoDiscovery
import ch.nokillswit.auth.sso.SsoUpstreamException
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking

/**
 * The ID-token verifier and the discovery cache against the in-process [StubIdp], with a hand-moved clock: the JWKS cache
 * rules (one fetch, hourly expiry, one refetch per minute for an unknown kid), the JWK defects (not RSA, not for signing,
 * too small, malformed), and discovery's issuer/scheme rules. The end-to-end rejections live in `SsoLoginTest`.
 */
class IdTokenVerifierTest {

    private fun config(stub: StubIdp, allowHttp: Boolean = false, domains: Set<String> = emptySet()) = SsoConfig(
        label = "Okta",
        issuer = stub.issuer,
        clientId = stub.clientId,
        clientSecret = stub.clientSecret,
        redirectUri = "https://lettuce.example.com/api/v1/login/sso/callback",
        postLogoutRedirectUri = "https://lettuce.example.com/login",
        scopes = "openid email profile",
        allowedEmailDomains = domains,
        allowHttp = allowHttp,
    )

    private class Rig(val stub: StubIdp, val clock: MovableClock, val verifier: IdTokenVerifier, val discovery: SsoDiscovery)

    private fun rig(stub: StubIdp, config: SsoConfig = config(stub), clock: MovableClock = MovableClock()): Rig {
        val discovery = SsoDiscovery(config, { stub }, clock = clock::millis)
        return Rig(stub, clock, IdTokenVerifier(config, discovery, { stub }, clock), discovery)
    }

    private fun Rig.token(claims: Map<String, Any?> = emptyMap(), key: StubKey = stub.published.first()): String =
        stub.mint(
            mapOf(
                "iat" to clock.millis() / 1000, "exp" to clock.millis() / 1000 + 3600,
                "iss" to stub.issuer, "aud" to stub.clientId, "sub" to "s-1", "email" to "Ada@Example.test",
                "email_verified" to true, "nonce" to "n-1",
            ) + claims,
            key,
        )

    private fun rejection(block: suspend () -> Unit): IdTokenRejectedException =
        assertFailsWith<IdTokenRejectedException> { runBlocking { block() } }

    @Test
    fun `a valid token yields the canonical email and subject, the name is bounded, an azp equal to the client passes`() = runBlocking {
        val stub = StubIdp()
        val rig = rig(stub)
        val verified = rig.verifier.verify(
            rig.token(mapOf("azp" to stub.clientId, "aud" to listOf(stub.clientId), "name" to "N".repeat(500))),
            "n-1",
        )
        assertEquals("ada@example.test", verified.email)
        assertEquals("s-1", verified.subject)
        assertEquals(200, verified.name?.length)
        assertNull(rig.verifier.verify(rig.token(), "n-1").name)
    }

    @Test
    fun `an audience list is accepted only when every entry is the client id - Lettuce is stricter than the spec`() = runBlocking<Unit> {
        val stub = StubIdp()
        val rig = rig(stub)
        // Toadie accepts ["other", client]; Lettuce refuses any audience that is not this client (decided, pinned).
        val first = rig.token(mapOf("aud" to listOf("other", stub.clientId)))
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(first, "n-1") }.reason)
        val second = rig.token(mapOf("aud" to listOf(stub.clientId, "other")))
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(second, "n-1") }.reason)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(mapOf("aud" to listOf("a", "b"))), "n-1") }.reason)
        assertEquals("s-1", rig.verifier.verify(rig.token(mapOf("aud" to listOf(stub.clientId, stub.clientId))), "n-1").subject)
    }

    @Test
    fun `the rejection reasons are the audited vocabulary and carry the email only after the signature verified`() = runBlocking<Unit> {
        val stub = StubIdp()
        val rig = rig(stub, config(stub, domains = setOf("example.test")))
        val unverified = rejection { rig.verifier.verify(rig.token(mapOf("email_verified" to false)), "n-1") }
        assertEquals("email_unverified", unverified.reason)
        assertEquals("ada@example.test", unverified.email)
        assertEquals("s-1", unverified.subject)
        val domain = rejection { rig.verifier.verify(rig.token(mapOf("email" to "x@other.test")), "n-1") }
        assertEquals("domain_not_allowed", domain.reason)
        val invalid = rejection { rig.verifier.verify(rig.token(), "another-nonce") }
        assertEquals("id_token_invalid", invalid.reason)
        assertNull(invalid.email)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify("x".repeat(20_000), "n-1") }.reason)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(mapOf("email" to "no-at-sign")), "n-1") }.reason)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(mapOf("sub" to "s".repeat(256))), "n-1") }.reason)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(mapOf("azp" to "other")), "n-1") }.reason)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(mapOf("nonce" to null)), "n-1") }.reason)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(mapOf("iat" to null)), "n-1") }.reason)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(mapOf("iss" to "https://evil.test")), "n-1") }.reason)
    }

    @Test
    fun `the JWKS is fetched once, expires after an hour, and an unknown kid refetches at most once a minute`() = runBlocking<Unit> {
        val stub = StubIdp()
        val rig = rig(stub)
        repeat(3) { rig.verifier.verify(rig.token(), "n-1") }
        assertEquals(1, stub.jwksFetches.get())

        val unknown = StubKey.rsa2048("kid-x", 1)
        rejection { rig.verifier.verify(rig.token(key = unknown), "n-1") }
        // The first unknown kid is the first refetch since the cache was filled a moment ago: inside the minute, none.
        assertEquals(1, stub.jwksFetches.get())
        rig.clock.advanceSeconds(61)
        rejection { rig.verifier.verify(rig.token(key = unknown), "n-1") }
        assertEquals(2, stub.jwksFetches.get())
        rejection { rig.verifier.verify(rig.token(key = unknown), "n-1") }
        assertEquals(2, stub.jwksFetches.get(), "a second unknown kid inside the minute is not another fetch")

        rig.clock.advanceSeconds(3600)
        rig.verifier.verify(rig.token(), "n-1")
        assertEquals(3, stub.jwksFetches.get(), "an hour-old cache is refreshed even for a known kid")
    }

    @Test
    fun `a JWKS that cannot be refetched after its hour keeps serving the last good key set, for at most a day past its expiry`() =
        runBlocking<Unit> {
            val stub = StubIdp()
            val rig = rig(stub)
            // The tokens must outlive the hand-moved clock.
            val far = mapOf<String, Any?>("exp" to System.currentTimeMillis() / 1000 + 5 * 86400)
            rig.verifier.verify(rig.token(far), "n-1")
            assertEquals(1, stub.jwksFetches.get())

            stub.jwksStatus = 503
            rig.clock.advanceSeconds(3601)
            rig.verifier.verify(rig.token(far), "n-1")
            assertEquals(2, stub.jwksFetches.get(), "the refresh was attempted and failed; the stale key set verified")
            rig.verifier.verify(rig.token(far), "n-1")
            assertEquals(2, stub.jwksFetches.get(), "no second attempt inside the minute")
            rig.clock.advanceSeconds(61)
            rig.verifier.verify(rig.token(far), "n-1")
            assertEquals(3, stub.jwksFetches.get())

            // An unknown kid during the outage is a plain rejection, not an outage error.
            rig.clock.advanceSeconds(61)
            val unknown = rig.token(far, StubKey.rsa2048("kid-x", 1))
            assertEquals("id_token_invalid", rejection { rig.verifier.verify(unknown, "n-1") }.reason)

            // Past the staleness bound there is no key set: the outage surfaces (the caller maps it to idp_unavailable).
            rig.clock.advanceSeconds(25 * 3600)
            assertFailsWith<SsoUpstreamException> { rig.verifier.verify(rig.token(far), "n-1") }
            // And a failure is never cached as good: the recovery is picked up on the very next call.
            stub.jwksStatus = 200
            rig.verifier.verify(rig.token(far), "n-1")
        }

    @Test
    fun `a JWKS entry that is not usable for signing yields a rejection, and the first of two duplicate kids wins`() = runBlocking<Unit> {
        val stub = StubIdp()
        val rig = rig(stub)
        val good = StubKey.rsa2048("kid-1")
        // Publish a poisoned duplicate AFTER the real key: the first entry must keep the kid.
        stub.published = listOf(good, StubKey("kid-1", StubKey.rsa2048("x", 1).pair))
        rig.verifier.verify(rig.token(key = good), "n-1")
        assertEquals("id_token_invalid", rejection { rig.verifier.verify(rig.token(key = StubKey.rsa2048("kid-1", 1)), "n-1") }.reason)
    }

    @Test
    fun `JWK defects - not RSA, not for signing, under 2048 bits, malformed - are rejections while a good key beside them still works`() =
        runBlocking<Unit> {
            val stub = StubIdp()
            val enc = Base64.getUrlEncoder().withoutPadding()
            fun jwk(
                key: StubKey,
                kid: String,
                extra: String = """"kty":"RSA","use":"sig"""",
                n: String? = null,
                e: String? = null,
            ): String {
                val modulus = key.publicKey.modulus.toByteArray().let { if (it[0] == 0.toByte()) it.copyOfRange(1, it.size) else it }
                val exponent = enc.encodeToString(key.publicKey.publicExponent.toByteArray())
                return """{$extra,"kid":"$kid","n":"${n ?: enc.encodeToString(modulus)}","e":"${e ?: exponent}"}"""
            }
            val good = StubKey.rsa2048("kid-good", 0)
            val spare = StubKey.rsa2048("kid-bad", 1)
            val small = StubKey.rsa1024("kid-small")
            stub.jwksBodyOverride = "{\"keys\":[" + listOf(
                jwk(good, "kid-good"),
                jwk(spare, "kid-ec", extra = """"kty":"EC","use":"sig""""),
                jwk(spare, "kid-enc", extra = """"kty":"RSA","use":"enc""""),
                jwk(small, "kid-small"),
                jwk(spare, "kid-badn", n = "***not base64***"),
                jwk(spare, "kid-bade", e = "***"),
                """{"kty":"RSA","use":"sig","kid":"kid-nomodulus"}""",
                """"not an object"""",
                """{"kty":"RSA","use":"sig"}""",
            ).joinToString(",") + "]}"
            val rig = rig(stub)
            assertEquals("s-1", rig.verifier.verify(rig.token(key = good), "n-1").subject)
            for (kid in listOf("kid-ec", "kid-enc", "kid-small", "kid-badn", "kid-bade", "kid-nomodulus")) {
                val signer = if (kid == "kid-small") small else spare
                val reason = rejection { rig.verifier.verify(rig.token(key = StubKey(kid, signer.pair)), "n-1") }.reason
                assertEquals("id_token_invalid", reason, kid)
            }
        }

    @Test
    fun `a failing JWKS is an upstream failure, not a rejection`() = runBlocking<Unit> {
        val stub = StubIdp()
        // jwks_uri pointed at the token endpoint, which answers a non-JWKS error: the JWKS fetch fails upstream.
        val rig = rig(stub)
        stub.discoveryOverrides = mapOf("jwks_uri" to "${stub.issuer}/v1/token")
        assertFailsWith<SsoUpstreamException> { rig.verifier.verify(rig.token(), "n-1") }
        stub.discoveryOverrides = emptyMap()
        stub.jwksBodyOverride = "not json"
        assertFailsWith<SsoUpstreamException> { rig(stub).verifier.verify(rig.token(), "n-1") }
    }

    @Test
    fun `an ID token above the verification cap is rejected without any key fetch`() = runBlocking<Unit> {
        val stub = StubIdp()
        val rig = rig(stub)
        assertEquals("id_token_invalid", rejection { rig.verifier.verify("x".repeat(16 * 1024 + 1), "n-1") }.reason)
        assertEquals(0, stub.jwksFetches.get())
    }

    @Test
    fun `discovery requires the exact issuer, https endpoints outside development, and is cached an hour`() = runBlocking<Unit> {
        run {
            val stub = StubIdp()
            val rig = rig(stub)
            val endpoints = rig.discovery.endpoints()
            rig.discovery.endpoints()
            assertEquals(1, stub.discoveryFetches.get())
            assertEquals("${stub.issuer}/v1/token", endpoints.tokenEndpoint)
            rig.clock.advanceSeconds(3601)
            rig.discovery.endpoints()
            assertEquals(2, stub.discoveryFetches.get())
        }
        run {
            val stub = StubIdp()
            stub.discoveryIssuer = stub.issuer + "/"
            assertFailsWith<SsoUpstreamException> { rig(stub).discovery.endpoints() }
        }
        listOf(
            mapOf("token_endpoint" to "http://idp.example.com/token"),
            mapOf("jwks_uri" to "http://idp.example.com/keys"),
            mapOf("authorization_endpoint" to "http://idp.example.com/authorize"),
            mapOf("token_endpoint" to null),
            mapOf("jwks_uri" to "not a url"),
            mapOf("authorization_endpoint" to "https://user:pw@idp.example.com/authorize"),
        ).forEach { overrides ->
            val stub = StubIdp()
            stub.discoveryOverrides = overrides
            assertFailsWith<SsoUpstreamException>(overrides.toString()) { rig(stub).discovery.endpoints() }
        }
        // Development accepts an http endpoint.
        run {
            val stub = StubIdp()
            stub.discoveryOverrides = mapOf("authorization_endpoint" to "http://localhost:9000/authorize")
            val endpoints = rig(stub, config(stub, allowHttp = true)).discovery.endpoints()
            assertEquals("http://localhost:9000/authorize", endpoints.authorizationEndpoint)
        }
    }

    @Test
    fun `the end-session endpoint is optional - absent is null, an unusable one is null with one warning that names only the field`() =
        runBlocking<Unit> {
            fun discoveryOf(stub: StubIdp, warnings: MutableList<String>, config: SsoConfig = config(stub)) =
                SsoDiscovery(config, { stub }, onWarn = { warnings += it })
            run {
                val stub = StubIdp()
                val warnings = mutableListOf<String>()
                assertNull(discoveryOf(stub, warnings).endpoints().endSessionEndpoint)
                assertTrue(warnings.isEmpty(), "an absent optional member is not worth a log line")
            }
            run {
                val stub = StubIdp()
                stub.advertiseEndSession()
                val warnings = mutableListOf<String>()
                assertEquals("${stub.issuer}/v1/logout", discoveryOf(stub, warnings).endpoints().endSessionEndpoint)
                assertTrue(warnings.isEmpty())
            }
            // Unusable values never fail discovery (login keeps working): null plus exactly one warning, never the value.
            listOf(
                "http://idp.example.com/logout",
                "not a url",
                "https://user:pw@idp.example.com/logout",
                "https://idp.example.com/logout#frag",
            ).forEach { bad ->
                val stub = StubIdp()
                stub.discoveryOverrides = mapOf("end_session_endpoint" to bad)
                val warnings = mutableListOf<String>()
                val endpoints = discoveryOf(stub, warnings).endpoints()
                assertNull(endpoints.endSessionEndpoint, bad)
                assertEquals(1, warnings.size, bad)
                assertTrue("end_session_endpoint" in warnings.single())
                assertTrue(warnings.single().none { it == '/' }, "no URL in the warning")
                assertEquals("${stub.issuer}/v1/token", endpoints.tokenEndpoint)
            }
            // Development accepts an http end-session endpoint like the others.
            run {
                val stub = StubIdp()
                stub.discoveryOverrides = mapOf("end_session_endpoint" to "http://localhost:9000/logout")
                val endpoints = discoveryOf(stub, mutableListOf(), config(stub, allowHttp = true)).endpoints()
                assertEquals("http://localhost:9000/logout", endpoints.endSessionEndpoint)
            }
        }
}
