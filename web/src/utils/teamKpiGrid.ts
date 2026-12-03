import type { TeamKpiResponse, TeamKpiValueBatchBody } from "../api/teamkpis";
import type { LoadedKpi } from "./teamKpiCompare";

// The pure core of the Team KPI data-entry grid (v4.25.0): number parsing, the per-cell state derived
// from (saved value, typed text), the change list and the batch request with its pointer map.

/** Rows shown before "Show older dates" (and per click of it). */
export const GRID_ROW_WINDOW = 30;

type ReadOnlyReason = "notActive" | "noRight";

export interface GridColumn {
  kpi: TeamKpiResponse;
  /** "Team · Title" — the column header, the cell names and the notices. */
  label: string;
  /** Why the column cannot be edited; `null` = editable. */
  readOnly: ReadOnlyReason | null;
  /** The saved points by ISO date. */
  original: ReadonlyMap<string, number>;
}

/**
 * What the user typed, and nothing else — the saved points come from the queries, so a refetch never loses typing.
 * `cells[date][kpiId]` is the typed text; `addedDates` are rows the user opened that hold no saved point.
 */
export interface GridDraft {
  cells: Readonly<Record<string, Readonly<Record<number, string>>>>;
  addedDates: readonly string[];
}

export const EMPTY_DRAFT: GridDraft = { cells: {}, addedDates: [] };

/** One column per loaded KPI, in order. Read-only without the right to record, or while the KPI is not ACTIVE (the single editor's rule). */
export function buildGridColumns(loaded: LoadedKpi[]): GridColumn[] {
  return loaded.map(({ kpi, values }) => ({
    kpi,
    label: `${kpi.teamName} · ${kpi.title}`,
    readOnly: !kpi.canRecordValues ? "noRight" : kpi.status !== "ACTIVE" ? "notActive" : null,
    original: new Map(values.map((point) => [point.date, point.value])),
  }));
}

const separatorCache = new Map<string, { group: string; decimal: string }>();

function localeSeparators(locale: string): { group: string; decimal: string } {
  let found = separatorCache.get(locale);
  if (!found) {
    const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
    found = {
      group: parts.find((part) => part.type === "group")?.value ?? ",",
      decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
    };
    separatorCache.set(locale, found);
  }
  return found;
}

function countOf(text: string, char: string): number {
  return text.split(char).length - 1;
}

/** The digits of `integer` once `grouping` separators (which must sit in threes, the first group not starting with 0) are removed; `null` when the shape is not a number. */
function integerDigits(integer: string, grouping: string | null): string | null {
  if (grouping === null) return /^\d*$/.test(integer) ? integer : null;
  const escaped = grouping.replace(".", "\\.");
  if (!new RegExp(`^[1-9]\\d{0,2}(?:${escaped}\\d{3})+$`).test(integer)) return null;
  return integer.split(grouping).join("");
}

function assemble(integer: string, grouping: string | null, fraction: string | undefined): number | undefined {
  const digits = integerDigits(integer, grouping);
  if (digits === null || (digits === "" && fraction === undefined)) return undefined;
  if (fraction !== undefined && !/^\d+$/.test(fraction)) return undefined;
  const value = Number(`${digits || "0"}${fraction === undefined ? "" : `.${fraction}`}`);
  return Number.isFinite(value) ? value : undefined;
}

function parseMagnitude(body: string, locale: string): number | undefined {
  const commas = countOf(body, ",");
  const dots = countOf(body, ".");
  if (commas > 0 && dots > 0) {
    // Both present: the LAST one is the decimal separator, the other one groups.
    const decimal = body.lastIndexOf(",") > body.lastIndexOf(".") ? "," : ".";
    const pieces = body.split(decimal);
    if (pieces.length !== 2) return undefined;
    return assemble(pieces[0], decimal === "," ? "." : ",", pieces[1]);
  }
  if (commas === 0 && dots === 0) return assemble(body, null, undefined);
  const separator = commas > 0 ? "," : ".";
  if (commas + dots > 1) return assemble(body, separator, undefined);
  const [integer, fraction] = body.split(separator);
  // A lone separator is the decimal one — unless it is the locale's grouping character followed by exactly three digits
  // (and the integer part does not start with 0: `0,500` is a half, never 500).
  if (separator === localeSeparators(locale).group && /^\d{3}$/.test(fraction) && !integer.startsWith("0")) {
    return assemble(body, separator, undefined);
  }
  return assemble(integer, null, fraction);
}

/**
 * A typed or pasted cell as a number: `null` = blank, `undefined` = not a number. Spaces (also NBSP / thin) are dropped, one
 * trailing `%` is allowed, U+2212 is a minus, and a comma or a dot may be the decimal separator (see `parseMagnitude`).
 * No exponent notation; the result is always finite.
 */
export function parseCellNumber(text: string, locale: string): number | null | undefined {
  let s = text.replace(/\s/g, "").replace(/−/g, "-");
  const percent = s.endsWith("%");
  if (percent) s = s.slice(0, -1);
  if (s === "") return percent ? undefined : null;
  if (!/^-?[\d.,]+$/.test(s)) return undefined;
  const negative = s.startsWith("-");
  const magnitude = parseMagnitude(negative ? s.slice(1) : s, locale);
  if (magnitude === undefined) return undefined;
  return negative && magnitude !== 0 ? -magnitude : magnitude;
}

