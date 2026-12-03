import type { ParseKeys, TFunction } from "i18next";
import { ApiError } from "../api/http";
import { saveErrorMessage } from "./saveError";
import type { BatchRequest, GridColumn } from "./teamKpiGrid";

// What a rejected batch save means for the grid: the invalid cells to mark (400 with itemized `errors`), the KPIs that cannot be
// written at all (403 / 404 / 409 with KPI-level `errors`), or one generic sentence. Pointers index the request as sent.

export interface SaveFailure {
  /** Cells to mark with the server's reason. */
  cells: { kpiId: number; date: string; message: string }[];
  /** The one inline message above the footer. */
  message: string;
  /** The data the grid shows may be stale (a KPI left ACTIVE, was deleted, a concurrent write) — refetch it. */
  refetch: boolean;
}

const ITEM_MESSAGE_KEYS: Record<string, ParseKeys> = {
  VALUE_REQUIRED: "teamKpi.validation.valueRequired",
  VALUE_NOT_FINITE: "teamKpi.grid.error.notANumber",
  PERCENTAGE_OUT_OF_RANGE: "teamKpi.validation.percentageRange",
  DATE_REQUIRED: "teamKpi.validation.dateRequired",
  DATE_INVALID: "teamKpi.grid.error.dateInvalid",
  DATE_IN_FUTURE: "teamKpi.validation.dateInFuture",
  DUPLICATE_DATE: "teamKpi.grid.error.duplicateDate",
};

// KPI-level codes, in the order their sentences are listed.
const KPI_MESSAGE_KEYS: [code: string, key: ParseKeys][] = [
  ["FORBIDDEN", "teamKpi.grid.error.kpiForbidden"],
  ["NOT_FOUND", "teamKpi.grid.error.kpiGone"],
  ["NOT_ACTIVE", "teamKpi.grid.error.kpiNotActive"],
];

type Items = ApiError["errors"];

function cellFailures(items: Items, locate: BatchRequest["locate"], t: TFunction): SaveFailure["cells"] {
  const cells: SaveFailure["cells"] = [];
  for (const item of items) {
    const at = locate(item.pointer);
    if (at?.date === undefined) continue;
    const key = ITEM_MESSAGE_KEYS[item.code];
    cells.push({ kpiId: at.kpiId, date: at.date, message: key ? t(key) : item.detail });
  }
  return cells;
}

/** "You can't record data for: A, B. No longer exists: C." — the KPIs named per KPI-level code; `null` when the body names none. */
function kpiSentences(items: Items, locate: BatchRequest["locate"], columns: readonly GridColumn[], t: TFunction): string | null {
  const labelOf = (kpiId: number) => columns.find((column) => column.kpi.id === kpiId)?.label ?? `#${kpiId}`;
  const sentences: string[] = [];
  for (const [code, key] of KPI_MESSAGE_KEYS) {
    const names = [...new Set(items.filter((item) => item.code === code).flatMap((item) => locate(item.pointer) ?? []).map((at) => labelOf(at.kpiId)))];
    if (names.length > 0) sentences.push(t(key, { names: names.join(", ") }));
  }
  return sentences.length > 0 ? sentences.join(" ") : null;
}

/** Maps a failed `saveTeamKpiValueBatch` onto the grid. The typed text always stays; only the message and the marked cells change. */
export function describeSaveFailure(err: unknown, t: TFunction, columns: readonly GridColumn[], locate: BatchRequest["locate"]): SaveFailure {
  if (err instanceof ApiError) {
    const items = err.errors;
    if (err.status === 400) {
      const cells = cellFailures(items, locate, t);
      if (cells.length > 0) return { cells, message: t("teamKpi.grid.error.fixInvalid", { count: cells.length }), refetch: false };
    }
    const refetch = err.status === 403 || err.status === 404 || err.status === 409;
    const named = refetch ? kpiSentences(items, locate, columns, t) : null;
    if (named) return { cells: [], message: `${named} ${t("teamKpi.grid.error.nothingSaved")}`, refetch };
    if (err.status === 409) return { cells: [], message: t("teamKpi.grid.error.conflict"), refetch };
    return { cells: [], message: failureMessage(err, t), refetch };
  }
  return { cells: [], message: failureMessage(err, t), refetch: false };
}

function failureMessage(err: unknown, t: TFunction): string {
  return saveErrorMessage(err, t, {
    forbidden: "teamKpi.error.savePermission",
    notFound: "teamKpi.error.gone",
    failedStatus: "teamKpi.error.updateFailedStatus",
    failed: "teamKpi.error.updateFailed",
  });
}
