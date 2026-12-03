import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen, within } from "../test/render";
import CompareTeamKpis from "./CompareTeamKpis";
import { jsonResponse } from "../test/http";

// happy-dom can't measure recharts — stub the chart and expose what the page hands it.
vi.mock("@mantine/charts", () => ({
  /* eslint-disable @typescript-eslint/no-explicit-any -- typing the mocked LineChart props against @mantine/charts' real generics isn't worth it in a test-only stub */
  LineChart: ({ data, series, referenceLines }: any) => (
    <div
      data-testid="line-chart"
      data-rows={data.length}
      data-labels={series.map((s: any) => s.label).join("|")}
      data-targets={(referenceLines ?? []).length}
    />
  ),
  ChartTooltip: () => null,
  /* eslint-enable @typescript-eslint/no-explicit-any */
}));

const TOKEN_KEY = "lettuce.auth.token";
const USER_ID_KEY = "lettuce.auth.userId";

type FetchMock = ReturnType<typeof vi.fn>;

function kpi(id: number, overrides: Record<string, unknown> = {}) {
  return {
    id,
    teamId: 10,
    teamName: "Team AAA",
    teamDeleted: false,
    managerId: 7,
    managerName: "Me",
    creatorId: 7,
    creatorName: "Me",
    creatorDeleted: false,
    canManage: true,
    canRecordValues: true,
    createdAt: new Date(2026, 4, 1).getTime(),
    title: `KPI ${id}`,
    description: "",
    type: "NUMBER",
    targetValue: 50,
    targetDirection: "AT_LEAST",
    currentValue: 1,
    currentValueDate: "2026-07-10",
    status: "ACTIVE",
    summary: null,
    lastModified: new Date(2026, 6, 1).getTime(),
    ...overrides,
  };
}

const POINTS = [
  { id: 2, date: "2026-07-10", value: 12 },
  { id: 1, date: "2026-07-01", value: 5 },
];

/** id → { document | status, values | status } */
function mockApi(mockFetch: FetchMock, spec: Record<number, { doc: unknown | number; values?: unknown[] | number }>) {
  mockFetch.mockImplementation((url: string) => {
    const match = /^\/api\/v1\/team-kpis\/(\d+)(\/values)?$/.exec(String(url));
    if (!match) return Promise.resolve(jsonResponse(404, {}));
    const entry = spec[Number(match[1])];
    if (!entry) return Promise.resolve(jsonResponse(404, {}));
    if (match[2]) {
      const values = entry.values ?? POINTS;
      return Promise.resolve(typeof values === "number" ? jsonResponse(values, {}) : jsonResponse(200, { items: values }));
    }
    return Promise.resolve(typeof entry.doc === "number" ? jsonResponse(entry.doc, {}) : jsonResponse(200, entry.doc));
  });
}

