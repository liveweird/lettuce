import { describe, expect, test } from "vitest";
import type { TeamKpiResponse, TeamKpiValue } from "../api/teamkpis";
import { buildCompareRows, buildFigureRows, partitionForChart, targetLabelPositions, type LoadedKpi } from "./teamKpiCompare";

function loaded(id: number, type: "NUMBER" | "PERCENTAGE", points: [string, number][]): LoadedKpi {
  return {
    kpi: { id, type, title: `K${id}` } as TeamKpiResponse,
    values: points.map(([date, value], i) => ({ id: i, date, value }) as TeamKpiValue),
  };
}

describe("partitionForChart", () => {
  test("the first KPI fixes the type; other types and empty KPIs are left out, the rest drawn in order", () => {
    const a = loaded(1, "NUMBER", [["2026-07-01", 1]]);
    const b = loaded(2, "PERCENTAGE", [["2026-07-01", 50]]);
    const c = loaded(3, "NUMBER", []);
    const d = loaded(4, "NUMBER", [["2026-07-02", 4]]);
    expect(partitionForChart([a, b, c, d])).toEqual({ drawn: [a, d], otherType: [b], noData: [c] });
  });

  test("the first KPI fixes the type even when it has no data", () => {
    const empty = loaded(1, "NUMBER", []);
    const pct = loaded(2, "PERCENTAGE", [["2026-07-01", 50]]);
    expect(partitionForChart([empty, pct])).toEqual({ drawn: [], otherType: [pct], noData: [empty] });
  });

  test("nothing loaded is an empty partition", () => {
    expect(partitionForChart([])).toEqual({ drawn: [], otherType: [], noData: [] });
  });
});

describe("buildCompareRows", () => {
  const a = loaded(1, "NUMBER", [["2026-07-10", 12], ["2026-07-01", 5]]);
  const b = loaded(2, "NUMBER", [["2026-07-05", 7], ["2026-07-10", 9]]);

  test("is the ascending union of the dates, a KPI's value absent where it has none", () => {
    expect(buildCompareRows([a, b])).toEqual([
      { ts: Date.parse("2026-07-01"), s0: 5 },
      { ts: Date.parse("2026-07-05"), s1: 7 },
      { ts: Date.parse("2026-07-10"), s0: 12, s1: 9 },
    ]);
  });

  test("a single KPI yields its own points ascending", () => {
    expect(buildCompareRows([a])).toEqual([
      { ts: Date.parse("2026-07-01"), s0: 5 },
      { ts: Date.parse("2026-07-10"), s0: 12 },
    ]);
  });
});

describe("buildFigureRows", () => {
  test("lists the union of the dates newest first with null for a missing value", () => {
    const a = loaded(1, "NUMBER", [["2026-07-01", 5], ["2026-07-10", 12]]);
    const b = loaded(2, "NUMBER", [["2026-07-05", 7]]);
    expect(buildFigureRows([a, b])).toEqual([
      { date: "2026-07-10", values: [12, null] },
      { date: "2026-07-05", values: [null, 7] },
      { date: "2026-07-01", values: [5, null] },
    ]);
  });
});

describe("targetLabelPositions", () => {
  test("targets far apart all keep the default above-right label", () => {
    expect(targetLabelPositions([98, 10, 50], [0, 100])).toEqual(["insideBottomRight", "insideBottomRight", "insideBottomRight"]);
  });

  test("two close targets: the higher label sits above its line, the lower one below its own", () => {
    // The v4.25.0 case: 10 % and 4.5 % on a 0–100 % chart.
    expect(targetLabelPositions([10, 4.5, 98], [3.7, 97])).toEqual(["insideBottomRight", "insideTopRight", "insideBottomRight"]);
  });

  test("equal targets take above-right, below-right, then the left end; a fifth falls back to above-right", () => {
    expect(targetLabelPositions([50, 50, 50, 50, 50], [0, 100])).toEqual([
      "insideBottomRight",
      "insideTopRight",
      "insideBottomLeft",
      "insideTopLeft",
      "insideBottomRight",
    ]);
  });

  test("a flat chart (every value and target equal) still separates the labels", () => {
    expect(targetLabelPositions([5, 5], [5])).toEqual(["insideBottomRight", "insideTopRight"]);
  });

  test("no targets, no positions", () => {
    expect(targetLabelPositions([], [1, 2])).toEqual([]);
  });
});
