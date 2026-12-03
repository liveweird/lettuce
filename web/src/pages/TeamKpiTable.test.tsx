import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useLocation } from "react-router-dom";
import { fireEvent, renderWithProviders, screen, waitFor } from "../test/render";
import TeamKpiTable from "./TeamKpiTable";
import { jsonResponse } from "../test/http";

const TOKEN_KEY = "lettuce.auth.token";
const USER_ID_KEY = "lettuce.auth.userId";

type FetchMock = ReturnType<typeof vi.fn>;

function SearchProbe() {
  return <div data-testid="search">{useLocation().search}</div>;
}

const BASE = {
  id: 1,
  teamId: 10,
  teamName: "Team AAA",
  teamDeleted: false,
  managerId: 7, // the caller manages this one
  managerName: "Me",
  managerDeleted: false,
  creatorId: 7,
  creatorName: "Me",
  creatorDeleted: false,
  canManage: true,
  title: "Deploy weekly",
  type: "NUMBER",
  targetValue: 52,
  currentValue: 12,
  status: "ACTIVE",
  createdAt: new Date(2026, 5, 1).getTime(),
  lastModified: new Date(2026, 6, 1).getTime(),
};
const FOREIGN_ARCHIVED = {
  ...BASE,
  id: 2,
  managerId: 40,
  managerName: "Mona",
  creatorId: 40,
  creatorName: "Mona",
  creatorDeleted: false,
  canManage: false,
  title: "Bug backlog",
  type: "PERCENTAGE",
  targetValue: 100,
  currentValue: 80,
  status: "ARCHIVED",
};
const OWN_DRAFT = {
  ...BASE,
  id: 3,
  title: "Ship the docs",
  status: "DRAFT",
  targetValue: 8,
  currentValue: 0,
};

function mockApi(mockFetch: FetchMock, kpis: unknown[] = [BASE, FOREIGN_ARCHIVED, OWN_DRAFT]) {
  mockFetch.mockImplementation((url: string) => {
    const u = String(url);
    if (u.startsWith("/api/v1/team-kpis?"))
      return Promise.resolve(
        jsonResponse(200, { items: kpis, page: 1, pageSize: 20, total: kpis.length }),
      );
    // The Team picker's options (the shared all-teams pool).
    if (u.startsWith("/api/v1/teams?")) {
      const items = [
        { id: 10, name: "Team AAA" },
        { id: 11, name: "Team BBB" },
      ];
      return Promise.resolve(jsonResponse(200, { items, page: 1, pageSize: 100, total: items.length }));
    }
    // A KPI of the selection that is on no listed page (the lock-type lookup).
    if (u === "/api/v1/team-kpis/99") return Promise.resolve(jsonResponse(200, { ...BASE, id: 99, title: "Off page" }));
    return Promise.resolve(jsonResponse(404, {}));
  });
}

function kpiUrls(mockFetch: FetchMock): string[] {
  return mockFetch.mock.calls
    .map(([url]) => String(url))
    .filter((u) => u.startsWith("/api/v1/team-kpis?"));
}

