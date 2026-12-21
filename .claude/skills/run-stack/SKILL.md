---
name: run-stack
description: How to run, package, and deploy the lettuce stack — docker compose, local dev (gradle + vite), local Kubernetes (OrbStack), installDist packaging, and JVM memory tuning.
---

# Running, packaging, and deploying the lettuce stack

## Packaging

Container build stages, the Dockerfile frontend, PostgreSQL, and Mailpit use verified
multi-platform registry digests. Follow `.claude/docs/container-images.md` to refresh
them; PostgreSQL references in Compose, Kubernetes, and Testcontainers move together.

The server stage copies the root/settings/module dependency locks and Gradle verification
metadata before packaging. See `.claude/docs/dependency-reproducibility.md` for updates;
do not bypass verification to make a container build succeed.

Package the server for deployment with `./gradlew :server:installDist` (output under `server/build/install/server/`, launcher `bin/server`). **Do not use `:server:buildFatJar`** — the shadow plugin collapses the duplicate `META-INF/services/org.flywaydb.core.extensibility.Plugin` descriptors and the fat JAR NPEs at startup inside Flyway's plugin registry. `installDist` keeps each dependency JAR separate, so Flyway's `ServiceLoader` discovery works exactly as under `:server:run`.

## JVM footprint tuning

JVM footprint tuning is baked into the `application {}` block in `server/build.gradle.kts` via `applicationDefaultJvmArgs` = `-XX:+UseSerialGC -Xmx256m`, so it flows into both `bin/server` (→ Docker image) and `:server:run` (the Gradle `test` task is unaffected). Measured on a 512 MiB Linux container: baseline G1 drifts **~345→410 MiB RSS** as it grows its heap, vs a steady, deterministic **~270 MiB** with SerialGC + `-Xmx256m` + the (now retired) C1-only flag (**~25% lower and predictable**); startup is ~1.6 s either way, so the win is memory, not startup. SerialGC removes G1's per-heap overhead (~75 MiB); `-Xmx256m` caps a heap that holds no large caches (drop to `192m` to trim ~25 MiB more). **C2 is on since v4.14.0 (perf FINDINGS F20):** the former `-XX:TieredStopAtLevel=1` flag saved ~50 MiB of code cache + compiler memory but cost throughput at saturation (50-VU closed loop: +67 % requests and page p50 2 081 → 1 005 ms with C2), so it was dropped; RSS with C2 on is **~270–310 MiB idle, ~400 MiB under load, 427 MiB at the 50-VU closed-loop peak** (C1-only: 268 / 330 / 337 MiB; perf baseline `2026-10-04-ce513a41`). `JAVA_OPTS=-XX:TieredStopAtLevel=1` restores the old C1-only footprint on a memory-starved host. Override per-deploy with `JAVA_OPTS`/`SERVER_OPTS` (the launcher appends both). Container ceilings: `mem_limit: 1g` in `docker-compose.yaml`, `resources.limits.memory: 1Gi` with a `512Mi` request in the rendered `k8s/templates/app-deployment.yaml` (both 512 MiB until 2026-10-29, when the v4.20.0 telemetry panel showed the working set at 75–100 % of 512 MiB for a day — RSS ~480 MiB with the heap at ~46 of 256 MiB, i.e. native memory and page cache; the heap cap stayed; the request went `320Mi` → `448Mi` in v4.14.0 and → `512Mi` then). The perf overlay mirrors the 1 GiB limit. This was evaluated instead of a GraalVM native-image migration, which the reflection/ServiceLoader-heavy stack (Ktor config modules, Flyway, Exposed, OTel, Logback, java-jwt) makes costly for little benefit on a long-running internal service.

## Environment knobs added since v4.0.2

Optional overrides (defaults from `server/src/main/resources/application.yaml`, all boot-validated; the full per-feature rationale lives in the docs named in the last column).

