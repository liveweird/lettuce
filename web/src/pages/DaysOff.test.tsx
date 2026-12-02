import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { screen, waitFor, within } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { renderWithProviders } from "../test/render";
import { jsonResponse } from "../test/http";
import { TourContext } from "../components/tourSupport";
import DaysOff from "./DaysOff";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function SearchProbe() {
  const location = useLocation();
  return <div data-testid="search">{location.search}</div>;
}

type FetchMock = ReturnType<typeof vi.fn>;

const CALENDAR = {
  month: "2026-08",
  holidays: [],
  users: [
    { userId: 5, userName: "Me Myself", userDeleted: false, teams: [], sharedBy: null, canShareCalendar: false, entries: [] },
    {
      userId: 6, userName: "Mate Person", userDeleted: false, teams: [{ id: 1, name: "AAA" }],
      sharedBy: null, canShareCalendar: false, entries: [],
    },
  ],
};

// What `scope=shared` answers (v4.11.0): the people shared with the caller, each naming the sharer.
const SHARED_CALENDAR = {
  month: "2026-08",
  holidays: [],
  users: [
    {
      userId: 21, userName: "Pat Person", userDeleted: false, teams: [{ id: 3, name: "CCC" }],
      sharedBy: "Mia Manager", canShareCalendar: false,
      entries: [{ requestId: 9, date: "2026-08-04", type: "PAID", poolName: null, half: false }],
    },
    {
      userId: 22, userName: "Quinn Person", userDeleted: false, teams: [],
      sharedBy: "Mia Manager", canShareCalendar: false, entries: [],
    },
  ],
};

const ORG_TEAMS = [
  { id: 1, name: "AAA" },
  { id: 2, name: "BBB" },
];

const BUDGET = {
  userId: 5,
  userName: "Me Myself",
  userDeleted: false,
  year: new Date().getFullYear(),
  allowance: 20,
  carriedOver: 2,
  corrected: 0,
  used: 3,
  remaining: 17.5,
};

// The page's header now always renders a TutorialButton (useTour()), so every render needs a
// TourContext — a no-op startTutorial by default; the launcher test below supplies a spy (the
// MyGoals.test.tsx idiom).
function renderDaysOff(route = "/days-off", startTutorial: (id: string) => void = () => {}) {
  return renderWithProviders(
    <TourContext.Provider value={{ startTour: () => {}, startTutorial, launchTutorial: () => {} }}>
      <DaysOff />
    </TourContext.Provider>,
    { route },
  );
}

