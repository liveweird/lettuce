import AxeBuilder from "@axe-core/playwright";
import { fillDate, AAA_ONE, expect, login, logout, MANAGER_AAA, notificationCard, openBell, rowByTitle, test, uniqueText } from "./helpers";
import type { Page } from "@playwright/test";

// Team KPIs: a manager defines a KPI for a team they manage and walks it around the
// DRAFT <-> ACTIVE <-> ARCHIVED machine; members see it once active. The view screen is THE
// KPI screen (v1.29.0): tabs General / KPI data / Graph / History, the manager's data-point
// editing inline on the KPI data tab, lifecycle actions at the bottom. Manager AAA ↔ team AAA
// (members aaa-one/two/three). KPIs are new rows, so seeded accounts are never mutated; every
// spec deletes what it creates (delete is DRAFT-only, so cleanup deactivates first when needed).

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

// Open the per-team KPI drill-down via the dashboard My-teams button, like a manager would.
async function gotoTeamKpis(page: Page): Promise<void> {
  await page.goto("/?tab=myTeams");
  await page.getByRole("link", { name: "Team KPIs of AAA" }).click();
  await expect(page).toHaveURL(/\/teams\/\d+\/kpis/);
}

// Fill the prefilled create form and Create; answer the activate prompt; land back on the list.
async function createKpi(page: Page, title: string, activate: boolean): Promise<number> {
  await page.getByRole("link", { name: "New team KPI" }).click();
  await expect(page).toHaveURL(/\/team-kpis\/new/);
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Target").fill("50");
  const [created] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/team-kpis") && r.request().method() === "POST" && r.ok(),
    ),
    page.getByRole("button", { name: "Create", exact: true }).click(),
  ]);
  const id = (await created.json()).id as number;
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Do you want to activate the KPI immediately?")).toBeVisible();
  await dialog.getByRole("button", { name: activate ? "Yes" : "No", exact: true }).click();
  await expect(page).toHaveURL(/\/teams\/\d+\/kpis/);
  return id;
}

// Add a data point on the view screen's KPI data tab (assumes the tab is open).
async function addValue(page: Page, id: number, date: string, value: string): Promise<void> {
  await fillDate(page, "Date", date);
  await page.getByLabel("Value", { exact: true }).fill(value);
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/v1/team-kpis/${id}/values`) &&
        r.request().method() === "POST" &&
        r.ok(),
    ),
    page.getByRole("button", { name: "Add value", exact: true }).click(),
  ]);
}

// Cleanup: bring the KPI back to DRAFT if needed, then delete it from the DRAFT editor.
async function deleteKpi(page: Page, id: number): Promise<void> {
  await page.goto(`/team-kpis/${id}/view`);
  const deactivate = page.getByRole("button", { name: "Return to draft", exact: true });
  const editLink = page.getByRole("link", { name: "Edit", exact: true });
  await expect(deactivate.or(editLink).first()).toBeVisible();
  if (await deactivate.isVisible()) {
    await deactivate.click();
    await expect(page).toHaveURL(/\/team-kpis$/); // the action navigated to the default backTo
    await page.goto(`/team-kpis/${id}/edit`);
  } else {
    await editLink.click();
  }
  await expect(page).toHaveURL(new RegExp(`/team-kpis/${id}/edit`));
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Delete this draft KPI?")).toBeVisible();
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/v1/team-kpis/${id}`) && r.request().method() === "DELETE" && r.ok(),
    ),
    dialog.getByRole("button", { name: "Delete", exact: true }).click(),
  ]);
}