| Variable | Default | What it bounds | Doc |
|---|---|---|---|
| `TEAMS_REQUEST_TIMEOUT_SECONDS` | `10` | Per-request HTTP timeout of the Teams connector/Graph/token calls | `.claude/docs/features/teams-notifications.md` |
| `TEAMS_UNREACHABLE_RETRY_HOURS` | `24` | How long an unreachable Teams recipient is cached before a retry | same |
| `SHARING_RATE_LIMIT_PER_MINUTE` | `60` | Per-caller bucket on `POST /shares` and the withdraw route | `.claude/docs/features/sharing.md` |
| `SHARING_BATCH_RATE_LIMIT_PER_MINUTE` | `10` | Own per-caller bucket on `POST /shares/batch` | same |
| `SHARING_NOTIFICATION_DAILY_CAP_PER_PAIR` | blank = built-in 20 (a number is 1..1000) | Notifications per (sharer, sharee) per rolling 24 h | same |
| `ACTIVITY_ACCOUNT_RETENTION_DAYS` | `90` (0 = keep forever) | Sign-in history (`account_events`) retention | `.claude/docs/features/activity-log.md` |
| `ACTIVITY_ACCOUNT_PURGE_INTERVAL_SECONDS` | `3600` | Minimum gap between sign-in history purges (per instance) | same |
| `POSTGRES_POOL_MAX_VALIDATION_SECONDS` | `5` (1..60) | The per-acquire validation round trip | "Connection pool" in `.claude/docs/persistence.md` |
| `POSTGRES_POOL_MAX_CREATE_SECONDS` | `10` (1..600) | Creating a pooled connection (TCP + startup/auth) | same |
| `POSTGRES_CONNECT_TIMEOUT_SECONDS` | `10` | The TCP connect alone | same |
| `POSTGRES_STATEMENT_TIMEOUT_SECONDS` | `30` (0 = off, 0..3600) | PostgreSQL `statement_timeout` for every statement | same |
| `PERF_SERVER_TIMING` | blank = follow the mode (on in development, off in production; `true`/`false` pins it) | The `Server-Timing` header on AUTHENTICATED responses only (`db;dur=…;desc="stmt=N tx=M", app;dur=…`) | "Per-request DB metrics" in `.claude/docs/observability.md` |
| `PERF_SLOW_REQUEST_MS` | `1000` (1..600000) | A request at or over this wall time logs one `ch.nokillswit.perf` INFO line (always on) | same |

## Backup and restoration

Follow `.claude/docs/backup-and-restore.md` for the isolated rehearsal procedure,
verification evidence, and separate encryption-key recovery requirements. A successful
local rehearsal does not establish off-host retention or point-in-time recovery.
To replace `DATA_ENCRYPTION_KEY`, follow `.claude/docs/key-rotation.md`; the app refuses to start
when the key no longer opens the stored data.

## Okta single sign-on

