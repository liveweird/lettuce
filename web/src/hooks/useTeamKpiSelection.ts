import { useCallback, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { getTeamKpi, type TeamKpiType } from "../api/teamkpis";
import { formatKpiIds, MAX_SELECTED_KPIS, parseKpiIds, SELECTION_PARAM, toggleKpiId } from "../utils/teamKpiSelection";

export interface TeamKpiSelection {
  /** The ticked KPIs, in tick order (also those that are on no listed page). */
  ids: number[];
  toggle: (id: number) => void;
  clear: () => void;
  /** The type of the first ticked KPI — rows of the other type may not be ticked; `null` while unknown (no lock yet). */
  lockType: TeamKpiType | null;
  /** The cap is reached: only ticked rows may still change. */
  atCap: boolean;
}

/**
 * The Team KPI lists' row selection, held in the list URL's `sel` parameter (never stored): a tick rewrites it with `replace`, keeping every
 * other parameter, so browser Back from the chart restores the ticks and a tab switch (which drops `sel`) starts clean. The first ticked KPI
 * fixes the type: taken from the page's rows when that KPI is listed, else fetched once the page has loaded (an unknown or failed lookup is no lock - the comparison page
 * copes). `toggle` and `clear` are stable, so memoised rows do not re-render on every tick.
 */
export function useTeamKpiSelection(
  pageRows: readonly { id: number; type: TeamKpiType }[],
  /** The page's rows have loaded (the real page, not a placeholder): until then `pageRows` is empty and proves nothing. */
  loaded: boolean,
): TeamKpiSelection {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get(SELECTION_PARAM);
  const ids = parseKpiIds(raw);

  const latest = useRef({ searchParams, setSearchParams, ids });
  useEffect(() => {
    latest.current = { searchParams, setSearchParams, ids };
  });

  const write = useCallback((next: number[]) => {
    const params = new URLSearchParams(latest.current.searchParams);
    if (next.length > 0) params.set(SELECTION_PARAM, formatKpiIds(next));
    else params.delete(SELECTION_PARAM);
    latest.current.setSearchParams(params, { replace: true });
  }, []);
  const toggle = useCallback((id: number) => write(toggleKpiId(latest.current.ids, id)), [write]);
  const clear = useCallback(() => write([]), [write]);

  const firstId = ids[0];
  const listed = pageRows.find((row) => row.id === firstId);
  const { data: fetched } = useQuery({
    queryKey: ["teamKpi", firstId],
    queryFn: () => getTeamKpi(firstId),
    enabled: loaded && firstId !== undefined && listed === undefined,
  });
  return { ids, toggle, clear, lockType: listed?.type ?? fetched?.type ?? null, atCap: ids.length >= MAX_SELECTED_KPIS };
}