describe("CompareTeamKpis", () => {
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

  test("two KPIs load and draw one line each, labelled Team · Title, with the back link to the list", async () => {
    mockApi(mockFetch, {
      1: { doc: kpi(1) },
      2: { doc: kpi(2, { teamName: "Team BBB" }), values: [{ id: 3, date: "2026-07-05", value: 9 }] },
    });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1,2" });
    const chart = await screen.findByTestId("line-chart");
    expect(chart.getAttribute("data-labels")).toBe("Team AAA · KPI 1|Team BBB · KPI 2");
    expect(chart.getAttribute("data-rows")).toBe("3");
    expect(screen.getByRole("heading", { level: 1, name: "Compare team KPIs" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to Team KPIs/ })).toHaveAttribute("href", "/team-kpis");
  });

  test("a 403 and a 404 id are counted in the notice and the rest still draws", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) }, 2: { doc: 403 }, 3: { doc: kpi(3), values: 404 } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1,2,3,4" });
    expect(await screen.findByTestId("line-chart")).toBeInTheDocument();
    expect(screen.getByText(/can't be opened or no longer exist: 3/)).toBeInTheDocument();
    expect(screen.getByTestId("line-chart").getAttribute("data-labels")).toBe("Team AAA · KPI 1");
  });

  test("a 400 (an id the server rejects) is counted as unreadable like a 403, not a failed page", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) }, 2: { doc: 400 } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1,2" });
    expect(await screen.findByTestId("line-chart")).toBeInTheDocument();
    expect(screen.getByText(/can't be opened or no longer exist: 1/)).toBeInTheDocument();
  });

  test("the numbers table dates are the calendar dates of the points (no local-time shift)", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    await screen.findByTestId("line-chart");
    await userEvent.click(screen.getByRole("button", { name: "Show the numbers" }));
    expect(screen.getByText("Jul 10, 2026")).toBeInTheDocument();
    expect(screen.getByText("Jul 1, 2026")).toBeInTheDocument();
  });

  test("the hint names the target lines while they are shown and drops that sentence when they are switched off", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    await screen.findByTestId("line-chart");
    expect(screen.getByText(/Thin horizontal lines mark the targets\./)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("switch", { name: "Show targets" }));
    expect(screen.queryByText(/Thin horizontal lines/)).not.toBeInTheDocument();
  });

  test("a KPI of the other type is named in the notice, not drawn", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) }, 2: { doc: kpi(2, { type: "PERCENTAGE", title: "Coverage" }) } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1,2" });
    expect(await screen.findByText(/can't mix number and percentage KPIs: Team AAA · Coverage/)).toBeInTheDocument();
    expect(screen.getByTestId("line-chart").getAttribute("data-labels")).toBe("Team AAA · KPI 1");
  });

  test("a DRAFT with no points is named under No data yet", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) }, 2: { doc: kpi(2, { status: "DRAFT", title: "Fresh" }), values: [] } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1,2" });
    expect(await screen.findByText(/No data yet: Team AAA · Fresh/)).toBeInTheDocument();
    expect(screen.getByTestId("line-chart").getAttribute("data-labels")).toBe("Team AAA · KPI 1");
  });

  test("when no KPI has points the notice says why and no chart is drawn", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1), values: [] } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    expect(await screen.findByText(/No data yet: Team AAA · KPI 1/)).toBeInTheDocument();
    expect(screen.queryByTestId("line-chart")).not.toBeInTheDocument();
  });

  test("no ids shows the empty state and requests nothing", () => {
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare" });
    expect(screen.getByText("No KPIs to show. Select them on the Team KPIs list first.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("ids that all fail to open show the empty state with the count", async () => {
    mockApi(mockFetch, { 1: { doc: 404 } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    expect(await screen.findByText("No KPIs to show. Select them on the Team KPIs list first.")).toBeInTheDocument();
    expect(screen.getByText(/can't be opened or no longer exist: 1/)).toBeInTheDocument();
  });

  test("a server failure is an inline error, not an empty chart", async () => {
    mockApi(mockFetch, { 1: { doc: 500 } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    expect(await screen.findByText(/500/)).toBeInTheDocument();
    expect(screen.queryByTestId("line-chart")).not.toBeInTheDocument();
  });

  test("the targets switch hides the dashed lines", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    const chart = await screen.findByTestId("line-chart");
    expect(chart.getAttribute("data-targets")).toBe("1");
    await userEvent.click(screen.getByRole("switch", { name: "Show targets" }));
    expect(screen.getByTestId("line-chart").getAttribute("data-targets")).toBe("0");
  });

  test("the numbers table opens behind the disclosure: the target row, then the points newest first", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    await screen.findByTestId("line-chart");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show the numbers" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(4); // header, target, two points
    expect(within(rows[1]).getByText("≥ 50")).toBeInTheDocument();
    expect(within(rows[2]).getByText("12")).toBeInTheDocument();
    expect(within(rows[3]).getByText("5")).toBeInTheDocument();
  });

  test("a hostile back target falls back to the Team KPIs list", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1) } });
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1&back=https://evil.example/x" });
    await screen.findByTestId("line-chart");
    expect(screen.getByRole("link", { name: /Back to/ })).toHaveAttribute("href", "/team-kpis");
  });

  test("a user without the Team KPIs feature is redirected", () => {
    localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["TEAM_KPIS"]));
    renderWithProviders(<CompareTeamKpis />, { route: "/team-kpis/compare?ids=1" });
    expect(screen.queryByRole("heading", { level: 1, name: "Compare team KPIs" })).not.toBeInTheDocument();
    // Nothing is requested: each call would be a 403 and an authz.denied audit event.
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
