import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Route, Routes, useLocation } from "react-router-dom";
import { renderWithProviders, screen, waitFor } from "../test/render";
import { jsonResponse } from "../test/http";
import { clearSession } from "../api/session";
import SsoCallback from "./SsoCallback";

const SESSION = {
  token: "access-sso",
  expiresAt: 1,
  refreshToken: "refresh-sso",
  refreshExpiresAt: 2,
  userId: 9,
  roles: [],
  disabledFeatures: [],
  language: "en",
  hasPassword: false,
};

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search + location.hash}</output>;
}

function renderCallback(hash = "#code=hand-off-1") {
  return renderWithProviders(
    <StrictMode>
      <Routes>
        <Route path="/login/sso" element={<><SsoCallback /><LocationProbe /></>} />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </StrictMode>,
    { route: `/login/sso${hash}` },
  );
}

describe("SsoCallback", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn()));
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });
  const fetchMock = () => vi.mocked(globalThis.fetch);

  test("exchanges once in StrictMode, scrubs the fragment and restores the safe saved path", async () => {
    fetchMock().mockResolvedValue(jsonResponse(200, SESSION));
    sessionStorage.setItem("lettuce.sso.returnTo", JSON.stringify({ pathname: "/teams", search: "?page=2", hash: "#row" }));
    renderCallback();

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/teams?page=2#row"));
    expect(fetchMock()).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock().mock.calls[0];
    expect(url).toBe("/api/v1/login/sso/exchange");
    expect(JSON.parse((init as { body: string }).body)).toEqual({ code: "hand-off-1" });
    expect(localStorage.getItem("lettuce.auth.token")).toBe("access-sso");
    expect(localStorage.getItem("lettuce.auth.hasPassword")).toBe("false");
    expect(sessionStorage.getItem("lettuce.sso.returnTo")).toBeNull();
  });

  test("strips the one-time code before a pending exchange resolves", async () => {
    fetchMock().mockReturnValue(new Promise(() => undefined));
    renderCallback();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/login\/sso$/));
  });

  test("rejects an external saved return location", async () => {
    fetchMock().mockResolvedValue(jsonResponse(200, SESSION));
    sessionStorage.setItem("lettuce.sso.returnTo", JSON.stringify({ pathname: "//evil.example/steal" }));
    renderCallback();
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/));
  });

  test("returns to the login route when another session boundary overtakes the exchange", async () => {
    let respond!: (response: Response) => void;
    fetchMock().mockReturnValue(new Promise<Response>((resolve) => { respond = resolve; }));
    renderCallback();
    await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(1));
    clearSession();
    respond(jsonResponse(200, SESSION));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/login$/));
    expect(localStorage.getItem("lettuce.auth.token")).toBeNull();
  });

  test("401 reports an invalid hand-off and offers the sign-in page", async () => {
    fetchMock().mockResolvedValue(jsonResponse(401, { title: "Unauthorized", status: 401 }));
    renderCallback();
    expect(await screen.findByText(/sign-in link is no longer valid/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");
  });

  test("429 reports throttling", async () => {
    fetchMock().mockResolvedValue(jsonResponse(429, { title: "Too Many Requests", status: 429 }));
    renderCallback();
    expect(await screen.findByText("Too many attempts. Try again in a minute.")).toBeInTheDocument();
  });

  test.each(["", "#code=", "#other=1"])("a missing code (%s) does not call the exchange", async (hash) => {
    renderCallback(hash);
    expect(await screen.findByText(/sign-in link is no longer valid/i)).toBeInTheDocument();
    expect(fetchMock()).not.toHaveBeenCalled();
  });
});