Configure the provider and deployment variables from the [README](../../../README.md#sign-in-with-okta).
Restrict app assignments and configure any required provider MFA policy. Keep a working Lettuce
administrator password. The deployment template reads the OIDC secret from `lettuce-secrets`
and the public settings from `lettuce-config`. Restart the app after updating them.

Verify `GET /api/v1/login/options`, sign in as an assigned ordinary user, and sign out.
Check that the provider returns to the registered Lettuce login URL. Preserve HTTPS at the
public endpoints and configure the ingress or load balancer to omit query strings on
`/api/v1/login/sso/callback` and the provider sign-out URL from access logs. The callback query
contains a short-lived authorization code and state.

To disable the feature, set `SSO_ENABLED=false` and restart. Administrators can still unlink
accounts and set local passwords for passwordless users who need access. Before restoring a
binary predating V96, set local passwords for every retained passwordless account or restore a
compatible database backup. Older binaries assume `users.password_hash` is never null.

## Running the full stack

Choose the workflow that matches the environment:

- **One command (clone & run / demo):** `docker compose up --build` builds the SPA, builds the server, starts PostgreSQL, runs Flyway on boot, and serves everything at `http://localhost:8080` (Swagger at `/openapi`); a Mailpit mail catcher runs alongside — outbound email (password resets, welcome mails, the v2.3.0 notification mirror, v2.4.0 MFA sign-in codes) is readable at `http://localhost:8025` (API: `GET :8025/api/v1/messages`). A WireMock `teams-stub` (v4.5.0) stands in for Microsoft Teams: the compose app sends its Teams direct messages there, and they are readable in its request journal at `http://localhost:8089/__admin/requests` (mappings in `dev/teams-stub/`; see `.claude/docs/features/teams-notifications.md`). Tear down with `docker compose down` (add `-v` to drop the DB volume). The `app` service carries a compose `healthcheck` (v4.12.1: `curl` against `/healthz`, the DB-free liveness probe; `docker compose ps` shows `healthy` once JVM boot + Flyway are done). The image itself has no Dockerfile `HEALTHCHECK` — production mode redirects plain HTTP to HTTPS unless a proxy sets `X-Forwarded-Proto`, so a baked-in probe would mislabel direct `docker run`s; k8s keeps its own probes.
- **Local development (hot reload, unchanged):** `docker compose up postgres` + `./gradlew :server:run` + `cd web && npm run dev` (Vite on `:5173`, proxying `/api` → `:8080`).
- **Kubernetes (release application image):** release deployments accept only a registry-published content digest. A full commit SHA tag is useful metadata but remains mutable and is not a deployment identity. Obtain and verify the registry-reported digest after the authorized publication step, then set an operator-local variable such as `IMAGE_REF=registry.example/organization/lettuce@sha256:<verified-64-lowercase-hex-digest>`. No publication target or application digest is configured by default. Render and review the Deployment without contacting a cluster: `scripts/render-app-deployment.sh "$IMAGE_REF" > release-app-deployment.yaml`. The renderer is deterministic and fail-closed: missing values, tags (including full-commit tags), malformed or uppercase digests, local image names, and a changed template sentinel all fail without emitting a manifest. Run `scripts/test-render-app-deployment.sh` after changing the renderer or template. Validate the reviewed output against the target cluster with `kubectl apply --dry-run=server -f release-app-deployment.yaml`; after the required deployment checks and backup rehearsal, apply that same file with `kubectl apply -f release-app-deployment.yaml` and watch `kubectl rollout status deployment/app`. Never substitute or apply `k8s/templates/app-deployment.yaml` directly.

- **Kubernetes infrastructure and front door:** `kubectl apply -f k8s/` applies only the host-agnostic app Service and PostgreSQL resources — including, since v4.7.1, `k8s/postgres-networkpolicy.yaml` (PostgreSQL admits 5432 only from the app pods). Its front-door sibling `k8s/templates/app-networkpolicy.yaml` admits 8080 only from the ingress controller's pods (the reference selectors name ingress-nginx; adjust them to the controller you run) — apply it next to the Ingress; without a matching controller the app is reachable only via `kubectl port-forward` (a `hostNetwork: true` controller needs an `ipBlock` instead — see the file's header). Pod-based PostgreSQL clients (a `kubectl run … pg_dump`, a backup CronJob) are blocked by the database policy: use `kubectl exec deploy/postgres -- …` or `kubectl port-forward svc/postgres 5432` (see `.claude/docs/backup-and-restore.md`). Both need a CNI that enforces NetworkPolicy (OrbStack/k3s does: proven 2026-09-30 — front door reached the app, same- and other-namespace intruders were blocked from the app and PostgreSQL, kubelet probes kept the pod Ready). The app Deployment, Ingress, and secret examples live under `k8s/templates/`, so a directory apply cannot revert the reviewed application digest, hostname, or secrets. Create `lettuce-secrets`, `lettuce-tls`, and the `lettuce-config` ConfigMap out of band before deploying; keep the Ingress host, `MAIL_APP_URL`, and certificate SAN aligned. Render the Ingress host from `k8s/templates/app-ingress.yaml` and apply it separately. Never recursively apply `k8s/templates/`: the placeholders are deliberately unusable, and replacing an existing Secret with the committed example would make the application fail closed. Deleting `k8s/` deletes the PostgreSQL Deployment, Service, and PVC but no longer deletes the app Deployment; delete `deployment/app` separately only when teardown is intended. Deleting the PVC destroys the database because the local-path storage class uses a Delete reclaim policy. The PostgreSQL pod is hardened like the app pod (v3.11.0): it starts directly as the image's `postgres` user (uid/gid 70), read-only root filesystem, every capability dropped, `emptyDir` mounts for the socket directory and `/tmp`, and `fsGroup: 70` so a fresh PVC is writable — proven live on OrbStack, including a pod restart against a populated volume. A data directory RESTORED into the PVC as root must be `chown -R 70:70` once, or the pod crash-loops on a permission error (no data is lost).

