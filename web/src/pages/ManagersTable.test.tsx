import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { fireEvent, renderWithProviders, screen, waitFor, within } from "../test/render";
import ManagersTable from "./ManagersTable";
import { jsonResponse } from "../test/http";

// v1.51.0: the feedback card actions live behind a per-card dropdown — open the trigger,
// then assert on its role=menuitem entries (the Users.test.tsx idiom).
async function openFeedbackMenu(name: RegExp | string) {
  await userEvent.setup().click(await screen.findByRole("button", { name }));
}

const TOKEN_KEY = "lettuce.auth.token";

type FetchMock = ReturnType<typeof vi.fn>;


// The exact timestamp behind a relative phrase — the localized formatDateTime (v3.5.0).
const stamp = (ms: number) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));

describe("ManagersTable", () => {
  let mockFetch: FetchMock;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem(TOKEN_KEY, "fake-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("requests view=managers and renders a manager row", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findByText("Manager One")).toBeInTheDocument();
    expect(screen.getByText("m1@example.com")).toBeInTheDocument();
    expect(screen.getByText("alpha")).toBeInTheDocument();

    const url = String(mockFetch.mock.calls[0][0]);
    expect(url).toContain("/api/v1/teams/members?view=managers");
  });

  test("the Status filter defaults to Active (deactivated=false); Any drops the param and persists", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    await screen.findByText("Manager One");
    expect(String(mockFetch.mock.calls[0][0])).toContain("deactivated=false");
    const toggle = screen.getByRole("button", { name: /filters/i });
    // The default is not an applied filter: no badge.
    expect(within(toggle).queryByText("1")).not.toBeInTheDocument();

    fireEvent.click(toggle);
    const status = screen.getByLabelText("Status", { selector: "input" });
    expect(status).toHaveValue("Active");
    // Re-picking the selected option deselects it → Any → no deactivated param.
    const before = mockFetch.mock.calls.length;
    fireEvent.click(status);
    fireEvent.click(await screen.findByRole("option", { name: "Active" }));
    await waitFor(() => {
      const later = mockFetch.mock.calls.slice(before).map(([url]) => String(url));
      expect(later.length).toBeGreaterThan(0);
      expect(later.every((url) => !url.includes("deactivated"))).toBe(true);
    });
    expect(localStorage.getItem("lettuce.viewSettings.managers.filter.accountStatus")).toBe("null");
    expect(within(toggle).getByText("1")).toBeInTheDocument();
  });

  test("a deactivated manager's card carries the Inactive pill; active cards do not", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
          {
            userId: 2,
            name: "Manager Two",
            email: "m2@example.com",
            teamId: 6,
            teamName: "beta",
            deactivated: true,
          },
        ],
        page: 1,
        pageSize: 100,
        total: 2,
      }),
    );
    renderWithProviders(<ManagersTable />);

    const two = (await screen.findByText("Manager Two")).closest("li") as HTMLElement;
    expect(within(two).getByText("Inactive")).toBeInTheDocument();
    const one = screen.getByText("Manager One").closest("li") as HTMLElement;
    expect(within(one).queryByText("Inactive")).not.toBeInTheDocument();
  });

  test("renders a Provide feedback menu item per manager card", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    await openFeedbackMenu(/feedback actions for manager one/i);
    const item = await screen.findByRole("menuitem", { name: /provide feedback to manager one/i });
    expect(item).toHaveAttribute(
      "href",
      `/feedback/new?subjectId=1&back=${encodeURIComponent("/?tab=managers")}`,
    );
  });

  test("renders an Ask for feedback menu item per manager card", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    await openFeedbackMenu(/feedback actions for manager one/i);
    const item = await screen.findByRole("menuitem", { name: /ask manager one for feedback/i });
    expect(item).toHaveAttribute(
      "href",
      `/feedback/ask?providerId=1&back=${encodeURIComponent("/?tab=managers")}`,
    );
  });

  test("renders a 1:1 meetings link per manager row pointing at the per-user screen", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    const link = await screen.findByRole("link", { name: "1:1 meetings with Manager One" });
    expect(link).toHaveAttribute(
      "href",
      "/users/1/one-on-ones?name=Manager%20One&from=managers",
    );
  });

  test("renders a Goals link per manager row pointing at the per-user goals screen", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    const link = await screen.findByRole("link", { name: "Goals from Manager One" });
    expect(link).toHaveAttribute("href", "/users/1/goals?name=Manager%20One&from=managers");
  });

  test("the Career progression link is auditor-only on manager cards (v2.25.0)", async () => {
    // The timeline read is self/chain/HR-only since v2.25.0 — a report browsing their
    // MANAGER'S card gets no career link; an HR viewer keeps it.
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);
    await screen.findByText("Manager One");
    expect(screen.queryByRole("link", { name: "Career progression of Manager One" })).toBeNull();
  });

  test("an HR viewer keeps the Career progression link on manager cards", async () => {
    localStorage.setItem("lettuce.auth.roles", JSON.stringify(["HR"]));
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    const link = await screen.findByRole("link", { name: "Career progression of Manager One" });
    expect(link).toHaveAttribute("href", "/users/1/career?name=Manager%20One&from=managers");
  });

  test("the Activity log link is auditor-only on manager cards, like the career timeline (v4.9.0)", async () => {
    const page = () =>
      jsonResponse(200, {
        items: [{ userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" }],
        page: 1,
        pageSize: 100,
        total: 1,
      });
    mockFetch.mockResolvedValue(page());
    const first = renderWithProviders(<ManagersTable />);
    await screen.findByText("Manager One");
    expect(screen.queryByRole("link", { name: "Activity log of Manager One" })).toBeNull();
    first.unmount();

    localStorage.setItem("lettuce.auth.roles", JSON.stringify(["HR"]));
    mockFetch.mockResolvedValue(page());
    renderWithProviders(<ManagersTable />);
    expect(await screen.findByRole("link", { name: "Activity log of Manager One" })).toHaveAttribute(
      "href",
      "/users/1/activity?name=Manager%20One&from=managers&mode=audit",
    );
  });

  test("a manager of two of my teams gets one card with both team badges", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 9, teamName: "beta" },
        ],
        page: 1,
        pageSize: 100,
        total: 2,
      }),
    );
    renderWithProviders(<ManagersTable />, { route: "/?tab=managers" });

    // One card (one name, one set of actions), both teams as badges — each badge linking
    // to that team's details view (v2.5.4), returning to the tab it sits on (v4.6.0 `back=`).
    expect(await screen.findAllByText("Manager One")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Team details for alpha" })).toHaveAttribute(
      "href",
      "/teams/5/details?back=%2F%3Ftab%3Dmanagers",
    );
    expect(screen.getByRole("link", { name: "Team details for beta" })).toHaveAttribute(
      "href",
      "/teams/9/details?back=%2F%3Ftab%3Dmanagers",
    );
    expect(
      screen.getAllByRole("button", { name: /feedback actions for manager one/i }),
    ).toHaveLength(1);
  });

  test("renders the per-manager stats: relative 1:1 age, open-items badge, last feedback", async () => {
    // Fake only Date so Intl.RelativeTimeFormat is deterministic while waitFor keeps real timers.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-07-12T12:00:00"));
    try {
      mockFetch.mockResolvedValue(
        jsonResponse(200, {
          items: [
            {
              userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha",
              lastOneOnOneDate: "2026-07-01",
              lastOneOnOneOpenItems: 2,
              lastFeedbackAt: new Date("2026-07-10T12:00:00").getTime(),
              activeGoalCount: 3,
            },
          ],
          page: 1,
          pageSize: 100,
          total: 1,
        }),
      );
      renderWithProviders(<ManagersTable />);

      expect(await screen.findByText("Last 1:1")).toBeInTheDocument();
      expect(screen.getByText("last week")).toBeInTheDocument(); // 11 days ago, week unit
      expect(screen.getByText("2 open items")).toBeInTheDocument();
      // Since v4.24.0 the badge links the viewer's Open action items, filtered to that manager
      // (the tab lists the report's side too).
      expect(screen.getByRole("link", { name: /open item/ })).toHaveAttribute(
        "href",
        "/one-on-ones?tab=action-items&with=1",
      );
      expect(screen.getByText("Last feedback")).toBeInTheDocument();
      expect(screen.getByText("2 days ago")).toBeInTheDocument();
      // Exact values ride in the title attributes.
      expect(screen.getByText("last week")).toHaveAttribute("title", "Jul 1, 2026");
      expect(screen.getByText("2 days ago")).toHaveAttribute("title", stamp(new Date(2026, 6, 10, 12, 0).getTime()));
      expect(screen.getByText("Active goals")).toBeInTheDocument();
      expect(screen.getByText("3")).toBeInTheDocument();
      expect(screen.queryByText("never")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("stats without data render as never, with no open-items badge", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          {
            userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha",
            lastOneOnOneDate: null, lastOneOnOneOpenItems: null, lastFeedbackAt: null,
            activeGoalCount: null,
          },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findAllByText("never")).toHaveLength(2);
    expect(screen.queryByText(/open item/)).toBeNull();
    // The goal count is a number, never "never" — absent renders as an explicit 0.
    expect(screen.getByText("Active goals")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  test("zero open items renders an explicit 0 badge, not never", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          {
            userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha",
            lastOneOnOneDate: "2026-07-01", lastOneOnOneOpenItems: 0, lastFeedbackAt: null,
          },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findByText("0 open items")).toBeInTheDocument();
    expect(screen.getAllByText("never")).toHaveLength(1); // only the feedback stat is empty
  });

  test("a two-team manager's single card renders the stats once", async () => {
    const stats = {
      lastOneOnOneDate: "2026-07-01", lastOneOnOneOpenItems: 1,
      lastFeedbackAt: new Date("2026-07-10T12:00:00").getTime(),
    };
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha", ...stats },
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 9, teamName: "beta", ...stats },
        ],
        page: 1,
        pageSize: 100,
        total: 2,
      }),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findAllByText("Manager One")).toHaveLength(1);
    expect(screen.getAllByText("1 open item")).toHaveLength(1);
    expect(screen.getAllByText("Last feedback")).toHaveLength(1);
  });

  test("manager cards carry the career column: set values plus Not set badges", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          {
            userId: 1,
            name: "Manager One",
            email: "m1@example.com",
            teamId: 5,
            teamName: "alpha",
            careerPath: { id: 11, values: { en: "Career-Path-Value" } },
            careerSpecialization: null,
            seniorityLevel: { id: 31, values: { en: "Seniority-Value" } },
          },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findByText("Path")).toBeInTheDocument();
    expect(screen.getByText("Career-Path-Value")).toBeInTheDocument();
    expect(screen.getByText("Seniority-Value")).toBeInTheDocument();
    expect(screen.getAllByText("Not set")).toHaveLength(1);
    // The relationship stats still render, in their own section.
    expect(screen.getByText("Last 1:1")).toBeInTheDocument();
    // The career rows carry no "Career profile" caption (v1.32.2) — the section divider
    // says "Profile" and the row labels speak for themselves.
    expect(screen.queryByText("Career profile")).toBeNull();
    // The labeled sections (v1.46.0): a managers card carries Profile + Collaboration only
    // (its rows never have the review/days-off stats, and it gets neither button).
    expect(screen.getByText("Profile")).toBeInTheDocument();
    expect(screen.getByText("Collaboration")).toBeInTheDocument();
    expect(screen.queryByText("Performance")).toBeNull();
    expect(screen.queryByText("Days off")).toBeNull();
  });

  test("a manager card hides the last-login row - the caller isn't in the manager's chain (v3.9.1)", async () => {
    // A managers-flavored card never gets showLastLogin (mirrors showSeniorityWhenUnset,
    // which this flavor also never sets), and the server never sends the value here.
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
        ],
        page: 1,
        pageSize: 100,
        total: 1,
      }),
    );
    renderWithProviders(<ManagersTable />);

    await screen.findByText("Manager One");
    expect(screen.queryByText("Last login")).toBeNull();
  });

  test("disabled ONE_ON_ONES and GOALS drop their links; the Feedback menu stays (v1.53.0)", async () => {
    localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["ONE_ON_ONES", "GOALS"]));
    try {
      mockFetch.mockResolvedValue(
        jsonResponse(200, {
          items: [
            { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
          ],
          page: 1,
          pageSize: 100,
          total: 1,
        }),
      );
      renderWithProviders(<ManagersTable />);

      // The Feedback dropdown trigger survives…
      expect(
        await screen.findByRole("button", { name: /feedback actions for manager one/i }),
      ).toBeInTheDocument();
      // …while the 1:1 and Goals affordances are gone in every shape.
      expect(screen.queryByRole("link", { name: "1:1 meetings with Manager One" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: /1:1 meeting/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /1:1 actions for/i })).toBeNull();
      expect(screen.queryByRole("link", { name: "Goals from Manager One" })).toBeNull();
    } finally {
      localStorage.removeItem("lettuce.auth.disabledFeatures");
    }
  });

  test("shows an empty state when there are no managers", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, { items: [], page: 1, pageSize: 100, total: 0 }),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findByText("No managers")).toBeInTheDocument();
  });

  test("a deactivated manager's card hides the create actions and keeps the read ones", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(200, {
        items: [
          { userId: 1, name: "Manager One", email: "m1@example.com", teamId: 5, teamName: "alpha" },
          { userId: 2, name: "Manager Two", email: "m2@example.com", teamId: 6, teamName: "beta", deactivated: true },
        ],
        page: 1,
        pageSize: 100,
        total: 2,
      }),
    );
    renderWithProviders(<ManagersTable />);

    await screen.findByText("Manager Two");
    expect(screen.getByRole("button", { name: "Feedback actions for Manager One" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Feedback actions for Manager Two" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Feedbacks with Manager Two" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1:1 meetings with Manager Two" })).toBeInTheDocument();
  });

  test("an empty list under the default Active filter hints only when someone inactive is hidden", async () => {
    // No inactive manager either: the probe (deactivated=true) finds nobody, so no hint.
    mockFetch.mockImplementation(() =>
      Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 100, total: 0 })),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findByText("No managers")).toBeInTheDocument();
    await waitFor(() =>
      expect(mockFetch.mock.calls.some(([url]) => String(url).includes("deactivated=true"))).toBe(true),
    );
    expect(screen.queryByText(/Inactive people are hidden/)).not.toBeInTheDocument();
  });

  test("an empty list hiding an inactive manager hints at the Status filter; Any drops the hint", async () => {
    // A fresh Response per call: the filter change refetches and a body can be read once. The
    // pageSize-1 probe (deactivated=true) finds one hidden manager.
    mockFetch.mockImplementation((url: string) =>
      Promise.resolve(
        jsonResponse(200, { items: [], page: 1, pageSize: 100, total: String(url).includes("deactivated=true") ? 1 : 0 }),
      ),
    );
    renderWithProviders(<ManagersTable />);

    expect(await screen.findByText("No managers")).toBeInTheDocument();
    expect(await screen.findByText(/Inactive people are hidden/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /filters/i }));
    fireEvent.click(screen.getByLabelText("Status", { selector: "input" }));
    fireEvent.click(await screen.findByRole("option", { name: "Active" })); // re-pick = Any
    // The new query key loads from scratch (skeleton first), then the plain empty state shows.
    expect(await screen.findByText("No managers")).toBeInTheDocument();
    expect(screen.queryByText(/Inactive people are hidden/)).not.toBeInTheDocument();
  });
});
