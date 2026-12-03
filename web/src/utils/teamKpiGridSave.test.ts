import { describe, expect, test } from "vitest";
import type { TFunction } from "i18next";
import { ApiError } from "../api/http";
import { gridKpi } from "../test/teamKpiGridFixtures";
import { buildBatchRequest, buildGridColumns } from "./teamKpiGrid";
import { describeSaveFailure } from "./teamKpiGridSave";

// A key-echo translator: the tests pin WHICH message is chosen, not its wording (the page tests pin the wording).
const t = ((key: string, options?: Record<string, unknown>) => {
  const shown = Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== undefined));
  return `${key}${Object.keys(shown).length > 0 ? JSON.stringify(shown) : ""}`;
}) as unknown as TFunction;

const columns = buildGridColumns([
  { kpi: gridKpi(1), values: [] },
  { kpi: gridKpi(2), values: [] },
]);
const { locate } = buildBatchRequest(columns, [
  { kpiId: 1, date: "2026-07-01", kind: "added", value: 1 },
  { kpiId: 2, date: "2026-07-02", kind: "removed" },
]);

describe("describeSaveFailure", () => {
  test("a 400 marks each located cell with its code's message, or the server's detail for an unknown code", () => {
    const failure = describeSaveFailure(
      new ApiError(400, {
        errors: [
          { code: "DATE_IN_FUTURE", detail: "d1", pointer: "#/kpis/0/set/0" },
          { code: "SOMETHING_NEW", detail: "the server says so", pointer: "#/kpis/1/remove/0" },
          { code: "VALUE_REQUIRED", detail: "d3", pointer: "#/kpis/7/set/0" },
        ],
      }),
      t,
      columns,
      locate,
    );
    expect(failure.cells).toEqual([
      { kpiId: 1, date: "2026-07-01", message: "teamKpi.validation.dateInFuture" },
      { kpiId: 2, date: "2026-07-02", message: "the server says so" },
    ]);
    expect(failure.message).toContain("teamKpi.grid.error.fixInvalid");
    expect(failure.refetch).toBe(false);
  });

  test("a 404 names the gone KPIs once each and asks for a refetch", () => {
    const failure = describeSaveFailure(
      new ApiError(404, {
        errors: [
          { code: "NOT_FOUND", detail: "", pointer: "#/kpis/1" },
          { code: "NOT_FOUND", detail: "", pointer: "#/kpis/1" },
        ],
      }),
      t,
      columns,
      locate,
    );
    expect(failure.cells).toEqual([]);
    expect(failure.message).toContain('teamKpi.grid.error.kpiGone{"names":"Team AAA · KPI 2"}');
    expect(failure.message).toContain("teamKpi.grid.error.nothingSaved");
    expect(failure.refetch).toBe(true);
  });

  test("a 400 without usable items, a bare 403 / 404 and a non-API failure fall back to the generic messages", () => {
    expect(describeSaveFailure(new ApiError(400, {}), t, columns, locate)).toMatchObject({
      message: 'teamKpi.error.updateFailedStatus{"status":400}',
      refetch: false,
    });
    expect(describeSaveFailure(new ApiError(403, {}), t, columns, locate)).toMatchObject({ message: "teamKpi.error.savePermission", refetch: true });
    expect(describeSaveFailure(new ApiError(404, {}), t, columns, locate)).toMatchObject({ message: "teamKpi.error.gone", refetch: true });
    expect(describeSaveFailure(new TypeError("Failed to fetch"), t, columns, locate)).toMatchObject({
      message: "teamKpi.error.updateFailed",
      refetch: false,
    });
  });

  test("a KPI-level pointer is named by its id when the column is unknown", () => {
    const failure = describeSaveFailure(
      new ApiError(403, { errors: [{ code: "FORBIDDEN", detail: "", pointer: "#/kpis/0" }] }),
      t,
      [],
      locate,
    );
    expect(failure.message).toContain('"names":"#1"');
  });
});
