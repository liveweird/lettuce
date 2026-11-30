import type { APIRequestContext, Page } from "@playwright/test";
import { authHeader, apiToken } from "./api";
import {
  ADMIN,
  createUserViaUi,
  expect,
  gotoUserRow,
  login,
  loginWithPassword,
  logout,
  openUserMenu,
  test,
  uniqueText,
  userMenu,
} from "./helpers";

const SIGN_IN_WITH_OKTA = "Sign in with Okta";
const CANCELLED_ALERT = "Sign-in was cancelled. Try again, or use your password.";
const NOT_ALLOWED_ALERT =
  "This account cannot sign in through single sign-on. Use your password, or contact your administrator.";

test.beforeEach(async ({ request }) => {
  test.skip(process.env.E2E_SSO !== "1", "Run the opt-in disposable stack with `npm run test:sso`");
  const response = await request.get("/api/v1/login/options");
  expect(response.ok()).toBe(true);
  expect(((await response.json()) as { sso: unknown }).sso, "the SSO overlay must be active").not.toBeNull();
});

function identity(prefix: string): { name: string; email: string } {
  const name = uniqueText(prefix);
  return { name, email: `${name.toLowerCase().replace(/[^a-z0-9-]/g, "-")}@lettuce.local` };
}

async function openStubSignIn(page: Page): Promise<void> {
  await page.getByRole("button", { name: SIGN_IN_WITH_OKTA }).click();
  await expect(page.getByRole("heading", { name: "Stub identity provider" })).toBeVisible();
}

