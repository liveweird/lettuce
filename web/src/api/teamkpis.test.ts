import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApiError } from "./http";
import { MAX_BATCH_CHANGES, MAX_BATCH_KPIS, saveTeamKpiValueBatch } from "./teamkpis";
import { jsonResponse } from "../test/http";

describe("team KPI batch save wrapper", () => {
  beforeEach(() => {
    localStorage.setItem("lettuce.auth.token", "fake-token");
    localStorage.setItem("lettuce.auth.userId", "7");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  test("saveTeamKpiValueBatch POSTs the body to the batch path and returns the per-KPI report", async () => {
    const report = { items: [{ kpiId: 12, recorded: 1, corrected: 0, removed: 1 }] };
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(jsonResponse(200, report)));
    vi.stubGlobal("fetch", fetchMock);
    const body = { kpis: [{ kpiId: 12, set: [{ date: "2026-11-30", value: 41.5 }], remove: ["2026-11-16"] }] };

    await expect(saveTeamKpiValueBatch(body)).resolves.toEqual(report);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/team-kpis/values/batch");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });

  test("an itemized rejection is an ApiError carrying the problem body with its errors", async () => {
    const problem = {
      type: "about:blank",
      title: "Bad Request",
      status: 400,
      detail: "Some data points are invalid",
      errors: [{ code: "PERCENTAGE_OUT_OF_RANGE", detail: "A PERCENTAGE value must be between 0 and 100", pointer: "#/kpis/1/set/0" }],
    };
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse(400, problem))));

    const failure = await saveTeamKpiValueBatch({ kpis: [{ kpiId: 1, set: [{ date: "2026-11-30", value: 101 }] }] }).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).status).toBe(400);
    expect((failure as ApiError).body).toEqual(problem);
  });

  test("the caps mirror the server's limits", () => {
    expect([MAX_BATCH_KPIS, MAX_BATCH_CHANGES]).toEqual([20, 1000]);
  });
});
