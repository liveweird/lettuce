import { describe, expect, test, vi } from "vitest";
import type { ReactElement } from "react";
import { renderWithProviders, screen } from "../test/render";
import { formatUtcDate } from "../utils/datetime";
import TeamKpiCompareChart, { CompareTooltip } from "./TeamKpiCompareChart";

interface Props {
  data: unknown;
  series: unknown;
  withLegend: boolean;
  withDots: boolean;
  connectNulls: boolean;
  referenceLines: unknown;
  valueFormatter: (value: number) => string;
  xAxisProps: { type: string; tickFormatter: (value: unknown) => string };
  tooltipProps: { content: (props: { active?: boolean; label?: unknown; payload?: unknown[] }) => ReactElement };
}

const JULY_10 = Date.parse("2026-07-10");

vi.mock("@mantine/charts", () => ({
  ChartTooltip: (props: { label: string; payload: { dataKey: string }[] }) => (
    <p data-testid="tooltip" data-keys={props.payload.map((p) => p.dataKey).join(",")}>
      {props.label}
    </p>
  ),
  LineChart: (props: Props) => (
    <div
      data-testid="line-chart"
      data-series={JSON.stringify(props.series)}
      data-legend={String(props.withLegend)}
      data-dots={String(props.withDots)}
      data-nulls={String(props.connectNulls)}
      data-axis={props.xAxisProps.type}
      data-reference={JSON.stringify(props.referenceLines)}
      data-formatted={props.valueFormatter(42)}
      data-ticks={[JULY_10, undefined, Number.NaN].map((v) => props.xAxisProps.tickFormatter(v)).join("|")}
    >
      {props.tooltipProps.content({
        active: true,
        label: JULY_10,
        payload: [
          { dataKey: "ts", value: JULY_10 },
          { dataKey: "s0", value: 1 },
        ],
      })}
    </div>
  ),
}));

const LINES = [
  { label: "Team A · Deploys", target: 52, targetLabel: "≥ 52" },
  { label: "Team B · Bugs", target: 20, targetLabel: "≤ 20" },
];
const ROWS = [{ ts: JULY_10, s0: 1, s1: 2 }];

describe("TeamKpiCompareChart", () => {
  test("every line wears its palette colour AND its own dash, with a legend from two lines, connected gaps and a time axis", () => {
    renderWithProviders(<TeamKpiCompareChart rows={ROWS} lines={LINES} type="NUMBER" showTargets ariaLabel="Chart" />);
    expect(screen.getByRole("group", { name: "Chart" })).toBeInTheDocument();
    const chart = screen.getByTestId("line-chart");
    expect(JSON.parse(chart.getAttribute("data-series")!)).toEqual([
      { name: "s0", label: "Team A · Deploys", color: "blue.7" },
      { name: "s1", label: "Team B · Bugs", color: "lime.9", strokeDasharray: "6 3" },
    ]);
    expect(chart.getAttribute("data-legend")).toBe("true");
    expect(chart.getAttribute("data-nulls")).toBe("true");
    expect(chart.getAttribute("data-dots")).toBe("true");
    expect(chart.getAttribute("data-axis")).toBe("number");
    expect(chart.getAttribute("data-formatted")).toBe("42");
  });

  test("a percentage chart formats its values with the % suffix", () => {
    renderWithProviders(<TeamKpiCompareChart rows={ROWS} lines={LINES} type="PERCENTAGE" showTargets ariaLabel="Chart" />);
    expect(screen.getByTestId("line-chart").getAttribute("data-formatted")).toBe("42%");
  });

  test("a single line has no legend", () => {
    renderWithProviders(<TeamKpiCompareChart rows={ROWS} lines={LINES.slice(0, 1)} type="NUMBER" showTargets ariaLabel="Chart" />);
    expect(screen.getByTestId("line-chart").getAttribute("data-legend")).toBe("false");
  });

  test("each target is a thin dashed reference line in the series colour that extends the y domain; none when hidden", () => {
    const { rerender } = renderWithProviders(
      <TeamKpiCompareChart rows={ROWS} lines={LINES} type="NUMBER" showTargets ariaLabel="Chart" />,
    );
    expect(JSON.parse(screen.getByTestId("line-chart").getAttribute("data-reference")!)).toEqual([
      { y: 52, color: "blue.7", strokeDasharray: "4 4", label: "Team A · Deploys: ≥ 52", labelPosition: "insideBottomRight", ifOverflow: "extendDomain" },
      { y: 20, color: "lime.9", strokeDasharray: "4 4", label: "Team B · Bugs: ≤ 20", labelPosition: "insideBottomRight", ifOverflow: "extendDomain" },
    ]);
    rerender(<TeamKpiCompareChart rows={ROWS} lines={LINES} type="NUMBER" showTargets={false} ariaLabel="Chart" />);
    expect(JSON.parse(screen.getByTestId("line-chart").getAttribute("data-reference")!)).toEqual([]);
  });

  test("two equal targets print their labels on opposite sides of the line, so they never overlap", () => {
    const close = [LINES[0], { ...LINES[1], target: 52, targetLabel: "≥ 52" }];
    renderWithProviders(<TeamKpiCompareChart rows={ROWS} lines={close} type="NUMBER" showTargets ariaLabel="Chart" />);
    const positions = (JSON.parse(screen.getByTestId("line-chart").getAttribute("data-reference")!) as { labelPosition: string }[]).map(
      (line) => line.labelPosition,
    );
    expect(positions).toEqual(["insideBottomRight", "insideTopRight"]);
  });

  test("ticks read as dates and a tick that is not a finite number reads as nothing", () => {
    renderWithProviders(<TeamKpiCompareChart rows={ROWS} lines={LINES} type="NUMBER" showTargets ariaLabel="Chart" />);
    expect(screen.getByTestId("line-chart").getAttribute("data-ticks")).toBe(`${formatUtcDate(JULY_10, "en")}||`);
  });

  test("the tooltip is dated and drops the numeric-x ghost row", () => {
    renderWithProviders(<TeamKpiCompareChart rows={ROWS} lines={LINES} type="NUMBER" showTargets ariaLabel="Chart" />);
    expect(screen.getByTestId("tooltip")).toHaveTextContent(formatUtcDate(JULY_10, "en"));
    expect(screen.getByTestId("tooltip").getAttribute("data-keys")).toBe("s0");
  });
});

describe("CompareTooltip", () => {
  const props = { series: [], valueFormatter: String, locale: "en" };

  test("draws the date while active over one", () => {
    renderWithProviders(<CompareTooltip {...props} active label={JULY_10} payload={[]} />);
    expect(screen.getByTestId("tooltip")).toHaveTextContent(formatUtcDate(JULY_10, "en"));
  });

  test.each([
    ["inactive", { active: false, label: JULY_10 }],
    ["active with an undefined label", { active: true, label: undefined }],
    ["no props at all", {}],
    ["a NaN label", { active: true, label: Number.NaN }],
    ["a non-numeric label", { active: true, label: "2026-07-10" }],
  ])("%s renders nothing", (_name, extra) => {
    renderWithProviders(<CompareTooltip {...props} {...extra} />);
    expect(screen.queryByTestId("tooltip")).not.toBeInTheDocument();
  });
});
