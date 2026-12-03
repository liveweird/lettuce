import { describe, expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { buildGridColumns, GRID_ROW_WINDOW, type GridColumn } from "../utils/teamKpiGrid";
import { gridKpi } from "../test/teamKpiGridFixtures";
import { useTeamKpiGrid } from "./useTeamKpiGrid";

/** `count` daily points ending 2026-06-30, newest first in the grid; the oldest ones sit outside the 30-row window. */
function manyDays(count: number, value = 1) {
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(Date.UTC(2026, 5, 30 - i));
    return { id: i + 1, date: day.toISOString().slice(0, 10), value };
  });
}

function columnsFor(values: ReturnType<typeof manyDays>): GridColumn[] {
  return buildGridColumns([{ kpi: gridKpi(1), values }]);
}

const OLD = "2026-05-20"; // 41 days before 2026-06-30: outside the window of 30 rows
const NEWEST = "2026-06-30";

describe("useTeamKpiGrid", () => {
  test("a refetch (a new columns reference with new saved values) while text is typed keeps the typed overlay", () => {
    const first = columnsFor(manyDays(5, 1));
    const { result, rerender } = renderHook(({ columns }) => useTeamKpiGrid(columns, "en"), { initialProps: { columns: first } });
    act(() => result.current.setCell(NEWEST, 1, "42"));
    expect(result.current.draft.cells[NEWEST]).toEqual({ 1: "42" });

    rerender({ columns: columnsFor(manyDays(6, 9)) });
    expect(result.current.draft.cells[NEWEST]).toEqual({ 1: "42" });
    expect(result.current.changes).toEqual([{ kpiId: 1, date: NEWEST, kind: "corrected", value: 42 }]);
  });

  test("a row older than the window that holds draft text stays on screen after Escape and blur, for the session", () => {
    const columns = columnsFor(manyDays(45));
    const { result } = renderHook(() => useTeamKpiGrid(columns, "en"));
    expect(result.current.shownDates).toHaveLength(GRID_ROW_WINDOW);
    expect(result.current.shownDates).not.toContain(OLD);

    // Reaching it needs the draft (e.g. a paste that lands there); here the user types into a revealed row.
    act(() => result.current.setCell(OLD, 1, "77"));
    expect(result.current.shownDates).toContain(OLD);

    act(() => result.current.revertCell(OLD, 1)); // Escape
    expect(result.current.draft.cells[OLD]).toBeUndefined();
    expect(result.current.shownDates).toContain(OLD);

    act(() => result.current.setCell(OLD, 1, "1")); // equal to the saved value: blur drops it from the draft
    act(() => result.current.commitCell(OLD, 1));
    expect(result.current.draft.cells[OLD]).toBeUndefined();
    expect(result.current.shownDates).toContain(OLD);
    expect(result.current.olderHidden).toBe(true); // the rest of the old rows are still behind "Show older dates"
  });

  test("a focus request is cleared once consumed, and asking for the same cell again fires again", () => {
    const { result } = renderHook(() => useTeamKpiGrid(columnsFor(manyDays(3)), "en"));
    expect(result.current.focusRequest).toBeNull();
    act(() => result.current.requestFocus(NEWEST, 1));
    const first = result.current.focusRequest;
    expect(first).toMatchObject({ date: NEWEST, kpiId: 1 });
    act(() => result.current.clearFocusRequest());
    expect(result.current.focusRequest).toBeNull();
    act(() => result.current.requestFocus(NEWEST, 1));
    expect(result.current.focusRequest).toMatchObject({ date: NEWEST, kpiId: 1 });
    expect(result.current.focusRequest).not.toBe(first);
  });
});
