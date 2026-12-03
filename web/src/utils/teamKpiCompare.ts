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

/** Where a target line's label sits: above (`insideBottom…`) or below (`insideTop…`) the line, at its right or left end. */
export type TargetLabelPosition = "insideBottomRight" | "insideTopRight" | "insideBottomLeft" | "insideTopLeft";

// Above-right first (the common case), then below-right, then the same pair at the left end.
const LABEL_SLOTS: readonly { position: TargetLabelPosition; above: boolean; right: boolean }[] = [
  { position: "insideBottomRight", above: true, right: true },
  { position: "insideTopRight", above: false, right: true },
  { position: "insideBottomLeft", above: true, right: false },
  { position: "insideTopLeft", above: false, right: false },
];

// A label's height as a share of the plot's height: a ~16 px line of text on the smallest plot the 320 px chart leaves once its
// axis and legend are drawn (~200 px), rounded up — so "too close" errs on the side of moving a label.
const LABEL_SHARE = 0.09;

/**
 * Places the comparison chart's target labels so that two targets close together (or equal) never print over each other. The y
 * span is every drawn value and every target (the chart extends its domain to the targets); a label covers `LABEL_SHARE` of it
 * above or below its line. Targets are placed highest first, each in the first of above-right, below-right, above-left,
 * below-left that overlaps no label already placed on that side; when all four are taken (five or more targets in one band) the
 * label falls back to above-right. Returns one position per target, in the targets' order.
 */
export function targetLabelPositions(targets: number[], values: number[]): TargetLabelPosition[] {
  const all = [...values, ...targets];
  const span = Math.max(...all) - Math.min(...all);
  const height = span > 0 ? span * LABEL_SHARE : 1;
  const placed: { low: number; high: number; right: boolean }[] = [];
  const result: TargetLabelPosition[] = new Array(targets.length);
  const order = targets.map((value, index) => ({ value, index })).sort((a, b) => b.value - a.value || a.index - b.index);
  for (const { value, index } of order) {
    const slot =
      LABEL_SLOTS.find(({ above, right }) => {
        const low = above ? value : value - height;
        const high = low + height;
        return !placed.some((other) => other.right === right && low < other.high && other.low < high);
      }) ?? LABEL_SLOTS[0];
    const low = slot.above ? value : value - height;
    placed.push({ low, high: low + height, right: slot.right });
    result[index] = slot.position;
  }
  return result;
}