/** A saved value as the cell shows it: the locale's decimal character, no grouping, no `%`. */
export function formatCellNumber(value: number, locale: string): string {
  let text = String(value);
  if (/e/i.test(text)) text = value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
  const { decimal } = localeSeparators(locale);
  return decimal === "." ? text : text.replace(".", decimal);
}

type CellErrorKey = "teamKpi.grid.error.notANumber" | "teamKpi.validation.percentageRange";

export type CellState =
  | { kind: "unchanged" }
  | { kind: "added"; value: number }
  | { kind: "corrected"; value: number; old: number }
  | { kind: "removed"; old: number }
  | { kind: "invalid"; errorKey: CellErrorKey };

const UNCHANGED: CellState = { kind: "unchanged" };

/** The state of one cell, DERIVED from the saved point and the typed text (no text = unchanged). Numbers compare as numbers, never as text. */
export function cellState(column: GridColumn, date: string, text: string | undefined, locale: string): CellState {
  if (column.readOnly || text === undefined) return UNCHANGED;
  const old = column.original.get(date);
  const parsed = parseCellNumber(text, locale);
  if (parsed === null) return old === undefined ? UNCHANGED : { kind: "removed", old };
  if (parsed === undefined) return { kind: "invalid", errorKey: "teamKpi.grid.error.notANumber" };
  if (column.kpi.type === "PERCENTAGE" && (parsed < 0 || parsed > 100)) {
    return { kind: "invalid", errorKey: "teamKpi.validation.percentageRange" };
  }
  if (old === undefined) return { kind: "added", value: parsed };
  return old === parsed ? UNCHANGED : { kind: "corrected", value: parsed, old };
}

/** What a cell's typed text becomes when it loses focus: `null` = drop it (nothing to say), else the text to keep. */
export function normalizeCellText(column: GridColumn, date: string, text: string, locale: string): string | null {
  const state = cellState(column, date, text, locale);
  switch (state.kind) {
    case "unchanged":
      return null;
    case "removed":
      return "";
    case "invalid":
      return text;
    default:
      return formatCellNumber(state.value, locale);
  }
}

/** Every date the grid knows (saved points, opened rows, typed rows), newest first. */
export function gridDates(columns: readonly GridColumn[], draft: GridDraft): string[] {
  const dates = new Set<string>([...draft.addedDates, ...Object.keys(draft.cells)]);
  for (const column of columns) for (const date of column.original.keys()) dates.add(date);
  return [...dates].sort().reverse();
}

export interface GridChange {
  kpiId: number;
  date: string;
  kind: "added" | "corrected" | "removed";
  /** The new value (`added` / `corrected`). */
  value?: number;
}

export interface GridCellRef {
  kpiId: number;
  date: string;
}

/** The changes the draft amounts to (read-only columns never contribute) and the cells that cannot be saved as typed. */
export function collectChanges(
  columns: readonly GridColumn[],
  draft: GridDraft,
  locale: string,
): { changes: GridChange[]; invalid: GridCellRef[] } {
  const changes: GridChange[] = [];
  const invalid: GridCellRef[] = [];
  const dates = Object.keys(draft.cells).sort();
  for (const column of columns) {
    const kpiId = column.kpi.id;
    for (const date of dates) {
      const state = cellState(column, date, draft.cells[date][kpiId], locale);
      if (state.kind === "invalid") invalid.push({ kpiId, date });
      else if (state.kind === "removed") changes.push({ kpiId, date, kind: "removed" });
      else if (state.kind === "added" || state.kind === "corrected") changes.push({ kpiId, date, kind: state.kind, value: state.value });
    }
  }
  return { changes, invalid };
}

export interface BatchRequest {
  body: TeamKpiValueBatchBody;
  /** The cell a server pointer (`#/kpis/1/set/0`, `#/kpis/1/remove/2`, `#/kpis/1`) names; `date` is absent for a whole KPI. `null` for anything else. */
  locate: (pointer: string) => { kpiId: number; date?: string } | null;
}

const POINTER = /^#\/kpis\/(\d+)(?:\/(set|remove)\/(\d+))?$/;

/** The one batch request for the changes: one entry per KPI that has any, in column order; added + corrected go to `set`, removed to `remove`. */
export function buildBatchRequest(columns: readonly GridColumn[], changes: readonly GridChange[]): BatchRequest {
  const entries: { kpiId: number; set?: { date: string; value: number }[]; remove?: string[] }[] = [];
  const setDates: string[][] = [];
  const removeDates: string[][] = [];
  for (const column of columns) {
    const mine = changes.filter((change) => change.kpiId === column.kpi.id);
    if (mine.length === 0) continue;
    const set = mine.filter((change) => change.kind !== "removed").map((change) => ({ date: change.date, value: change.value as number }));
    const remove = mine.filter((change) => change.kind === "removed").map((change) => change.date);
    entries.push({ kpiId: column.kpi.id, ...(set.length > 0 ? { set } : {}), ...(remove.length > 0 ? { remove } : {}) });
    setDates.push(set.map((item) => item.date));
    removeDates.push(remove);
  }
  const locate = (pointer: string) => {
    const match = POINTER.exec(pointer);
    if (!match) return null;
    const entry = entries[Number(match[1])];
    if (!entry) return null;
    if (match[2] === undefined) return { kpiId: entry.kpiId };
    const date = (match[2] === "set" ? setDates : removeDates)[Number(match[1])][Number(match[3])];
    return date === undefined ? null : { kpiId: entry.kpiId, date };
  };
  return { body: { kpis: entries }, locate };
}
