// Own a disposable SSO-enabled stack for the opt-in browser journey. Refusing an occupied
// published port is intentional: this command must never reconfigure or mutate someone's shared dev stack.
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const e2eRoot = resolve(here, "..");
const repoRoot = resolve(e2eRoot, "..");
const appPort = process.env.SSO_E2E_APP_PORT ?? "18081";
const stubPort = process.env.SSO_E2E_STUB_PORT ?? "18090";
const mailpitPort = process.env.SSO_E2E_MAILPIT_PORT ?? "18025";
const teamsStubPort = process.env.SSO_E2E_TEAMS_STUB_PORT ?? "18089";
const baseUrl = `http://localhost:${appPort}`;
const stubUrl = `http://localhost:${stubPort}`;
const mailpitUrl = `http://localhost:${mailpitPort}`;
const teamsStubUrl = `http://localhost:${teamsStubPort}`;
const compose = [
  "compose", "-p", "lettuce-sso",
  "-f", "docker-compose.yaml",
  "-f", "e2e/compose.sso.yaml",
];

async function responds(url, requireSuccess = false) {
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(3_000) });
    return requireSuccess ? response.ok : response.status > 0;
  } catch {
    return false;
  }
}

async function waitFor(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await responds(url, true)) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 2_000));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

// A raw TCP bind check on the loopback address the overlay publishes to, so a non-HTTP listener
// (or one that rejects our request) still counts as occupied.
function portIsFree(port) {
  return new Promise((resolveFree) => {
    const probe = createServer();
    probe.once("error", () => resolveFree(false));
    probe.listen({ port: Number(port), host: "127.0.0.1", exclusive: true }, () => {
      probe.close(() => resolveFree(true));
    });
  });
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with ${result.status ?? "no status"}`);
}

const existing = spawnSync("docker", [...compose, "ps", "-aq"], { cwd: repoRoot, encoding: "utf8" });
if (existing.error || existing.status !== 0) {
  throw existing.error ?? new Error(existing.stderr.trim() || "Could not check the SSO Compose project");
}
if (existing.stdout.trim()) {
  throw new Error("The lettuce-sso Compose project already has containers. Stop that run before starting a new one.");
}

// Every published host port must be free before `up`: otherwise Compose fails half-way with a
// bind error and the failure looks like a broken stack instead of an occupied port.
const published = [
  ["app", appPort, "SSO_E2E_APP_PORT"],
  ["OIDC stub", stubPort, "SSO_E2E_STUB_PORT"],
  ["Mailpit", mailpitPort, "SSO_E2E_MAILPIT_PORT"],
  ["Teams stub", teamsStubPort, "SSO_E2E_TEAMS_STUB_PORT"],
];
const occupied = [];
for (const [name, port, variable] of published) {
  if ((await responds(`http://localhost:${port}`)) || !(await portIsFree(port))) {
    occupied.push(`${name} port ${port} is already in use (set ${variable} to a free port)`);
  }
}
if (occupied.length > 0) {
  throw new Error(`Cannot start the disposable SSO stack:\n  ${occupied.join("\n  ")}`);
}
let started = false;
try {
  // Mark before `up`: Compose may have created only part of the project when startup fails.
  // The finally block must still remove that partial disposable stack.
  started = true;
  run("docker", [...compose, "up", "-d", "--build"], { cwd: repoRoot });
  await Promise.all([waitFor(`${baseUrl}/readyz`, 240_000), waitFor(`${stubUrl}/healthz`, 60_000)]);
  run("npx", ["playwright", "test", "--config", "playwright.sso.config.ts"], {
    cwd: e2eRoot,
    env: {
      ...process.env,
      E2E_SSO: "1",
      E2E_BASE_URL: baseUrl,
      E2E_MAILPIT_URL: mailpitUrl,
      E2E_TEAMS_STUB_URL: teamsStubUrl,
    },
  });
} finally {
  if (started) {
    run("docker", [...compose, "down", "-v", "--remove-orphans"], { cwd: repoRoot });
  }
}
