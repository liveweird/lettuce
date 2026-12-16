import { AAA_ONE, MANAGER_AAA, collapseAlertsBanner, expect, login, recordApiWrites, test } from "./helpers";
import type { Locator, Page } from "@playwright/test";

// Every sidebar destination starts its own walkthrough from the header. The full, role-filtered
// library lives exclusively in the account menu. Tutorials only navigate and spotlight, so
// recordApiWrites is the stable read-only oracle even while parallel journeys change list totals.

const NON_MANAGER_FEATURE_TUTORIALS = [
  "How feedback works",
  "How 1:1 meetings work",
  "How goals work",
  "How the impact log works",
  "How days off work",
  "How team KPIs work",
  "How performance reviews work",
  "How pulse surveys work",
] as const;

async function openTutorialsDialog(page: Page): Promise<{ dialog: Locator; trigger: Locator }> {
  const trigger = page.locator('[data-tour="user-menu"]');
  await trigger.click();
  await page.getByRole("menuitem", { name: "Tutorials", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Tutorials", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Quick app tour", exact: true })).toBeVisible();
  return { dialog, trigger };
}

async function expectFeatureTutorials(dialog: Locator) {
  for (const name of NON_MANAGER_FEATURE_TUTORIALS) {
    await expect(dialog.getByRole("button", { name, exact: true })).toBeVisible();
  }
}

async function tooltipForStep(page: Page, step: number, total: number) {
  const counter = page.getByText(`Step ${step} of ${total}`, { exact: true });
  await expect(counter).toBeVisible();
  return page.locator("div").filter({ has: counter }).last();
}

async function tooltipForFirstStep(page: Page) {
  const counter = page.getByText(/^Step 1 of \d+$/);
  await expect(counter).toBeVisible();
  return page.locator("div").filter({ has: counter }).last();
}

