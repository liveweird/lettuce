import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { AUTH_KEY_PREFIX, sessionEntries, type LoginBody } from "../sessions";

// Suppress the first-run onboarding tour (react-joyride) — its overlay intercepts clicks. The app
// starts it only when `hasSeenTour(userId)` is false (localStorage key `lettuce.tour.seen.<id>`);
// forcing that read to "1" keeps the tour from ever launching, deterministically and with no wait.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      const orig = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key: string) {
        if (typeof key === "string" && key.startsWith("lettuce.tour.seen.")) return "1";
        return orig.call(this, key);
      };
    });
    await use(page);
  },
});

export { expect };

export const ADMIN = "admin@lettuce.local";
export const MANAGER_AAA = "manager-aaa@lettuce.local";
export const MANAGER_CCC = "manager-ccc@lettuce.local";
export const AAA_ONE = "aaa-one@lettuce.local";
export const AAA_TWO = "aaa-two@lettuce.local";
export const AAA_THREE = "aaa-three@lettuce.local";
// The HR demo account (v4.1.0): a relationship-less auditor — HR role only, no team, no
// reports. Seeded by the server's development-mode bootstrap (infra/db/Bootstrap.kt), never by
// a migration — production never has this account.
export const HR = "hr@lettuce.local";
export const PASSWORD = "changeme";

const SEEDED = new Set([ADMIN, MANAGER_AAA, MANAGER_CCC, AAA_ONE, AAA_TWO, AAA_THREE, HR]);

// POST /login is rate-limited per IP (auth/AuthRoutes.kt). Development stacks lift that bucket
// (security.rateLimit.loginPerMinute) so the suite is not throttled, but the per-ACCOUNT lockout
// still exists and the SPA surfaces any 429 as the same alert — so on that alert we wait and
// resubmit rather than failing the spec. It should now essentially never fire; the short ladder
// is there to fail with a clear message inside the per-test timeout instead of hanging.
const RATE_LIMIT_ALERT = "Too many failed login attempts";
const RATE_LIMIT_RETRIES = 2;
const RATE_LIMIT_WAIT_MS = 5_000;

/**
 * Log in as [email] for the seeded accounts by minting a session over the API and writing the
 * SPA's own localStorage keys — equivalent to having driven the form, minus the typing and one
 * navigation, and the suite does ~90 logins. The session is minted per call on purpose: logout()
 * revokes both tokens server-side, so a session reused across specs would be a revoked one.
 *
 * Anything else — a throwaway user, or an explicit password — takes the real form path, which is
 * exactly what those specs are asserting.
 */
export async function login(page: Page, email: string, password = PASSWORD): Promise<void> {
  if (!(password === PASSWORD && SEEDED.has(email))) {
    await loginWithPassword(page, email, password);
    return;
  }
  const minted = await page.request.post("/api/v1/login", { data: { email, password } });
  if (!minted.ok()) {
    await loginWithPassword(page, email, password);
    return;
  }
  const entries = sessionEntries((await minted.json()) as LoginBody);
  // localStorage needs a document on the app's origin; at test start the page is about:blank.
  if (!page.url().startsWith("http")) await page.goto("/login");
  await page.evaluate((kv: [string, string][]) => {
    for (const [key, value] of kv) localStorage.setItem(key, value);
  }, entries);
  await page.goto("/");
  try {
    await expect(userMenu(page)).toBeVisible({ timeout: 15_000 });
  } catch {
    // Self-heal: if the injected session doesn't authenticate (a renamed storage key), fall back
    // to the real form. Drift costs one slow login here, never a red spec.
    await loginWithPassword(page, email, password);
  }
}

/**
 * Navigate to a usable sign-in form. Any leftover session has to go first: while one exists the
 * app's RedirectIfAuthed bounces /login to the dashboard, so the form never renders and a fill()
 * waits out the whole test timeout.
 */
async function gotoSignInForm(page: Page): Promise<void> {
  if (page.url().startsWith("http")) {
    await page.evaluate((prefix: string) => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(prefix)) localStorage.removeItem(key);
      }
    }, AUTH_KEY_PREFIX);
  }
  await page.goto("/login");
}

