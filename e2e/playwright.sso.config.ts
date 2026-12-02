import { defineConfig, devices } from "@playwright/test";
import config from "./playwright.config";

// The SSO runner owns a disposable Compose project. The ordinary global hooks
// manage a different stack and must never run here.
export default defineConfig({
  ...config,
  globalSetup: undefined,
  globalTeardown: undefined,
  testMatch: "sso.spec.ts",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
