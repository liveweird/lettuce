import type { TeamKpiResponse } from "../api/teamkpis";

/** A minimal team KPI document for the data-entry grid tests (ACTIVE, NUMBER, the caller may record). */
export function gridKpi(id: number, overrides: Partial<TeamKpiResponse> = {}): TeamKpiResponse {
  return {
    id,
    teamId: 10,
    teamName: "Team AAA",
    title: `KPI ${id}`,
    type: "NUMBER",
    targetValue: 50,
    targetDirection: "AT_LEAST",
    status: "ACTIVE",
    canManage: true,
    canRecordValues: true,
    ...overrides,
  } as TeamKpiResponse;
}