/** Log in through the real login form and wait for the dashboard to render. */
export async function loginWithPassword(
  page: Page,
  email: string,
  password = PASSWORD,
): Promise<void> {
  await gotoSignInForm(page);
  // Target by textbox role: getByLabel("Password") also matches the visibility-toggle button.
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill(password);
  const loggedIn = userMenu(page);
  const limited = page.getByText(RATE_LIMIT_ALERT);
  for (let attempt = 0; attempt < RATE_LIMIT_RETRIES; attempt++) {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    // Authenticated: the app shell (with the header user menu) is up.
    await expect(loggedIn.or(limited).first()).toBeVisible({ timeout: 15_000 });
    if (await loggedIn.isVisible()) {
      // The app may restore a "previously-intended page" after sign-in (React Router's
      // location.state.from survives a same-URL goto("/login") because browsers keep
      // history.state across reloads). Land deterministically on the dashboard instead.
      await page.goto("/");
      await expect(userMenu(page)).toBeVisible();
      return;
    }
    await page.waitForTimeout(RATE_LIMIT_WAIT_MS);
  }
  throw new Error(`Login for ${email} still rate-limited after ${RATE_LIMIT_RETRIES} attempts`);
}

/**
 * Assert that a login attempt is rejected (not merely rate-limited): on the 429 alert,
 * wait out the per-IP login bucket and resubmit until the server actually evaluates it.
 * By default expects the invalid-credentials message; pass [expected] for a different
 * rejection (e.g. the deactivated-account 403 message).
 */
export async function expectLoginRejected(
  page: Page,
  email: string,
  password: string,
  expected: RegExp = /invalid email or password/i,
): Promise<void> {
  await gotoSignInForm(page);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill(password);
  const invalid = page.getByText(expected);
  const limited = page.getByText(RATE_LIMIT_ALERT);
  for (let attempt = 0; attempt < RATE_LIMIT_RETRIES; attempt++) {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(invalid.or(limited).first()).toBeVisible({ timeout: 15_000 });
    if (await invalid.isVisible()) return;
    await page.waitForTimeout(RATE_LIMIT_WAIT_MS);
  }
  throw new Error(`Login for ${email} still rate-limited after ${RATE_LIMIT_RETRIES} attempts`);
}

/**
 * The header account-menu button (avatar dropdown, v1.37.0) — the one locator every "am I
 * logged in?" assert and menu interaction shares. Specs must use this instead of re-spelling
 * the accessible name.
 */
export function userMenu(page: Page): Locator {
  // Bilingual: the account menu is also how a spec switches language (`switchLanguage`), and its
  // visually hidden words flip with the UI language. The visible name (the user's own) is a prefix.
  return page.getByRole("button", { name: /User menu|Menu użytkownika/ });
}

/** Collapse the alert banner (it overlays the header) and open the account menu. */
export async function openUserMenu(page: Page): Promise<void> {
  await collapseAlertsBanner(page);
  await userMenu(page).click();
}

