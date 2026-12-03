import { MAX_BATCH_CHANGES } from "../api/teamkpis";
import { gridDates, parseCellNumber, type GridColumn, type GridDraft } from "./teamKpiGrid";

// Pasting a block copied from a spreadsheet into the data-entry grid — pure and all-or-nothing: an error changes nothing.
// A DATED block (first cell of every row is a date) maps its value cells onto the grid's columns from the first one; a PLAIN
// block (no dates) lands at the focused cell. Empty pasted cells never delete; pasted texts become typed text and go through the
// same per-cell validation as typing. The grid never guesses a day/month order.

type PasteErrorKey =
  | "teamKpi.grid.error.tooManyChanges"
  | "teamKpi.grid.paste.tooManyColumns"
  | "teamKpi.grid.paste.tooManyRows"
  | "teamKpi.grid.paste.badDate"
  | "teamKpi.grid.paste.ambiguousDates"
  | "teamKpi.grid.paste.futureDate"
  | "teamKpi.grid.paste.duplicateDate";

interface PasteError {
  kind: "error";
  errorKey: PasteErrorKey;
  params?: Record<string, string | number>;
}

export type PasteResult =
  | { kind: "native" }
  | { kind: "applied"; draft: GridDraft; skippedReadOnly: boolean }
  | PasteError;

/** The focused cell a plain block starts at (`col` = the column's index in the grid). */
export interface PasteAnchor {
  date: string;
  col: number;
}

interface PasteInput {
  text: string;
  locale: string;
  columns: readonly GridColumn[];
  draft: GridDraft;
  /** The rows on screen, newest first — a plain block runs down this list from the focused row. */
  shownDates: readonly string[];
  anchor: PasteAnchor | null;
  /** Today's ISO date — a pasted date after it is refused. */
  today: string;
}

const fail = (errorKey: PasteErrorKey, params?: Record<string, string | number>): PasteError => ({ kind: "error", errorKey, params });

/** Rows on newlines (CRLF too, one trailing newline ignored), cells on tabs, cells trimmed, fully empty rows dropped. */
function splitClipboard(text: string): string[][] {
  const normalized = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  return normalized
    .split("\n")
    .map((line) => line.split("\t").map((cell) => cell.trim()))
    .filter((cells) => cells.some((cell) => cell !== ""));
}

const DATE_LIKE = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/;
const YEAR_FIRST = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
const DOTTED_DAY_FIRST = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;
const SLASHED = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

function toIso(year: number, month: number, day: number): string | null {
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;
}

type ParsedDate = { iso: string } | { slash: [number, number, number] } | null;

function classifyDate(text: string): ParsedDate {
  const yearFirst = YEAR_FIRST.exec(text);
  if (yearFirst) return { iso: toIso(Number(yearFirst[1]), Number(yearFirst[2]), Number(yearFirst[3])) ?? "" };
  const dotted = DOTTED_DAY_FIRST.exec(text);
  if (dotted) return { iso: toIso(Number(dotted[3]), Number(dotted[2]), Number(dotted[1])) ?? "" };
  const slashed = SLASHED.exec(text);
  return slashed ? { slash: [Number(slashed[1]), Number(slashed[2]), Number(slashed[3])] } : null;
}

/** ONE reading for every `A/B/YYYY` date of the block: some A > 12 = day/month, some B > 12 = month/day, anything else is ambiguous. */
function slashReading(parsed: ParsedDate[]): "dayMonth" | "monthDay" | null {
  const slashes = parsed.flatMap((item) => (item && "slash" in item ? [item.slash] : []));
  if (slashes.length === 0) return "dayMonth";
  const dayFirst = slashes.some(([a]) => a > 12);
  const monthFirst = slashes.some(([, b]) => b > 12);
  if (dayFirst === monthFirst) return null;
  return dayFirst ? "dayMonth" : "monthDay";
}

