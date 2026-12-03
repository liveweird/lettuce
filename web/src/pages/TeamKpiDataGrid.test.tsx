import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { fireEvent, renderWithProviders, screen, waitFor, within } from "../test/render";
import { jsonResponse } from "../test/http";
import TeamKpiDataGrid from "./TeamKpiDataGrid";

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

const NUMBER_POINTS = [
  { id: 2, date: "2026-07-10", value: 12 },
  { id: 1, date: "2026-07-01", value: 5 },
];
const PERCENT_POINTS = [{ id: 3, date: "2026-07-10", value: 80 }];

type Spec = Record<number, { doc: unknown | number; values?: unknown[] | number }>;

const DEFAULT_SPEC: Spec = {
  1: { doc: kpi(1), values: NUMBER_POINTS },
  2: { doc: kpi(2, { type: "PERCENTAGE", title: "Coverage" }), values: PERCENT_POINTS },
};

/** The KPI reads, plus the batch save answered by `batch` (default: 200 with a report). */
function mockApi(mockFetch: FetchMock, spec: Spec = DEFAULT_SPEC, batch?: () => Response) {
  mockFetch.mockImplementation((url: string, init?: RequestInit) => {
    if (String(url) === "/api/v1/team-kpis/values/batch" && init?.method === "POST") {
      return Promise.resolve(batch ? batch() : jsonResponse(200, { items: [] }));
    }
    const match = /^\/api\/v1\/team-kpis\/(\d+)(\/values)?$/.exec(String(url));
    const entry = match ? spec[Number(match[1])] : undefined;
    if (!match || !entry) return Promise.resolve(jsonResponse(404, {}));
    if (match[2]) {
      const values = entry.values ?? [];
      return Promise.resolve(typeof values === "number" ? jsonResponse(values, {}) : jsonResponse(200, { items: values }));
    }
    return Promise.resolve(typeof entry.doc === "number" ? jsonResponse(entry.doc, {}) : jsonResponse(200, entry.doc));
  });
}

function renderGrid(route = "/team-kpis/data?ids=1,2&back=%2Fteam-kpis%3Ftab%3Dmanaged") {
  return renderWithProviders(
    <Routes>
      <Route path="/team-kpis/data" element={<TeamKpiDataGrid />} />
      <Route path="/team-kpis" element={<div data-testid="list">the list</div>} />
    </Routes>,
    { route },
  );
}

/** The input of a KPI column on a date (names are "Team · Title, <date>", optionally followed by the cell's state). */
function cell(title: string, date: string) {
  return screen.getByRole("textbox", { name: new RegExp(`^Team AAA · ${title}, ${date}`) }) as HTMLInputElement;
}
function type(input: HTMLInputElement, text: string) {
  fireEvent.change(input, { target: { value: text } });
}
function batchCalls(mockFetch: FetchMock) {
  return mockFetch.mock.calls.filter(([url, init]) => String(url) === "/api/v1/team-kpis/values/batch" && init?.method === "POST");
}