- **Local Kubernetes proof environment:** the manifests model a TLS-terminating front door and production-mode app. Community ingress-nginx was retired in March 2026 and is only the historical local-proof reference; production must use a maintained controller or Gateway API and re-verify the proxy contract in `.claude/docs/security-details.md`. The application Deployment still requires a published, verified digest even on a local cluster. There is no local `lettuce-app:latest` exception because a Docker image ID is not a registry manifest digest. Use root Compose for clone-and-run development. The app remains a ClusterIP Service behind the front door. Its startup, readiness, and liveness probes send `X-Forwarded-Proto: https` so production HTTPS enforcement does not redirect kubelet to an unavailable pod port 443; `/healthz` is process-only and `/readyz` checks PostgreSQL. Pod-direct production checks must likewise send `X-Forwarded-Proto: https`. The Deployment runs with `KTOR_DEVELOPMENT=false`, `HTTP_BEHIND_PROXY=true`, `HTTP_PROXY_HOPS=1`, and the integration API disabled by default.

- **Temporary cluster test mutations:** e2e testing against Kubernetes requires a disposable development-mode deployment and pristine seed database. Production startup permanently neutralizes the demo accounts. If a test rehearsal mutates the Deployment with `kubectl set env`, restore production by re-applying the previously reviewed digest-pinned `release-app-deployment.yaml`, then wait for `kubectl rollout status deployment/app`. Do not restore from the template or use `kubectl rollout restart` as an image update; every release changes the rendered digest reference.

The root `Dockerfile` is a 3-stage build: (1) `node` builds `web/dist`, (2) `eclipse-temurin:21-jdk` runs `:server:installDist`, (3) `eclipse-temurin:21-jre` runtime bundles the install image **and** the built SPA, sets `WEB_STATIC_DIR=/app/web`, and runs `bin/server`. The runtime JRE matches the build stage and the Gradle toolchain (`jvmToolchain(21)`) so the app ships on the LTS JVM the test suite runs against — bump all three together to move JVMs. The runtime stage also takes two OPTIONAL build args, `LETTUCE_BUILD_VERSION` and `LETTUCE_BUILD_COMMIT` (declared after every `COPY`/`RUN` so a value change never busts a build layer; `docker-compose.yaml` passes them through `build.args`, empty = unset): the telemetry sampler records them on its `telemetry_processes` row (`.claude/docs/features/telemetry.md`), e.g. `docker build --build-arg LETTUCE_BUILD_VERSION=4.20.0 --build-arg LETTUCE_BUILD_COMMIT=$(git rev-parse --short HEAD) .`. The `app` Compose service points the `POSTGRES_*` env vars at the `postgres` service host and waits on its healthcheck. `.dockerignore` keeps build outputs / `node_modules` out of the build context; `.git` is **included** on purpose — the SPA build stage reads the commit sha/timestamp from it for the version stamp (see "Build version stamp" in `web/CLAUDE.md`).
