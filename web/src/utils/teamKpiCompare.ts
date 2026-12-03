import type { TeamKpiResponse, TeamKpiValue } from "../api/teamkpis";

/** One selected KPI as the comparison page loads it: the document and its data points. */
export interface LoadedKpi {
  kpi: TeamKpiResponse;
  values: TeamKpiValue[];
}

export interface ChartPartition {
  /** On the chart, in selection order (the colour index is the position here). */
  drawn: LoadedKpi[];
  /** Left out: a type other than the first selected KPI's (one chart, one unit). */
  otherType: LoadedKpi[];
  /** Left out: same type, but no data points yet. */
  noData: LoadedKpi[];
}

/**
 * Splits the loaded KPIs into what the chart draws and what it leaves out. The FIRST KPI fixes the chart's type — even when it has
 * no data itself (it then sits in `noData`, and the others still have to match its type).
 */
export function partitionForChart(loaded: LoadedKpi[]): ChartPartition {
  const type = loaded[0]?.kpi.type;
  const partition: ChartPartition = { drawn: [], otherType: [], noData: [] };
  for (const item of loaded) {
    if (item.kpi.type !== type) partition.otherType.push(item);
    else if (item.values.length === 0) partition.noData.push(item);
    else partition.drawn.push(item);
  }
  return partition;
}

/**
 * The chart rows: the UNION of every drawn KPI's dates, ascending, as `{ ts, s0?, s1?, … }` — `s<i>` is the i-th drawn KPI's value
 * on that date and is absent when it has none (the chart connects across the gap). `ts` is the date as UTC-midnight millis, the
 * `buildTeamKpiSeries` rule.
 */
export function buildCompareRows(drawn: LoadedKpi[]): Record<string, number | undefined>[] {
  const byDate = new Map<string, Record<string, number | undefined>>();
  drawn.forEach(({ values }, index) => {
    for (const point of values) {
      const row = byDate.get(point.date) ?? { ts: Date.parse(point.date) };
      row[`s${index}`] = point.value;
      byDate.set(point.date, row);
    }
  });
  return [...byDate.values()].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
}

export interface FigureRow {
  date: string;
  values: (number | null)[];
}

/** The numbers behind the chart, newest date first: one value per drawn KPI, `null` where it has none. */
export function buildFigureRows(drawn: LoadedKpi[]): FigureRow[] {
  const dates = new Set<string>();
  for (const { values } of drawn) for (const point of values) dates.add(point.date);
  return [...dates]
    .sort()
    .reverse()
    .map((date) => ({
      date,
      values: drawn.map(({ values }) => values.find((point) => point.date === date)?.value ?? null),
    }));
}
