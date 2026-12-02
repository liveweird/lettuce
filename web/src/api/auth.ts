// Auth flows — login (incl. the MFA second step), logout, and self-service password reset
// (transport in ./http, session state in ./session).

import { asSupportedLanguage, loadLanguageWithin } from "../i18n";
import { internalReturnLocation } from "../utils/url";
import { API_BASE, ApiError, safeJson, timeoutSignal } from "./http";
import type { components, paths } from "./schema";
import {
  captureSession,
  clearSession,
  isSessionCurrent,
  persistSession,
  SessionChangedError,
} from "./session";

type LoginBody = paths["/api/v1/login"]["post"]["requestBody"]["content"]["application/json"];
// Tokens, or (MFA-enabled accounts) a second-factor challenge — discriminate via isMfaChallenge.
type LoginOk = paths["/api/v1/login"]["post"]["responses"]["200"]["content"]["application/json"];
type LoginSuccess = components["schemas"]["LoginResponse"];
type LogoutResponse = components["schemas"]["LogoutResponse"];
export type MfaChallenge = components["schemas"]["MfaChallengeResponse"];

export function isMfaChallenge(data: LoginOk): data is MfaChallenge {
  return "mfaRequired" in data;
}

export async function login(credentials: LoginBody): Promise<LoginOk> {
  const session = captureSession();
  const res = await fetch(`${API_BASE}/api/v1/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
    signal: timeoutSignal(),
  });
  if (!isSessionCurrent(session)) throw new SessionChangedError();
  if (!res.ok) {
    const body = await safeJson(res);
    if (!isSessionCurrent(session)) throw new SessionChangedError();
    throw new ApiError(res.status, body);
  }
  const data = (await res.json()) as LoginOk;
  if (!isSessionCurrent(session)) throw new SessionChangedError();
  // An MFA challenge carries no tokens — the session starts only after verifyMfa.
  if (!isMfaChallenge(data)) await startSession(data, session);
  return data;
}

// Non-EN bundles are lazy: fetch the account's stored language BEFORE the session starts (nothing is
// written yet, so this is session-safe), so the first signed-in paint is already in it instead of
// flashing English. Capped — a slow network falls back to English, and `persistSession`'s own
// switchLanguage then swaps the language the moment the bundle lands.
const SIGN_IN_LANGUAGE_CAP_MS = 1000;
async function startSession(data: LoginSuccess, session: ReturnType<typeof captureSession>): Promise<void> {
  if (data.language) await loadLanguageWithin(asSupportedLanguage(data.language), SIGN_IN_LANGUAGE_CAP_MS);
  if (!isSessionCurrent(session)) throw new SessionChangedError();
  persistSession(data);
}

type MfaVerifyBody =
  paths["/api/v1/login/mfa"]["post"]["requestBody"]["content"]["application/json"];

/**
 * Second login step for MFA-enabled accounts: exchanges the challenge id + emailed 6-digit
 * code for the ordinary token pair (persisted like a login). Throws ApiError on 401
 * (invalid/expired code), 403 (account deactivated meanwhile), or 429 (rate-limited).
 */
export async function verifyMfa(challengeId: string, code: string): Promise<LoginSuccess> {
  const session = captureSession();
  const body: MfaVerifyBody = { challengeId, code };
  const res = await fetch(`${API_BASE}/api/v1/login/mfa`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: timeoutSignal(),
  });
  if (!isSessionCurrent(session)) throw new SessionChangedError();
  if (!res.ok) {
    const responseBody = await safeJson(res);
    if (!isSessionCurrent(session)) throw new SessionChangedError();
    throw new ApiError(res.status, responseBody);
  }
  const data = (await res.json()) as LoginSuccess;
  if (!isSessionCurrent(session)) throw new SessionChangedError();
  await startSession(data, session);
  return data;
}

type PasswordResetBody =
  paths["/api/v1/password-reset"]["post"]["requestBody"]["content"]["application/json"];

/**
 * Self-service password reset. Always 202 for a well-formed request (no account enumeration);
 * throws ApiError on 429 (one request per minute per address) or 503 (deployment without email).
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const body: PasswordResetBody = { email };
  const res = await fetch(`${API_BASE}/api/v1/password-reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: timeoutSignal(),
  });
  if (!res.ok) throw new ApiError(res.status, await safeJson(res));
}

