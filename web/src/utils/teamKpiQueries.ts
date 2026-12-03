import type { QueryClient } from "@tanstack/react-query";

/**
 * Invalidates everything a team-KPI mutation can affect, in one place (the invalidateGoal
 * pattern): the KPI lists, the single-KPI document + its history (which also feeds the Graph
 * tab), and the bell. No dashboard card grid carries a KPI stat yet, so nothing else refetches.
 * Awaits only the list + document (what the current screen re-renders from); the rest refetch
 * in the background.
 */
export async function invalidateTeamKpi(queryClient: QueryClient, id?: number): Promise<void> {
  await queryClient.invalidateQueries({ queryKey: ["teamKpis"] });
  if (id != null) await queryClient.invalidateQueries({ queryKey: ["teamKpi", id] });
  // The values list feeds both the KPI-data tab (which awaits it — the tab re-renders from it
  // right after a mutation) and the Graph tab.
  if (id != null) await queryClient.invalidateQueries({ queryKey: ["teamKpiValues", id] });
  if (id != null) queryClient.invalidateQueries({ queryKey: ["teamKpiEvents", id] });
  queryClient.invalidateQueries({ queryKey: ["notifications"] });
}

/**
 * `invalidateTeamKpi` for a whole selection (the data-entry grid's one save): the lists and the bell ONCE, then the document, the
 * data points and the history of every id — looping `invalidateTeamKpi` would re-invalidate the lists per id. Awaits the lists, the
 * documents and the data points (what the next screen renders from).
 */
export async function invalidateTeamKpis(queryClient: QueryClient, ids: readonly number[]): Promise<void> {
  const settled: Promise<unknown>[] = [queryClient.invalidateQueries({ queryKey: ["teamKpis"] })];
  for (const id of ids) {
    settled.push(
      queryClient.invalidateQueries({ queryKey: ["teamKpi", id] }),
      queryClient.invalidateQueries({ queryKey: ["teamKpiValues", id] }),
    );
    void queryClient.invalidateQueries({ queryKey: ["teamKpiEvents", id] });
  }
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  await Promise.all(settled);
}
