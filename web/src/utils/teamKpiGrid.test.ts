import { describe, expect, test } from "vitest";
import type { TeamKpiResponse } from "../api/teamkpis";
import { gridKpi } from "../test/teamKpiGridFixtures";
import {
  buildBatchRequest,
  buildGridColumns,
  cellState,
  collectChanges,
  EMPTY_DRAFT,
  formatCellNumber,
  gridDates,
  normalizeCellText,
  parseCellNumber,
  type GridColumn,
  type GridDraft,
} from "./teamKpiGrid";

function column(id: number, points: [string, number][], overrides: Partial<TeamKpiResponse> = {}): GridColumn {
  return buildGridColumns([{ kpi: gridKpi(id, overrides), values: points.map(([date, value], i) => ({ id: i + 1, date, value })) }])[0];
}

describe("parseCellNumber", () => {
  const table: [string, string, number | null | undefined][] = [
    ["en", "41.5", 41.5],
    ["en", "41,5", 41.5],
    ["pl", "41,5", 41.5],
    ["pl", "41.5", 41.5],
    ["en", "1 234,5", 1234.5],
    ["pl", "1 234,5", 1234.5],
    ["en", "1 234,5", 1234.5],
    ["en", "1,234.5", 1234.5],
    ["en", "1.234,5", 1234.5],
    ["en", "1,234", 1234],
    ["pl", "1,234", 1.234],
    ["en", "1.234", 1.234],
    ["en", "1,234,567", 1234567],
    ["en", "0,500", 0.5],
    ["en", "0.500", 0.5],
    ["pl", "0,500", 0.5],
    ["en", "0,500,000", undefined],
    ["en", "10,500", 10500],
    ["en", "12%", 12],
    ["en", "12 %", 12],
    ["en", "-3", -3],
    ["en", "−3,5", -3.5],
    ["en", "-0", 0],
    ["en", ".5", 0.5],
    ["en", "", null],
    ["en", "   ", null],
    ["en", "abc", undefined],
    ["en", "%", undefined],
    ["en", "1,2,3", undefined],
    ["en", "1.2.3", undefined],
    ["en", "1e3", undefined],
    ["en", "5.", undefined],
    ["en", "1.2,3.4", undefined],
    ["en", "--1", undefined],
  ];
  test.each(table)("%s: %j", (locale, text, expected) => {
    expect(parseCellNumber(text, locale)).toBe(expected);
  });
});

describe("formatCellNumber", () => {
  test.each([
    ["en", 41.5, "41.5"],
    ["pl", 41.5, "41,5"],
    ["pl", -3.25, "-3,25"],
    ["en", 1234567.5, "1234567.5"],
    ["pl", 1.234, "1,234"],
    ["en", 0.0000001, "0.0000001"],
  ] as const)("%s %s -> %s", (locale, value, text) => {
    expect(formatCellNumber(value, locale)).toBe(text);
  });

  test("round-trips through parseCellNumber", () => {
    for (const locale of ["en", "pl"]) {
      for (const value of [0, 1, 1.234, 41.5, 1234, 1234.5, 1234567.5, -7.25, 99.99]) {
        expect(parseCellNumber(formatCellNumber(value, locale), locale)).toBe(value);
      }
    }
  });
});

describe("buildGridColumns", () => {
  test("labels, indexes the saved points and sets the read-only reason", () => {
    const [active, archived, foreign] = buildGridColumns([
      { kpi: gridKpi(1), values: [{ id: 1, date: "2026-07-01", value: 5 }] },
      { kpi: gridKpi(2, { status: "ARCHIVED" }), values: [] },
      { kpi: gridKpi(3, { canRecordValues: false, status: "ARCHIVED" }), values: [] },
    ]);
    expect(active.label).toBe("Team AAA · KPI 1");
    expect(active.original.get("2026-07-01")).toBe(5);
    expect(active.readOnly).toBeNull();
    expect(archived.readOnly).toBe("notActive");
    expect(foreign.readOnly).toBe("noRight");
  });
});

describe("cellState", () => {
  const number = column(1, [["2026-07-01", 40]]);
  const percent = column(2, [["2026-07-01", 40]], { type: "PERCENTAGE" });
  const date = "2026-07-01";

  test("no typed text is unchanged", () => {
    expect(cellState(number, date, undefined, "en")).toEqual({ kind: "unchanged" });
  });
  test("blank over a saved value removes it, blank over nothing is unchanged", () => {
    expect(cellState(number, date, "", "en")).toEqual({ kind: "removed", old: 40 });
    expect(cellState(number, "2026-07-02", "  ", "en")).toEqual({ kind: "unchanged" });
  });
  test("a new date is added, a different value corrected, an equal NUMBER (not text) unchanged", () => {
    expect(cellState(number, "2026-07-02", "5", "en")).toEqual({ kind: "added", value: 5 });
    expect(cellState(number, date, "41.5", "en")).toEqual({ kind: "corrected", value: 41.5, old: 40 });
    expect(cellState(number, date, "40.0", "en")).toEqual({ kind: "unchanged" });
    expect(cellState(number, date, "40%", "en")).toEqual({ kind: "unchanged" });
  });
  test("a non-number is invalid", () => {
    expect(cellState(number, date, "abc", "en")).toEqual({ kind: "invalid", errorKey: "teamKpi.grid.error.notANumber" });
  });
  test("a PERCENTAGE outside 0-100 is invalid, a NUMBER is not", () => {
    expect(cellState(percent, date, "101", "en")).toEqual({ kind: "invalid", errorKey: "teamKpi.validation.percentageRange" });
    expect(cellState(percent, date, "-1", "en")).toEqual({ kind: "invalid", errorKey: "teamKpi.validation.percentageRange" });
    expect(cellState(percent, date, "100", "en")).toEqual({ kind: "corrected", value: 100, old: 40 });
    expect(cellState(number, date, "101", "en")).toEqual({ kind: "corrected", value: 101, old: 40 });
  });
  test("a read-only column is always unchanged", () => {
    const locked = column(3, [["2026-07-01", 40]], { status: "ARCHIVED" });
    expect(cellState(locked, date, "5", "en")).toEqual({ kind: "unchanged" });
  });
});