/** The ISO dates of a dated block's first column, or the error that refuses it. */
function readDates(texts: readonly string[], today: string): string[] | PasteError {
  const parsed = texts.map(classifyDate);
  const badIndex = parsed.findIndex((item) => item === null || ("iso" in item && item.iso === ""));
  if (badIndex >= 0) return fail("teamKpi.grid.paste.badDate", { text: texts[badIndex] });
  const reading = slashReading(parsed);
  if (reading === null) return fail("teamKpi.grid.paste.ambiguousDates");
  const dates: string[] = [];
  for (const [index, item] of parsed.entries()) {
    const iso = item && "iso" in item ? item.iso : toSlashIso(item as { slash: [number, number, number] }, reading);
    if (iso === null) return fail("teamKpi.grid.paste.badDate", { text: texts[index] });
    if (iso > today) return fail("teamKpi.grid.paste.futureDate", { date: iso });
    if (dates.includes(iso)) return fail("teamKpi.grid.paste.duplicateDate", { date: iso });
    dates.push(iso);
  }
  return dates;
}

function toSlashIso({ slash: [a, b, year] }: { slash: [number, number, number] }, reading: "dayMonth" | "monthDay"): string | null {
  return reading === "dayMonth" ? toIso(year, b, a) : toIso(year, a, b);
}

interface Write {
  date: string;
  col: number;
  text: string;
}

/** Puts the pasted texts into the draft: an empty text leaves its cell alone, a read-only column is skipped (and reported). */
function applyWrites(
  draft: GridDraft,
  columns: readonly GridColumn[],
  writes: readonly Write[],
  newDates: readonly string[],
): { draft: GridDraft; skippedReadOnly: boolean } {
  const cells: Record<string, Record<number, string>> = { ...draft.cells };
  let skippedReadOnly = false;
  for (const { date, col, text } of writes) {
    if (text === "") continue;
    const column = columns[col];
    if (column.readOnly) {
      skippedReadOnly = true;
      continue;
    }
    cells[date] = { ...cells[date], [column.kpi.id]: text };
  }
  const addedDates = [...draft.addedDates, ...newDates.filter((date) => !draft.addedDates.includes(date))];
  return { draft: { cells, addedDates }, skippedReadOnly };
}

function applyDated(rows: string[][], input: PasteInput): PasteResult {
  const dates = readDates(rows.map((row) => row[0]), input.today);
  if (!Array.isArray(dates)) return dates;
  if (Math.max(...rows.map((row) => row.length - 1)) > input.columns.length) return fail("teamKpi.grid.paste.tooManyColumns");
  const known = new Set(gridDates(input.columns, input.draft));
  const writes = rows.flatMap((row, index) => row.slice(1).map((text, col) => ({ date: dates[index], col, text })));
  const applied = applyWrites(input.draft, input.columns, writes, dates.filter((date) => !known.has(date)));
  return { kind: "applied", ...applied };
}

function applyPlain(rows: string[][], input: PasteInput): PasteResult {
  const { anchor, shownDates, columns } = input;
  const start = anchor ? shownDates.indexOf(anchor.date) : -1;
  if (!anchor || start < 0) return { kind: "native" };
  if (start + rows.length > shownDates.length) return fail("teamKpi.grid.paste.tooManyRows");
  if (anchor.col + Math.max(...rows.map((row) => row.length)) > columns.length) return fail("teamKpi.grid.paste.tooManyColumns");
  const writes = rows.flatMap((row, index) => row.map((text, offset) => ({ date: shownDates[start + index], col: anchor.col + offset, text })));
  return { kind: "applied", ...applyWrites(input.draft, columns, writes, []) };
}

/** A first row that is plain text (not blank, not a date, not a number) above more rows is a header. */
function withoutHeader(rows: string[][], locale: string): string[][] {
  const first = rows[0][0];
  const isHeader = rows.length > 1 && first !== "" && !DATE_LIKE.test(first) && parseCellNumber(first, locale) === undefined;
  return isHeader ? rows.slice(1) : rows;
}

/**
 * Reads the clipboard text against the grid. `native` = a single cell (or nothing usable): let the browser paste into the input as
 * usual. `applied` = the new draft (and whether values aimed at read-only columns were skipped). `error` = refused, nothing changes.
 */
export function pasteIntoGrid(input: PasteInput): PasteResult {
  const rows = splitClipboard(input.text);
  if (rows.length === 0 || (rows.length === 1 && rows[0].length === 1)) return { kind: "native" };
  if (rows.reduce((total, row) => total + row.length, 0) > MAX_BATCH_CHANGES) {
    return fail("teamKpi.grid.error.tooManyChanges", { max: MAX_BATCH_CHANGES });
  }
  const body = withoutHeader(rows, input.locale);
  return DATE_LIKE.test(body[0][0]) ? applyDated(body, input) : applyPlain(body, input);
}
