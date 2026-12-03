import { useQueries } from "@tanstack/react-query";
import { ApiError } from "../api/http";
import { getTeamKpi, listTeamKpiValues } from "../api/teamkpis";
import type { LoadedKpi } from "../utils/teamKpiCompare";

export interface SelectedTeamKpis {
  loading: boolean;
  /** A failure that is neither "not allowed" nor "gone" (network, 5xx) — the page shows an alert. */
  error: unknown;
  /** The KPIs that loaded (document AND data points), in the order of `ids`. */
  loaded: LoadedKpi[];
  /** Ids the caller may not read or that no longer exist (403/404 on either request) — counted, never fatal. */
  unreadable: number[];
}

function isGone(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

/**
 * The KPIs of a URL-held selection: per id the document (`["teamKpi", id]`) and its data points (`["teamKpiValues", id]`) — the
 * SAME query keys the KPI screen and its data tab use, so `invalidateTeamKpi` refreshes them and a visit to either warms the other.
 * Two requests per KPI, not one: a shared link must work for ids that are on no list page.
 */
export function useSelectedTeamKpis(ids: number[]): SelectedTeamKpis {
  const documents = useQueries({ queries: ids.map((id) => ({ queryKey: ["teamKpi", id], queryFn: () => getTeamKpi(id) })) });
  const points = useQueries({ queries: ids.map((id) => ({ queryKey: ["teamKpiValues", id], queryFn: () => listTeamKpiValues(id) })) });
  const loaded: LoadedKpi[] = [];
  const unreadable: number[] = [];
  let error: unknown = null;
  let loading = false;
  ids.forEach((id, index) => {
    const document = documents[index];
    const values = points[index];
    if (isGone(document.error) || isGone(values.error)) {
      unreadable.push(id);
    } else if (document.error || values.error) {
      error ??= document.error ?? values.error;
    } else if (document.data && values.data) {
      loaded.push({ kpi: document.data, values: values.data });
    } else {
      loading = true;
    }
  });
  return { loading, error, loaded, unreadable };
}
