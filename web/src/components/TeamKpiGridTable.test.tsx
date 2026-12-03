import { useEffect, useState } from "react";
import { describe, expect, test } from "vitest";
import { act, fireEvent, renderWithProviders, screen } from "../test/render";
import { gridKpi } from "../test/teamKpiGridFixtures";
import { useTeamKpiGrid } from "../hooks/useTeamKpiGrid";
import { buildGridColumns } from "../utils/teamKpiGrid";
import TeamKpiGridTable from "./TeamKpiGridTable";

const columns = buildGridColumns([
  { kpi: gridKpi(1), values: [{ id: 1, date: "2026-07-10", value: 5 }] },
  { kpi: gridKpi(2, { type: "PERCENTAGE", title: "Coverage" }), values: [{ id: 2, date: "2026-07-10", value: 50 }] },
]);

type Api = ReturnType<typeof useTeamKpiGrid>;
let api: Api;

/** The table with a button that unmounts and remounts it (what loading / error states of the page do) while the grid state lives on. */
function Harness() {
  const grid = useTeamKpiGrid(columns, "en");
  useEffect(() => {
    api = grid;
  });
  const [shown, setShown] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setShown((value) => !value)}>
        toggle
      </button>
      {shown && <TeamKpiGridTable grid={grid} columns={columns} locale="en" />}
    </>
  );
}

const cell = (title: string) => screen.getByRole("textbox", { name: `Team AAA · ${title}, Jul 10, 2026` }) as HTMLInputElement;

describe("TeamKpiGridTable", () => {
  test("a focus request is acted on once: a table that remounts later does not steal the focus again", () => {
    renderWithProviders(<Harness />);
    act(() => api.requestFocus("2026-07-10", 2));
    expect(cell("Coverage")).toHaveFocus();
    expect(api.focusRequest).toBeNull();

    cell("Coverage").blur();
    fireEvent.click(screen.getByRole("button", { name: "toggle" })); // table away ...
    fireEvent.click(screen.getByRole("button", { name: "toggle" })); // ... and back
    expect(cell("Coverage")).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  test("NUMBER cells take a text keyboard (a minus sign), PERCENTAGE cells a decimal one", () => {
    renderWithProviders(<Harness />);
    expect(cell("KPI 1")).toHaveAttribute("inputmode", "text");
    expect(cell("Coverage")).toHaveAttribute("inputmode", "decimal");
  });

  test("a pasted dated block whose header names no KPI says the columns were filled by position", () => {
    renderWithProviders(<Harness />);
    fireEvent.paste(cell("KPI 1"), { clipboardData: { getData: () => "Date\tA\tB\n2026-07-10\t6\t60" } });
    expect(cell("KPI 1").value).toBe("6");
    expect(screen.getByText(/filled in the order shown here/)).toBeInTheDocument();
    // By label (reversed order) there is no such note.
    fireEvent.paste(cell("KPI 1"), { clipboardData: { getData: () => "Date\tCoverage\tKPI 1\n2026-07-10\t61\t7" } });
    expect(cell("KPI 1").value).toBe("7");
    expect(cell("Coverage").value).toBe("61");
    expect(screen.queryByText(/filled in the order shown here/)).not.toBeInTheDocument();
  });
});