test("a manager walks a team KPI around the whole lifecycle, managing its data points inline", async ({ page }) => {
  const title = uniqueText("E2E-kpi-cycle");

  await login(page, MANAGER_AAA);
  await gotoTeamKpis(page);
  const id = await createKpi(page, title, false); // "No" keeps the draft
  await expect(rowByTitle(page, title).getByText("Draft", { exact: true })).toBeVisible();

  // The manager's DRAFT row opens the definition editor directly (v1.29.1).
  await rowByTitle(page, title).getByRole("link", { name: `Edit team KPI ${title}` }).click();
  await expect(page).toHaveURL(new RegExp(`/team-kpis/${id}/edit`));
  // v2.41.0: flip the target direction — churn-style, staying at or below 50 is good.
  // (combobox role: a Mantine Select's mounted listbox shares the label — strict-mode trap.)
  await page.getByRole("combobox", { name: "Direction" }).click();
  await page.getByRole("option", { name: "At most" }).click();
  await page.getByRole("button", { name: "Save & activate", exact: true }).click();
  await expect(rowByTitle(page, title).getByText("Active", { exact: true })).toBeVisible();

  // The KPI data tab: add a backdated point and a later one, correct the first, remove the
  // second — every operation persists immediately (no Save button on the screen).
  await rowByTitle(page, title).getByRole("link", { name: `View team KPI ${title}` }).click();
  // General shows the target with its direction glyph (v2.41.0). Anchor on the view URL AND on a
  // view-only element before the target assert: the lazy-route race means toHaveURL flips before
  // the view chunk mounts, leaving the LIST's Target cells in the DOM — and any other active ≤50
  // KPI turns an unscoped exact match into a strict-mode multi-match. The KPI-data tab is
  // view-only, so its presence proves the list is unmounted and only the view's target remains.
  await expect(page).toHaveURL(new RegExp(`/team-kpis/${id}/view`));
  await expect(page.getByRole("tab", { name: "KPI data" })).toBeVisible();
  await expect(page.getByText("≤ 50", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "KPI data" }).click();
  await expect(page.getByText("No data points yet.")).toBeVisible();
  await addValue(page, id, "2026-07-01", "30");
  await addValue(page, id, "2026-07-10", "40");
  await expect(page.getByRole("cell", { name: "Jul 1, 2026", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Jul 10, 2026", exact: true })).toBeVisible();
  // Each row states its distance from the ≤ 50 target (v2.41.0): 30 → -20, 40 → -10.
  await expect(page.getByRole("columnheader", { name: "Vs target" })).toBeVisible();
  await expect(page.getByText("-20", { exact: true })).toBeVisible();
  await expect(page.getByText("-10", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit the value of Jul 1, 2026" }).click();
  await page.getByRole("row", { name: /Jul 1, 2026/ }).getByLabel("Value", { exact: true }).fill("35");
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes(`/api/v1/team-kpis/${id}/values/`) && r.request().method() === "PUT" && r.ok(),
    ),
    page.getByRole("button", { name: "Save the value of Jul 1, 2026" }).click(),
  ]);
  await expect(page.getByRole("cell", { name: "35", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Remove the value of Jul 10, 2026" }).click();
  const removeDialog = page.getByRole("dialog");
  await expect(removeDialog.getByText("Remove this data point?")).toBeVisible();
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes(`/api/v1/team-kpis/${id}/values/`) && r.request().method() === "DELETE" && r.ok(),
    ),
    removeDialog.getByRole("button", { name: "Delete", exact: true }).click(),
  ]);
  await expect(page.getByRole("cell", { name: "Jul 10, 2026", exact: true })).toHaveCount(0);

  // The Graph tab plots the remaining point against the dashed target line.
  await page.getByRole("tab", { name: "Graph" }).click();
  await expect(page.getByText("The KPI's value over time", { exact: false })).toBeVisible();

  // The list's Current column reflects the max-dated point (35 after the removal).
  await gotoTeamKpis(page);
  await expect(rowByTitle(page, title).getByText("35", { exact: true })).toBeVisible();

  // Archive from the view screen — the summary is mandatory.
  await rowByTitle(page, title).getByRole("link", { name: `View team KPI ${title}` }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  const archiveDialog = page.getByRole("dialog");
  await archiveDialog.getByLabel("Summary").fill("Wrapped up in the e2e run");
  await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/v1/team-kpis/${id}/archive`) && r.request().method() === "POST" && r.ok(),
    ),
    archiveDialog.getByRole("button", { name: "Archive", exact: true }).click(),
  ]);

  // Reopen — the record (summary included) survives the round-trip.
  await page.goto(`/team-kpis/${id}/view`);
  await expect(page.getByText("Wrapped up in the e2e run")).toBeVisible();
  await expect(page.getByText("Archived", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reopen", exact: true }).click();
  await expect(page).toHaveURL(/\/team-kpis$/);

  // Cleanup: back to draft, delete; gone from the drill-down list.
  await deleteKpi(page, id);
  await gotoTeamKpis(page);
  await expect(page.getByRole("heading", { name: /Team KPIs of AAA/ })).toBeVisible();
  await expect(rowByTitle(page, title)).toHaveCount(0);
});

test("activating at creation notifies the members, who record data but drive no lifecycle", async ({ page }) => {
  const title = uniqueText("E2E-kpi-active");

  await login(page, MANAGER_AAA);
  await gotoTeamKpis(page);
  const id = await createKpi(page, title, true); // "Yes" activates on the spot
  await expect(rowByTitle(page, title).getByText("Active", { exact: true })).toBeVisible();

  // The manager records a data point — members are notified about that too (v1.30.0).
  await rowByTitle(page, title).getByRole("link", { name: `View team KPI ${title}` }).click();
  await page.getByRole("tab", { name: "KPI data" }).click();
  await addValue(page, id, "2026-07-27", "42");

  // A member: bell notifications naming the KPI and the team; the activation's link opens the
  // document.
  await logout(page);
  await login(page, AAA_ONE);
  const dialog = await openBell(page);
  await expect(
    notificationCard(dialog, `Manager AAA recorded 42 for Jul 27, 2026 on the KPI "${title}" of team AAA`),
  ).toBeVisible();
  const note = notificationCard(dialog, `Manager AAA activated the KPI "${title}" for team AAA`);
  await expect(note).toBeVisible();
  await note.getByRole("button", { name: "Go to" }).click();
  await expect(page).toHaveURL(new RegExp(`/team-kpis/${id}/view`));
  // exact: the notification wordings also contain the title as a substring.
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  // The member's side (v2.26.0): recording data is the team's shared work — the add row is
  // live and the member records a point — but the lifecycle stays the manager's: no
  // Archive/Return-to-draft actions, no Edit link.
  await expect(page.getByRole("button", { name: "Archive" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Edit", exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "KPI data" }).click();
  await addValue(page, id, "2026-07-28", "44");

  // The nav page lists it under "My teams' KPIs" — the row action is View here too.
  await page.goto("/team-kpis");
  await expect(rowByTitle(page, title).getByText("Active", { exact: true })).toBeVisible();
  await expect(rowByTitle(page, title).getByRole("link", { name: `View team KPI ${title}` })).toBeVisible();

  // Cleanup: the manager deactivates and deletes.
  await logout(page);
  await login(page, MANAGER_AAA);
  await deleteKpi(page, id);
});

test("a manager enters data for two KPIs in one grid, the team hears once per KPI, and both KPIs share a chart", async ({ page }) => {
  const titleA = uniqueText("E2E-kpi-grid-a");
  const titleB = uniqueText("E2E-kpi-grid-b");
  const labelA = `AAA · ${titleA}`;
  const labelB = `AAA · ${titleB}`;
  // A grid cell is a text input named "<Team · Title>, <date>" (plus its state once changed): match by the stable prefix.
  const cell = (label: string, date: string) => page.getByRole("textbox", { name: `${label}, ${date}` });
  const axeViolations = async () =>
    (await new AxeBuilder({ page }).withTags(AXE_TAGS).include("main").analyze()).violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );

  await login(page, MANAGER_AAA);
  await gotoTeamKpis(page);
  const idA = await createKpi(page, titleA, true);
  const idB = await createKpi(page, titleB, true);
  await expect(rowByTitle(page, titleA).getByText("Active", { exact: true })).toBeVisible();
  await expect(rowByTitle(page, titleB).getByText("Active", { exact: true })).toBeVisible();

  // The first KPI already has a point on Jul 1 — the grid's existing date row to correct.
  await rowByTitle(page, titleA).getByRole("link", { name: `View team KPI ${titleA}` }).click();
  await page.getByRole("tab", { name: "KPI data" }).click();
  await addValue(page, idA, "2026-07-01", "10");
  await gotoTeamKpis(page);

  // Tick both rows: the selection bar offers the chart and the grid.
  // The ticks live in the URL (`sel`), so a checkbox flips one router tick after the click —
  // Playwright's check() asserts synchronously and misreads that as "no change"; click, then
  // wait for the checked state instead.
  for (const title of [titleA, titleB]) {
    const box = page.getByRole("checkbox", { name: `Select ${title}` });
    await box.click();
    await expect(box).toBeChecked();
  }
  await expect(page.getByText("Selected: 2", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Show on chart" })).toBeVisible();
  await page.getByRole("link", { name: "Enter data" }).click();

  // The grid: one column per KPI, the existing Jul 1 row prefilled for the first KPI.
  await expect(page).toHaveURL(/\/team-kpis\/data/);
  await expect(page.getByRole("heading", { name: "Enter KPI data" })).toBeVisible();
  await expect(page.getByRole("columnheader").filter({ hasText: labelA })).toBeVisible();
  await expect(page.getByRole("columnheader").filter({ hasText: labelB })).toBeVisible();
  await expect(cell(labelA, "Jul 1, 2026")).toHaveValue("10");
  await expect(cell(labelB, "Jul 1, 2026")).toHaveValue("");

  // Correct Jul 1 for the first KPI, add it for the second, then open Jul 8 and fill both.
  await cell(labelA, "Jul 1, 2026").fill("15");
  await cell(labelA, "Jul 1, 2026").press("Tab");
  await cell(labelB, "Jul 1, 2026").fill("30");
  await cell(labelB, "Jul 1, 2026").press("Tab");
  await fillDate(page, "Date", "2026-07-08");
  await page.getByRole("button", { name: "Add date", exact: true }).click();
  await cell(labelA, "Jul 8, 2026").fill("20");
  await cell(labelA, "Jul 8, 2026").press("Tab");
  await cell(labelB, "Jul 8, 2026").fill("40");
  await cell(labelB, "Jul 8, 2026").press("Tab");
  await expect(page.getByText("4 unsaved changes", { exact: true })).toBeVisible();
  expect(await axeViolations()).toEqual([]);

  // One Save stores all four changes; back on the list the ticks survive and Current moved.
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/team-kpis/values/batch") && r.request().method() === "POST" && r.ok(),
    ),
    page.getByRole("button", { name: "Save", exact: true }).click(),
  ]);
  await expect(page.getByText("Changes saved")).toBeVisible();
  await expect(page).toHaveURL(/\/teams\/\d+\/kpis/);
  await expect(page.getByRole("checkbox", { name: `Select ${titleA}` })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: `Select ${titleB}` })).toBeChecked();
  await expect(rowByTitle(page, titleA).getByText("20", { exact: true })).toBeVisible();
  await expect(rowByTitle(page, titleB).getByText("40", { exact: true })).toBeVisible();

  // The same selection on one chart: a legend entry per KPI, the numbers behind it, Back keeps the ticks.
  await page.getByRole("link", { name: "Show on chart" }).click();
  await expect(page).toHaveURL(/\/team-kpis\/compare/);
  await expect(page.getByRole("heading", { name: "Compare team KPIs" })).toBeVisible();
  const chart = page.getByRole("group", { name: "Selected team KPIs over time" });
  await expect(chart.getByText(labelA, { exact: true })).toBeVisible();
  await expect(chart.getByText(labelB, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show the numbers" }).click();
  await expect(page.getByRole("cell", { name: "Jul 8, 2026", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Jul 1, 2026", exact: true })).toBeVisible();
  expect(await axeViolations()).toEqual([]);
  await page.getByRole("link", { name: /Back to Team KPIs/ }).click();
  await expect(page).toHaveURL(/\/teams\/\d+\/kpis/);
  await expect(page.getByRole("checkbox", { name: `Select ${titleA}` })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: `Select ${titleB}` })).toBeChecked();

  // Each KPI's own KPI data tab shows what the grid stored.
  for (const [id, values] of [
    [idA, ["15", "20"]],
    [idB, ["30", "40"]],
  ] as const) {
    await page.goto(`/team-kpis/${id}/view`);
    await page.getByRole("tab", { name: "KPI data" }).click();
    await expect(page.getByRole("cell", { name: "Jul 1, 2026", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "Jul 8, 2026", exact: true })).toBeVisible();
    for (const value of values) await expect(page.getByRole("cell", { name: value, exact: true })).toBeVisible();
  }

  // The team hears once per KPI: a summary notification, not one card per changed value.
  await logout(page);
  await login(page, AAA_ONE);
  const dialog = await openBell(page);
  await expect(notificationCard(dialog, `Manager AAA recorded 2 values for the KPI "${titleB}" of team AAA`)).toBeVisible();
  await expect(notificationCard(dialog, `Manager AAA updated 2 data points of the KPI "${titleA}" of team AAA`)).toBeVisible();
  await expect(notificationCard(dialog, `on the KPI "${titleB}"`)).toHaveCount(0); // no per-value card ("recorded 30 for Jul 1, 2026 on …")
  // Close the bell first: its open popover overlays the header's user menu.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Cleanup: the manager deactivates and deletes both KPIs.
  await logout(page);
  await login(page, MANAGER_AAA);
  await deleteKpi(page, idA);
  await deleteKpi(page, idB);
});
