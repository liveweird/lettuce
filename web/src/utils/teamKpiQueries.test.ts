import { describe, expect, test } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { invalidateTeamKpi, invalidateTeamKpis } from "./teamKpiQueries";

function trackInvalidations(qc: QueryClient): string[] {
  const keys: string[] = [];
  const original = qc.invalidateQueries.bind(qc);
  qc.invalidateQueries = ((filters?: { queryKey?: readonly unknown[] }) => {
    keys.push(String(filters?.queryKey?.[0]));
    return original(filters as never);
  }) as typeof qc.invalidateQueries;
  return keys;
}

describe("invalidateTeamKpi", () => {
  test("covers lists, document, values (the KPI-data + Graph tabs), history, and the bell", async () => {
    const qc = new QueryClient();
    const keys = trackInvalidations(qc);
    await invalidateTeamKpi(qc, 5);
    expect(keys).toEqual(
      expect.arrayContaining(["teamKpis", "teamKpi", "teamKpiValues", "teamKpiEvents", "notifications"]),
    );
  });

  test("without an id skips the per-document queries", async () => {
    const qc = new QueryClient();
    const keys = trackInvalidations(qc);
    await invalidateTeamKpi(qc);
    expect(keys).toEqual(expect.arrayContaining(["teamKpis", "notifications"]));
    expect(keys).not.toContain("teamKpi");
    expect(keys).not.toContain("teamKpiValues");
    expect(keys).not.toContain("teamKpiEvents");
  });
});

describe("invalidateTeamKpis", () => {
  test("invalidates the lists and the bell once, and the document, values and history of every id", async () => {
    const qc = new QueryClient();
    const keys = trackInvalidations(qc);
    await invalidateTeamKpis(qc, [5, 9]);
    expect(keys.filter((key) => key === "teamKpis")).toHaveLength(1);
    expect(keys.filter((key) => key === "notifications")).toHaveLength(1);
    expect(keys.filter((key) => key === "teamKpi")).toHaveLength(2);
    expect(keys.filter((key) => key === "teamKpiValues")).toHaveLength(2);
    expect(keys.filter((key) => key === "teamKpiEvents")).toHaveLength(2);
  });
});
