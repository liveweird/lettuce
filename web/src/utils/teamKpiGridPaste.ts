import { MAX_BATCH_CHANGES } from "../api/teamkpis";
import { gridDates, parseCellNumber, type GridColumn, type GridDraft } from "./teamKpiGrid";
import { foldDiacritics } from "./text";

// Pasting a block copied from a spreadsheet into the data-entry grid — pure and all-or-nothing: an error changes nothing.
// A DATED block (the first column holds dates) maps its value cells onto the grid's columns — by the header's labels when the
// block has a header row that names the grid's columns, else by position from the first column; a PLAIN block (no dates) lands at
// the focused cell, positionally: an empty row or cell of it SKIPS its place (it never shifts what follows) and never deletes.
// The first row is a header ONLY when the block is dated (the rows below start with dates) or, in a plain block, when every
// non-empty cell of it is a column label of the grid; anything else is data — a placeholder such as `-` or `n/a` lands as typed
// text and is flagged by the per-cell validation like typed text. The grid never guesses a day/month order and never guesses a
// header.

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
  | { kind: "applied"; draft: GridDraft; skippedReadOnly: boolean; mappedByPosition: boolean }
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

/**
 * Rows on newlines (CRLF too, one trailing newline ignored), cells on tabs, cells trimmed. Trailing empty cells of a row and
 * trailing empty rows are dropped (a spreadsheet's trailing tab/newline is not content); an empty row in the middle or at the
 * start stays, as `[]`, because a plain block is placed by position.
 */
function splitClipboard(text: string): string[][] {
  const normalized = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const rows = normalized.split("\n").map((line) => {
    const cells = line.split("\t").map((cell) => cell.trim());
    while (cells.length > 0 && cells[cells.length - 1] === "") cells.pop();
    return cells;
  });
  while (rows.length > 0 && rows[rows.length - 1].length === 0) rows.pop();
  return rows;
}

/** A date written in a shape this grid recognises as a date (readable or not): `2026-07-05`, `5.7.2026`, `1.2.26`, `2026-07-05 00:00`, `5-Jul-2026`, `Jul 5, 2026`. */
const DATE_SHAPES = [
  /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}(?!\d)/,
  /^\d{1,2}[\s.\-/]*\p{L}{3,}\.?[\s.\-/,]*\d{2,4}(?!\d)/u,
  /^\p{L}{3,}\.?\s*\d{1,2}(?:st|nd|rd|th)?,?\s+\d{2,4}(?!\d)/u,
];

function looksLikeDate(text: string): boolean {
  return DATE_SHAPES.some((shape) => shape.test(text));
}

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

/** A block read against the grid: dated (`header` = the labels row above the dates, if any) or plain. */
type Block =
  | { kind: "dated"; header: string[] | null; rows: string[][] }
  | { kind: "plain"; rows: string[][] };

const fold = (text: string): string => foldDiacritics(text.replace(/\s+/g, " ").trim());

/** The one grid column a header cell names (its "Team · Title" label, else its title alone), or `null` when none or several fit. */
function columnNamedBy(cell: string, columns: readonly GridColumn[]): number | null {
  const key = fold(cell);
  if (key === "") return null;
  const indices = (read: (column: GridColumn) => string) => columns.flatMap((column, index) => (fold(read(column)) === key ? [index] : []));
  const byLabel = indices((column) => column.label);
  const found = byLabel.length > 0 ? byLabel : indices((column) => column.kpi.title);
  return found.length === 1 ? found[0] : null;
}

/** The grid column of every header cell, or `null` unless EACH cell names one column and no column is named twice. */
function mapHeader(cells: readonly string[], columns: readonly GridColumn[]): number[] | null {
  if (cells.length === 0) return null;
  const mapped = cells.map((cell) => columnNamedBy(cell, columns));
  if (mapped.some((index) => index === null) || new Set(mapped).size !== mapped.length) return null;
  return mapped as number[];
}

/** Dated when the first column holds dates (a blank or plain-text first row above them is the header); else plain. */
function readBlock(rows: string[][], input: PasteInput): Block {
  const filled = rows.filter((row) => row.length > 0);
  const [first, ...rest] = filled;
  if (looksLikeDate(first[0])) return { kind: "dated", header: null, rows: filled };
  if (rest.length > 0 && looksLikeDate(rest[0][0])) {
    const headerLike = first[0] === "" || parseCellNumber(first[0], input.locale) === undefined;
    return headerLike ? { kind: "dated", header: first, rows: rest } : { kind: "dated", header: null, rows: filled };
  }
  const namesColumns = rest.length > 0 && first.every((cell) => cell === "" || columnNamedBy(cell, input.columns) !== null);
  return { kind: "plain", rows: namesColumns ? rows.slice(rows.indexOf(first) + 1) : rows };
}

/** The cells that would become changes: every non-empty value cell (a dated block's date column is not one). */
function valueCellCount(block: Block): number {
  const skip = block.kind === "dated" ? 1 : 0;
  return block.rows.reduce((total, row) => total + row.slice(skip).filter((cell) => cell !== "").length, 0);
}

function applyDated({ header, rows }: Extract<Block, { kind: "dated" }>, input: PasteInput): PasteResult {
  const dates = readDates(rows.map((row) => row[0]), input.today);
  if (!Array.isArray(dates)) return dates;
  const byLabel = header ? mapHeader(header.slice(1), input.columns) : null;
  const capacity = byLabel ? byLabel.length : input.columns.length;
  if (Math.max(...rows.map((row) => row.length - 1)) > capacity) return fail("teamKpi.grid.paste.tooManyColumns");
  const known = new Set(gridDates(input.columns, input.draft));
  const writes = rows.flatMap((row, index) =>
    row.slice(1).map((text, offset) => ({ date: dates[index], col: byLabel ? byLabel[offset] : offset, text })),
  );
  const applied = applyWrites(input.draft, input.columns, writes, dates.filter((date) => !known.has(date)));
  return { kind: "applied", ...applied, mappedByPosition: header !== null && byLabel === null };
}

function applyPlain(rows: string[][], input: PasteInput): PasteResult {
  const { anchor, shownDates, columns } = input;
  const start = anchor ? shownDates.indexOf(anchor.date) : -1;
  if (!anchor || start < 0) return { kind: "native" };
  if (start + rows.length > shownDates.length) return fail("teamKpi.grid.paste.tooManyRows");
  if (anchor.col + Math.max(...rows.map((row) => row.length)) > columns.length) return fail("teamKpi.grid.paste.tooManyColumns");
  const writes = rows.flatMap((row, index) => row.map((text, offset) => ({ date: shownDates[start + index], col: anchor.col + offset, text })));
  return { kind: "applied", ...applyWrites(input.draft, columns, writes, []), mappedByPosition: false };
}

/**
 * Reads the clipboard text against the grid. `native` = a single cell (or nothing usable): let the browser paste into the input as
 * usual. `applied` = the new draft (whether values aimed at read-only columns were skipped, whether a dated block's header was
 * ignored because it names no grid column). `error` = refused, nothing changes.
 */
export function pasteIntoGrid(input: PasteInput): PasteResult {
  const rows = splitClipboard(input.text);
  if (rows.length === 0 || (rows.length === 1 && rows[0].length === 1)) return { kind: "native" };
  const block = readBlock(rows, input);
  if (valueCellCount(block) > MAX_BATCH_CHANGES) return fail("teamKpi.grid.error.tooManyChanges", { max: MAX_BATCH_CHANGES });
  return block.kind === "dated" ? applyDated(block, input) : applyPlain(block.rows, input);
}
