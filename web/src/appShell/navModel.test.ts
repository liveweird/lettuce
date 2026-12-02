import { describe, expect, test } from "vitest";
import { activeLeaf, resolveNav } from "./navModel";

const allOpen = { isAdmin: true, isManager: true, hasFeature: () => true };

describe("resolveNav", () => {
  test("with every gate open: four sections, the admin Config leaves, and the account pair", () => {
    const nav = resolveNav(allOpen, 7);
    expect(nav.sections.map((s) => s.id)).toEqual(["overview", "myWork", "team", "administration"]);
    const config = nav.sections[3].entries[0];
    expect("children" in config ? config.children.map((c) => c.to) : []).toEqual(
      expect.arrayContaining(["/users", "/pulse-cycles", "/feature-flags", "/integration-clients", "/alerts"]),
    );
    expect(nav.account.map((l) => l.to)).toEqual(["/users/7/change-password", "/changelog"]);
    expect(nav.leafTos).toEqual(expect.arrayContaining(["/", "/succession", "/changelog", "/users/7/change-password"]));
  });

  test("a passwordless session has no Change password leaf (and so no palette entry)", () => {
    const nav = resolveNav({ ...allOpen, hasPassword: false }, 7);
    expect(nav.account.map((l) => l.to)).toEqual(["/changelog"]);
    expect(nav.leafTos).not.toContain("/users/7/change-password");
  });

  test("a non-manager loses Succession, a non-admin the admin Config leaves, a disabled feature its leaves", () => {
    const nav = resolveNav({ isAdmin: false, isManager: false, hasFeature: (f) => f !== "FEEDBACKS" }, null);
    expect(nav.leafTos).not.toContain("/succession");
    expect(nav.leafTos).not.toContain("/alerts");
    expect(nav.leafTos).not.toContain("/feedback");
    expect(nav.leafTos).not.toContain("/kudos");
    const overview = nav.sections.find((s) => s.id === "overview");
    expect(overview?.entries.map((e) => ("to" in e ? e.to : e.label))).toEqual(["/"]);
    // No signed-in user id → no account leaf, the Changelog stays.
    expect(nav.account.map((l) => l.to)).toEqual(["/changelog"]);
  });

  test("the Shared leaf sits in My work, is feature-UNGATED, and carries its tour anchor (v4.8.0)", () => {
    const everyFeatureOff = resolveNav({ isAdmin: false, isManager: false, hasFeature: () => false }, 1);
    const myWork = everyFeatureOff.sections.find((s) => s.id === "myWork");
    // Even with every feature disabled the section survives on the Career + Shared leaves.
    expect(myWork?.entries.map((e) => ("to" in e ? e.to : e.label))).toEqual(["/career", "/shares", "/activity"]);
    const shares = myWork?.entries.find((e) => "to" in e && e.to === "/shares");
    expect(shares && "tourId" in shares ? shares.tourId : null).toBe("nav-shares");
    expect(everyFeatureOff.leafTos).toContain("/shares");
  });

  test("the My activity leaf follows Shared in My work, is feature-UNGATED and carries its tour anchor (v4.9.0)", () => {
    const everyFeatureOff = resolveNav({ isAdmin: false, isManager: false, hasFeature: () => false }, 1);
    const myWork = everyFeatureOff.sections.find((s) => s.id === "myWork");
    expect(myWork?.entries.map((e) => ("to" in e ? e.to : e.label))).toEqual(["/career", "/shares", "/activity"]);
    const activity = myWork?.entries.find((e) => "to" in e && e.to === "/activity");
    expect(activity && "tourId" in activity ? activity.tourId : null).toBe("nav-activity");
    expect(everyFeatureOff.leafTos).toContain("/activity");
  });

  test("a section left without a visible entry disappears", () => {
    const teamFeatures = new Set(["TEAM_KPIS", "PERFORMANCE_REVIEWS", "PULSE_SURVEYS", "SUCCESSION_PLANS"]);
    const nav = resolveNav({ isAdmin: false, isManager: false, hasFeature: (f) => !teamFeatures.has(f) }, 1);
    expect(nav.sections.map((s) => s.id)).toEqual(["overview", "myWork", "administration"]);
  });
});

describe("activeLeaf", () => {
  test("the longest matching path wins and the dashboard only matches exactly", () => {
    const tos = ["/", "/users", "/users/7/change-password", "/changelog"];
    expect(activeLeaf(tos, "/")).toBe("/");
    expect(activeLeaf(tos, "/users/7/change-password")).toBe("/users/7/change-password");
    expect(activeLeaf(tos, "/users/7/edit")).toBe("/users");
    expect(activeLeaf(tos, "/teams")).toBeNull();
  });
});
