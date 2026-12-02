import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MantineProvider } from "@mantine/core";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import UserDetails from "./UserDetails";
import { jsonResponse } from "../test/http";

const TOKEN_KEY = "lettuce.auth.token";
const ROLE_KEY = "lettuce.auth.roles";
const USER_ID_KEY = "lettuce.auth.userId";

function PathProbe() {
  const location = useLocation();
  return <div data-testid="probe">{location.pathname}</div>;
}

// The default route's own URL, as every drill-down's encoded `back=` round-trip target.
const BACK_HERE = encodeURIComponent("/users/5/details?name=Bob&from=users");

function renderDetails(route = "/users/5/details?name=Bob&from=users") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MantineProvider env="test">
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path="/users/:userId/details" element={<UserDetails />} />
            <Route path="/users" element={<PathProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
}

type FetchMock = ReturnType<typeof vi.fn>;

// v1.51.0: the feedback/1:1 card actions live behind topic dropdowns — open the trigger,
// then assert on its role=menuitem entries (the Users.test.tsx idiom).
async function openCardMenu(name: RegExp | string) {
  await userEvent.setup().click(await screen.findByRole("button", { name }));
}

type MemberRow = {
  userId: number;
  name: string;
  email: string;
  teamId: number;
  teamName: string;
  lastOneOnOneDate?: string | null;
  lastOneOnOneOpenItems?: number | null;
  lastFeedbackAt?: number | null;
  lastFeedbackGivenAt?: number | null;
  lastFeedbackReceivedAt?: number | null;
  activeGoalCount?: number | null;
  careerPath?: { id: number; values: { en: string; pl?: string } } | null;
  careerSpecialization?: { id: number; values: { en: string; pl?: string } } | null;
  seniorityLevel?: { id: number; values: { en: string; pl?: string } } | null;
  lastLoginAt?: number | null;
  deactivated?: boolean;
};

const BOB_ROW: MemberRow = {
  userId: 5,
  name: "Bob",
  email: "bob@example.com",
  teamId: 7,
  teamName: "Platform",
};