test("a team member launches the goals tutorial from the account library and it returns to Goals", async ({ page }) => {
  await login(page, AAA_ONE);
  await collapseAlertsBanner(page);
  await page.goto("/");
  const writes = recordApiWrites(page);

  // Dashboard itself has direct contextual help; the full library is reached from the account.
  await expect(page.getByRole("banner").getByRole("button", { name: "Help with Dashboard", exact: true })).toBeVisible();
  const { dialog, trigger } = await openTutorialsDialog(page);
  await expectFeatureTutorials(dialog);
  await expect(dialog.getByRole("button", { name: "Help with Shared", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Help with My activity", exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "How succession plans work", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Help with feature flags", exact: true })).toHaveCount(0);

  await dialog.getByRole("button", { name: "How goals work", exact: true }).click();
  await expect(page).toHaveURL(/\/goals\?tab=own$/);

  for (let step = 1; step <= 6; step++) {
    const tooltip = await tooltipForStep(page, step, 6);
    await tooltip.getByRole("button", { name: step === 6 ? "Done" : "Next", exact: true }).click();
  }
  await expect(page).toHaveURL(/\/goals\?tab=own$/);
  await expect(page.getByText(/^Step \d+ of \d+$/)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(writes, "API writes during the tutorial").toEqual([]);
});

test("a manager's account library includes succession plans and launches it from Kudos", async ({ page }) => {
  await login(page, MANAGER_AAA);
  await collapseAlertsBanner(page);
  await page.goto("/kudos");
  const writes = recordApiWrites(page);

  await expect(page.getByRole("banner").getByRole("button", { name: "Help with Kudos", exact: true })).toBeVisible();
  const { dialog, trigger } = await openTutorialsDialog(page);
  await expectFeatureTutorials(dialog);
  await expect(dialog.getByRole("button", { name: "How succession plans work", exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: "How succession plans work", exact: true }).click();
  await expect(page).toHaveURL(/\/succession\?tab=own$/);
  const tooltip = await tooltipForFirstStep(page);
  await tooltip.getByRole("button", { name: "Abandon", exact: true }).click();
  await expect(page.getByText(/^Step \d+ of \d+$/)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(writes, "API writes during the tutorial").toEqual([]);
});

test("a feature hub starts its walkthrough directly while a nested route opens contextual help", async ({ page }) => {
  await login(page, MANAGER_AAA);
  await collapseAlertsBanner(page);
  await page.goto("/goals?tab=own");
  const writes = recordApiWrites(page);

  const trigger = page.getByRole("button", { name: "How goals work", exact: true });
  await expect(trigger).toHaveCount(1);
  await expect(trigger).toHaveAttribute("data-tour", "tutorials");
  await trigger.click();

  await expect(page.getByRole("dialog", { name: "Tutorials", exact: true })).toHaveCount(0);
  const tooltip = await tooltipForFirstStep(page);
  await tooltip.getByRole("button", { name: "Abandon", exact: true }).click();
  await expect(page).toHaveURL(/\/goals\?tab=own$/);
  await expect(trigger).toBeFocused();

  await page.goto("/goals/new");
  const formHelp = page.getByRole("button", { name: "Define a goal", exact: true });
  await formHelp.click();
  const helpDialog = page.getByRole("dialog", { name: "Define a goal", exact: true });
  await expect(helpDialog).toBeVisible();
  await expect(helpDialog).toContainText("A new goal starts as a draft");
  await expect(page.getByText(/^Step \d+ of \d+$/)).toHaveCount(0);
  await helpDialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(formHelp).toBeFocused();
  expect(writes, "API writes during contextual help").toEqual([]);
});

test("Shared and My activity run their contextual walkthroughs in place without opening the library", async ({ page }) => {
  await login(page, AAA_ONE);
  await collapseAlertsBanner(page);
  const writes = recordApiWrites(page);

  await page.goto("/shares");
  const sharedHelp = page.getByRole("button", { name: "Help with Shared", exact: true });
  await sharedHelp.click();
  await expect(page.getByRole("dialog", { name: "Tutorials", exact: true })).toHaveCount(0);
  let tooltip = await tooltipForStep(page, 1, 3);
  await expect(tooltip).toContainText("read-only access");
  await tooltip.getByRole("button", { name: "Next", exact: true }).click();
  tooltip = await tooltipForStep(page, 2, 3);
  await expect(page).toHaveURL(/\/shares\?tab=withMe$/);
  await expect(page.getByRole("tab", { name: "Shared with me", exact: true })).toHaveAttribute("aria-selected", "true");
  await tooltip.getByRole("button", { name: "Next", exact: true }).click();
  tooltip = await tooltipForStep(page, 3, 3);
  await expect(page).toHaveURL(/\/shares\?tab=byMe$/);
  await expect(page.getByRole("tab", { name: "Shared by me", exact: true })).toHaveAttribute("aria-selected", "true");
  await tooltip.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveURL(/\/shares$/);
  await expect(sharedHelp).toBeFocused();

  await page.goto("/activity");
  const activityHelp = page.getByRole("button", { name: "Help with My activity", exact: true });
  await activityHelp.click();
  await expect(page.getByRole("dialog", { name: "Tutorials", exact: true })).toHaveCount(0);
  tooltip = await tooltipForStep(page, 1, 2);
  await expect(tooltip).toContainText("chronological trail");
  await tooltip.getByRole("button", { name: "Next", exact: true }).click();
  tooltip = await tooltipForStep(page, 2, 2);
  await expect(tooltip).toContainText("Filter by area or date");
  await tooltip.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page).toHaveURL(/\/activity$/);
  await expect(activityHelp).toBeFocused();
  expect(writes, "API writes during the contextual walkthroughs").toEqual([]);
});

test("the account Tutorials dialog fits a narrow viewport, traps keyboard focus, and restores it", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await login(page, AAA_ONE);
  await collapseAlertsBanner(page);
  await page.goto("/goals?tab=own");

  const { dialog, trigger } = await openTutorialsDialog(page);
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(640);

  await page.keyboard.press("Tab");
  await expect(dialog.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});
