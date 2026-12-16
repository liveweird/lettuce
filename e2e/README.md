# E2E (Playwright, blackbox)

Browser end-to-end tests that treat the app as a **blackbox**: they drive a real Chromium against
the whole stack (SPA + server + Flyway + Postgres) served single-origin at `http://localhost:8080`
by `docker compose`. This package is fully isolated from `web/` — it imports none of the app source
and only speaks HTTP/DOM.

## Run

```bash
cd e2e
npm install
npm run install:browsers      # one-time: download Chromium
npm test                      # brings the stack up (docker compose), runs specs, tears it down
npm run test:sso              # opt-in: owns a disposable SSO stack + local stub IdP
```

- `global-setup.ts` starts `docker compose up -d --build` and waits for `:8080` — **unless a stack
  is already running there**, which it reuses (fast local iteration: keep `docker compose up` or a
  local `WEB_STATIC_DIR=… ./gradlew :server:run` going and just run `npm test`). `global-teardown.ts`
  only runs `docker compose down -v` if setup started the stack.
- Requires Docker. Override the app target with `E2E_BASE_URL` and the Mailpit API target with
  `E2E_MAILPIT_URL` (default `http://localhost:8025`). For an isolated stack exposing Mailpit on
  port 18025 alongside the app on 18080, run
  `E2E_BASE_URL=http://localhost:18080 E2E_MAILPIT_URL=http://localhost:18025 npm test`.
- **A TLS target with a self-signed certificate** (the local ingress proof in the `run-stack`
  skill): `E2E_BASE_URL=https://lettuce.<ip>.nip.io E2E_INSECURE_TLS=1 npm test` — the flag sets
  `ignoreHTTPSErrors` for the browser and `NODE_TLS_REJECT_UNAUTHORIZED=0` for the helpers' plain
  `fetch`. The target must run in **development mode with pristine seeds** (a production boot
  disables the demo users for good), and the three Mailpit specs skip unless something answers on
  the configured `E2E_MAILPIT_URL` — point it at that target's mail catcher, or at an unreachable
  address to skip those specs.
- **SSO is deliberately separate from the ordinary suite.** `npm run test:sso` uses alternate
  loopback ports (app `18081`, Mailpit `18025`, Teams stub `18089`, OIDC stub `18090`; Postgres is
  not published on the host at all — `15432` belongs to the `lettuce-perf` stack), starts the base compose file plus
  `e2e/compose.sso.yaml` as the disposable `lettuce-sso` project, runs only `sso.spec.ts`, and
  removes the project and volumes afterward. The overlay uses the committed dependency-free
  provider in `e2e/stub-idp/`; it never needs or contacts a real Okta tenant. Ordinary `npm test`
  skips this spec unless `E2E_SSO=1`, so standard CI and the default demo on `8080` remain
  untouched. Override an occupied alternate port with `SSO_E2E_APP_PORT`,
  `SSO_E2E_MAILPIT_PORT`, `SSO_E2E_TEAMS_STUB_PORT`, or `SSO_E2E_STUB_PORT`; the runner checks
  every published port before `up` and names the occupied ones instead of failing half-way.

