import { matchRoutes, type RouteObject } from "react-router-dom";
import { describe, expect, test } from "vitest";
import { appRoutes } from "../App";
import { isGroup, resolveNav, type NavGates } from "../appShell/navModel";
import { en } from "../i18n";
import { getTutorial, tutorialForPath, tutorialsForNav } from ".";

function routeLeaves(routes: readonly RouteObject[]): RouteObject[] {
  return routes.flatMap((route) => route.children ? routeLeaves(route.children) : [route]);
}

const adminAndManager: NavGates = { isAdmin: true, isManager: true, hasFeature: () => true };

describe("contextual tutorial coverage", () => {
  test.each([
    ["an admin who manages a team", adminAndManager],
    ["a team member", { ...adminAndManager, isAdmin: false, isManager: false }],
    ["a team member with all optional features disabled", {
      ...adminAndManager, isAdmin: false, isManager: false, hasFeature: () => false,
    }],
  ])("%s gets exactly the sidebar destinations in the tutorial library, in order", (_role, gates) => {
    const { sections } = resolveNav(gates, 1);
    const paths = sections.flatMap((section) => section.entries.flatMap((entry) =>
      isGroup(entry) ? entry.children.map((leaf) => leaf.to) : [entry.to]));

    const homes = tutorialsForNav(sections).map((id) => getTutorial(id).home.split("?")[0]);
    expect(homes).toEqual(paths);
    for (const path of paths) {
      const id = tutorialForPath(path);
      expect(id, path).toBeDefined();
      if (id) expect(getTutorial(id).steps.length, path).toBeGreaterThan(1);
      expect(matchRoutes(appRoutes, path)?.at(-1)?.route.handle?.pageHelp, path).toBeDefined();
    }
  });

  test("every authenticated route declares help copy, including form and record routes", () => {
    for (const route of routeLeaves(appRoutes)) {
      if (route.path?.startsWith("/")) continue;
      expect(route.handle?.pageHelp, route.path ?? "Dashboard").toBeDefined();
      expect(Object.hasOwn(en.pageHelp, route.handle.pageHelp), route.path ?? "Dashboard").toBe(true);
    }
  });
});