export async function logout(page: Page): Promise<void> {
  await openUserMenu(page);
  await page.getByRole("menuitem", { name: "Logout" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
}

/**
 * While an alert is visible, its expanded banner is a fixed overlay that covers the header —
 * by design the user hides it before reaching the header buttons (logout, bell, language).
 * Collapse it if present so header clicks aren't intercepted; a no-op when no alert exists.
 */
export async function collapseAlertsBanner(page: Page): Promise<void> {
  const hide = page.getByRole("button", { name: "Hide alerts" });
  if (await hide.isVisible().catch(() => false)) {
    await hide.click();
    await expect(hide).toBeHidden();
  }
}

/**
 * Switch the UI language through the account menu's Language items (v4.22.0 - they lived in a
 * header menu of their own before). `nativeName` is the language's own name as listed
 * ("Polski", "English"); the account menu's trigger name flips with the language, so
 * `userMenu` matches both. The pick closes the menu.
 */
export async function switchLanguage(page: Page, nativeName: string): Promise<void> {
  await openUserMenu(page);
  await page.getByRole("menuitem", { name: nativeName }).click();
}

/** The feedback content editor (MDXEditor) is a Lexical contenteditable. */
export function contentEditor(page: Page) {
  return page.locator('[contenteditable="true"]').first();
}

/** Type into the WYSIWYG content editor (contenteditable doesn't accept `fill`). */
export async function typeContent(page: Page, text: string): Promise<void> {
  const editor = contentEditor(page);
  await editor.click();
  await editor.pressSequentially(text);
}

/** Collision-free text so specs never depend on absolute counts or clean state. */
export function uniqueText(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

/** The list row containing [title] — the goals/team-KPIs lifecycle specs' shared row anchor. */
export function rowByTitle(page: Page, title: string): Locator {
  return page.locator("tr", { hasText: title });
}

/**
 * Ensure a list view's filter panel is expanded. Idempotent on purpose: the open/collapsed
 * state persists per view in localStorage (lettuce.viewSettings.*), so within one test a
 * revisited page restores the panel open — a blind toggle click would close it again.
 */
export async function openFilters(page: Page): Promise<void> {
  const toggle = page.getByRole("button", { name: /^Filters/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/**
 * Open /users filtered by `name`, so the row is on page 1 regardless of how many throwaway
 * E2E users prior runs have accumulated in the shared database.
 */
export async function gotoUserRow(page: Page, name: string): Promise<void> {
  await page.goto("/users");
  await openFilters(page);
  await page.getByLabel("Name", { exact: true }).fill(name);
  // Match the name text itself — the cell's accessible name now includes the avatar initials.
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
}

/**
 * On a row-based screen (/users, team members), open the row's "Feedback ▾" dropdown and click
 * its "Provide feedback for …" item (the actions are grouped in a menu since v1.15.6).
 */
export async function clickProvideFeedback(page: Page, subjectName: string) {
  await page.getByRole("button", { name: `Feedback actions for ${subjectName}` }).click();
  await page.getByRole("menuitem", { name: `Provide feedback for ${subjectName}` }).click();
}

/** Same dropdown, the "Ask <name> for feedback" item. */
export async function clickAskForFeedback(page: Page, providerName: string) {
  await page.getByRole("button", { name: `Feedback actions for ${providerName}` }).click();
  await page.getByRole("menuitem", { name: `Ask ${providerName} for feedback` }).click();
}

/**
 * Create a feedback about `subjectName` through the real UI (the Feedback menu on /users).
 * `action` picks the create button: "Save draft" (→ DRAFT) or "Save & send" (→ SENT, a single
 * create-as-SENT POST). Returns the new feedback's id captured from the API response.
 */
export async function provideFeedback(
  page: Page,
  subjectName: string,
  body: string,
  action: "Save draft" | "Save & send" = "Save draft",
): Promise<number> {
  await gotoUserRow(page, subjectName);
  await clickProvideFeedback(page, subjectName);
  await expect(page).toHaveURL(/\/feedback\/new/);
  await typeContent(page, body);
  const [created] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/feedbacks") && r.request().method() === "POST" && r.ok(),
    ),
    page.getByRole("button", { name: action }).click(),
  ]);
  return (await created.json()).id;
}

/** Open /feedback/{id}/view and assert the header's Status badge shows `expected`. */
export async function expectStatus(page: Page, id: number, expected: string): Promise<void> {
  await page.goto(`/feedback/${id}/view`);
  await expect(page.getByLabel("Status")).toHaveText(expected);
}

/** Open the notifications bell modal; returns the dialog locator. */
export async function openBell(page: Page) {
  await collapseAlertsBanner(page); // the expanded banner overlays the header (see logout)
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Notifications")).toBeVisible();
  return dialog;
}

/**
 * The notification row whose message contains `text`. Notification texts interpolate only party
 * names (not unique content), so identical messages accumulate across runs — the list is sorted
 * newest-first, so `.first()` is the one this spec just minted.
 */
export function notificationCard(dialog: Locator, text: string) {
  return dialog.getByRole("listitem").filter({ hasText: text }).first();
}

/**
 * Create a throwaway user through the real UI (admin must be logged in) and capture the
 * generated password from the one-time reveal modal. Never mutate seeded accounts — use this.
 */
export async function createUserViaUi(
  page: Page,
  namePrefix = "E2E User",
  opts: { sendEmail?: boolean } = {},
): Promise<{ id: number; name: string; email: string; password: string }> {
  const name = uniqueText(namePrefix);
  const email = `${name.toLowerCase().replace(/[^a-z0-9-]/g, "-")}@lettuce.local`;
  await page.goto("/users/new");
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  if (opts.sendEmail) {
    await page.getByRole("checkbox", { name: "Email the credentials to the new user" }).check();
  }
  const [created] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith("/api/v1/users") && r.request().method() === "POST" && r.ok(),
    ),
    page.getByRole("button", { name: "Create" }).click(),
  ]);
  const id: number = (await created.json()).id;
  const dialog = page.getByRole("dialog");
  if (opts.sendEmail) {
    await expect(dialog.getByText(/the credentials have been emailed to/i)).toBeVisible();
  }
  // The password is masked as "*" until revealed (v1.5) — click the eye toggle first.
  await dialog.getByRole("button", { name: "Show password" }).click();
  const password = (await dialog.locator("code").textContent()) ?? "";
  await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(page).toHaveURL(/\/users$/);
  return { id, name, email, password };
}