Two Docker-free static gates ride every spec change (2026-08 — run both before merging, like
the web package's lint/knip):

```bash
npm run typecheck             # tsc --noEmit — Playwright only TRANSPILES TS, it never checks it
npm run check:scenarios       # spec ↔ scenario parity: files exist, test() titles == headings
```

`check:scenarios` enforces the same-commit rule below mechanically (both directions, orphan
files included); `accessibility.spec.ts` is its one registered skip — the parameterized-title
carve-out in [`scenarios/README.md`](scenarios/README.md).

## Parallel execution

The suite runs on **4 workers by default** (`E2E_WORKERS` overrides; `E2E_WORKERS=1` restores the
old fully-serial behavior). The serial unit is the **spec file** (`fullyParallel: false` — some
files' tests are order-dependent, e.g. `users-import`); different files run concurrently. That is
only sound because **every spec file owns its server-side state exclusively** — the standing rule
for any new or edited spec:

- **`sso.spec.ts` is outside this pool.** It runs only through `npm run test:sso`, on its OWN disposable `lettuce-sso` stack (own database, own ports), never on the shared dev/e2e stack, so it shares no state with the four-worker suite and needs no ownership rows here; ordinary `npm test` skips it unless `E2E_SSO=1`. Its throwaway accounts use unique marker names and are deleted by the spec itself.
- **Shared read-mostly actor**: `Manager CCC` signs in from `goals.spec.ts` (the skip-level chain create), `kudos.spec.ts`, and `pulse.spec.ts` — none of them mutates CCC's own account/team state, so no collision exists today; a future spec giving Manager CCC owned mutable state must check these three first.
- **Feedbacks**: each file owns its provider × recipient pairs outright (the server's per-recipient no-duplicate rule since v3.1.0 — a draft from P naming X blocks every other open P→X draft, whatever the other recipients) — the server
  409s a create while an *open* (DRAFT/REQUESTED) duplicate exists, and identically-worded bell
  cards collide. Current ownership: delivery = (AAA One ← AAA Two), provide = (AAA Two + AAA Three ← AAA One — one two-recipient draft),
  lifecycle-rest = (AAA Two ← Manager AAA), hr = (AAA Three ← Manager AAA), manager-oversight =
  (AAA One ← Manager AAA, created directly as SENT — no open window), triage = the two
  self-requested (AAA One/Two ← Manager AAA) triples, third-party = (AAA One ← AAA Three, req.
  Manager AAA), kudos = (AAA Three ← AAA Two, created
  directly as SENT — no open window). Pick an unclaimed triple or a throwaway.
- **Impact-log journals are per-owner state**: `impact-log.spec` exclusively owns AAA Two's
  journal (entries deleted in-test with an API `afterEach` fallback); a future spec touching
  impact-log rows must pick another owner or a throwaway.
- **Bells**: presence asserts on a seed account's bell must be text-filtered
  (`notificationCard`); *count/badge/mark-all-as-seen* asserts belong only on a **throwaway**
  recipient (`notifications.spec` is the template) — seed bells receive concurrent traffic.
- **Global documents/registries have one writer file each**: dictionaries — `dictionaries.spec`
  edits `seniority-levels`, `user-career.spec` edits `career-paths`; review periods —
  `performance-reviews.spec` (plus three CONDITIONAL fresh-database writers that append one period
  only while the whole timeline is empty: `performance-reviews-tutorial.spec`, `list-layout.spec`
  and `mass-share.spec`); public holidays + the paid-leave pool kinds ("E2E Pool") + AAA
  Two's days-off/pools/allowances/corrections — `days-off.spec`; templates — `templates.spec`
  (unique names).
- **Residue sweep + the marker contract (v2.34.0)**: `global-setup.ts` sweeps PREVIOUS runs'
  throwaway entities off the shared volume before any worker starts (`sweep-residue.ts` —
  soft-deletes teams whose name contains `E2E`, then users whose email contains `e2e`; teams
  first, so deleted managers don't strand org-chart nodes). The contract cuts both ways: every
  e2e-created user's EMAIL must contain `e2e` (the `createUserViaUi` derivation guarantees it)
  and every e2e-created team's NAME must contain `E2E` — and nothing that must SURVIVE runs may
  ever be named that way. Un-sweepable residue (dictionary values, closed/cancelled pulse
  cycles, cancelled days-off rows) is known-inert and stays.
- **`alerts.spec` and `pulse.spec` each run in their own project phase after everything else**
  (config `dependencies`, chained: chromium → alerts → pulse): an active alert overlays the
  header for every worker, and a pulse cycle sprays notifications at EVERY user's bell while the
  one-non-terminal-cycle registry is global. `pulse.spec` exclusively owns that registry — it
  sweeps stranded SCHEDULED/OPEN cycles at the start (admin API cancel) and leaves the registry
  terminal; every run accretes one CLOSED (+ one CANCELLED) cycle on the shared DB, so its
  results asserts pin the current cycle, never cycle #1. Any new spec minting globally-visible
  state joins a phase like these.
- Artifacts must be unique-named (`uniqueText`) and list asserts filter- or sort-anchored — never
  bare page-1 assumptions.

## What's covered

**Separate desktop visual pilot (24 approved baselines; automatic PR comparisons):**
[`visual/tests/lists.spec.ts`](scenarios/visual/lists.md) defines the original 12 screenshot comparisons for
member Received/Provided feedback, all four read-only dictionaries, the administrator dictionary
editor, and selected Polish/dark desktop states at 1280/1440px. It owns only isolated browser
fixtures and `visual/` build/report directories, never server state. It does not run through the
ordinary E2E config. The historical v4.15.2 set is preserved separately. On 2026-10-04 the owner replied **“Approved”**
to the stage 1 gallery, approving 18 v4.15.3 images (the prior 12 plus six Dashboard/Users/Teams
images), across 15 visual tests including three sidebar geometry tests. Stage 2 adds six approved
forms/detail images, bringing the current set to 24 images across 21 visual tests. The **Desktop visual**
quality job compares them on PRs and master pushes. See [the image gallery](visual/review.html) and
[visual/README.md](visual/README.md) for findings, run recipes and approval/activation steps.
The stage 2 batch adds six approved forms/detail views in
[`visual/tests/forms.spec.ts`](scenarios/visual/forms.md), with isolated fixture state and no API writes.
See [the forms review](visual/forms-review.md). Stage 3 is parked at the owner's request; the
[expansion plan](visual/expansion-review.md) tracks the staged coverage.


Real user journeys, prioritizing the feedback lifecycle (which validates the POST-action verb
endpoints through the UI). **Each spec's full design lives in its scenario file under
[`scenarios/`](scenarios/README.md)** — versioned natural-language test-design artifacts (actors,
owned state, numbered steps, expected outcomes). **A new or behaviorally changed test lands with
its scenario file and its line below in the same commit** — this list is the coverage map, the
scenario file is the design.

- [`accessibility.spec.ts`](scenarios/accessibility.md) — axe WCAG A/AA smoke: login + 27 authed pages (incl. the kudos/feedback/days-off create forms, `/feature-flags`, the v2.36.0 impact-log pair, the v2.42.0 succession pair, the v3.0.0 `/integration-clients`, and the v3.2.0 `/days-off-pools` registry) + the two v3.3.0 chrome states (the open notifications panel, the collapsed icon rail); no waived rules since the v3.3.0 colour pass.
- [`activity-log.spec.ts`](scenarios/activity-log.md) — the per-person activity log (v4.9.0) on a throwaway employee/manager/peer/HR cast: the employee's own "My activity" (sign-in + draft feedback), the manager's view of the report's log from the subordinates card (sign-in listed, the undelivered draft hidden), the HR auditor's view from the Audit section (everything), the manager seeing the feedback rows once it is sent (subject of a delivered feedback), and a peer getting no Activity button and the permission message at the URL.
- [`alerts.spec.ts`](scenarios/alerts.md) — admin broadcast alert: banner, hide/re-show, deactivate, delete (own serial phase).
- [`auth.spec.ts`](scenarios/auth.md) — login / logout / invalid credentials.
- [`back-navigation.spec.ts`](scenarios/back-navigation.md) — the v4.6.0 return navigation: a dashboard team badge returns to its tab, a team opened from the org chart keeps its origin through a roster person and the per-person feedback list, the team KPI list keeps the My teams origin of its team page, and a create screen's Cancel returns to where it was opened from (read-only, no non-GET request).
- [`changelog.spec.ts`](scenarios/changelog.md) — the bundled release history renders versioned entries in EN and PL (PL leg on a throwaway user — the switch persists server-side).
- [`dashboard-my-teams.spec.ts`](scenarios/dashboard-my-teams.md) — the My teams tab, team-details drill-down round-trip, non-manager empty state.
- [`days-off.spec.ts`](scenarios/days-off.md) — entries with no approval lifecycle (v3.9.0 — every entry is active the moment it's created), the manager-set yearly allowance on the drill-down (v2.32.0 — the admin edit page lost the field), the owner-or-chain-manager Delete right, the create/delete notification fan-out to the owner's whole team + their direct manager (a teammate's bell, not just the manager's), calendar, budgets + corrections, the manager's kept on-behalf recording (v2.29.0, no longer "auto-accepted"), the paid pools (v3.2.0): the admin's pool-kind registry, the manager's Add pool grant + archive on the drill-down, and an entry booked from the extra pool via the Type picker, and the calendar/Team-tab `includeIndirect` widening to an indirect chain manager, with the report's team badge (v3.13.0).
- [`days-off-tutorial.spec.ts`](scenarios/days-off-tutorial.md) — the "How days off work" guided tutorial (v3.16.0): the manager's 12-step and the non-manager's 9-step read-only walk (the calendar-scope step is everyone's since v4.11.0), landmark order, and the return to the Days off page with the caller's own days-off total unchanged.
- [`dictionaries.spec.ts`](scenarios/dictionaries.md) — the whole-list dictionary editor (add/reorder/rename, multilingual — EN required, translations optional), read-only EN fallback, and compact aligned rows across all four dictionaries in EN/PL at desktop/mobile widths, including long values and translation popovers.
- [`error-handling.spec.ts`](scenarios/error-handling.md) — the SPA's failure surfaces under injected network faults (the suite's first `page.route` interception specs, v2.34.0): load-error alerts, save-error inline alerts, and the refresh transient-vs-rejected split.
- [`feature-flags.spec.ts`](scenarios/feature-flags.md) — per-user feature flags end to end + the per-feature screen's team bulk toggle.
- [`feedback-delivery.spec.ts`](scenarios/feedback-delivery.md) — the receiving side: draft invisibility, Received list, bell deep link.
- [`feedback-lifecycle-rest.spec.ts`](scenarios/feedback-lifecycle-rest.md) — create-as-SENT, provider draft delete, History/Lifecycle tabs.
- [`feedback-provide.spec.ts`](scenarios/feedback-provide.md) — provide → draft → send → withdraw (entry via the /feedback New-feedback button + the multi-recipient picker — AAA Two + AAA Three, v3.1.0; the view page names both).
- [`feedback-request-third-party.spec.ts`](scenarios/feedback-request-third-party.md) — manager requests feedback about a subordinate from a third party; requester message rides along; the v3.8.0 expiration-preset picker sets a deadline the provider sees before deciding.
- [`feedback-request-triage.spec.ts`](scenarios/feedback-request-triage.md) — ask → accept → send; and reject.
- [`feedback-tutorial.spec.ts`](scenarios/feedback-tutorial.md) — the "How feedback works" guided tutorial (v3.14.0): the manager's 12-step and the non-manager's 9-step read-only walk, landmark order, and the return to the Feedback page with no non-GET API request issued during the walk (totals are not a safe oracle — parallel specs write feedback as Manager AAA).
- [`goals.spec.ts`](scenarios/goals.md) — the goal lifecycle, PLAN milestones, chain-manager visibility, the skip-level chain create (v2.33.0), notifications, the dirty-form navigation guard — a sidebar click held by the discard confirm (v3.6.0).
- [`goals-tutorial.spec.ts`](scenarios/goals-tutorial.md) — the "How goals work" guided tutorial (v3.15.0): the manager's 12-step and the non-manager's 6-step read-only walk, landmark order, and the return to the Goals page with the walker's own goal total unchanged.
- [`tutorials-menu.spec.ts`](scenarios/tutorials-menu.md) — contextual header help on every sidebar destination, with the full role-filtered library exclusively in the account menu. Covers unchanged feature-tutorial labels and gates, cross-route Goals/Succession launches, nested-route help dialogs, the three-step Shared and two-step My activity walks over their real controls, no API writes, focus restoration, and narrow-screen modal behavior.
- [`hr.spec.ts`](scenarios/hr.md) — the HR auditor reads a private draft via the Audit section + the guarded career timeline (2026-08) + all four remaining drill-downs (reviews, days off incl. the read-only paid-leave budget, impact log, succession — v3.24.0) + the team-KPI auditor entry points (the All-teams tab and the team-details link, v3.24.0) + the org-wide calendar scope (v3.25.0); admin gets no audit surface; plus a read-only smoke on the seeded `hr@lettuce.local` demo account (v4.1.0) reaching the Audit section with no admin surface; plus a read-only walk of the org-wide `/performance?tab=managed` "Everyone (auditor)" reports scope and all three pulse tabs (Results/Trend/Participation) for a relationship-less HR account (v4.3.0).
- [`i18n.spec.ts`](scenarios/i18n.md) — language switch in the account menu (native names) on a throwaway user, persisted across reload AND re-login (the v2.21.0 server-side sync).
- [`impact-log.spec.ts`](scenarios/impact-log.md) — the accomplishment journal (v2.36.0): owner creates/edits/deletes with History, the manager reads via My subordinates' journals and the person-card Impact-log drill-down (v2.38.0).
- [`integration-clients.spec.ts`](scenarios/integration-clients.md) — the v3.0.0 integration API: admin mints a show-once key, a machine client reads via GraphQL, revoke kills it, non-admins see nothing.
- [`kudos.spec.ts`](scenarios/kudos.md) — a kudo created from the wall's New kudo screen (recipient picker, visibility pinned Public) lands there for a non-party.
- [`lists.spec.ts`](scenarios/lists.md) — shared list plumbing: filters, sort toggle, page size.
- [`list-layout.spec.ts`](scenarios/list-layout.md) — responsive list regression: long/multi-party feedback in EN/PL at 1440/1280/1024/390, long Users/Teams values and paired-feedback tabs, narrow sorting and actions, retained local calendar scrolling, plus the Team's-performance matrix fitting a 1280px laptop with no scroll in EN/PL (v3.11.1 rotated rating headers) while its rating pills still render their digits unclipped (v3.25.1) and no status pill splits a word (v4.3.1), and a dashboard subordinate card's "Last review" dot+period staying on one line at 1440px (v4.x).
- [`manager-oversight.spec.ts`](scenarios/manager-oversight.md) — the My team feedback tab and the per-user two-way screen.
- [`mfa.spec.ts`](scenarios/mfa.md) — opt-in email MFA at login incl. the five-failure attempt cap + fresh-challenge recovery (Mailpit-gated).
- [`navigation.spec.ts`](scenarios/navigation.md) — shell navigation: the in-shell 404 catch-all, the legacy performance redirects, the dashboard Peers tab (2026-08 audit round); the page title and heading focus after a keyboard navigation, and the pinned person column of a wide table (v4.21.0).
- [`notification-preferences.spec.ts`](scenarios/notification-preferences.md) — the v4.0.0 per-type in-app/email preference matrix: muting one type mints no bell row while an unmuted type still arrives, the master "Send me emails" switch round-trips and greys out the email column while off, and the admin-for-another-user branch.
- [`teams-notifications.spec.ts`](scenarios/teams-notifications.md) — the v4.5.0 Microsoft Teams channel against the compose `teams-stub` (WireMock): the opt-in per-user flag reveals the Teams preferences column, a locked-type notification arrives as a direct message in the stub journal, and an uninstalled-app user (403) gets none while the bell row still lands (stub-gated).
- [`notifications.spec.ts`](scenarios/notifications.md) — bell mechanics: badge, seen/unseen, mark all, delete.
- [`one-on-ones.spec.ts`](scenarios/one-on-ones.md) — documenting 1:1s, action-item carry-over, subordinate notification, the measured pin that the read-only document's action items render as a table, not stacked cards, at desktop width (v3.25.2), the managed list's "Latest 1:1 only" filter narrowing a pair's two live meetings down to the newest, and the edit screen's "New 1:1" button saving in-progress notes (Save and continue) before landing on the create screen with the same person locked in; and the "Open action items" tab (v4.19.0; everyone's since v4.24.0) listing a fresh action item — first on the report's side (no Meetings picker, the row opening the read-only view), then on the manager's — the manager's Open-meeting link landing on the editor, and the item dropping off the refreshed list once resolved and saved.
- [`one-on-ones-tutorial.spec.ts`](scenarios/one-on-ones-tutorial.md) — the "How 1:1 meetings work" guided tutorial (v3.18.0): the manager's 14-step and the non-manager's 7-step read-only walk (since v4.24.0 the non-manager's includes the Open action items tab), landmark order, and the return to the 1:1 meetings page with no non-GET API request issued during the walk.
- [`impact-log-tutorial.spec.ts`](scenarios/impact-log-tutorial.md) — the "How the impact log works" guided tutorial (v3.19.0): the manager's 12-step and the non-manager's 9-step read-only walk, landmark order, and the return to the Impact log page with no non-GET API request issued during the walk.
- [`team-kpis-tutorial.spec.ts`](scenarios/team-kpis-tutorial.md) — the "How team KPIs work" guided tutorial (v3.20.0): the manager's 15-step and the team member's 8-step read-only walk, landmark order, and the return to the Team KPIs page with no non-GET API request issued during the walk.
- [`pulse-tutorial.spec.ts`](scenarios/pulse-tutorial.md) — the "How pulse surveys work" guided tutorial (v3.21.0, the first three-audience walk): the admin's 11-or-12-step (computed from whether the admin manages a team), the manager's 8-step, and the team member's 7-step read-only walks, landmark order, and the return to the Pulse surveys page with no non-GET API request issued during the walk.
- [`succession-tutorial.spec.ts`](scenarios/succession-tutorial.md) — the "How succession plans work" guided tutorial (v3.22.0, the ninth and last feature-area tutorial): the manager's 13-step and the non-manager's 5-step read-only walk, landmark order, and the return to the Succession plans page with no non-GET API request issued during the walk.
- [`sharing.spec.ts`](scenarios/sharing.md) — document sharing (v4.8.0) on a throwaway provider/subject/sharee trio: the provider shares a sent feedback with an end date from the view page, the sharee follows the bell notification to a read-only view (banner, no Share/Withdraw) and finds it on the Shared screen, the provider withdraws from the dialog, and the sharee's Active-filtered list is empty with the direct URL refused.
- [`sso.spec.ts`](scenarios/sso.md) — opt-in OIDC SSO through the committed stub provider: JIT account creation and deep-link restoration, linking an existing password account without losing password fallback, admin unlink/relink of a passwordless identity, provider-session logout, and refusal for additional-role or Lettuce-MFA accounts. Runs only with `npm run test:sso` on its disposable stack.
- [`mass-share.spec.ts`](scenarios/mass-share.md) — mass sharing of performance reviews (v4.10.0) on a throwaway manager/two-reports/sharee cast: the manager follows Team's performance → "Share reviews…", narrows by team, "Select all matching", shares both DRAFT reviews with an end date in one dialog ("New shares: 2"), the sharee gets ONE summary bell card to the Shared screen with two Active rows and reads one read-only ("Shared with you by", no Share button), the manager withdraws that one from the review's Share dialog, and the sharee's Active-filtered list keeps only the other. (An empty period timeline is filled once by ADMIN as a precondition.)
- [`days-off-sharing.spec.ts`](scenarios/days-off-sharing.md) — days-off calendar sharing (v4.11.0) on a throwaway manager/two-reports/sharee cast: the manager shares one report's calendar from the row's Share icon on the managed calendar (a chain manager sees the pool's name on the cell), the sharee follows the bell card to the "Shared with me" scope (row highlighted, "Shared by", the absence as plain "Paid" — pool name redacted, entry read refused), the manager mass-shares both from the team tab's "Share calendars…" page (R1 already shared and left unchanged, "New shares: 1"), the sharee gets ONE summary card and lists both, then the report — the calendar's author — withdraws the manager's share from their own row's Share dialog and the sharee's scope keeps only the other.
- [`org-chart.spec.ts`](scenarios/org-chart.md) — the org-chart canvas and its drill-downs, plus the v2.40.0 team collapse/expand (cascading fold of a hidden member's own subtree), and (v4.17.0) the "As of" date: a past day (`?asOf=`) still draws the seed teams, flags itself with the badge and Today button, and Today resets the URL.
- [`password-reset.spec.ts`](scenarios/password-reset.md) — the Forgot-password flow (neutral answers, working new password; Mailpit-gated).
- [`performance-reviews.spec.ts`](scenarios/performance-reviews.md) — review periods, the full review lifecycle, Distribution + Quadrants views.
- [`performance-reviews-tutorial.spec.ts`](scenarios/performance-reviews-tutorial.md) — the "How performance reviews work" guided tutorial (v3.17.0): the manager's 14-step and the non-manager's 7-step read-only walk (since v4.24.0 the non-manager's includes the Open action items tab), landmark order, and the return to the Performance page with no non-GET API request issued during the walk (a fresh database's empty period timeline is filled once by ADMIN as a precondition).
- [`pulse.spec.ts`](scenarios/pulse.md) — the pulse cycle end to end: schedule/open/fill/monitor/close/results/trend/cancel (own serial phase); plus the results-sharing leg (v4.12.0): a respondent member shares the AAA card with a throwaway outsider who reads the same numbers under "Shared with me" via the bell (no comments, no Share button), and Manager CCC (author via the chain) withdraws the share.
- [`succession.spec.ts`](scenarios/succession.md) — succession plans (v2.42.0): create for a report (criticality/risk sliders since v2.44.0), nominate a successor with the modal-created linked development goal, the under-bench cue, the one-primary confirm-demote on a second PRIMARY nomination (v2.43.0), the Review screen's Complete-review stamp + Close warning (v2.44.0), the gap filled-flag tick + strikethrough (v2.45.0), the History tab's localized event trail (v2.46.0), the person-card Succession-plan button on the owner's subordinates grid (v2.47.0), invisibility to the seat's person, close (read-only) + list-row delete.
- [`team-kpis.spec.ts`](scenarios/team-kpis.md) — the team-KPI lifecycle, data points + graph, member notifications, the v2.26.0 member data entry (add row live, lifecycle withheld), the v2.41.0 target direction (at-most flip, "≤" target render, per-value Vs-target deltas), and the v4.25.0 journey (tick two KPIs, enter data for both in one grid with one batch save, one summary notification per KPI for the team, both on one comparison chart with Back keeping the ticks, axe-clean).
- [`teams.spec.ts`](scenarios/teams.md) — team CRUD, roster edits, admin-only manager reassignment; plus the v4.17.0 dated structure on a throwaway team and three throwaway users: the History page (one Current manager row, a back-dated manager period, a past membership, then both deleted through their confirms), the admin's own activity log listing both changes under the v4.18.0 Team membership area, the person's Team history on `/users/:id/teams` (memberships and teams managed), and the org chart as of a past day showing the then-manager and then-member (and the team tagged "(deleted)" afterwards).
- [`telemetry.spec.ts`](scenarios/telemetry.md) — the ADMIN telemetry panel (v4.20.0): after the sampler's first sample and database measurement (awaited through the API) the admin opens it from the user menu and reads Memory (limit-agnostic: a container limit or "No limit", the heap) and Database (the pool "n of 20", the database size, the Users row count); the open panel and its expanded sections survive a reload and close with their own button; a regular user has no menu item and a hand-stored open flag shows nothing; an axe scan of `<main>` and the panel's `<aside>` with every section open, un-waived (read-only, no owned state).
- [`templates.spec.ts`](scenarios/templates.md) — template CRUD + Insert into the feedback editor.
- [`tour.spec.ts`](scenarios/tour.md) — the guided tour's landmark order as manager (21 steps) and admin (20, or 21 when the shared database makes that account a manager), starting from Quick app tour in the account-menu Tutorials library. The walk stays on the starting page.
- [`user-career.spec.ts`](scenarios/user-career.md) — the career-position timeline, the v2.39.0 past-insert backfill (taken-date + date-neighbor sameness notes), Career page + Team pyramid + time slider, dictionary rename propagation, the v2.25.0 self/chain/HR read privacy (no career link on manager cards; direct URL refused).
- [`user-details.spec.ts`](scenarios/user-details.md) — the read-only user-details card in every relationship flavor + the Teams membership view.
- [`user-edit.spec.ts`](scenarios/user-edit.md) — admin creates (password reveal) and renames a user.
- [`users-admin.spec.ts`](scenarios/users-admin.md) — roles, password reset vs self-change, deactivate/reactivate, delete.
- [`users-import.spec.ts`](scenarios/users-import.md) — submits a mass CSV import from the main content; re-import yields duplicates.
- [`welcome-email.spec.ts`](scenarios/welcome-email.md) — create-with-email: the welcome mail's password signs in (Mailpit-gated).

Specs log in with the seeded accounts (`admin@lettuce.local`, `manager-aaa@…`, `aaa-one/two/three@…`,
the development-mode `hr@lettuce.local` HR demo account, all password `changeme`), capture created ids from API responses so they act on their own rows, and
use unique content — so they don't depend on a clean database or absolute counts. Mutating specs
(rename/role/password/delete) only ever touch throwaway users they create through the UI; seeded
accounts are never mutated. The onboarding tour is suppressed via an init script (see
`tests/helpers.ts`).

### Logging in

`helpers.login()` has two paths. For a **seeded account with the seed password** it mints a session
over the API and writes the five `lettuce.auth.*` localStorage keys the SPA itself persists
(`sessions.ts`) — equivalent to having driven the form, minus the typing, a navigation, and the
stored-language application (only the real form/refresh path runs `persistSession`, which applies
`LoginResponse.language` to the UI — v2.21.0; language-sensitive journeys must use
`loginWithPassword()`). A full run does ~90 logins. The session is minted **per call**, not cached: `logout()` revokes
both tokens server-side, so a session reused across specs would be a revoked one (the app then
shows "You've been signed out"). If an injected session doesn't authenticate, the helper falls back
to a real login — slow, never wrong.

Everything else takes `loginWithPassword()`, the real form driver: any throwaway user, and any call
passing an explicit password. That keeps the specs whose subject *is* a credential honest —
`users-import` (the imported one-time password), `password-reset` (the new password), `users-admin`
(reset / self-changed / deactivated / deleted accounts), `performance-reviews` and `hr` (generated
passwords), and `feature-flags` (the fresh login is what proves the flags took effect).
`auth.spec.ts`'s "log in and log out" calls `loginWithPassword` explicitly — it exists to exercise
the form. Development stacks also lift the per-IP login bucket
(`security.rateLimit.loginPerMinute`, 1000/min in development vs 10/min in production), so the
remaining real logins aren't throttled either.

## Deliberately not covered

- **Login lockout (429)** — five failed logins would lock a seeded account for 15 minutes in the
  shared database and poison the rest of the run. Covered by `LoginThrottleTest` /
  `LoginLockoutTest` (server).
- **Token refresh / expiry (clock-driven)** — real expiry needs clock control; covered by
  server tests and the `web/src/api/api.test.ts` unit tests. The browser-side refresh
  BEHAVIOR (transient failure keeps the session, rejection signs out) IS covered since
  v2.34.0 by `error-handling.spec.ts`, which forces the refresh path via `page.route`
  interception instead of waiting out the token.
- **The authz / visibility matrix** — exhaustively covered by `AuthorizationTest` (server); E2E
  asserts only user-visible consequences (a draft hidden from its subject, notification links).
- **`DRAFT → WITHDRAWN` (abandon a draft)** — a valid backend transition with no UI affordance
  (the editor offers Delete instead), so it cannot be exercised through the browser.
- **Dark-mode rendering** — the account menu's theme items are unit-tested and the palette is theme-owned
  (`web/src/theme.ts`); the ordinary E2E suite does not compare screenshots. The separate desktop
  visual pilot compares an approved dark dictionary baseline in PR CI.
- **Cross-browser / visual automation** — the ordinary suite runs Chromium, with no device-emulation
  project or screenshot comparison; the separate desktop pilot above runs screenshot comparisons in PR CI.
  `list-layout.spec.ts` checks responsive geometry and
  control reachability at desktop and mobile viewport widths in English and Polish. Accessibility gets
  the `accessibility.spec.ts` axe smoke (see above) — every WCAG 2.0/2.1 A+AA rule un-waived since v3.3.0 (`color-contrast` included).

Reports/artifacts land in `playwright-report/` and `test-results/` (git-ignored).

## Performance pass (not part of the suite)

`e2e/perf/*.perf.ts` + `playwright.perf.config.ts` are the **front-end performance runner** — real Chromium timings of
the SPA against the **perf stack** (`perf/run.sh up|restore`, `http://localhost:18080`), run with `npm run perf` or
`perf/run.sh web <screen>`. It is a measurement tool, not a test suite: it lives outside `tests/` (so
`check:scenarios` neither wants nor sees it — only `npm run typecheck` covers it), has its own config with **no
globalSetup/teardown** (the e2e one would `docker compose up` the dev project; this one fails fast unless a *local*
`PERF_BASE_URL` answers `/readyz`), `workers: 1`, `retries: 0`, and mints its sessions over the API
(`perf/session.ts`, `sessionEntries`) instead of `helpers.login()`. Never run it together with the e2e suite, the server
suite or a k6 run (they contend on CPU). Output, the metrics and the matrix: "Front end" in
`.claude/docs/performance.md`. `PERF_SMOKE=1 PERF_BASE_URL=http://localhost:8080` is the harness self-check against the
dev stack's seed accounts (the numbers mean nothing there).
