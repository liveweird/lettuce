import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { LoadedKpi } from "../utils/teamKpiCompare";
import {
  buildGridColumns,
  collectChanges,
  EMPTY_DRAFT,
  GRID_ROW_WINDOW,
  gridDates,
  normalizeCellText,
  type GridCellRef,
  type GridChange,
  type GridColumn,
  type GridDraft,
} from "../utils/teamKpiGrid";
import { pasteIntoGrid, type PasteAnchor, type PasteResult } from "../utils/teamKpiGridPaste";
import { todayIsoDate } from "../utils/datetime";

type DraftAction =
  | { type: "set"; date: string; kpiId: number; text: string }
  | { type: "drop"; date: string; kpiId: number }
  | { type: "openDate"; date: string }
  | { type: "replace"; draft: GridDraft };

/** A copy of the record without `key`. */
function without<V>(record: Readonly<Record<string, V>>, key: string | number): Record<string, V> {
  const copy = { ...record };
  delete copy[String(key)];
  return copy;
}

function draftReducer(state: GridDraft, action: DraftAction): GridDraft {
  switch (action.type) {
    case "set":
      return { ...state, cells: { ...state.cells, [action.date]: { ...state.cells[action.date], [action.kpiId]: action.text } } };
    case "drop": {
      const row = state.cells[action.date];
      if (row?.[action.kpiId] === undefined) return state;
      const rest = without(row, action.kpiId);
      return { ...state, cells: Object.keys(rest).length > 0 ? { ...state.cells, [action.date]: rest } : without(state.cells, action.date) };
    }
    case "openDate":
      return state.addedDates.includes(action.date) ? state : { ...state, addedDates: [...state.addedDates, action.date] };
    case "replace":
      return action.draft;
  }
}

/** Server-reported problems by cell: `date → kpiId → message`; an entry goes away when its cell is edited. */
type ServerCellErrors = Readonly<Record<string, Readonly<Record<number, string>>>>;

interface FocusRequest {
  date: string;
  /** The column to focus; `null` = the row's first editable cell. */
  kpiId: number | null;
  /** Bumped per request so asking for the same cell twice still fires. */
  n: number;
}

/**
 * The columns of the loaded KPIs, with a reference that only changes when a document or its data points do (react-query shares
 * structure, so a refetch of the same data keeps both) — the memoised rows compare `columns` by identity.
 */
export function useGridColumns(loaded: LoadedKpi[]): GridColumn[] {
  const [cache, setCache] = useState(() => ({ loaded, columns: buildGridColumns(loaded) }));
  const same =
    cache.loaded.length === loaded.length &&
    cache.loaded.every((item, index) => item.kpi === loaded[index].kpi && item.values === loaded[index].values);
  if (same) return cache.columns;
  // Derived state: adjusting it while rendering makes React re-render at once with the new columns.
  const next = { loaded, columns: buildGridColumns(loaded) };
  setCache(next);
  return next.columns;
}

export interface TeamKpiGrid {
  draft: GridDraft;
  /** Every known date, newest first. */
  dates: string[];
  /** The rows on screen: the newest window, plus every row that has had typed text or been opened by the user (it stays for the session). */
  shownDates: string[];
  olderHidden: boolean;
  showOlder: () => void;
  setCell: (date: string, kpiId: number, text: string) => void;
  /** On blur: a valid text becomes its canonical form, one equal to the saved value drops out of the draft. */
  commitCell: (date: string, kpiId: number) => void;
  revertCell: (date: string, kpiId: number) => void;
  /** Opens a row (when it is not one yet) and focuses its first editable cell. */
  addDate: (iso: string) => void;
  paste: (text: string, anchor: PasteAnchor | null) => PasteResult;
  changes: GridChange[];
  invalid: GridCellRef[];
  isDirty: boolean;
  serverErrors: ServerCellErrors;
  setServerErrors: (errors: { kpiId: number; date: string; message: string }[]) => void;
  focusRequest: FocusRequest | null;
  requestFocus: (date: string, kpiId: number | null) => void;
  /** Called once a request has been acted on, so a remounted table never replays it. */
  clearFocusRequest: () => void;
}

/**
 * The data-entry grid's state: ONLY what the user typed (a draft overlay — see `GridDraft`), so every cell is derived from
 * (saved value, typed text) and a background refetch never needs a merge. Callbacks are stable (they read the latest draft through
 * a ref), so the memoised rows re-render only when their own cells change.
 */