describe("TeamKpiTable", () => {
  let mockFetch: FetchMock;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    localStorage.setItem(TOKEN_KEY, "fake-token");
    localStorage.setItem(USER_ID_KEY, "7");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("renders the columns with per-type values; only the manager's DRAFT rows offer Edit", async () => {
    mockApi(mockFetch);
    renderWithProviders(<TeamKpiTable view="managed" />);

    expect(await screen.findByText("Deploy weekly")).toBeInTheDocument();
    expect(screen.getAllByText("Team AAA").length).toBeGreaterThan(0);
    // NUMBER renders plain, PERCENTAGE with the % suffix.
    expect(screen.getByText("52")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Archived")).toBeInTheDocument();

    // The manager's DRAFT row opens the editor directly (v1.29.1); everything else — the
    // manager's own ACTIVE row included — opens the view screen, which owns the data-point
    // editing and lifecycle actions.
    expect(screen.getByRole("link", { name: "Edit team KPI Ship the docs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View team KPI Deploy weekly" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View team KPI Bug backlog" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit team KPI Deploy weekly" })).not.toBeInTheDocument();
  });

  test("the managed view carries a sortable Creator column - You for own rows (v2.26.0)", async () => {
    mockApi(mockFetch, [BASE, FOREIGN_ARCHIVED]);
    renderWithProviders(<TeamKpiTable view="managed" settingsKey="teamKpis.test5" />);

    expect(await screen.findByText("Deploy weekly")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Creator" })).toBeInTheDocument();
    // The caller's own creation renders "You"; a foreign creator by name (PersonCell).
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.getByText("Mona")).toBeInTheDocument();
  });

  test("the own view shows no Creator column", async () => {
    mockApi(mockFetch, [BASE]);
    renderWithProviders(<TeamKpiTable view="own" settingsKey="teamKpis.test6" />);
    expect(await screen.findByText("Deploy weekly")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Creator" })).not.toBeInTheDocument();
  });

  test("the Reports scope filter widens the query to includeIndirect (v2.26.0)", async () => {
    mockApi(mockFetch);
    renderWithProviders(<TeamKpiTable view="managed" withReportsScope settingsKey="teamKpis.test7" />);
    await screen.findByText("Deploy weekly");
    // The default direct scope sends NO includeIndirect param.
    expect(kpiUrls(mockFetch)[0]).not.toContain("includeIndirect");

    fireEvent.click(screen.getByRole("button", { name: /filters/i }));
    fireEvent.click(screen.getByLabelText("Reports", { selector: "input" }));
    fireEvent.click(await screen.findByRole("option", { name: "All reports (including indirect)" }));
    await waitFor(() =>
      expect(kpiUrls(mockFetch).some((u) => u.includes("includeIndirect=true"))).toBe(true),
    );
  });

  test("a soft-deleted team's row says so in the Team cell", async () => {
    mockApi(mockFetch, [{ ...BASE, teamName: "Team Gone", teamDeleted: true, status: "ARCHIVED" }]);
    renderWithProviders(<TeamKpiTable view="managed" settingsKey="teamKpis.test4" />);
    expect(await screen.findByText(/Team Gone \(deleted\)/)).toBeInTheDocument();
  });

  test("a pinned teamId hides the Team column and scopes the query", async () => {
    mockApi(mockFetch, [BASE]);
    renderWithProviders(<TeamKpiTable view="managed" teamId={10} settingsKey="teamKpis.test" />);

    expect(await screen.findByText("Deploy weekly")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Team" })).not.toBeInTheDocument();
    expect(kpiUrls(mockFetch)[0]).toContain("teamId=10");
  });

  test("title and status filters narrow the query", async () => {
    mockApi(mockFetch);
    renderWithProviders(<TeamKpiTable view="own" settingsKey="teamKpis.test2" />);
    await screen.findByText("Deploy weekly");

    fireEvent.click(screen.getByRole("button", { name: /filters/i }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "deploy" } });
    await waitFor(() => expect(kpiUrls(mockFetch).some((u) => u.includes("title=deploy"))).toBe(true));

    fireEvent.click(screen.getByLabelText("Status", { selector: "input" }));
    fireEvent.click(await screen.findByRole("option", { name: "Active" }));
    await waitFor(() =>
      expect(kpiUrls(mockFetch).some((u) => u.includes("status=ACTIVE"))).toBe(true),
    );
    // Multi-value (v4.13.0): a second status repeats the key.
    fireEvent.click(await screen.findByRole("option", { name: "Draft" }));
    await waitFor(() =>
      expect(kpiUrls(mockFetch).some((u) => u.includes("status=ACTIVE&status=DRAFT"))).toBe(true),
    );
    expect(
      JSON.parse(localStorage.getItem("lettuce.viewSettings.teamKpis.test2.filter.statuses") ?? "null"),
    ).toEqual(["ACTIVE", "DRAFT"]);
  });

  test("the Team filter is a picker whose picks repeat teamId (v4.13.0, the free-text input is gone)", async () => {
    mockApi(mockFetch);
    renderWithProviders(<TeamKpiTable view="managed" settingsKey="teamKpis.test8" />);
    await screen.findByText("Deploy weekly");

    fireEvent.click(screen.getByRole("button", { name: /filters/i }));
    fireEvent.click(screen.getByRole("combobox", { name: "Team" }));
    fireEvent.click(await screen.findByRole("option", { name: "Team BBB" }));
    await waitFor(() => expect(kpiUrls(mockFetch).some((u) => u.includes("teamId=11"))).toBe(true));
    fireEvent.click(screen.getByRole("option", { name: "Team AAA" }));
    await waitFor(() =>
      expect(kpiUrls(mockFetch).some((u) => u.includes("teamId=11&teamId=10"))).toBe(true),
    );
    // The retired substring param is never sent by the SPA.
    expect(kpiUrls(mockFetch).some((u) => u.includes("teamName="))).toBe(false);
  });

  test("a deleted team's stored id is dropped once the teams load (not sent, no pill)", async () => {
    localStorage.setItem("lettuce.viewSettings.teamKpis.test9.filter.teams", JSON.stringify(["11", "99"]));
    localStorage.setItem("lettuce.viewSettings.teamKpis.test9.filtersOpen", "true");
    mockApi(mockFetch);
    renderWithProviders(<TeamKpiTable view="managed" settingsKey="teamKpis.test9" />);

    expect(await screen.findByRole("button", { name: "Remove Team BBB" })).toBeInTheDocument();
    await waitFor(() => {
      const last = kpiUrls(mockFetch).at(-1) ?? "";
      expect(last).toContain("teamId=11");
      expect(last).not.toContain("teamId=99");
    });
    expect(screen.queryByRole("button", { name: "Remove 99" })).toBeNull();
  });

  test("view=all sends that param; rows stay View-only for the org-wide auditor (v3.24.0)", async () => {
    // Even a DRAFT row stays View — the HR auditor never gets the server's canManage.
    const auditorDraft = {
      ...OWN_DRAFT,
      id: 4,
      canManage: false,
      managerId: 40,
      managerName: "Mona",
      creatorId: 40,
      creatorName: "Mona",
    };
    mockApi(mockFetch, [BASE, auditorDraft]);
    renderWithProviders(<TeamKpiTable view="all" settingsKey="teamKpis.testAll" />);

    expect(await screen.findByText("Deploy weekly")).toBeInTheDocument();
    await waitFor(() => expect(kpiUrls(mockFetch).some((u) => u.includes("view=all"))).toBe(true));

    // The Creator column rides the org-wide view too (v3.24.0), the managed-view precedent.
    expect(screen.getByRole("button", { name: "Creator" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View team KPI Deploy weekly" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View team KPI Ship the docs" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Edit team KPI/ })).not.toBeInTheDocument();
  });

  describe("row selection (v4.25.0)", () => {
    const AT_CAP_ROWS = Array.from({ length: 8 }, (_, i) => ({ ...BASE, id: i + 1, title: `KPI ${i + 1}` }));

    function renderTable(route: string, key: string, view: "own" | "managed" | "all" = "managed") {
      return renderWithProviders(
        <>
          <TeamKpiTable view={view} settingsKey={key} />
          <SearchProbe />
        </>,
        { route },
      );
    }

    test("the selection column is only as wide as its checkbox", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?tab=managed", "teamKpis.selWidth");
      await screen.findByRole("checkbox", { name: "Select Deploy weekly" });
      expect(screen.getByRole("columnheader", { name: "Select" })).toHaveAttribute("data-width", "checkbox");
    });

    test("a tick writes sel, keeps the other params and shows the bar with the chart link carrying the current URL", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?tab=managed", "teamKpis.sel1");
      fireEvent.click(await screen.findByRole("checkbox", { name: "Select Deploy weekly" }));

      expect(screen.getByTestId("search")).toHaveTextContent("?tab=managed&sel=1");
      expect(screen.getByText("Selected: 1")).toBeInTheDocument();
      const link = screen.getByRole("link", { name: "Show on chart" });
      expect(link.getAttribute("href")).toBe(
        `/team-kpis/compare?ids=1&back=${encodeURIComponent("/team-kpis?tab=managed&sel=1")}`,
      );

      // A second tick appends; unticking the first removes it.
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Ship the docs" }));
      expect(screen.getByTestId("search")).toHaveTextContent("?tab=managed&sel=1%2C3");
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Deploy weekly" }));
      expect(screen.getByTestId("search")).toHaveTextContent("?tab=managed&sel=3");
    });

    test.each(["own", "managed"] as const)("the %s tab also offers Enter data, linking to the grid with the current URL as back", async (view) => {
      mockApi(mockFetch);
      renderTable("/team-kpis", `teamKpis.enter${view}`, view);
      fireEvent.click(await screen.findByRole("checkbox", { name: "Select Deploy weekly" }));
      expect(screen.getByRole("link", { name: "Enter data" }).getAttribute("href")).toBe(
        `/team-kpis/data?ids=1&back=${encodeURIComponent("/team-kpis?sel=1")}`,
      );
    });

    test("the HR org-wide tab holds no pen: Show on chart only, no Enter data", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis", "teamKpis.enterAll", "all");
      fireEvent.click(await screen.findByRole("checkbox", { name: "Select Deploy weekly" }));
      expect(screen.getByRole("link", { name: "Show on chart" })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Enter data" })).not.toBeInTheDocument();
    });

    test("the list request never carries sel", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?sel=1", "teamKpis.sel2");
      await screen.findByText("Deploy weekly");
      expect(kpiUrls(mockFetch).every((u) => !u.includes("sel="))).toBe(true);
    });

    test("once a NUMBER row is ticked the PERCENTAGE row is disabled and its accessible name carries the reason", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis", "teamKpis.sel3");
      fireEvent.click(await screen.findByRole("checkbox", { name: "Select Deploy weekly" }));

      const mixed = screen.getByRole("checkbox", { name: "Bug backlog — Can't mix number and percentage KPIs" });
      expect(mixed).toBeDisabled();
      // The other NUMBER row stays available.
      expect(screen.getByRole("checkbox", { name: "Select Ship the docs" })).toBeEnabled();
      // A ticked row can always be unticked, and doing so lifts the lock.
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Deploy weekly" }));
      expect(screen.getByRole("checkbox", { name: "Select Bug backlog" })).toBeEnabled();
    });

    test("at the cap the unticked rows are disabled with the reason; ticked rows stay changeable", async () => {
      mockApi(mockFetch, AT_CAP_ROWS);
      renderTable("/team-kpis?sel=1,2,3,4,5,6,7", "teamKpis.sel4");

      const eighth = await screen.findByRole("checkbox", { name: "KPI 8 — You can select up to 7 KPIs" });
      expect(eighth).toBeDisabled();
      expect(screen.getByRole("checkbox", { name: "Select KPI 7" })).toBeEnabled();
      fireEvent.click(screen.getByRole("checkbox", { name: "Select KPI 7" }));
      expect(screen.getByRole("checkbox", { name: "Select KPI 8" })).toBeEnabled();
    });

    test("Clear selection empties sel and hides the bar", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?tab=managed&sel=1,3", "teamKpis.sel5");
      expect(await screen.findByText("Selected: 2")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));

      expect(screen.getByTestId("search")).toHaveTextContent("?tab=managed");
      expect(screen.getByTestId("search")).not.toHaveTextContent("sel");
      expect(screen.queryByText(/^Selected:/)).not.toBeInTheDocument();
    });

    test("a ticked id that is not on the page takes the lock type from the fetched KPI and still counts", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?sel=99", "teamKpis.sel6");
      expect(await screen.findByText("Selected: 1")).toBeInTheDocument();
      // 99 is a NUMBER KPI: the PERCENTAGE row on the page is locked out.
      expect(await screen.findByRole("checkbox", { name: "Bug backlog — Can't mix number and percentage KPIs" })).toBeDisabled();
      expect(mockFetch.mock.calls.some(([u]) => String(u) === "/api/v1/team-kpis/99")).toBe(true);
    });

    test("a first KPI that is on the page needs no lookup, and nothing is fetched before the page has loaded", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?sel=1", "teamKpis.sel6b");
      await screen.findByRole("checkbox", { name: "Bug backlog — Can't mix number and percentage KPIs" });
      expect(mockFetch.mock.calls.some(([u]) => String(u) === "/api/v1/team-kpis/1")).toBe(false);
      // Not on the page: no "not on this page" suffix either.
      expect(screen.getByText("Selected: 1")).toBeInTheDocument();
    });

    test("ticks that no row of this page shows are counted, and the type lock is said in words", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?sel=1,99", "teamKpis.sel6c");
      expect(await screen.findByText("Selected: 2 (1 not on this page)")).toBeInTheDocument();
      expect(screen.getByText("Only number KPIs can be added to this selection.")).toBeInTheDocument();
    });

    test("at the cap the bar says so in words", async () => {
      mockApi(mockFetch, AT_CAP_ROWS);
      renderTable("/team-kpis?sel=1,2,3,4,5,6,7", "teamKpis.sel6d");
      expect(await screen.findByText("You can select up to 7 KPIs")).toBeInTheDocument();
    });

    test("the live region is mounted before the first tick, so the tick is announced", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis", "teamKpis.sel6e");
      await screen.findByText("Deploy weekly");
      const region = screen.getByRole("status");
      expect(region).toHaveAttribute("aria-live", "polite");
      expect(region).toHaveTextContent("");
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Deploy weekly" }));
      expect(screen.getByRole("status")).toBe(region);
      expect(region).toHaveTextContent("Selected: 1");
    });

    test("an unknown first KPI (the lookup fails) is no lock", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?sel=98", "teamKpis.sel7");
      await screen.findByText("Selected: 1");
      await waitFor(() => expect(mockFetch.mock.calls.some(([u]) => String(u) === "/api/v1/team-kpis/98")).toBe(true));
      expect(screen.getByRole("checkbox", { name: "Select Bug backlog" })).toBeEnabled();
    });

    test("junk in sel is ignored", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?sel=abc,0", "teamKpis.sel8");
      await screen.findByText("Deploy weekly");
      expect(screen.queryByText(/^Selected:/)).not.toBeInTheDocument();
    });

    test("the org-wide auditor view offers the selection column too", async () => {
      mockApi(mockFetch);
      renderTable("/team-kpis?tab=all", "teamKpis.sel9", "all");
      expect(await screen.findByRole("checkbox", { name: "Select Deploy weekly" })).toBeInTheDocument();
    });
  });

  test("empty list renders the empty state", async () => {
    mockApi(mockFetch, []);
    renderWithProviders(<TeamKpiTable view="own" settingsKey="teamKpis.test3" />);
    expect(await screen.findByText("No team KPIs yet.")).toBeInTheDocument();
  });
});
