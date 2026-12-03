import { describe, expect, test } from "vitest";
import { teamKpiCompareLink, teamKpiDataLink } from "./teamKpiLinks";

describe("teamKpiCompareLink", () => {
  test("carries the ids", () => {
    expect(teamKpiCompareLink([12, 15])).toBe("/team-kpis/compare?ids=12,15");
  });

  test("encodes the back target", () => {
    expect(teamKpiCompareLink([1], "/team-kpis?tab=managed&sel=1")).toBe(
      "/team-kpis/compare?ids=1&back=%2Fteam-kpis%3Ftab%3Dmanaged%26sel%3D1",
    );
  });
});

describe("teamKpiDataLink", () => {
  test("carries the ids and encodes the back target", () => {
    expect(teamKpiDataLink([12, 15])).toBe("/team-kpis/data?ids=12,15");
    expect(teamKpiDataLink([1], "/team-kpis?sel=1")).toBe("/team-kpis/data?ids=1&back=%2Fteam-kpis%3Fsel%3D1");
  });
});