describe("TeamKpiDataGrid", () => {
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

  test("a user without the Team KPIs feature is redirected", () => {
    localStorage.setItem("lettuce.auth.disabledFeatures", JSON.stringify(["TEAM_KPIS"]));
    renderGrid();
    expect(screen.queryByRole("heading", { level: 1, name: "Enter KPI data" })).not.toBeInTheDocument();
    // Nothing is requested: each call would be a 403 and an authz.denied audit event.
    expect(mockFetch).not.toHaveBeenCalled();
  });

  test("two KPIs load as columns with the saved points prefilled, newest date first, and no top back link", async () => {
    mockApi(mockFetch);
    renderGrid();
    expect(await screen.findByRole("heading", { level: 1, name: "Enter KPI data" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Back to/ })).not.toBeInTheDocument();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    expect(cell("KPI 1", "Jul 10, 2026").value).toBe("12");
    expect(cell("Coverage", "Jul 10, 2026").value).toBe("80");
    expect(cell("KPI 1", "Jul 1, 2026").value).toBe("5");
    expect(cell("Coverage", "Jul 1, 2026").value).toBe("");
    const rowHeaders = screen.getAllByRole("rowheader").map((header) => header.textContent);
    expect(rowHeaders).toEqual(["Jul 10, 2026", "Jul 1, 2026"]);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();
  });

  test("typing names the cell's state (new, changed, removed), counts the changes, and Escape reverts a cell", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    type(cell("Coverage", "Jul 1, 2026"), "55,5");
    // The accessible NAME stays "KPI, date"; the changing state is the cell's description.
    expect(screen.getByRole("textbox", { name: "Team AAA · Coverage, Jul 1, 2026", description: "new value" })).toBeInTheDocument();
    type(cell("KPI 1", "Jul 10, 2026"), "13");
    expect(screen.getByRole("textbox", { name: "Team AAA · KPI 1, Jul 10, 2026", description: "changed, was 12" })).toBeInTheDocument();
    type(cell("KPI 1", "Jul 1, 2026"), "");
    expect(screen.getByRole("textbox", { name: "Team AAA · KPI 1, Jul 1, 2026", description: "will be removed, was 5" })).toBeInTheDocument();
    expect(screen.getByText("3 unsaved changes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();

    fireEvent.keyDown(cell("KPI 1", "Jul 10, 2026"), { key: "Escape" });
    expect(cell("KPI 1", "Jul 10, 2026").value).toBe("12");
    expect(screen.getByText("2 unsaved changes")).toBeInTheDocument();
  });

  test("a valid cell is tidied on blur and a value equal to the saved one drops out of the changes", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    const input = cell("Coverage", "Jul 1, 2026");
    type(input, "55,5 %");
    fireEvent.blur(input);
    expect(cell("Coverage", "Jul 1, 2026").value).toBe("55.5");

    const saved = cell("KPI 1", "Jul 10, 2026");
    type(saved, "12.0");
    fireEvent.blur(saved);
    expect(cell("KPI 1", "Jul 10, 2026").value).toBe("12");
    expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
  });

  test("Enter and the arrow keys move the focus between cells", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    const top = cell("KPI 1", "Jul 10, 2026");
    top.focus();
    fireEvent.keyDown(top, { key: "Enter" });
    expect(cell("KPI 1", "Jul 1, 2026")).toHaveFocus();
    fireEvent.keyDown(cell("KPI 1", "Jul 1, 2026"), { key: "Enter", shiftKey: true });
    expect(top).toHaveFocus();
    fireEvent.keyDown(top, { key: "ArrowDown" });
    expect(cell("KPI 1", "Jul 1, 2026")).toHaveFocus();
    fireEvent.keyDown(cell("KPI 1", "Jul 1, 2026"), { key: "ArrowUp" });
    expect(top).toHaveFocus();

    top.setSelectionRange(1, 1); // mid-text: the arrow keeps moving the caret
    fireEvent.keyDown(top, { key: "ArrowRight" });
    expect(top).toHaveFocus();
    top.setSelectionRange(2, 2); // at the end of "12"
    fireEvent.keyDown(top, { key: "ArrowRight" });
    expect(cell("Coverage", "Jul 10, 2026")).toHaveFocus();
  });

  test("Add date opens a new row and focuses it; an existing date is just focused; a future date is refused", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    const dateField = screen.getByRole("textbox", { name: "Date" });
    await userEvent.clear(dateField);
    await userEvent.type(dateField, "2026-07-05");
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    expect(cell("KPI 1", "Jul 5, 2026")).toHaveFocus();
    expect(screen.getAllByRole("rowheader").map((header) => header.textContent)).toEqual(["Jul 10, 2026", "Jul 5, 2026", "Jul 1, 2026"]);
    // An opened row with no value is not a change.
    expect(screen.getByText("No unsaved changes")).toBeInTheDocument();

    await userEvent.clear(dateField);
    await userEvent.type(dateField, "2026-07-10");
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    expect(cell("KPI 1", "Jul 10, 2026")).toHaveFocus();
    expect(screen.getAllByRole("rowheader")).toHaveLength(3);

    await userEvent.clear(dateField);
    await userEvent.type(dateField, "2999-01-01");
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    expect(screen.getByText("The date cannot be in the future")).toBeInTheDocument();
    expect(screen.getAllByRole("rowheader")).toHaveLength(3);

    await userEvent.clear(dateField);
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    expect(screen.getByText("A date is required")).toBeInTheDocument();
  });

  test("a dated paste creates rows and fills the cells; an unreadable one shows ONE error and changes nothing", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    const anchor = cell("KPI 1", "Jul 10, 2026");
    fireEvent.paste(anchor, { clipboardData: { getData: () => "2026-07-05\t7\t70\r\n2026-07-10\t\t90\r\n" } });
    expect(cell("KPI 1", "Jul 5, 2026").value).toBe("7");
    expect(cell("Coverage", "Jul 5, 2026").value).toBe("70");
    expect(cell("Coverage", "Jul 10, 2026").value).toBe("90");
    expect(cell("KPI 1", "Jul 10, 2026").value).toBe("12"); // an empty pasted cell never deletes
    expect(screen.getByText("3 unsaved changes")).toBeInTheDocument();

    fireEvent.paste(anchor, { clipboardData: { getData: () => "2026-07-05\t1\nsoon\t2" } });
    expect(screen.getByRole("alert")).toHaveTextContent('Can\'t read the date "soon". Use YYYY-MM-DD.');
    expect(cell("KPI 1", "Jul 5, 2026").value).toBe("7");
  });

  test("a single pasted cell is left to the browser", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });
    const notPrevented = fireEvent.paste(cell("KPI 1", "Jul 10, 2026"), { clipboardData: { getData: () => "41" } });
    expect(notPrevented).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("a plain block lands at the focused cell down the rows", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });
    fireEvent.paste(cell("KPI 1", "Jul 10, 2026"), { clipboardData: { getData: () => "20\t30\n21\t31" } });
    expect(cell("KPI 1", "Jul 10, 2026").value).toBe("20");
    expect(cell("Coverage", "Jul 10, 2026").value).toBe("30");
    expect(cell("KPI 1", "Jul 1, 2026").value).toBe("21");
    expect(cell("Coverage", "Jul 1, 2026").value).toBe("31");
  });

  test("Save posts exactly the changes, then goes back to the page it came from", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    type(cell("KPI 1", "Jul 10, 2026"), "13,5");
    type(cell("KPI 1", "Jul 1, 2026"), "");
    type(cell("Coverage", "Jul 1, 2026"), "55");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByTestId("list");
    const calls = batchCalls(mockFetch);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0][1].body as string)).toEqual({
      kpis: [
        { kpiId: 1, set: [{ date: "2026-07-10", value: 13.5 }], remove: ["2026-07-01"] },
        { kpiId: 2, set: [{ date: "2026-07-01", value: 55 }] },
      ],
    });
  });

  test("an invalid cell blocks the request and takes the focus; a PERCENTAGE column validates by its own type", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    type(cell("KPI 1", "Jul 10, 2026"), "150"); // fine for a NUMBER
    type(cell("Coverage", "Jul 1, 2026"), "150"); // not for a PERCENTAGE
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Fix 1 highlighted cell before saving.")).toBeInTheDocument();
    expect(cell("Coverage", "Jul 1, 2026")).toHaveFocus();
    expect(cell("Coverage", "Jul 1, 2026")).toHaveAttribute("aria-invalid", "true");
    expect(cell("Coverage", "Jul 1, 2026")).toHaveAccessibleName("Team AAA · Coverage, Jul 1, 2026");
    expect(cell("Coverage", "Jul 1, 2026")).toHaveAccessibleDescription("A percentage must be between 0 and 100");
    expect(batchCalls(mockFetch)).toHaveLength(0);

    type(cell("Coverage", "Jul 1, 2026"), "abc");
    expect(cell("Coverage", "Jul 1, 2026")).toHaveAccessibleDescription("Enter a number");
    expect(cell("KPI 1", "Jul 10, 2026")).toHaveAccessibleDescription("changed, was 12");
    // A cell with nothing to say has no description at all.
    expect(cell("KPI 1", "Jul 1, 2026")).not.toHaveAttribute("aria-describedby");
  });

  test("a 400 with itemized errors marks the right cells and keeps the typing", async () => {
    mockApi(mockFetch, DEFAULT_SPEC, () =>
      jsonResponse(400, {
        title: "Bad Request",
        status: 400,
        errors: [{ code: "PERCENTAGE_OUT_OF_RANGE", detail: "x", pointer: "#/kpis/1/set/0" }],
      }),
    );
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    type(cell("KPI 1", "Jul 10, 2026"), "13");
    type(cell("Coverage", "Jul 1, 2026"), "55");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Fix 1 highlighted cell before saving.")).toBeInTheDocument();
    const marked = cell("Coverage", "Jul 1, 2026");
    expect(marked).toHaveAttribute("aria-invalid", "true");
    expect(marked).toHaveAccessibleName("Team AAA · Coverage, Jul 1, 2026");
    expect(marked).toHaveAccessibleDescription("A percentage must be between 0 and 100");
    expect(marked).toHaveFocus();
    expect(marked.value).toBe("55");
    expect(cell("KPI 1", "Jul 10, 2026")).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByTestId("list")).not.toBeInTheDocument();

    // Editing the marked cell clears its server error.
    type(marked, "56");
    expect(marked).not.toHaveAttribute("aria-invalid");
  });

  test("a 409 NOT_ACTIVE names the KPI, says nothing was saved and refetches the data", async () => {
    mockApi(mockFetch, DEFAULT_SPEC, () =>
      jsonResponse(409, {
        title: "Conflict",
        status: 409,
        errors: [{ code: "NOT_ACTIVE", detail: "not active", pointer: "#/kpis/0" }],
      }),
    );
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });
    type(cell("KPI 1", "Jul 10, 2026"), "13");
    const readsBefore = mockFetch.mock.calls.filter(([url]) => String(url) === "/api/v1/team-kpis/1").length;
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("No longer active: Team AAA · KPI 1 Nothing was saved.")).toBeInTheDocument();
    await waitFor(() =>
      expect(mockFetch.mock.calls.filter(([url]) => String(url) === "/api/v1/team-kpis/1").length).toBeGreaterThan(readsBefore),
    );
    expect(cell("KPI 1", "Jul 10, 2026").value).toBe("13");
  });

  test("403 names the KPIs it cannot write and a 404 the ones that are gone", async () => {
    mockApi(mockFetch, DEFAULT_SPEC, () =>
      jsonResponse(403, {
        title: "Forbidden",
        status: 403,
        errors: [{ code: "FORBIDDEN", detail: "no", pointer: "#/kpis/0" }],
      }),
    );
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });
    type(cell("KPI 1", "Jul 10, 2026"), "13");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("You can't record data for: Team AAA · KPI 1 Nothing was saved.")).toBeInTheDocument();
  });

  test("a plain 409 (a concurrent write) shows the conflict text", async () => {
    mockApi(mockFetch, DEFAULT_SPEC, () => jsonResponse(409, { title: "Conflict", status: 409 }));
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });
    type(cell("KPI 1", "Jul 10, 2026"), "13");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Someone else changed this data in the meantime/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("any other failure shows the generic save error", async () => {
    mockApi(mockFetch, DEFAULT_SPEC, () => jsonResponse(500, { title: "Server error", status: 500 }));
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });
    type(cell("KPI 1", "Jul 10, 2026"), "13");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Could not update the team KPI (error 500).")).toBeInTheDocument();
  });

  test("an ARCHIVED column and one the caller cannot record for are read-only with their reasons", async () => {
    mockApi(mockFetch, {
      1: { doc: kpi(1), values: NUMBER_POINTS },
      2: { doc: kpi(2, { title: "Old", status: "ARCHIVED" }), values: PERCENT_POINTS },
      3: { doc: kpi(3, { title: "Foreign", canRecordValues: false }), values: PERCENT_POINTS },
    });
    renderGrid("/team-kpis/data?ids=1,2,3");
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });
    expect(screen.getByText("Read-only — the KPI is not active")).toBeInTheDocument();
    expect(screen.getByText("Read-only — you can't record data for this KPI")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Old, / })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Foreign, / })).not.toBeInTheDocument();
    const row = screen.getByRole("rowheader", { name: "Jul 10, 2026" }).closest("tr") as HTMLElement;
    expect(within(row).getAllByText("80")).toHaveLength(2);

    // Values pasted for read-only columns are skipped, with a note.
    fireEvent.paste(cell("KPI 1", "Jul 10, 2026"), { clipboardData: { getData: () => "2026-07-10\t14\t1\t2" } });
    expect(cell("KPI 1", "Jul 10, 2026").value).toBe("14");
    expect(screen.getByText("The grid skipped the values pasted for read-only KPIs.")).toBeInTheDocument();
  });

  test("when every column is read-only there is a note, no Save and a Close button", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1, { canRecordValues: false }), values: NUMBER_POINTS } });
    renderGrid("/team-kpis/data?ids=1&back=%2Fteam-kpis");
    expect(await screen.findByText("You can't change the data of any of the selected KPIs.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add date" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByTestId("list")).toBeInTheDocument();
  });

  test("an id the caller cannot open goes to the notice and the rest stays editable", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1), values: NUMBER_POINTS }, 2: { doc: 403 } });
    renderGrid("/team-kpis/data?ids=1,2");
    expect(await screen.findByText(/can't be opened or no longer exist: 1/)).toBeInTheDocument();
    expect(cell("KPI 1", "Jul 10, 2026")).toBeInTheDocument();
  });

  test("no ids shows the empty state and a Close button without requesting anything", async () => {
    renderGrid("/team-kpis/data");
    expect(screen.getByText("No KPIs to show. Select them on the Team KPIs list first.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByTestId("list")).toBeInTheDocument();
  });

  test("a failed load is an inline error", async () => {
    mockApi(mockFetch, { 1: { doc: 500 } });
    renderGrid("/team-kpis/data?ids=1");
    expect(await screen.findByText(/500/)).toBeInTheDocument();
  });

  test("a clean Cancel leaves at once; with changes it asks first, and Keep editing stays", async () => {
    mockApi(mockFetch);
    renderGrid();
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jul 10, 2026/ });

    type(cell("KPI 1", "Jul 10, 2026"), "13");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("Discard changes?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByText("Discard changes?")).not.toBeInTheDocument());
    expect(screen.queryByTestId("list")).not.toBeInTheDocument();

    fireEvent.keyDown(cell("KPI 1", "Jul 10, 2026"), { key: "Escape" });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByTestId("list")).toBeInTheDocument();
  });

  test("older dates stay behind Show older dates, 30 rows at a time", async () => {
    // 30 June days plus five earlier May days: the window shows the newest 30.
    const june = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, date: `2026-06-${String(30 - i).padStart(2, "0")}`, value: i }));
    const may = Array.from({ length: 5 }, (_, i) => ({ id: 100 + i, date: `2026-05-${String(20 - i).padStart(2, "0")}`, value: i }));
    mockApi(mockFetch, { 1: { doc: kpi(1), values: [...june, ...may] } });
    renderGrid("/team-kpis/data?ids=1");
    await screen.findByRole("textbox", { name: /^Team AAA · KPI 1, Jun 30, 2026/ });
    expect(screen.getAllByRole("rowheader")).toHaveLength(30);
    await userEvent.click(screen.getByRole("button", { name: "Show older dates" }));
    expect(screen.getAllByRole("rowheader")).toHaveLength(35);
    expect(screen.queryByRole("button", { name: "Show older dates" })).not.toBeInTheDocument();
  });

  test("a KPI without any data shows the empty note until a date is added", async () => {
    mockApi(mockFetch, { 1: { doc: kpi(1), values: [] } });
    renderGrid("/team-kpis/data?ids=1");
    expect(await screen.findByText("No data yet. Add a date to start.")).toBeInTheDocument();
  });
});