/** Only an http(s) URL may be navigated to after provider logout. */
function httpUrlOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:" ? value : null;
  } catch {
    return null;
  }
}

// This only selects the logout retry. The server verifies the JWT and its SSO
// session before it can renew or revoke anything.
function isSsoRefreshToken(token: string): boolean {
  const payload = token.split(".")[1];
  if (!payload) return false;
  try {
    const claims = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/"))) as {
      sid?: unknown;
      ssoVersion?: unknown;
    } | null;
    return typeof claims?.sid === "string" && typeof claims.ssoVersion === "number";
  } catch {
    return false;
  }
}

export async function logout(): Promise<string | null> {
  const { token, refreshToken } = captureSession();
  // Local sign-out is the security boundary and must not wait for a network round-trip.
  // It also clears partial/legacy sessions whose access token is already missing.
  clearSession();
  if (!token) return null;
  const signedOutSession = captureSession();
  let endSessionUrl: string | null = null;
  const signal = timeoutSignal();
  const revoke = (accessToken: string) => fetch(`${API_BASE}/api/v1/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
    signal,
  });
  try {
    let res = await revoke(token);
    if (res.status === 401 && refreshToken && isSsoRefreshToken(refreshToken)) {
      // An idle SPA can be past its access-token expiry. Obtain a fresh bearer only
      // for revocation. SSO logout revokes the whole family, including the new pair.
      const refreshed = await fetch(`${API_BASE}/api/v1/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
        signal,
      });
      if (!refreshed.ok) return null;
      const body = (await refreshed.json()) as Partial<LoginSuccess> | null;
      if (typeof body?.token !== "string" || !body.token) return null;
      res = await revoke(body.token);
    }
    if (res.status === 200 && res.headers?.get("Content-Type")?.includes("json")) {
      endSessionUrl = httpUrlOrNull(((await res.json()) as Partial<LogoutResponse>).endSessionUrl);
    }
  } catch {
    // Best-effort revoke: offline/timeout must not block the LOCAL sign-out — before v2.22.0
    // a rejected fetch skipped clearSession, leaving the user apparently signed in.
  }
  // A new login while provider sign-out was pending owns the browser now.
  return isSessionCurrent(signedOutSession) ? endSessionUrl : null;
}

export type LoginOptions = components["schemas"]["LoginOptionsResponse"];

export async function loginOptions(): Promise<LoginOptions> {
  const res = await fetch(`${API_BASE}/api/v1/login/options`, { signal: timeoutSignal() });
  if (!res.ok) throw new ApiError(res.status, await safeJson(res));
  return (await res.json()) as LoginOptions;
}

export async function exchangeSsoCode(code: string): Promise<LoginSuccess> {
  const session = captureSession();
  const body: components["schemas"]["SsoExchangeRequest"] = { code };
  const res = await fetch(`${API_BASE}/api/v1/login/sso/exchange`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: timeoutSignal(),
  });
  if (!isSessionCurrent(session)) throw new SessionChangedError();
  if (!res.ok) throw new ApiError(res.status, await safeJson(res));
  const data = (await res.json()) as LoginSuccess;
  await startSession(data, session);
  return data;
}

const SSO_RETURN_KEY = "lettuce.sso.returnTo";

export function startSsoLogin(from?: { pathname?: unknown; search?: unknown; hash?: unknown } | null): void {
  try {
    if (from && typeof from === "object") {
      sessionStorage.setItem(SSO_RETURN_KEY, JSON.stringify({
        pathname: from.pathname,
        search: from.search,
        hash: from.hash,
      }));
    } else {
      sessionStorage.removeItem(SSO_RETURN_KEY);
    }
  } catch {
    // Blocked storage only loses the post-login return location.
  }
  window.location.assign(`${API_BASE}/api/v1/login/sso/start`);
}

export function ssoReturnLocation(consume: boolean): string {
  let from: unknown = null;
  try {
    const raw = sessionStorage.getItem(SSO_RETURN_KEY);
    if (consume) sessionStorage.removeItem(SSO_RETURN_KEY);
    if (raw !== null) from = JSON.parse(raw);
  } catch {
    // Unreadable or blocked storage reads as no remembered location.
  }
  return internalReturnLocation({ from });
}