async function continueAs(page: Page, person: { name: string; email: string }): Promise<void> {
  await page.getByRole("textbox", { name: "Email" }).fill(person.email);
  await page.getByRole("textbox", { name: "Name" }).fill(person.name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(userMenu(page)).toBeVisible({ timeout: 15_000 });
}

async function expectChangePassword(page: Page, shown: boolean): Promise<void> {
  await openUserMenu(page);
  await expect(page.getByRole("menuitem", { name: "Logout" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Change password" })).toHaveCount(shown ? 1 : 0);
  await page.keyboard.press("Escape");
}

async function openUserDetails(page: Page, name: string): Promise<void> {
  await gotoUserRow(page, name);
  await page.getByText(name, { exact: true }).first().click();
  await expect(page).toHaveURL(/\/users\/\d+\/details/);
}

async function deleteUser(page: Page, name: string): Promise<void> {
  await gotoUserRow(page, name);
  await page.getByRole("button", { name: `Modify actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: `Delete ${name}` }).click();
  await Promise.all([
    page.waitForResponse((response) =>
      response.request().method() === "DELETE" && /\/api\/v1\/users\/\d+$/.test(new URL(response.url()).pathname)
    ),
    page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click(),
  ]);
}

async function providerLogout(page: Page): Promise<void> {
  await openUserMenu(page);
  const responsePromise = page.waitForResponse(
    (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/v1/logout",
  );
  const providerRoundTrip = page.waitForEvent("load");
  providerRoundTrip.catch(() => undefined);
  await page.getByRole("menuitem", { name: "Logout" }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  await providerRoundTrip;
  await expect(page).toHaveURL(/\/login$/);
}

test("a new email signs in through SSO onto its deep link, without a password", async ({ page }) => {
  const person = identity("E2E-Sso");

  await page.goto("/goals");
  await expect(page).toHaveURL(/\/login$/);
  await openStubSignIn(page);
  await continueAs(page, person);
  await expect(page).toHaveURL(/\/goals$/);
  await expectChangePassword(page, false);
  await providerLogout(page);

  await login(page, ADMIN);
  await openUserDetails(page, person.name);
  await expect(page.getByText("SSO", { exact: true })).toBeVisible();
  await deleteUser(page, person.name);
});

test("an SSO sign-in links to a password account and password fallback still works", async ({ page }) => {
  await login(page, ADMIN);
  const account = await createUserViaUi(page, "E2E-SsoLink");
  await logout(page);

  await page.goto("/login");
  await openStubSignIn(page);
  await continueAs(page, { name: "Name From Provider", email: account.email });
  await expectChangePassword(page, true);
  await providerLogout(page);

  await loginWithPassword(page, account.email, account.password);
  await logout(page);
  await login(page, ADMIN);
  await openUserDetails(page, account.name);
  await expect(page.getByText("SSO", { exact: true })).toBeVisible();
  await deleteUser(page, account.name);
});

test("an administrator unlinks a passwordless SSO account and its next SSO sign-in links it again", async ({ page }) => {
  const person = identity("E2E-SsoUnlink");
  await page.goto("/login");
  await openStubSignIn(page);
  await continueAs(page, person);
  await providerLogout(page);

  await login(page, ADMIN);
  await openUserDetails(page, person.name);
  await page.getByRole("button", { name: "Unlink SSO identity" }).click();
  const dialog = page.getByRole("dialog", { name: "Unlink SSO identity?" });
  await expect(dialog.getByText(/Set a password first if they must retain password access/i)).toBeVisible();
  const unlinked = page.waitForResponse(
    (response) => response.request().method() === "DELETE" && new URL(response.url()).pathname.endsWith("/sso"),
  );
  await dialog.getByRole("button", { name: "Unlink", exact: true }).click();
  expect((await unlinked).status()).toBe(204);
  await expect(page.getByText("SSO", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Unlink SSO identity" })).toHaveCount(0);
  await logout(page);

  await page.goto("/login");
  await openStubSignIn(page);
  await continueAs(page, person);
  await providerLogout(page);
  await login(page, ADMIN);
  await openUserDetails(page, person.name);
  await expect(page.getByText("SSO", { exact: true })).toBeVisible();
  await deleteUser(page, person.name);
});

test("provider logout ends the remembered provider session", async ({ page }) => {
  const person = identity("E2E-SsoLogout");
  await page.goto("/login");
  await openStubSignIn(page);
  await continueAs(page, person);

  // Remove only Lettuce's local session. The provider cookie remains, so the next attempt is silent.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("lettuce.auth.")) localStorage.removeItem(key);
  });
  await page.goto("/login");
  await page.getByRole("button", { name: SIGN_IN_WITH_OKTA }).click();
  await expect(userMenu(page)).toBeVisible({ timeout: 15_000 });

  await providerLogout(page);
  await page.goto("/goals");
  await expect(page).toHaveURL(/\/login$/);
  await openStubSignIn(page);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText(CANCELLED_ALERT)).toBeVisible();
  await openStubSignIn(page);
  await continueAs(page, person);
  await expect(page).toHaveURL(/\/goals$/);
  await providerLogout(page);

  await login(page, ADMIN);
  await deleteUser(page, person.name);
});

test("accounts with an additional role or Lettuce MFA are refused SSO", async ({ page, request }) => {
  await login(page, ADMIN);
  const roleAccount = await createUserViaUi(page, "E2E-SsoRole");
  const mfaAccount = await createUserViaUi(page, "E2E-SsoMfa");

  await page.goto(`/users/${roleAccount.id}/edit`);
  const roles = page.getByRole("combobox", { name: "Roles" });
  await roles.click();
  await page.getByRole("option", { name: "Admin" }).click();
  await page.keyboard.press("Escape");
  await Promise.all([
    page.waitForResponse((response) => response.request().method() === "PUT" && new URL(response.url()).pathname === `/api/v1/users/${roleAccount.id}`),
    page.getByRole("button", { name: "Save" }).click(),
  ]);

  const token = await apiToken(request, ADMIN);
  const mfaEnabled = await request.put(`/api/v1/users/${mfaAccount.id}/features`, {
    headers: authHeader(token),
    data: { disabledFeatures: ["TEAMS_NOTIFICATIONS"] },
  });
  expect(mfaEnabled.ok()).toBe(true);
  await logout(page);

  for (const account of [roleAccount, mfaAccount]) {
    await page.goto("/login");
    await openStubSignIn(page);
    await page.getByRole("textbox", { name: "Email" }).fill(account.email);
    await page.getByRole("textbox", { name: "Name" }).fill(account.name);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText(NOT_ALLOWED_ALERT)).toBeVisible();
    await expect(userMenu(page)).toHaveCount(0);
    await page.context().clearCookies({ name: "stub_idp_session" });
  }

  const headers = authHeader(token);
  expect((await request.delete(`/api/v1/users/${roleAccount.id}`, { headers })).status()).toBe(204);
  expect((await request.delete(`/api/v1/users/${mfaAccount.id}`, { headers })).status()).toBe(204);
});
