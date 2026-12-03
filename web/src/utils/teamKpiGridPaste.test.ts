import { describe, expect, test } from "vitest";
import { buildGridColumns, EMPTY_DRAFT, type GridColumn, type GridDraft } from "./teamKpiGrid";
import { pasteIntoGrid, type PasteAnchor, type PasteResult } from "./teamKpiGridPaste";
import { gridKpi } from "../test/teamKpiGridFixtures";

const TODAY = "2026-07-15";

const columns: GridColumn[] = buildGridColumns([
  { kpi: gridKpi(1), values: [{ id: 1, date: "2026-07-10", value: 5 }] },
  { kpi: gridKpi(2), values: [] },
  { kpi: gridKpi(3, { status: "ARCHIVED" }), values: [] },
]);

function paste(text: string, extra: { anchor?: PasteAnchor | null; draft?: GridDraft; shownDates?: string[]; cols?: GridColumn[] } = {}): PasteResult {
  return pasteIntoGrid({
    text,
    locale: "en",
    columns: extra.cols ?? columns,
    draft: extra.draft ?? EMPTY_DRAFT,
    shownDates: extra.shownDates ?? ["2026-07-12", "2026-07-11", "2026-07-10"],
    anchor: extra.anchor === undefined ? { date: "2026-07-12", col: 0 } : extra.anchor,
    today: TODAY,
  });
}

function applied(result: PasteResult) {
  if (result.kind !== "applied") throw new Error(`expected applied, got ${JSON.stringify(result)}`);
  return result;
}

describe("pasteIntoGrid - what the browser keeps", () => {
  test("a single cell (also with a trailing newline) and an empty clipboard are native", () => {
    expect(paste("41").kind).toBe("native");
    expect(paste("41\r\n").kind).toBe("native");
    expect(paste("").kind).toBe("native");
    expect(paste("\n\t\n").kind).toBe("native");
  });
});

