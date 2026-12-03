// The charts stylesheet rides this lazy chunk (the TeamKpiChart convention): it never enters the main bundle.
import "@mantine/charts/styles.css";
import { useTranslation } from "react-i18next";
import { ChartTooltip, LineChart, type ChartSeries } from "@mantine/charts";
import { Box } from "@mantine/core";
import type { TeamKpiType } from "../api/teamkpis";
import { lineStyle } from "../utils/chartColors";
import { formatUtcDate } from "../utils/datetime";
import { formatGoalValue } from "../utils/goalValues";
import { targetLabelPositions } from "../utils/teamKpiCompare";

export interface CompareLine {
  /** "Team · Title" — names the series in the legend and the tooltip. */
  label: string;
  target: number;
  /** The formatted target (direction glyph included), drawn on the dashed line. */
  targetLabel: string;
}

/**
 * The tooltip's content. recharts calls the `content` render function EVERY render, also while the tooltip is inactive and with a
 * `label` of `undefined`, so it draws nothing unless it is active over a finite date; the numeric-x ghost row (`dataKey === "ts"`,
 * which Mantine would render as a second series labelled with epoch millis) is filtered out.
 */
export function CompareTooltip({
  active,
  label,
  payload,
  series,
  valueFormatter,
  locale,
}: {
  active?: boolean;
  label?: unknown;
  payload?: readonly { dataKey?: unknown }[];
  series: ChartSeries[];
  valueFormatter: (value: number) => string;
  locale: string;
}) {
  if (!active || typeof label !== "number" || !Number.isFinite(label)) return null;
  return (
    <ChartTooltip
      label={formatUtcDate(label, locale)}
      payload={(payload ?? []).filter((item) => item.dataKey !== "ts") as never}
      series={series}
      valueFormatter={valueFormatter}
    />
  );
}

/**
 * The comparison chart: one line per selected KPI on ONE numeric time axis (`rows` from `buildCompareRows`), each in its own
 * `chartColors.ts` colour AND dash, lines connected across the dates a KPI has no value for, plus - behind `showTargets` - the
 * KPI's target as a thin dashed horizontal reference line labelled with the KPI in the series colour (positioned by `targetLabelPositions`, so close targets' labels never collide; `extendDomain`, so the y domain covers every value
 * and every target). A legend appears from two lines on. Callers cap the lines at the palette length. A lazy chunk: recharts and
 * the charts stylesheet never enter the main bundle.
 */
export default function TeamKpiCompareChart({
  rows,
  lines,
  type,
  showTargets,
  ariaLabel,
}: {
  rows: Record<string, number | undefined>[];
  lines: CompareLine[];
  type: TeamKpiType;
  showTargets: boolean;
  ariaLabel: string;
}) {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  const series = lines.map((line, index) => ({ name: `s${index}`, label: line.label, ...lineStyle(index) }));
  const format = (value: number) => formatGoalValue(type, value, locale);
  const plotted = rows.flatMap((row) => Object.entries(row).flatMap(([key, value]) => (key !== "ts" && value !== undefined ? [value] : [])));
  const labelPositions = targetLabelPositions(lines.map((line) => line.target), plotted);
  const referenceLines = showTargets
    ? lines.map((line, index) => ({
        y: line.target,
        color: lineStyle(index).color,
        strokeDasharray: "4 4",
        // Colour is never the only carrier: the line names its KPI.
        label: `${line.label}: ${line.targetLabel}`,
        // Placed so that close (or equal) targets never print their labels over each other.
        labelPosition: labelPositions[index],
        ifOverflow: "extendDomain" as const,
      }))
    : [];
  return (
    <Box role="group" aria-label={ariaLabel}>
      <LineChart
        h={320}
        data={rows}
        dataKey="ts"
        series={series}
        curveType="linear"
        withDots
        connectNulls
        withLegend={series.length >= 2}
        legendProps={{ verticalAlign: "bottom" }}
        valueFormatter={format}
        referenceLines={referenceLines}
        xAxisProps={{
          // Timestamps, not categories: scale the axis by time so uneven measurement gaps read true.
          type: "number",
          domain: ["dataMin", "dataMax"],
          tickFormatter: (ts: unknown) => (typeof ts === "number" && Number.isFinite(ts) ? formatUtcDate(ts, locale) : ""),
        }}
        tooltipProps={{
          content: ({ active, label, payload }) => (
            <CompareTooltip active={active} label={label} payload={payload} series={series} valueFormatter={format} locale={locale} />
          ),
        }}
      />
    </Box>
  );
}