export function useTeamKpiGrid(columns: GridColumn[], locale: string): TeamKpiGrid {
  const [draft, dispatch] = useReducer(draftReducer, EMPTY_DRAFT);
  const [windowSize, setWindowSize] = useState(GRID_ROW_WINDOW);
  const [serverErrors, setServerErrorState] = useState<ServerCellErrors>({});
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());

  const dates = useMemo(() => gridDates(columns, draft), [columns, draft]);
  // A row outside the window that the user typed into or opened stays on screen for the session: dropping it when its text is
  // reverted or blurred away would make the focused row vanish under the user.
  const wanted = useMemo(() => dates.filter((date) => date in draft.cells || draft.addedDates.includes(date)), [dates, draft]);
  if (wanted.some((date) => !revealed.has(date))) {
    // Derived state: adjusting it while rendering makes React re-render at once.
    setRevealed(new Set([...revealed, ...wanted]));
  }
  const shownDates = useMemo(
    () => dates.filter((date, index) => index < windowSize || revealed.has(date) || wanted.includes(date)),
    [dates, windowSize, revealed, wanted],
  );
  const { changes, invalid } = useMemo(() => collectChanges(columns, draft, locale), [columns, draft, locale]);

  const latest = useRef({ draft, columns, locale, shownDates });
  useEffect(() => {
    latest.current = { draft, columns, locale, shownDates };
  });

  const clearServerError = useCallback((date: string, kpiId: number) => {
    setServerErrorState((current) => {
      if (current[date]?.[kpiId] === undefined) return current;
      const rest = without(current[date], kpiId);
      return Object.keys(rest).length > 0 ? { ...current, [date]: rest } : without(current, date);
    });
  }, []);
  const requestFocus = useCallback((date: string, kpiId: number | null) => {
    setFocusRequest((current) => ({ date, kpiId, n: (current?.n ?? 0) + 1 }));
  }, []);
  const clearFocusRequest = useCallback(() => setFocusRequest(null), []);

  const setCell = useCallback(
    (date: string, kpiId: number, text: string) => {
      dispatch({ type: "set", date, kpiId, text });
      clearServerError(date, kpiId);
    },
    [clearServerError],
  );
  const commitCell = useCallback((date: string, kpiId: number) => {
    const { draft: current, columns: cols, locale: lang } = latest.current;
    const text = current.cells[date]?.[kpiId];
    const column = cols.find((item) => item.kpi.id === kpiId);
    if (text === undefined || !column) return;
    const next = normalizeCellText(column, date, text, lang);
    if (next === null) dispatch({ type: "drop", date, kpiId });
    else if (next !== text) dispatch({ type: "set", date, kpiId, text: next });
  }, []);
  const revertCell = useCallback(
    (date: string, kpiId: number) => {
      dispatch({ type: "drop", date, kpiId });
      clearServerError(date, kpiId);
    },
    [clearServerError],
  );
  const addDate = useCallback(
    (iso: string) => {
      dispatch({ type: "openDate", date: iso });
      requestFocus(iso, null);
    },
    [requestFocus],
  );
  const paste = useCallback((text: string, anchor: PasteAnchor | null): PasteResult => {
    const { draft: current, columns: cols, locale: lang, shownDates: shown } = latest.current;
    const result = pasteIntoGrid({ text, locale: lang, columns: cols, draft: current, shownDates: shown, anchor, today: todayIsoDate() });
    if (result.kind === "applied") dispatch({ type: "replace", draft: result.draft });
    return result;
  }, []);
  const setServerErrors = useCallback((errors: { kpiId: number; date: string; message: string }[]) => {
    const next: Record<string, Record<number, string>> = {};
    for (const { kpiId, date, message } of errors) next[date] = { ...next[date], [kpiId]: message };
    setServerErrorState(next);
  }, []);
  const showOlder = useCallback(() => setWindowSize((size) => size + GRID_ROW_WINDOW), []);

  return {
    draft,
    dates,
    shownDates,
    olderHidden: shownDates.length < dates.length,
    showOlder,
    setCell,
    commitCell,
    revertCell,
    addDate,
    paste,
    changes,
    invalid,
    isDirty: changes.length > 0 || invalid.length > 0,
    serverErrors,
    setServerErrors,
    focusRequest,
    requestFocus,
    clearFocusRequest,
  };
}
