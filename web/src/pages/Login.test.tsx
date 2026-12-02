import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { renderAppAt, renderWithProviders, screen, waitFor, within } from "../test/render";
import Login from "./Login";

// These cases log in and land on the authenticated shell, which mounts react-joyride (the guided
// tour). Stub it so the tour's layout engine isn't exercised under happy-dom.
vi.mock("react-joyride", () => ({
  Joyride: () => null,
  STATUS: {},
}));

let authFetch: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
let ssoOptions: { sso: null | { label: string } };

function HashProbe() {
  return <span data-testid="hash">{useLocation().hash}</span>;
}

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <span data-testid="location">{pathname + search}</span>;
}

describe("Login page", () => {
  beforeEach(() => {
    authFetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
    ssoOptions = { sso: null };
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) =>
      url === "/api/v1/login/options"
        ? Promise.resolve(Response.json(ssoOptions))
        : authFetch(url, init),
    ));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  test("the sign-in fields carry the autofill contract (username/current-password) and the page is titled", () => {
    renderWithProviders(<Login />, { route: "/login" });

    const email = screen.getByLabelText(/email/i);
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("name", "email");
    expect(email).toHaveAttribute("autocomplete", "username");
    expect(email).toHaveAttribute("spellcheck", "false");
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("name", "password");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    expect(document.title).toBe("Sign in · Lettuce");
  });

  test("shows the Lettuce brand (logo + wordmark) above the sign-in form", () => {
    renderWithProviders(<Login />, { route: "/login" });

    // The wordmark names the app; the adjacent logo is decorative (alt="").
    // The brand is plain text (the page's one h1 is the sign-in title).
    expect(screen.getByText("Lettuce")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Lettuce" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /sign in/i })).toBeInTheDocument();
    expect(document.querySelector('img[src^="/logo-"]')).toBeInTheDocument();
  });

  test("stores the token on successful login", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ token: "abc.def.ghi", expiresAt: 0, userId: 1, roles: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "hunter2");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() =>
      expect(localStorage.getItem("lettuce.auth.token")).toBe("abc.def.ghi"),
    );
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/v1/login",
      expect.objectContaining({ method: "POST" }),
    );
  });

  test("surfaces an error on failed login", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(
      new Response("{}", { status: 401, headers: { "Content-Type": "application/json" } }),
    );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByText(/invalid email or password/i),
    ).toBeInTheDocument();
    expect(localStorage.getItem("lettuce.auth.token")).toBeNull();
  });

  test("a 403 surfaces the deactivated-account message", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(
      new Response("{}", { status: 403, headers: { "Content-Type": "application/json" } }),
    );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-but-disabled");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText(/this account has been deactivated/i)).toBeInTheDocument();
    expect(screen.queryByText(/invalid email or password/i)).toBeNull();
    expect(localStorage.getItem("lettuce.auth.token")).toBeNull();
  });

  test("a lockout 429 surfaces the too-many-attempts message", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: "Too many failed login attempts for this account — try again later" }),
        { status: 429, headers: { "Content-Type": "application/problem+json" } },
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-again");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText(/too many failed login attempts/i)).toBeInTheDocument();
    expect(screen.queryByText(/sign-in codes were requested/i)).toBeNull();
  });

  test("a pending-codes 429 (v3.13.3) surfaces the sign-in-code cap message, not the lockout one", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          detail: "Too many pending sign-in codes for this account — wait for them to expire and try again",
        }),
        { status: 429, headers: { "Content-Type": "application/problem+json" } },
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText(/too many sign-in codes were requested/i)).toBeInTheDocument();
    expect(screen.queryByText(/too many failed login attempts/i)).toBeNull();
    expect(localStorage.getItem("lettuce.auth.token")).toBeNull();
  });

  test("surfaces a generic message for a non-401 server error", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(
      new Response("{}", { status: 500, headers: { "Content-Type": "application/json" } }),
    );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "hunter2");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    // The 500 branch reports the status rather than the credentials message.
    expect(await screen.findByText(/login failed \(500\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/invalid email or password/i)).toBeNull();
  });

  test("validates email format client-side without calling the API", async () => {
    const mockFetch = authFetch;

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "not-an-email");
    await user.type(screen.getByLabelText("Password"), "hunter2");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText(/enter a valid email/i)).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("links to the password-reset page", () => {
    renderWithProviders(<Login />, { route: "/login" });
    expect(screen.getByRole("link", { name: /forgot password/i })).toHaveAttribute(
      "href",
      "/reset-password",
    );
  });

  test("shows the configured SSO provider above the unchanged password form", async () => {
    ssoOptions = { sso: { label: "Okta" } };
    renderWithProviders(<Login />, { route: "/login" });

    const provider = await screen.findByRole("button", { name: "Sign in with Okta" });
    const email = screen.getByLabelText("Email");
    expect(provider.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("or")).toBeInTheDocument();
    expect(email).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
  });

  test("clicking the provider button forgets a stale return location and starts the SSO flow", async () => {
    ssoOptions = { sso: { label: "Okta" } };
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => undefined);
    sessionStorage.setItem("lettuce.sso.returnTo", JSON.stringify({ pathname: "/stale" }));
    renderWithProviders(<Login />, { route: "/login" });
    await userEvent.click(await screen.findByRole("button", { name: "Sign in with Okta" }));
    expect(assign).toHaveBeenCalledWith("/api/v1/login/sso/start");
    expect(sessionStorage.getItem("lettuce.sso.returnTo")).toBeNull();
    assign.mockRestore();
  });

  test("lets passwordless users retry if the single sign-on options fail to load", async () => {
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ sso: { label: "Okta" } }));
    renderWithProviders(<Login />, { route: "/login" });
    const retry = await screen.findByRole("button", { name: "Reload SSO options" });
    expect(screen.getByLabelText("Password", { selector: "input" })).toBeVisible();
    await userEvent.click(retry);
    expect(await screen.findByRole("button", { name: "Sign in with Okta" })).toBeVisible();
  });

  test.each([
    ["cancelled", /sign-in was cancelled/i],
    ["expired", /took too long and expired/i],
    ["failed", /SSO sign-in failed/i],
    ["not_allowed", /cannot sign in through SSO/i],
    ["unknown", /SSO sign-in failed/i],
  ])("renders #sso_error=%s and strips the fragment", async (code, message) => {
    renderWithProviders(<><Login /><HashProbe /></>, { route: `/login#sso_error=${code}` });
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("hash")).toHaveTextContent(/^$/));
  });

  test("password fallback after a cancelled SSO attempt restores the original path", async () => {
    sessionStorage.setItem("lettuce.sso.returnTo", JSON.stringify({ pathname: "/teams", search: "?page=2" }));
    authFetch.mockResolvedValueOnce(Response.json({ token: "access", userId: 1, roles: [] }));
    const user = userEvent.setup();
    renderWithProviders(<><Login /><LocationProbe /></>, { route: "/login#sso_error=cancelled" });
    await user.type(screen.getByLabelText("Email"), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: /^Sign in$/ }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/teams?page=2"));
    expect(sessionStorage.getItem("lettuce.sso.returnTo")).toBeNull();
  });

  test("shows a 'signed out' banner after the user logs out, hidden on first interaction", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 }));

    localStorage.setItem("lettuce.auth.token", "fake-token");

    const user = userEvent.setup();
    renderAppAt("/");

    // Logout now lives inside the header user menu.
    await user.click(await screen.findByRole("button", { name: "User menu" }));
    await user.click(await screen.findByRole("menuitem", { name: /logout/i }));

    expect(
      await screen.findByText(/you've been signed out/i),
    ).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/v1/logout",
      expect.objectContaining({ method: "POST" }),
    );

    await user.type(screen.getByLabelText(/email/i), "a");
    expect(screen.queryByText(/you've been signed out/i)).not.toBeInTheDocument();

    localStorage.removeItem("lettuce.auth.token");
  });

  test("an MFA challenge switches to the code step and verifying stores the token", async () => {
    const mockFetch = authFetch;
    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ mfaRequired: true, challengeId: "ch-1", expiresAt: 0 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            token: "abc.def.ghi",
            expiresAt: 0,
            refreshToken: "r.t",
            refreshExpiresAt: 0,
            userId: 1,
            roles: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "hunter2");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    // The challenge response carries no tokens — nothing is persisted yet.
    expect(
      await screen.findByText(/we've emailed a 6-digit code to alice@example.com/i),
    ).toBeInTheDocument();
    expect(localStorage.getItem("lettuce.auth.token")).toBeNull();

    // The aria-label sits on the PinInput group; the six code boxes are its textboxes.
    const inputs = within(screen.getByLabelText(/sign-in code/i)).getAllByRole("textbox");
    expect(inputs).toHaveLength(6);
    // Every box has its own position-specific name (Mantine's default is "PinInput" on all six).
    expect(inputs.map((input) => input.getAttribute("aria-label"))).toEqual([
      "Digit 1 of 6", "Digit 2 of 6", "Digit 3 of 6", "Digit 4 of 6", "Digit 5 of 6", "Digit 6 of 6",
    ]);
    expect(screen.getByRole("group", { name: "Sign-in code" })).toBeInTheDocument();
    await user.type(inputs[0], "493072");
    await user.click(screen.getByRole("button", { name: /verify/i }));

    await waitFor(() =>
      expect(localStorage.getItem("lettuce.auth.token")).toBe("abc.def.ghi"),
    );
    const [url, init] = mockFetch.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/v1/login/mfa");
    expect(JSON.parse(init.body as string)).toEqual({ challengeId: "ch-1", code: "493072" });
  });

  test("a wrong code shows the invalid-code error and back returns to the password step", async () => {
    const mockFetch = authFetch;
    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ mfaRequired: true, challengeId: "ch-1", expiresAt: 0 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response("{}", { status: 401, headers: { "Content-Type": "application/json" } }),
      );

    const user = userEvent.setup();
    renderWithProviders(<Login />, { route: "/login" });

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "hunter2");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const inputs = within(await screen.findByLabelText(/sign-in code/i)).getAllByRole("textbox");
    await user.type(inputs[0], "000000");
    await user.click(screen.getByRole("button", { name: /verify/i }));

    expect(await screen.findByText(/invalid or expired code/i)).toBeInTheDocument();
    expect(localStorage.getItem("lettuce.auth.token")).toBeNull();

    // Back to sign in resets to the password step (and clears the error).
    await user.click(screen.getByRole("button", { name: /back to sign in/i }));
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.queryByText(/invalid or expired code/i)).toBeNull();
  });

  test("returns the user to the page they tried to reach before login", async () => {
    const mockFetch = authFetch;
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ token: "abc.def.ghi", expiresAt: 0, userId: 1, roles: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const user = userEvent.setup();
    renderAppAt("/teams");

    expect(
      await screen.findByRole("heading", { level: 1, name: /sign in/i }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email/i), "alice@example.com");
    await user.type(screen.getByLabelText("Password"), "hunter2");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Teams" }),
    ).toBeInTheDocument();
  });
});