describe("normalizeCellText", () => {
  const number = column(1, [["2026-07-01", 40]]);
  test.each([
    ["40", null],
    ["40.0", null],
    ["", ""],
    ["abc", "abc"],
    ["41,5", "41.5"],
    ["7 %", "7"],
  ])("%j -> %j", (text, expected) => {
    expect(normalizeCellText(number, "2026-07-01", text, "en")).toBe(expected);
  });
  test("blank over nothing drops out", () => {
    expect(normalizeCellText(number, "2026-07-02", "", "en")).toBeNull();
  });
});

describe("gridDates", () => {
  test("unions saved, opened and typed dates, newest first", () => {
    const a = column(1, [["2026-07-01", 1], ["2026-07-10", 2]]);
    const b = column(2, [["2026-07-05", 3]]);
    const draft: GridDraft = { cells: { "2026-07-20": { 1: "4" } }, addedDates: ["2026-07-03", "2026-07-10"] };
    expect(gridDates([a, b], draft)).toEqual(["2026-07-20", "2026-07-10", "2026-07-05", "2026-07-03", "2026-07-01"]);
    expect(gridDates([], EMPTY_DRAFT)).toEqual([]);
  });
});

describe("collectChanges and buildBatchRequest", () => {
  const first = column(1, [["2026-07-01", 40], ["2026-07-02", 10]]);
  const second = column(2, [["2026-07-01", 7]], { type: "PERCENTAGE" });
  const locked = column(3, [], { status: "ARCHIVED" });
  const draft: GridDraft = {
    cells: {
      "2026-07-01": { 1: "41.5", 2: "", 3: "9" },
      "2026-07-02": { 1: "" },
      "2026-07-03": { 1: "8", 2: "250" },
      "2026-07-04": { 2: "x" },
    },
    addedDates: [],
  };

  test("lists added, corrected and removed cells; read-only columns never contribute; bad cells are reported", () => {
    const { changes, invalid } = collectChanges([first, second, locked], draft, "en");
    expect(changes).toEqual([
      { kpiId: 1, date: "2026-07-01", kind: "corrected", value: 41.5 },
      { kpiId: 1, date: "2026-07-02", kind: "removed" },
      { kpiId: 1, date: "2026-07-03", kind: "added", value: 8 },
      { kpiId: 2, date: "2026-07-01", kind: "removed" },
    ]);
    expect(invalid).toEqual([
      { kpiId: 2, date: "2026-07-03" },
      { kpiId: 2, date: "2026-07-04" },
    ]);
  });

  test("builds one entry per KPI with changes, set/remove split, and locates all three pointer forms", () => {
    const { changes } = collectChanges([first, second, locked], draft, "en");
    const { body, locate } = buildBatchRequest([first, second, locked], changes);
    expect(body).toEqual({
      kpis: [
        {
          kpiId: 1,
          set: [
            { date: "2026-07-01", value: 41.5 },
            { date: "2026-07-03", value: 8 },
          ],
          remove: ["2026-07-02"],
        },
        { kpiId: 2, remove: ["2026-07-01"] },
      ],
    });
    expect(locate("#/kpis/0/set/1")).toEqual({ kpiId: 1, date: "2026-07-03" });
    expect(locate("#/kpis/0/remove/0")).toEqual({ kpiId: 1, date: "2026-07-02" });
    expect(locate("#/kpis/1/remove/0")).toEqual({ kpiId: 2, date: "2026-07-01" });
    expect(locate("#/kpis/1")).toEqual({ kpiId: 2 });
  });

  test("locate refuses garbage and out-of-range pointers", () => {
    const { locate } = buildBatchRequest([first], [{ kpiId: 1, date: "2026-07-01", kind: "added", value: 1 }]);
    for (const pointer of ["", "#/kpis", "#/kpis/x", "#/kpis/5", "#/kpis/0/set/9", "#/kpis/0/other/0", "/kpis/0", "#/kpis/0/remove/0"]) {
      expect(locate(pointer)).toBeNull();
    }
  });
});