/**
 * Sort a feedback table newest-first by clicking its "Last modified" header twice (asc → desc).
 * The tables default-sort by person name, so a freshly created row can fall off page 1 once the
 * shared database accumulates feedbacks from prior runs. `nth` picks the table on pages that
 * render more than one (e.g. the per-user two-way screen).
 */
export async function sortNewestFirst(page: Page, nth = 0): Promise<void> {
  const header = page.getByRole("button", { name: "Last modified" }).nth(nth);
  await header.click();
  await header.click();
}

/**
 * Pick an option in a searchable Mantine Select by typing, then clicking the option.
 * Target by combobox role: Mantine keeps the (aria-labelled) listbox div in the DOM even while
 * closed, so getByLabel on a Select is always ambiguous.
 */
export async function pickSelectOption(page: Page, label: string, optionName: string): Promise<void> {
  const input = page.getByRole("combobox", { name: label });
  await input.click();
  await input.fill(optionName);
  await page.getByRole("option", { name: optionName }).click();
}

/**
 * Pick several options in a searchable Mantine MultiSelect (the feedback recipients picker,
 * v3.1.0). A MultiSelect keeps its dropdown open after every pick, so it is closed with Escape
 * at the end — otherwise it stays over the buttons below and swallows the next click.
 */
export async function pickMultiSelectOptions(page: Page, label: string, optionNames: string[]): Promise<void> {
  const input = page.getByRole("combobox", { name: label });
  await input.click();
  for (const optionName of optionNames) {
    await input.fill(optionName);
    await page.getByRole("option", { name: optionName }).click();
  }
  await input.press("Escape");
}

/**
 * Types an ISO date into a Mantine DateInput (v3.5.0) by its accessible label. The calendar
 * popover opens on focus and would sit over the next control, so Tab closes it — never
 * Escape, which would also close a hosting modal (the succession goal modal).
 */
export async function fillDate(root: Page | Locator, label: string, iso: string, exact = true): Promise<void> {
  // Exact by default (v3.5.2): a non-exact getByLabel is a substring match that also covers
  // aria-labels, so "Date" would collide with the field's "Clear the date" button once a value
  // is set. Pass `false` for an asterisked label, whose accessible name is "Due date *".
  const input = root.getByLabel(label, { exact });
  await input.fill(iso);
  await input.press("Tab");
}

/**
 * Every non-GET `/api/` request the page issues from now on — the read-only oracle shared by the
 * feature tutorials (feedback, goals, days off, performance reviews). List totals are NOT a safe
 * before/after comparison for these walkers: parallel specs write as the same seed accounts, so a
 * total can move mid-walk through no fault of the tutorial. The walker's own traffic is exactly
 * what "nothing is saved" promises. `/api/v1/refresh` is a token exchange, not a write, and is
 * allowed. Call it right before `walkTutorial` — any setup writes (e.g. a precondition) issued on
 * the same page beforehand are not recorded, by design.
 */
export function recordApiWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/api/") && r.method() !== "GET" && path !== "/api/v1/refresh") {
      writes.push(`${r.method()} ${path}`);
    }
  });
  return writes;
}