describe("pasteIntoGrid - dated blocks", () => {
  test("ISO dates map onto the columns from the first one; CRLF and a trailing newline are fine; new dates become rows", () => {
    const result = applied(paste("2026-07-12\t7\t8\r\n2026-07-10\t6\t\r\n"));
    expect(result.draft.cells).toEqual({ "2026-07-12": { 1: "7", 2: "8" }, "2026-07-10": { 1: "6" } });
    expect(result.draft.addedDates).toEqual(["2026-07-12"]);
    expect(result.skippedReadOnly).toBe(false);
  });

  test("dotted day-first and year-first slash/dot dates are read", () => {
    expect(applied(paste("12.7.2026\t1")).draft.cells).toEqual({ "2026-07-12": { 1: "1" } });
    expect(applied(paste("2026/07/12\t1")).draft.cells).toEqual({ "2026-07-12": { 1: "1" } });
    expect(applied(paste("2026.07.12\t1")).draft.cells).toEqual({ "2026-07-12": { 1: "1" } });
  });

  test("slash dates take ONE reading for the block: a day above 12 makes it day/month, a second number above 12 month/day", () => {
    expect(applied(paste("13/07/2026\t1\n12/07/2026\t2")).draft.cells).toEqual({ "2026-07-13": { 1: "1" }, "2026-07-12": { 1: "2" } });
    expect(applied(paste("07/13/2026\t1\n07/12/2026\t2")).draft.cells).toEqual({ "2026-07-13": { 1: "1" }, "2026-07-12": { 1: "2" } });
  });

  test("slash dates that could be read either way are refused, never guessed", () => {
    expect(paste("01/02/2026\t1")).toMatchObject({ kind: "error", errorKey: "teamKpi.grid.paste.ambiguousDates" });
    expect(paste("13/02/2026\t1\n02/13/2026\t2")).toMatchObject({ kind: "error", errorKey: "teamKpi.grid.paste.ambiguousDates" });
  });

  test("an unreadable or impossible date is refused naming its text", () => {
    expect(paste("2026-07-12\t1\nsoon\t2")).toMatchObject({ kind: "error", errorKey: "teamKpi.grid.paste.badDate", params: { text: "soon" } });
    expect(paste("2026-02-30\t1")).toMatchObject({ errorKey: "teamKpi.grid.paste.badDate", params: { text: "2026-02-30" } });
    expect(paste("1.2.26\t1")).toMatchObject({ errorKey: "teamKpi.grid.paste.badDate" });
    expect(paste("2026-07-12\t1\n\t2")).toMatchObject({ errorKey: "teamKpi.grid.paste.badDate", params: { text: "" } });
  });

  test("a future date and a repeated date are refused", () => {
    expect(paste("2026-07-16\t1")).toMatchObject({ errorKey: "teamKpi.grid.paste.futureDate", params: { date: "2026-07-16" } });
    expect(paste("2026-07-12\t1\n12.07.2026\t2")).toMatchObject({ errorKey: "teamKpi.grid.paste.duplicateDate", params: { date: "2026-07-12" } });
  });

  test("more value cells than columns is refused", () => {
    expect(paste("2026-07-12\t1\t2\t3\t4")).toMatchObject({ errorKey: "teamKpi.grid.paste.tooManyColumns" });
  });

  test("a header row (plain text above more rows) is skipped", () => {
    const result = applied(paste("Date\tKPI A\tKPI B\n2026-07-12\t7\t8"));
    expect(result.draft.cells).toEqual({ "2026-07-12": { 1: "7", 2: "8" } });
  });

  test("an empty pasted cell leaves the grid cell untouched, a date already a row is not added twice", () => {
    const draft: GridDraft = { cells: { "2026-07-10": { 1: "typed" } }, addedDates: [] };
    const result = applied(paste("2026-07-10\t\t9", { draft }));
    expect(result.draft.cells["2026-07-10"]).toEqual({ 1: "typed", 2: "9" });
    expect(result.draft.addedDates).toEqual([]);
  });

  test("values aimed at a read-only column are skipped and flagged", () => {
    const result = applied(paste("2026-07-12\t1\t2\t3"));
    expect(result.draft.cells).toEqual({ "2026-07-12": { 1: "1", 2: "2" } });
    expect(result.skippedReadOnly).toBe(true);
  });

  test("a pasted non-number lands as typed text (validated like typing)", () => {
    expect(applied(paste("2026-07-12\tabc")).draft.cells).toEqual({ "2026-07-12": { 1: "abc" } });
  });

  test("more than 1000 cells is refused", () => {
    const row = `2026-07-12${"\t1".repeat(999)}`;
    expect(paste(`${row}\n2026-07-11\t1\t1`)).toMatchObject({ errorKey: "teamKpi.grid.error.tooManyChanges", params: { max: 1000 } });
  });
});

describe("pasteIntoGrid - plain blocks", () => {
  test("land at the focused cell, down the shown rows and across the columns", () => {
    const result = applied(paste("1\t2\n3\t4", { anchor: { date: "2026-07-12", col: 0 } }));
    expect(result.draft.cells).toEqual({ "2026-07-12": { 1: "1", 2: "2" }, "2026-07-11": { 1: "3", 2: "4" } });
    expect(result.draft.addedDates).toEqual([]);
  });

  test("start from the focused column", () => {
    expect(applied(paste("1\n2", { anchor: { date: "2026-07-11", col: 1 } })).draft.cells).toEqual({
      "2026-07-11": { 2: "1" },
      "2026-07-10": { 2: "2" },
    });
  });

  test("a block past the last column or row is refused", () => {
    expect(paste("1\t2\t3\t4", { anchor: { date: "2026-07-12", col: 0 } })).toMatchObject({ errorKey: "teamKpi.grid.paste.tooManyColumns" });
    expect(paste("1\n2\n3\n4", { anchor: { date: "2026-07-12", col: 0 } })).toMatchObject({ errorKey: "teamKpi.grid.paste.tooManyRows" });
  });

  test("empty cells are skipped and read-only columns flagged", () => {
    const result = applied(paste("\t5\t6", { anchor: { date: "2026-07-12", col: 0 } }));
    expect(result.draft.cells).toEqual({ "2026-07-12": { 2: "5" } });
    expect(result.skippedReadOnly).toBe(true);
  });

  test("without a focused row there is nothing to anchor to", () => {
    expect(paste("1\t2", { anchor: null }).kind).toBe("native");
    expect(paste("1\t2", { anchor: { date: "2020-01-01", col: 0 } }).kind).toBe("native");
  });
});