describe("DaysOff page", () => {
  let mockFetch: FetchMock;

  function setupMocks({
    managed = 0,
    orgTeams = [] as typeof ORG_TEAMS,
    calendar = CALENDAR as unknown,
    sharedCalendar = SHARED_CALENDAR as unknown,
  }: { managed?: number; orgTeams?: typeof ORG_TEAMS; calendar?: unknown; sharedCalendar?: unknown } = {}) {
    mockFetch.mockImplementation((url: string) => {
      const u = String(url);
      if (u.includes("/api/v1/teams?")) {
        // useIsManager's probe carries managerId; listAllTeams (the org team picker) doesn't.
        if (u.includes("managerId=")) {
          return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 1, total: managed }));
        }
        return Promise.resolve(
          jsonResponse(200, { items: orgTeams, page: 1, pageSize: 100, total: orgTeams.length }),
        );
      }
      if (u.includes("/api/v1/days-off/calendar")) {
        return Promise.resolve(jsonResponse(200, u.includes("scope=shared") ? sharedCalendar : calendar));
      }
      if (u.startsWith("/api/v1/shares?")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 100, total: 0 }));
      }
      if (u.startsWith("/api/v1/users?")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 100, total: 0 }));
      }
      if (u.includes("/api/v1/days-off/budgets")) {
        return Promise.resolve(jsonResponse(200, { items: [BUDGET] }));
      }
      if (u.includes("/api/v1/days-off")) {
        return Promise.resolve(jsonResponse(200, { items: [], page: 1, pageSize: 20, total: 0 }));
      }
      return Promise.resolve(jsonResponse(200, { items: [] }));
    });
  }

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem("lettuce.auth.token", "fake-token");
    localStorage.setItem("lettuce.auth.userId", "5");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("the calendar hides deactivated people by default, except a highlighted row; Status shows them (v4.24.0)", async () => {
    const calendar = {
      ...CALENDAR,
      users: [
        ...CALENDAR.users,
        { userId: 7, userName: "Gina Gone", userDeleted: false, deactivated: true, teams: [], sharedBy: null, canShareCalendar: false, entries: [] },
      ],
    };
    setupMocks({ calendar });
    const user = userEvent.setup();
    renderDaysOff();

    expect(await screen.findByText("Mate Person")).toBeInTheDocument();
    expect(screen.queryByText("Gina Gone")).toBeNull();
    expect(screen.getByText("Inactive people are hidden — change the Status filter to see them.")).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Status" }));
    await user.click(await screen.findByRole("option", { name: "Inactive" }));
    const row = (await screen.findByText("Gina Gone")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Inactive")).toBeInTheDocument();
    expect(screen.queryByText("Mate Person")).toBeNull();
  });

  test("a ?user= deep link to a deactivated person still shows their row", async () => {
    const calendar = {
      ...CALENDAR,
      users: [
        ...CALENDAR.users,
        { userId: 7, userName: "Gina Gone", userDeleted: false, deactivated: true, teams: [], sharedBy: null, canShareCalendar: false, entries: [] },
      ],
    };
    setupMocks({ calendar });
    renderDaysOff("/days-off?user=7");

    expect(await screen.findByText("Gina Gone")).toBeInTheDocument();
  });

  test("defaults to the calendar tab and hides the team tab for non-managers, who still get the scope picker (v4.11.0)", async () => {
    setupMocks({ managed: 0 });
    renderDaysOff("/days-off");

    expect(await screen.findByRole("table", { name: "Team days-off calendar" })).toBeInTheDocument();
    expect(screen.getByText("Mate Person")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "My team" })).toBeNull();
    // "Shared with me" is a scope every caller has, so the picker renders for a non-manager too —
    // offering only the member scope and the shared one.
    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["My teams", "Shared with me"]);
    // The tabs carry the data-tour anchors the guided tour targets for its subsection steps.
    expect(screen.getByRole("tab", { name: "Calendar" })).toHaveAttribute(
      "data-tour",
      "days-off-calendar",
    );
    expect(screen.getByRole("tab", { name: "My days off" })).toHaveAttribute(
      "data-tour",
      "days-off-requests",
    );
    // The month pager is there.
    expect(screen.getByLabelText("Previous month")).toBeInTheDocument();
    expect(screen.getByLabelText("Next month")).toBeInTheDocument();
  });

  test("managers get the scope picker and the team tab with budgets", async () => {
    setupMocks({ managed: 1 });
    renderDaysOff("/days-off");

    expect(await screen.findByRole("tab", { name: "My team" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "My team" })).toHaveAttribute("data-tour", "days-off-team");
    // Mantine associates both the label and the input with the text — any match will do.
    await waitFor(() => expect(screen.getAllByLabelText("Whose calendar").length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("tab", { name: "My team" }));
    // Requests | Budgets (v3.4.0): the requests list shows first, budgets behind the segment.
    expect(await screen.findByRole("radio", { name: "Budgets" })).toBeInTheDocument();
    expect(screen.queryByText("Paid-days budgets")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Budgets" }));
    expect(await screen.findByText("Paid-days budgets")).toBeInTheDocument();
  });

  test("managers see the three calendar scope options, including the widened chain (v3.13.0)", async () => {
    setupMocks({ managed: 1 });
    renderDaysOff("/days-off");

    await waitFor(() => expect(screen.getAllByLabelText("Whose calendar").length).toBeGreaterThan(0));
    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).toEqual([
      "My teams",
      "Shared with me",
      "My direct reports",
      "All my reports (including indirect)",
    ]);
  });

  test("choosing the widened calendar scope requests includeIndirect; direct reports doesn't (v3.13.0)", async () => {
    setupMocks({ managed: 1 });
    renderDaysOff("/days-off");

    await waitFor(() => expect(screen.getAllByLabelText("Whose calendar").length).toBeGreaterThan(0));

    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    await userEvent.click(screen.getByRole("option", { name: "My direct reports" }));
    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/calendar") && u.includes("scope=managed"));
      expect(call).toBeDefined();
      expect(call).not.toContain("includeIndirect");
    });

    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    await userEvent.click(screen.getByRole("option", { name: "All my reports (including indirect)" }));
    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/calendar") && u.includes("includeIndirect=true"));
      expect(call).toBeDefined();
    });
  });

  test("the org calendar scope is offered only to an HR auditor (v3.25.0)", async () => {
    setupMocks({ managed: 0, orgTeams: ORG_TEAMS });
    localStorage.setItem("lettuce.auth.roles", JSON.stringify(["HR"]));
    renderDaysOff("/days-off");

    // An HR auditor gets the scope picker even though they don't manage any team.
    await waitFor(() => expect(screen.getAllByLabelText("Whose calendar").length).toBeGreaterThan(0));
    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).toEqual(["My teams", "Shared with me", "All teams (auditor)"]);
  });

  test("neither the org nor a reports calendar scope is offered to a plain user", async () => {
    setupMocks({ managed: 0 });
    renderDaysOff("/days-off");

    await screen.findByRole("table", { name: "Team days-off calendar" });
    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).not.toContain("All teams (auditor)");
    expect(options).not.toContain("My direct reports");
  });

  test("the org calendar scope is not offered to a non-HR manager", async () => {
    setupMocks({ managed: 1 });
    renderDaysOff("/days-off");

    await waitFor(() => expect(screen.getAllByLabelText("Whose calendar").length).toBeGreaterThan(0));
    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).not.toContain("All teams (auditor)");
  });

  test("picking the org calendar scope sends scope=org and no includeIndirect, and shows the team picker (v3.25.0)", async () => {
    setupMocks({ managed: 0, orgTeams: ORG_TEAMS });
    localStorage.setItem("lettuce.auth.roles", JSON.stringify(["HR"]));
    renderDaysOff("/days-off");

    await waitFor(() => expect(screen.getAllByLabelText("Whose calendar").length).toBeGreaterThan(0));
    expect(screen.queryByRole("combobox", { name: "Team" })).toBeNull();

    await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
    await userEvent.click(screen.getByRole("option", { name: "All teams (auditor)" }));

    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/calendar") && u.includes("scope=org"));
      expect(call).toBeDefined();
      expect(call).not.toContain("includeIndirect");
    });
    expect(await screen.findByRole("combobox", { name: "Team" })).toBeInTheDocument();

    // Picking a specific team adds teamId to the calendar request.
    await userEvent.click(screen.getByRole("combobox", { name: "Team" }));
    await userEvent.click(await screen.findByRole("option", { name: "AAA" }));
    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/calendar") && u.includes("teamId=1"));
      expect(call).toBeDefined();
    });
    // Multi-value (v4.13.0): a second team repeats the key — the calendar shows their union.
    await userEvent.click(screen.getByRole("option", { name: "BBB" }));
    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/calendar") && u.includes("teamId=1&teamId=2"));
      expect(call).toBeDefined();
    });
    expect(JSON.parse(localStorage.getItem("lettuce.viewSettings.daysOff.calendar.orgTeams") ?? "null")).toEqual([
      "1",
      "2",
    ]);
  });

  test("a deleted team's stored id is dropped from the org calendar once the teams load", async () => {
    setupMocks({ managed: 0, orgTeams: ORG_TEAMS });
    localStorage.setItem("lettuce.auth.roles", JSON.stringify(["HR"]));
    localStorage.setItem("lettuce.viewSettings.daysOff.calendar.scope", JSON.stringify("org"));
    localStorage.setItem("lettuce.viewSettings.daysOff.calendar.orgTeams", JSON.stringify(["2", "99"]));
    renderDaysOff("/days-off");

    // The pill for the unknown id renders from its raw value first (no crash), then settles.
    expect(await screen.findByRole("button", { name: "Remove BBB" })).toBeInTheDocument();
    await waitFor(() => {
      const calls = mockFetch.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/calendar"));
      const last = calls.at(-1) ?? "";
      expect(last).toContain("teamId=2");
      expect(last).not.toContain("teamId=99");
    });
    expect(screen.queryByRole("button", { name: "Remove 99" })).toBeNull();
  });

  test("a stored org calendar scope falls back to member for a non-auditor (v3.25.0)", async () => {
    setupMocks({ managed: 1 });
    localStorage.setItem("lettuce.viewSettings.daysOff.calendar.scope", JSON.stringify("org"));
    renderDaysOff("/days-off");

    await waitFor(() => expect(screen.getByRole("combobox", { name: "Whose calendar" })).toHaveValue("My teams"));
    expect(screen.queryByRole("combobox", { name: "Team" })).toBeNull();
    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/calendar") && u.includes("scope=member"));
      expect(call).toBeDefined();
    });
  });

  test("the team tab's Reports select widens both the entries list and the budgets to the chain (v3.13.0)", async () => {
    setupMocks({ managed: 1 });
    renderDaysOff("/days-off?tab=team");

    expect(await screen.findByRole("combobox", { name: "Reports" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("combobox", { name: "Reports" }));
    await userEvent.click(screen.getByRole("option", { name: "All reports (including indirect)" }));
    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/api/v1/days-off?") && u.includes("includeIndirect=true"));
      expect(call).toBeDefined();
    });

    await userEvent.click(screen.getByRole("radio", { name: "Budgets" }));
    await waitFor(() => {
      const call = mockFetch.mock.calls
        .map(([u]) => String(u))
        .find((u) => u.includes("/api/v1/days-off/budgets") && u.includes("includeIndirect=true"));
      expect(call).toBeDefined();
    });
  });

  test("a stored budgets pick restores the Budgets segment on the team tab (v3.4.0)", async () => {
    setupMocks({ managed: 1 });
    localStorage.setItem("lettuce.viewSettings.daysOff.team.view", JSON.stringify("budgets"));
    renderDaysOff("/days-off?tab=team");

    // No click: the segment opens on Budgets and the budgets table renders straight away.
    expect(await screen.findByText("Paid-days budgets")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Budgets" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Entries" })).not.toBeChecked();
  });

  test("picking the Budgets segment stores the choice", async () => {
    setupMocks({ managed: 1 });
    renderDaysOff("/days-off?tab=team");

    await userEvent.click(await screen.findByRole("radio", { name: "Budgets" }));
    expect(await screen.findByText("Paid-days budgets")).toBeInTheDocument();
    expect(localStorage.getItem("lettuce.viewSettings.daysOff.team.view")).toBe(JSON.stringify("budgets"));
  });

  test("the team tab shows the Record days off on-behalf button under the request list", async () => {
    setupMocks({ managed: 1 });
    renderDaysOff("/days-off?tab=team");

    // The on-behalf entry (v2.29.0) sits below the managed list, right-aligned — the house
    // footer convention — and opens the create screen in onBehalf mode, returning here (Save
    // lands on back, Cancel on cancel — v4.6.0, both the tab the button was clicked on).
    expect(await screen.findByRole("link", { name: "Record days off" })).toHaveAttribute(
      "href",
      `/days-off/new?onBehalf=1&back=${encodeURIComponent("/days-off?tab=team")}&cancel=${encodeURIComponent("/days-off?tab=team")}`,
    );
  });

  test("the requests tab shows the budget card and the New days off button", async () => {
    setupMocks();
    renderDaysOff("/days-off?tab=requests");

    expect(await screen.findByText(`Your paid days off in ${BUDGET.year}`)).toBeInTheDocument();
    expect(await screen.findByText("17.5")).toBeInTheDocument();
    // Save lands on Requests (back=); Cancel returns to the tab it was clicked on (cancel=, v4.6.0).
    expect(screen.getByRole("link", { name: "New days off" })).toHaveAttribute(
      "href",
      `/days-off/new?back=${encodeURIComponent("/days-off?tab=requests")}&cancel=${encodeURIComponent("/days-off?tab=requests")}`,
    );
  });

  // v4.15.2: the budget card's height depends on its data, so the entries list (filters + table,
  // mounted at once so its query runs in parallel) stays out of the layout until the card has its
  // data — otherwise the card's growth pushed the whole list down (CLS).
  function holdBudgets() {
    const base = mockFetch.getMockImplementation() as (url: string) => Promise<Response>;
    const gate: { release: () => void } = { release: () => {} };
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes("/api/v1/days-off/budgets")) {
        return new Promise((resolve) => {
          gate.release = () => resolve(jsonResponse(200, { items: [BUDGET] }));
        });
      }
      return base(url);
    });
    return gate;
  }

  test("the requests tab keeps the entries list out of the layout until the budget card has its data", async () => {
    setupMocks();
    const gate = holdBudgets();
    renderDaysOff("/days-off?tab=requests");

    // The entries request is already out (mounted, not waiting for the budgets)...
    await waitFor(() =>
      expect(mockFetch.mock.calls.some(([u]) => /\/api\/v1\/days-off\?.*view=own/.test(String(u)))).toBe(true),
    );
    // ...but the list is not rendered into the page yet.
    expect(screen.queryByRole("table")).toBeNull();

    gate.release();
    expect(await screen.findByText("17.5")).toBeInTheDocument();
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  test("the entries list is not held hostage by a slow budget card: it appears after the grace period", async () => {
    setupMocks();
    holdBudgets(); // never released
    renderDaysOff("/days-off?tab=requests");
    expect(screen.queryByRole("table")).toBeNull();
    expect(await screen.findByRole("table", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  test("a non-manager's deep link to the team tab falls back to the calendar", async () => {
    setupMocks({ managed: 0 });
    renderDaysOff("/days-off?tab=team");
    expect(await screen.findByRole("table", { name: "Team days-off calendar" })).toBeInTheDocument();
    expect(screen.queryByText("Paid-days budgets")).toBeNull();
  });

  test("the month pager steps the calendar query", async () => {
    setupMocks();
    renderDaysOff("/days-off");
    await screen.findByRole("table", { name: "Team days-off calendar" });

    await userEvent.click(screen.getByLabelText("Next month"));
    await waitFor(() => {
      const months = mockFetch.mock.calls
        .map(([u]) => String(u))
        .filter((u) => u.includes("/calendar"))
        .map((u) => new URL(u, "http://x").searchParams.get("month"));
      expect(new Set(months).size).toBe(2); // the initial month and the stepped one
    });
  });

  test("a disabled DAYS_OFF feature redirects the page to / (v1.53.0)", async () => {
    localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["DAYS_OFF"]));
    try {
      setupMocks();
      renderWithProviders(
        <TourContext.Provider value={{ startTour: () => {}, startTutorial: () => {}, launchTutorial: () => {} }}>
          <DaysOff />
          <LocationProbe />
        </TourContext.Provider>,
        { route: "/days-off" },
      );

      await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent(/^\/$/));
      expect(screen.queryByRole("table", { name: "Team days-off calendar" })).toBeNull();
      expect(screen.queryByRole("tab", { name: "My days off" })).toBeNull();
    } finally {
      localStorage.removeItem("lettuce.auth.disabledFeatures");
    }
  });

  describe("the Shared with me scope and calendar sharing (v4.11.0)", () => {
    const calendarUrls = () =>
      mockFetch.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith("/api/v1/days-off/calendar"));

    test("?scope=shared opens the shared scope: no includeIndirect, 'Shared by' cue, teams, and the stored pick untouched", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=calendar&scope=shared");

      expect(await screen.findByText("Pat Person")).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Whose calendar" })).toHaveValue("Shared with me");
      expect(calendarUrls().every((u) => u.includes("scope=shared") && !u.includes("includeIndirect"))).toBe(true);
      // Both rows name the sharer; teams show on the shared scope too.
      expect(screen.getAllByText("Shared by Mia Manager")).toHaveLength(2);
      expect(screen.getByText("CCC")).toBeInTheDocument();
      // The deep link is an explicit override — it never rewrites the remembered pick.
      expect(localStorage.getItem("lettuce.viewSettings.daysOff.calendar.scope")).toBeNull();
      // Teammate parity: the paid cell says "Paid", never a pool name.
      expect(screen.getByTitle("Pat Person — 2026-08-04: Paid (1 day)")).toBeInTheDocument();
    });

    test("?user= highlights and marks that person's row", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=calendar&scope=shared&user=22");

      await screen.findByText("Quinn Person");
      const current = document.querySelectorAll('[aria-current="true"]');
      expect(current).toHaveLength(1);
      expect(current[0]).toHaveTextContent("Quinn Person");
      expect(screen.getByRole("rowheader", { name: /Pat Person/ })).not.toHaveAttribute("aria-current");
    });

    test("a malformed ?user= highlights nothing", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=calendar&scope=shared&user=abc");
      await screen.findByText("Pat Person");
      expect(document.querySelector('[aria-current="true"]')).toBeNull();
    });

    test("picking Shared with me sends scope=shared, remembers the pick and drops the deep-link params", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=calendar");
      await screen.findByRole("table", { name: "Team days-off calendar" });

      await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
      await userEvent.click(screen.getByRole("option", { name: "Shared with me" }));

      expect(await screen.findByText("Pat Person")).toBeInTheDocument();
      expect(calendarUrls().some((u) => u.includes("scope=shared"))).toBe(true);
      expect(localStorage.getItem("lettuce.viewSettings.daysOff.calendar.scope")).toBe(JSON.stringify("shared"));
    });

    test("leaving the shared scope via the Select overrides a ?scope=shared deep link", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=calendar&scope=shared");
      await screen.findByText("Pat Person");

      await userEvent.click(screen.getAllByLabelText("Whose calendar")[0]);
      await userEvent.click(screen.getByRole("option", { name: "My teams" }));

      expect(await screen.findByText("Mate Person")).toBeInTheDocument();
      expect(screen.getByRole("combobox", { name: "Whose calendar" })).toHaveValue("My teams");
    });

    test("an empty shared scope says nobody shared a calendar with the caller", async () => {
      setupMocks({ managed: 0, sharedCalendar: { month: "2026-08", holidays: [], users: [] } });
      renderDaysOff("/days-off?tab=calendar&scope=shared");
      expect(await screen.findByText("Nobody has shared their days-off calendar with you.")).toBeInTheDocument();
      expect(screen.queryByRole("table", { name: "Team days-off calendar" })).toBeNull();
    });

    test("a ?scope= the caller may not use (reports scope for a non-manager) is ignored", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=calendar&scope=managed");
      await screen.findByRole("table", { name: "Team days-off calendar" });
      expect(screen.getByRole("combobox", { name: "Whose calendar" })).toHaveValue("My teams");
      expect(calendarUrls().every((u) => u.includes("scope=member"))).toBe(true);
    });

    test("the row Share icon renders exactly on rows the server flags canShareCalendar, naming the person", async () => {
      setupMocks({
        managed: 1,
        calendar: {
          ...CALENDAR,
          users: [
            { ...CALENDAR.users[0], canShareCalendar: true },
            { ...CALENDAR.users[1], canShareCalendar: false },
            { userId: 8, userName: "Rae Report", userDeleted: false, teams: [], sharedBy: null, canShareCalendar: true, entries: [] },
          ],
        },
      });
      renderDaysOff("/days-off?tab=calendar");

      // The caller's own row (userId 5) and a report's row carry it; the teammate row does not.
      expect(await screen.findByRole("button", { name: "Share my days-off calendar" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Share the days-off calendar of Rae Report" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Share the days-off calendar of Mate Person/ })).toBeNull();
      expect(screen.getAllByRole("button", { name: /^Share (my|the) days-off calendar/ })).toHaveLength(2);
      // The icon does not leak into the row header's accessible name (the person's name only).
      expect(screen.getByRole("rowheader", { name: "Rae Report" })).toBeInTheDocument();
    });

    test("no Share icon on the shared scope (canShareCalendar is false there)", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=calendar&scope=shared");
      await screen.findByText("Pat Person");
      expect(screen.queryByRole("button", { name: /^Share (my|the) days-off calendar/ })).toBeNull();
    });

    test("the row Share icon opens one dialog for the picked person: calendar wording, document view of that person", async () => {
      setupMocks({
        managed: 1,
        calendar: {
          ...CALENDAR,
          users: [
            { userId: 8, userName: "Rae Report", userDeleted: false, teams: [], sharedBy: null, canShareCalendar: true, entries: [] },
          ],
        },
      });
      renderDaysOff("/days-off?tab=calendar");

      await userEvent.click(await screen.findByRole("button", { name: "Share the days-off calendar of Rae Report" }));

      expect(await screen.findByRole("dialog", { name: "Share this calendar" })).toBeInTheDocument();
      expect(screen.getByText(/People you share this calendar with can see when this person is off/)).toBeInTheDocument();
      expect(screen.queryByText("Share this document")).toBeNull();
      await waitFor(() => {
        const call = mockFetch.mock.calls.map(([u]) => String(u)).find((u) => u.startsWith("/api/v1/shares?"));
        expect(call).toBeDefined();
        const params = new URL(call!, "http://x").searchParams;
        expect(params.get("view")).toBe("document");
        expect(params.get("resourceType")).toBe("DAYS_OFF_CALENDAR");
        expect(params.get("resourceId")).toBe("8");
      });
    });

    test("the team tab's Share calendars… button links to the mass-share page for managers only", async () => {
      setupMocks({ managed: 1 });
      renderDaysOff("/days-off?tab=team");
      expect(await screen.findByRole("link", { name: "Share calendars…" })).toHaveAttribute("href", "/days-off/mass-share");
    });

    test("a non-manager has no team tab and so no Share calendars… button anywhere", async () => {
      setupMocks({ managed: 0 });
      renderDaysOff("/days-off?tab=team");
      await screen.findByRole("table", { name: "Team days-off calendar" });
      expect(screen.queryByRole("link", { name: "Share calendars…" })).toBeNull();
    });

    test("the Share calendars… button lives on the team tab only, not on the calendar tab", async () => {
      setupMocks({ managed: 1 });
      renderDaysOff("/days-off?tab=calendar");
      await screen.findByRole("tab", { name: "My team" });
      expect(screen.queryByRole("link", { name: "Share calendars…" })).toBeNull();
    });

    test("leaving the Calendar tab drops the calendar deep-link params from the URL", async () => {
      setupMocks({ managed: 0 });
      renderWithProviders(
        <TourContext.Provider value={{ startTour: () => {}, startTutorial: () => {}, launchTutorial: () => {} }}>
          <DaysOff />
          <SearchProbe />
        </TourContext.Provider>,
        { route: "/days-off?tab=calendar&scope=shared&user=21" },
      );
      await screen.findByText("Pat Person");

      await userEvent.click(screen.getByRole("tab", { name: "My days off" }));
      expect(screen.getByTestId("search")).toHaveTextContent("?tab=requests");
    });
  });

  test("the tutorial launcher starts the days-off tutorial via useTour", async () => {
    setupMocks();
    const startTutorial = vi.fn();
    renderDaysOff("/days-off", startTutorial);

    const launcher = await screen.findByRole("button", { name: "How days off work" });
    await userEvent.click(launcher);

    expect(startTutorial).toHaveBeenCalledWith("daysOff");
  });
});