// URL-routed mock covering every request the relationship resolution can make: the three
// caller-relative member views, the users list, and the id-keyed teams filter.
function mockApi(
  mockFetch: FetchMock,
  opts: {
    managers?: MemberRow[];
    managed?: MemberRow[];
    member?: MemberRow[];
    users?: Array<{
      id: number;
      name: string;
      email: string;
      roles: Array<"ADMIN">;
      careerPath?: { id: number; values: { en: string; pl?: string } } | null;
      careerSpecialization?: { id: number; values: { en: string; pl?: string } } | null;
      seniorityLevel?: { id: number; values: { en: string; pl?: string } } | null;
      lastLoginAt?: number | null;
      deactivated?: boolean;
    }>;
    teams?: Array<{ id: number; name: string }>;
    account?: { id: number; name: string; email: string; roles: Array<"ADMIN">; sso?: boolean; hasPassword?: boolean };
    // The viewer's own OPEN plans pool (v2.47.0) — {planId, seat userId} pairs.
    ownPlans?: Array<{ id: number; userId: number; lastReviewedAt: number }>;
  },
) {
  mockFetch.mockImplementation((url: string, init?: RequestInit) => {
    const u = String(url);
    const page = (items: unknown[]) =>
      jsonResponse(200, { items, page: 1, pageSize: 100, total: items.length });
    if (u === "/api/v1/users/5/sso" && init?.method === "DELETE") {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (u === "/api/v1/users/5") return Promise.resolve(jsonResponse(200, opts.account ?? {}));
    if (u.startsWith("/api/v1/teams/members?")) {
      const view = new URL(u, "http://localhost").searchParams.get("view");
      const items =
        view === "managers" ? opts.managers : view === "managed" ? opts.managed : opts.member;
      return Promise.resolve(page(items ?? []));
    }
    if (u.startsWith("/api/v1/users?")) return Promise.resolve(page(opts.users ?? []));
    if (u.startsWith("/api/v1/succession-plans?")) {
      return Promise.resolve(page((opts.ownPlans ?? []).map((p) => ({ ...p, userName: "x" }))));
    }
    if (u.startsWith("/api/v1/teams?")) return Promise.resolve(page(opts.teams ?? []));
    return Promise.resolve(jsonResponse(404, {}));
  });
}

describe("UserDetails page", () => {
  let mockFetch: FetchMock;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem(TOKEN_KEY, "fake-token");
    localStorage.setItem(ROLE_KEY, "[]");
    localStorage.setItem(USER_ID_KEY, "1");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("a user found in the managers view renders the manager-flavored card", async () => {
    mockApi(mockFetch, {
      managers: [{ ...BOB_ROW, lastOneOnOneDate: "2026-07-01", lastOneOnOneOpenItems: 2, activeGoalCount: 1 }],
    });
    renderDetails();

    expect(await screen.findByText("One of your managers")).toBeInTheDocument();
    expect(screen.getByText("bob@example.com")).toBeInTheDocument();
    expect(screen.getByText("Platform")).toBeInTheDocument();
    // The managers-tab stats block…
    expect(screen.getByText("Last 1:1")).toBeInTheDocument();
    expect(screen.getByText("Active goals")).toBeInTheDocument();
    // The viewer isn't in their manager's chain — showLastLogin stays off for this flavor
    // and the server never sends the value here (v3.9.1), so the row is hidden entirely.
    expect(screen.queryByText("Last login")).not.toBeInTheDocument();
    // …and its actions, with the drill-downs returning HERE (from=details + back=, v1.39.0).
    expect(screen.getByRole("link", { name: "Goals from Bob" })).toHaveAttribute(
      "href",
      `/users/5/goals?name=Bob&from=details&back=${BACK_HERE}`,
    );
    expect(screen.getByRole("link", { name: "1:1 meetings with Bob" })).toHaveAttribute(
      "href",
      `/users/5/one-on-ones?name=Bob&from=details&back=${BACK_HERE}`,
    );
    // Provide feedback (behind the Feedback dropdown, v1.51.0) returns here on Cancel via back=.
    await openCardMenu(/feedback actions for bob/i);
    expect(
      await screen.findByRole("menuitem", { name: "Provide feedback to Bob" }),
    ).toHaveAttribute(
      "href",
      `/feedback/new?subjectId=5&back=${encodeURIComponent("/users/5/details?name=Bob&from=users")}`,
    );
    // The activity log is the chain's (and HR's) to read: a manager card for a plain viewer has none.
    expect(screen.queryByRole("link", { name: "Activity log of Bob" })).toBeNull();
    // No subordinate-only affordances on a manager card — and with no New 1:1 the 1:1 group
    // stays a single plain button (asserted a link above), never a dropdown.
    expect(screen.queryByRole("link", { name: /new 1:1/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /new 1:1/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /1:1 actions for/i })).not.toBeInTheDocument();
  });

  test("a deactivated person gets the Inactive pill beside the name in the header — once, not on the card too", async () => {
    mockApi(mockFetch, { managed: [{ ...BOB_ROW, deactivated: true }] });
    renderDetails();

    // The ?name= hint titles the page before the data lands; the pill arrives with the person.
    const heading = await screen.findByRole("heading", { level: 1, name: /Bob/ });
    expect(await within(heading.parentElement as HTMLElement).findByText("Inactive")).toBeInTheDocument();
    expect(screen.getAllByText("Inactive")).toHaveLength(1);
  });

  test("the no-relationship fallback carries the flag too; an active person has no pill", async () => {
    mockApi(mockFetch, {
      users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [], deactivated: true }],
    });
    renderDetails();
    expect(await screen.findByText("Inactive")).toBeInTheDocument();
    cleanup();

    mockApi(mockFetch, { managed: [BOB_ROW] });
    renderDetails();
    await screen.findByText("bob@example.com");
    expect(screen.queryByText("Inactive")).not.toBeInTheDocument();
  });

  test("a user found in the managed view renders the subordinate-flavored card", async () => {
    mockApi(mockFetch, {
      managed: [{ ...BOB_ROW, activeGoalCount: 0 }],
    });
    renderDetails();

    expect(await screen.findByText("One of your subordinates")).toBeInTheDocument();
    expect(screen.getByText("Last 1:1")).toBeInTheDocument();
    // The subordinate card carries the direct-report affordances, behind their dropdowns.
    await openCardMenu(/feedback actions for bob/i);
    expect(
      await screen.findByRole("menuitem", { name: "Request feedback about Bob" }),
    ).toBeInTheDocument();
    await openCardMenu(/1:1 actions for bob/i);
    expect(await screen.findByRole("menuitem", { name: "New 1:1 with Bob" })).toBeInTheDocument();
    // The drill-down returns here and asserts the relationship (`manages=1`) so the
    // manager-only affordances survive the details origin.
    expect(screen.getByRole("link", { name: "Goals for Bob" })).toHaveAttribute(
      "href",
      `/users/5/goals?name=Bob&from=details&back=${BACK_HERE}&manages=1`,
    );
    // The Profile section's career drill-down (v2.15.0) carries the same round-trip params —
    // manages=1 is what reveals the chain-manager editor on the career page.
    expect(screen.getByRole("link", { name: "Career progression of Bob" })).toHaveAttribute(
      "href",
      `/users/5/career?name=Bob&from=details&back=${BACK_HERE}&manages=1`,
    );
    // The Profile section's activity-log drill-down (v4.9.0) sits beside it, manages=1 too.
    expect(screen.getByRole("link", { name: "Activity log of Bob" })).toHaveAttribute(
      "href",
      `/users/5/activity?name=Bob&from=details&back=${BACK_HERE}&manages=1`,
    );
    // The Performance section's journal drill-down (v2.38.0) — manages=1 is what routes the
    // drill-down page onto its managed (non-audit) branch.
    expect(screen.getByRole("link", { name: "Impact log of Bob" })).toHaveAttribute(
      "href",
      `/users/5/impact-log?name=Bob&from=details&back=${BACK_HERE}&manages=1`,
    );
    // The subordinate flavor carries all four labeled sections (v1.46.0); "Days off"
    // matches the caption AND the drill-down button's text.
    expect(screen.getByText("Profile")).toBeInTheDocument();
    expect(screen.getByText("Collaboration")).toBeInTheDocument();
    expect(screen.getByText("Performance")).toBeInTheDocument();
    expect(screen.getAllByText("Days off")).toHaveLength(2);
    // No OPEN plan for Bob in the viewer's pool → no Succession-plan button (v2.47.0)
    // and no Succession-reviewed row (v2.47.2).
    expect(screen.queryByRole("link", { name: "Succession plan for Bob" })).toBeNull();
    expect(screen.queryByText("Succession reviewed")).toBeNull();
  });

  test("an admin can unlink another user's SSO identity from the authoritative details read", async () => {
    localStorage.setItem(ROLE_KEY, JSON.stringify(["ADMIN"]));
    mockApi(mockFetch, {
      managed: [BOB_ROW],
      account: { id: 5, name: "Bob", email: "bob@example.com", roles: [], sso: true, hasPassword: false },
    });
    const user = userEvent.setup();
    renderDetails();

    await user.click(await screen.findByRole("button", { name: "Unlink SSO identity" }));
    expect(await screen.findByText(/set a password first if they must retain password access/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Unlink" }));
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledWith(
      "/api/v1/users/5/sso",
      expect.objectContaining({ method: "DELETE" }),
    ));
  });

  test("the subordinate card shows the last-login row with a relative time and absolute tooltip", async () => {
    const lastLoginAt = Date.now() - 86_400_000;
    mockApi(mockFetch, {
      managed: [{ ...BOB_ROW, lastLoginAt }],
    });
    renderDetails();

    expect(await screen.findByText("One of your subordinates")).toBeInTheDocument();
    expect(screen.getByText("Last login")).toBeInTheDocument();
    const value = screen.getByText("yesterday");
    expect(value).toHaveAttribute("title", new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(lastLoginAt)));
  });

  test("the subordinate card shows 'never' when the report has never logged in", async () => {
    // showLastLogin is true for the subordinate flavor (v3.9.1, the showSeniorityWhenUnset
    // idiom) — a missing value here genuinely means "never logged in", not "hidden". The other
    // never-capable rows are given values so the assertion isolates the last-login row's own.
    mockApi(mockFetch, {
      managed: [
        {
          ...BOB_ROW,
          lastOneOnOneDate: "2026-07-01",
          lastFeedbackAt: 1_700_000_000_000,
        },
      ],
    });
    renderDetails();

    expect(await screen.findByText("One of your subordinates")).toBeInTheDocument();
    expect(screen.getByText("Last login")).toBeInTheDocument();
    // Last login, last review, and the days-off budget all lack data on this row too.
    expect(screen.getAllByText("never")).toHaveLength(3);
  });

  test("the subordinate card links the viewer's own OPEN succession plan for the person (v2.47.0)", async () => {
    mockApi(mockFetch, {
      managed: [{ ...BOB_ROW, activeGoalCount: 0 }],
      ownPlans: [{ id: 9, userId: 5, lastReviewedAt: Date.now() - 86_400_000 }],
    });
    renderDetails();

    expect(await screen.findByText("One of your subordinates")).toBeInTheDocument();
    // Beside Career progression in the Profile row, linking the plan's Review screen.
    expect(
      await screen.findByRole("link", { name: "Succession plan for Bob" }),
    ).toHaveAttribute("href", `/succession/9/view?back=${BACK_HERE}`);
    // The Profile section also reports when the plan was last reviewed (v2.47.2).
    expect(screen.getByText("Succession reviewed")).toBeInTheDocument();
    expect(screen.getByText("yesterday")).toBeInTheDocument();
  });

  test("a user found in the member view renders the peer-flavored card", async () => {
    mockApi(mockFetch, {
      member: [{ ...BOB_ROW, lastFeedbackGivenAt: 1_700_000_000_000, lastFeedbackReceivedAt: null }],
    });
    renderDetails();

    expect(await screen.findByText("One of your peers")).toBeInTheDocument();
    // The peers-tab stats block (two feedback directions), no 1:1/goal affordances.
    expect(screen.getByText("Feedback from me")).toBeInTheDocument();
    expect(screen.getByText("Feedback from them")).toBeInTheDocument();
    expect(screen.queryByText("Last 1:1")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /goals/i })).not.toBeInTheDocument();
    // The peer flavor gets no showLastLogin, and the server never sends a peer's lastLoginAt
    // (private, chain/self/HR-only) — the row stays hidden entirely (v3.9.1).
    expect(screen.queryByText("Last login")).not.toBeInTheDocument();
    await openCardMenu(/feedback actions for bob/i);
    expect(await screen.findByRole("menuitem", { name: "Feedbacks with Bob" })).toHaveAttribute(
      "href",
      `/users/5/feedbacks?name=Bob&from=details&back=${BACK_HERE}`,
    );
  });

  test("their-manager beats my-subordinate when both relationships exist", async () => {
    mockApi(mockFetch, {
      managers: [BOB_ROW],
      managed: [{ ...BOB_ROW, teamId: 8, teamName: "Other" }],
    });
    renderDetails();

    expect(await screen.findByText("One of your managers")).toBeInTheDocument();
    expect(screen.queryByText("One of your subordinates")).not.toBeInTheDocument();
  });

  test("an unrelated user still gets a card from the open users list, without stats", async () => {
    mockApi(mockFetch, {
      users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }],
      teams: [{ id: 9, name: "Elsewhere" }],
    });
    renderDetails();

    expect(await screen.findByText("bob@example.com")).toBeInTheDocument();
    // Their teams still badge from the id-keyed teams filter.
    expect(screen.getByText("Elsewhere")).toBeInTheDocument();
    // The fallback path's team badge links to team details too (v2.5.4).
    expect(screen.getByRole("link", { name: "Team details for Elsewhere" })).toHaveAttribute(
      "href",
      // The badge returns to this details page, with its own origin intact (v4.6.0 `back=`).
      `/teams/9/details?back=${encodeURIComponent("/users/5/details?name=Bob&from=users")}`,
    );
    // No relationship hint and no stats the server didn't compute.
    expect(screen.queryByText(/one of your/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Feedback from me")).not.toBeInTheDocument();
    expect(screen.queryByText("Last 1:1")).not.toBeInTheDocument();
    expect(screen.queryByText("Last login")).not.toBeInTheDocument();
    // Feedback actions still apply to any user; the drill-down round-trips through here.
    await openCardMenu(/feedback actions for bob/i);
    expect(await screen.findByRole("menuitem", { name: "Feedbacks with Bob" })).toHaveAttribute(
      "href",
      `/users/5/feedbacks?name=Bob&from=details&back=${BACK_HERE}`,
    );
  });

  test("shows the not-found state when the user exists nowhere", async () => {
    mockApi(mockFetch, {});
    renderDetails();

    expect(await screen.findByText("User not found.")).toBeInTheDocument();
  });

  test("the ?name= hint titles the page only until the lookup settles without a person", async () => {
    mockApi(mockFetch, {});
    renderDetails("/users/999/details?name=Alice&from=users");

    // Pre-load: the hint is the heading (no getUser call — it is self-or-admin only).
    expect(screen.getByRole("heading", { name: "Alice" })).toBeInTheDocument();
    // Settled without a person: the URL-carried name is dropped, never titling an unknown id.
    expect(await screen.findByText("User not found.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Alice" })).toBeNull();
    expect(screen.getByRole("heading", { name: "User details" })).toBeInTheDocument();
  });

  test("viewing yourself renders the card without actions", async () => {
    localStorage.setItem(USER_ID_KEY, "5");
    mockApi(mockFetch, {
      users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [], lastLoginAt: 1_700_000_000_000 }],
    });
    renderDetails();

    expect(await screen.findByText("bob@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /provide feedback/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /feedbacks with/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /feedback actions for/i })).not.toBeInTheDocument();
    // With no stats and no buttons, only the Profile section renders (v1.46.0) — but the
    // last-login row survives on it: showLastLogin is true for a self view (v3.9.1).
    expect(screen.getByText("Profile")).toBeInTheDocument();
    expect(screen.getByText("Last login")).toBeInTheDocument();
    expect(screen.queryByText("Collaboration")).not.toBeInTheDocument();
    expect(screen.queryByText("Performance")).not.toBeInTheDocument();
    expect(screen.queryByText("Days off")).not.toBeInTheDocument();
  });

  test("an auditor viewer gets the Audit drill-downs on any card", async () => {
    localStorage.setItem(ROLE_KEY, JSON.stringify(["HR"]));
    // Bob is unrelated to the HR viewer — the audit section shows regardless of relationship.
    mockApi(mockFetch, { users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }] });
    renderDetails();

    expect(await screen.findByText("Audit")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Audit feedbacks of Bob" })).toHaveAttribute(
      "href",
      `/users/5/feedbacks?name=Bob&from=details&mode=audit&back=${BACK_HERE}`,
    );
    expect(screen.getByRole("link", { name: "Audit 1:1 meetings of Bob" })).toHaveAttribute(
      "href",
      `/users/5/one-on-ones?name=Bob&from=details&mode=audit&back=${BACK_HERE}`,
    );
    expect(screen.getByRole("link", { name: "Audit goals of Bob" })).toHaveAttribute(
      "href",
      `/users/5/goals?name=Bob&from=details&mode=audit&back=${BACK_HERE}`,
    );
    expect(screen.getByRole("link", { name: "Audit performance reviews of Bob" })).toHaveAttribute(
      "href",
      `/users/5/performance-reviews?name=Bob&from=details&mode=audit&back=${BACK_HERE}`,
    );
    expect(screen.getByRole("link", { name: "Audit Bob's impact log" })).toHaveAttribute(
      "href",
      `/users/5/impact-log?name=Bob&from=details&mode=audit&back=${BACK_HERE}`,
    );
    // The activity log (v4.9.0) is an audit drill-down too — mode=audit, the audited read.
    expect(screen.getByRole("link", { name: "Audit the activity log of Bob" })).toHaveAttribute(
      "href",
      `/users/5/activity?name=Bob&from=details&mode=audit&back=${BACK_HERE}`,
    );
    // canAudit() shows the last-login row on ANY card, unrelated included (v3.9.1) — the
    // mock carries no lastLoginAt, so it renders "never" like an unset seniority would.
    expect(screen.getByText("Last login")).toBeInTheDocument();
    expect(screen.getByText("never")).toBeInTheDocument();
  });

  test("an auditor's audit block drops just a disabled feature's drill-down (v1.53.0)", async () => {
    localStorage.setItem(ROLE_KEY, JSON.stringify(["HR"]));
    localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["FEEDBACKS"]));
    try {
      mockApi(mockFetch, { users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }] });
      renderDetails();

      // The block still renders with its remaining drill-downs…
      expect(await screen.findByText("Audit")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Audit goals of Bob" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Audit 1:1 meetings of Bob" })).toBeInTheDocument();
      // …but the disabled feature's item is gone.
      expect(screen.queryByRole("link", { name: "Audit feedbacks of Bob" })).toBeNull();
    } finally {
      localStorage.removeItem("lettuce.auth.disabledFeatures");
    }
  });

  test("an auditor with every feature disabled keeps only the ungated Activity drill-down in the Audit block (v1.53.0, v4.9.0)", async () => {
    localStorage.setItem(ROLE_KEY, JSON.stringify(["HR"]));
    localStorage.setItem(
      "lettuce.auth.disabledFeatures",
      JSON.stringify([
        "FEEDBACKS",
        "ONE_ON_ONES",
        "GOALS",
        "TEAM_KPIS",
        "PERFORMANCE_REVIEWS",
        "DAYS_OFF",
        "IMPACT_LOG",
        "SUCCESSION_PLANS",
      ]),
    );
    try {
      mockApi(mockFetch, { users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }] });
      renderDetails();

      expect(await screen.findByText("bob@example.com")).toBeInTheDocument();
      // Every feature-gated drill-down is gone; the activity log (ungated) is what remains.
      expect(screen.getByText("Audit")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Audit the activity log of Bob" })).toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: /^audit /i })).toHaveLength(1);
    } finally {
      localStorage.removeItem("lettuce.auth.disabledFeatures");
    }
  });

  test("regular viewers, ADMIN-only viewers, and self-views get no Audit section", async () => {
    mockApi(mockFetch, { users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }] });
    renderDetails();
    expect(await screen.findByText("bob@example.com")).toBeInTheDocument();
    expect(screen.queryByText("Audit")).toBeNull();

    cleanup();
    // An ADMIN viewing someone else: management role, not an auditor — no Audit section (v1.26.0).
    localStorage.setItem(ROLE_KEY, JSON.stringify(["ADMIN"]));
    mockApi(mockFetch, { users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }] });
    renderDetails();
    expect(await screen.findByText("bob@example.com")).toBeInTheDocument();
    expect(screen.queryByText("Audit")).toBeNull();

    cleanup();
    // An admin viewing THEMSELVES: no audit section on one's own page either.
    localStorage.setItem(ROLE_KEY, JSON.stringify(["ADMIN"]));
    localStorage.setItem(USER_ID_KEY, "5");
    mockApi(mockFetch, { users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }] });
    renderDetails();
    expect(await screen.findByText("bob@example.com")).toBeInTheDocument();
    expect(screen.queryByText("Audit")).toBeNull();
  });

  test("defaults the back link to the users list", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    renderDetails();

    expect(await screen.findByRole("link", { name: "← Back to Users" })).toHaveAttribute(
      "href",
      "/users",
    );
  });

  test("the members origin links back to that team's roster", async () => {
    mockApi(mockFetch, { member: [BOB_ROW] });
    renderDetails("/users/5/details?name=Bob&from=members&teamId=3");

    expect(await screen.findByRole("link", { name: "← Back to Team members" })).toHaveAttribute(
      "href",
      "/teams/3/details",
    );
  });

  test("the teams origin links back to the teams list", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    renderDetails("/users/5/details?name=Bob&from=teams");

    expect(await screen.findByRole("link", { name: "← Back to Teams" })).toHaveAttribute(
      "href",
      "/teams",
    );
  });

  test("a members origin without a teamId degrades to the users list", async () => {
    mockApi(mockFetch, { member: [BOB_ROW] });
    renderDetails("/users/5/details?name=Bob&from=members");

    expect(await screen.findByRole("link", { name: "← Back to Users" })).toHaveAttribute(
      "href",
      "/users",
    );
  });

  test("an invalid id redirects to the users list", async () => {
    mockApi(mockFetch, {});
    renderDetails("/users/nope/details");

    expect(await screen.findByTestId("probe")).toHaveTextContent("/users");
  });

  test("shows an alert when the lookup fails", async () => {
    mockFetch.mockImplementation(() =>
      Promise.resolve(jsonResponse(500, { error: "internal", message: "boom" })),
    );
    renderDetails();

    expect(await screen.findByText("Failed to load user")).toBeInTheDocument();
  });

  test("the career profile renders inside the relationship card, off the member rows", async () => {
    // Since v1.32.1 the /teams/members rows carry the profile — no users-list walk needed.
    mockApi(mockFetch, {
      managers: [
        {
          ...BOB_ROW,
          careerPath: { id: 11, values: { en: "Software Engineer" } },
          careerSpecialization: null,
          seniorityLevel: { id: 31, values: { en: "Senior" } },
        },
      ],
    });
    renderDetails();

    expect(await screen.findByText("Path")).toBeInTheDocument();
    expect(screen.getByText("Software Engineer")).toBeInTheDocument();
    expect(screen.getByText("Senior")).toBeInTheDocument();
    // Exactly the unset field wears the orange badge; the stats column renders beside it.
    expect(screen.getAllByText("Not set")).toHaveLength(1);
    expect(screen.getByText("Last 1:1")).toBeInTheDocument();
    // The old users-list walk is gone on the relationship path.
    expect(mockFetch.mock.calls.some(([u]) => String(u).startsWith("/api/v1/users?"))).toBe(false);
  });

  test("an entirely unset career profile shows two missing badges - seniority stays hidden", async () => {
    // An unrelated user's null seniority is ambiguous (the server blanks it outside the
    // chain, v2.25.0), so only path/specialization wear the "Not set" cue here.
    mockApi(mockFetch, {
      users: [{ id: 5, name: "Bob", email: "bob@example.com", roles: [] }],
    });
    renderDetails();

    expect(await screen.findByText("Path")).toBeInTheDocument();
    expect(screen.getByText("Specialization")).toBeInTheDocument();
    expect(screen.queryByText("Seniority")).toBeNull();
    expect(screen.getAllByText("Not set")).toHaveLength(2);
  });

  test("the heading uses the name param before the data lands, then the resolved name", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    renderDetails();

    // The name param feeds the heading immediately (no getUser call — it is self-or-admin only).
    expect(screen.getByRole("heading", { name: "Bob" })).toBeInTheDocument();
    expect(await screen.findByText("One of your managers")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Bob" })).toBeInTheDocument();
  });
  // v4.6.0 — the page returns to the exact URL that opened it (`back=`), labelled after that
  // destination unless a recognised `from` key names the label.
  test("a back-only visit returns to the exact URL, labelled after its destination", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    const back = "/feedback?tab=received";
    renderDetails(`/users/5/details?name=Bob&back=${encodeURIComponent(back)}`);

    expect(await screen.findByRole("link", { name: "← Back to Feedback" })).toHaveAttribute("href", back);
    // The round-trip target keeps the override and never invents from=users.
    const here = encodeURIComponent(`/users/5/details?name=Bob&back=${encodeURIComponent(back)}`);
    expect(await screen.findByRole("link", { name: "Goals from Bob" })).toHaveAttribute(
      "href",
      `/users/5/goals?name=Bob&from=details&back=${here}`,
    );
  });

  test("a recognised from key keeps naming the label while back wins the destination", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    const back = "/teams/3/details?from=org";
    const route = `/users/5/details?name=Bob&from=members&teamId=3&back=${encodeURIComponent(back)}`;
    renderDetails(route);

    expect(await screen.findByRole("link", { name: "← Back to Team members" })).toHaveAttribute("href", back);
    // The nested chain survives: the drill-downs return to THIS url, origin + override intact.
    expect(await screen.findByRole("link", { name: "Goals from Bob" })).toHaveAttribute(
      "href",
      `/users/5/goals?name=Bob&from=details&back=${encodeURIComponent(route)}`,
    );
  });

  test("a team or tab destination gets its own label", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    renderDetails(`/users/5/details?name=Bob&back=${encodeURIComponent("/?tab=managers")}`);
    expect(await screen.findByRole("link", { name: "← Back to My managers" })).toHaveAttribute(
      "href",
      "/?tab=managers",
    );
  });

  test("an unknown destination falls back to the neutral label", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    renderDetails(`/users/5/details?name=Bob&back=${encodeURIComponent("/feedback/9/view")}`);
    expect(await screen.findByRole("link", { name: "← Back to the previous page" })).toHaveAttribute(
      "href",
      "/feedback/9/view",
    );
  });

  test("a hostile back (protocol-relative or slash-backslash) is ignored — default label and destination", async () => {
    mockApi(mockFetch, { managers: [BOB_ROW] });
    renderDetails(`/users/5/details?name=Bob&from=users&back=${encodeURIComponent("//evil.example")}`);
    expect(await screen.findByRole("link", { name: "← Back to Users" })).toHaveAttribute("href", "/users");
    cleanup();
    renderDetails(`/users/5/details?name=Bob&back=${encodeURIComponent("/\\evil.example")}`);
    expect(await screen.findByRole("link", { name: "← Back to Users" })).toHaveAttribute("href", "/users");
  });
});
