### Activity log (v4.9.0, V87–V90; the team-structure trail v4.18.0, V94)

A chronological, per-person log of **what that person did** — `GET /api/v1/users/{id}/activity`
(package `activity/`). Every feature already keeps a per-document history (the seven `*_events`
tables, one `EventLogTable` shape; V88/V89 add person-keyed ones for days-off and career positions, V94 a team-keyed one for team structure); nothing answered "what did this person do, in order". This
doc is the authoritative design (the last section says what shipped).

#### Decisions (user-locked 2026-10-02)

- **Actor only.** A row lives in the log of the person who ACTED — the event tables are
  actor-attributed. "What happened to me" is the notifications bell, not this log. (A days-off entry a manager records
  for a report therefore shows in the MANAGER's log.)
  System-originated events (`user_id NULL`, V80) are nobody's activity.
- **Access = self / the HR auditor / a manager in the target's transitive chain** (the chain viewer
  sees only the entries whose document they can read themselves). ADMIN gets nothing special.
  No new feature flag; the VIEWER's disabled areas are left out.
- **HR sees the target's share rows** (the endpoint is `hr.list`-audited and the succession-plan
  precedent already grants HR audit reads).
- **Forward-only history.** New persisted trails start at their deploy; nothing before it can be
  reconstructed (the OTel audit stream is not a store). Steps 1–3 need none — the seven event tables
  and `document_shares` are the history; the days-off trail (step 4, V88) is the first new persisted
  trail.

#### Query architecture — a query-time `UNION ALL`, no table

`ActivityService` builds, per request, one Exposed `UNION ALL` over the existing event table
objects. Each branch projects the same seven-column tuple, as aliases —
`(area, source, event_id, document_id, created_at, event_type, params)` — filtered on the ACTING
user (`user_id = target`) and the `createdAt` window; the union is ordered/paged/counted **in one
`suspendTransaction`** (API-LIST-001/002), then a second phase hydrates the ≤100 page rows
set-at-a-time (one query per area present, explicit joins — a table with several FKs to `users`
makes an implicit join ambiguous: `EventLog.listFor` was switched to an explicit LEFT JOIN on
`user_id` for the same reason). Why not a `user_activity` table: dual-write plus a backfill, and
every future params-rewriting migration would owe a second copy. Why not a VIEW: `ALTER/DROP
COLUMN` on any referenced column would need drop-and-recreate choreography in every later
migration.

- **The pin (the plan's first task).** `ActivityUnionPinTest` proves, against the real
  Testcontainer, that Exposed 1.5's set operation renders `ORDER BY` over the OUTPUT ALIASES,
  honours `limit`/`offset`, answers `count()` over the union, and that the chain predicate's id set
  binds as ONE `= ANY(?)` array. The pinned behaviour held, so the **VIEW contingency was not
  needed**. If a future Exposed upgrade breaks any of it, the fallback is a migration-owned
  `CREATE VIEW` over the same SELECTs queried through a plain `Table`; nothing above the service
  would change.
- **One branch.** Exposed has no one-branch set operation, so a lone branch is paired with its own
  `WHERE FALSE` twin — same rows, one code path. Of the twelve areas, the seven document areas and
  DAYS_OFF contribute an event branch plus the two share branches (created/withdrawn — never fewer
  than three; DAYS_OFF carries the calendar's share rows since v4.11.0), the share-only
  PULSE_TEAM_RESULTS area (v4.12.0, pulse has no event trail) contributes exactly two (the share
  branches), and CAREER_POSITION, ACCOUNT and TEAM_MEMBERSHIP are a single branch each: `area=CAREER_POSITION` /
  `area=ACCOUNT` / `area=TEAM_MEMBERSHIP` exercise the twin today (an area the viewer has disabled answers an empty page
  without a query; every area has a branch).
- **V87 indexes.** `(user_id, created_at)` on each of the seven event tables turns every branch
  into one index range scan (`user_id` is nullable since V80 — a NULL actor is never in the
  range), plus the partial `document_shares(withdrawn_by, withdrawn_at)` index for the share-withdrawal
  rows (step 3).
- **Deep offset pages** over the union are accepted at this app's scale.

#### Entry shape and order

`ActivityEntry { id, createdAt, area, eventType, params, documentId, link, details, subjectUserId,
subjectUserName }` (the last two name the person a person-scoped row concerned; nullable
fields are always encoded as explicit nulls).

- **`id` is a synthetic string** `<AREA>:<SOURCE>:<id>` (SOURCE `EVENT`,
  `SHARE` or `SHARE_WITHDRAWAL`; id = the event's or the share's id).
  A union row has no scalar id; the string is the stable unique key.
- **Order is total: `createdAt DESC, area, source, eventId DESC`** — the id's own components. The
  only sortable field is `createdAt` (default `-createdAt`; ascending reverses the WHOLE key — the
  tiebreak directions flip with it, so ascending is the exact reverse of the default). This is
  a registered deviation from API-LIST-003 (see the rulebook's known-gaps register).
- `area` = twelve values: the seven document `ShareableResourceType` names (so `link` is the sharing
  adapter's `viewPath`), `PULSE_TEAM_RESULTS` (v4.12.0 — share rows only, no event trail), plus
  `DAYS_OFF` (person-scoped, step 4; it also carries the `DAYS_OFF_CALENDAR` share rows, v4.11.0 — the
  nine `ShareableResourceType` names project onto areas through the exhaustive `activityArea` `when`,
  so there is no `DAYS_OFF_CALENDAR` area), `CAREER_POSITION` (person-scoped, step 5), `ACCOUNT` (step 6) —
  declared up front (the OpenAPI enum is append-only; every one of them produces rows) — and, appended in v4.18.0, `TEAM_MEMBERSHIP` (the team-keyed team-structure trail, V94).
- **`params`** is the event's content-free map, the same one the document's History tab renders
  (localized client-side by dispatching `area` + `eventType` to the existing describers). The goal
  progress comment and every other encrypted column are **never read** by this service — the union
  carries only the event type and params, and the label queries only plaintext title/party columns
  (the sharing snapshot vocabulary: FEEDBACK `{provider, subjects}`, ONE_ON_ONE
  `{manager, subordinate, meetingDate}`, GOAL `{title, subordinate}`, TEAM_KPI `{title, team,
  type}`, PERFORMANCE_REVIEW `{subordinate, startMonth, endMonth}`, IMPACT_LOG_ENTRY
  `{title, author, periodStart, periodEnd}`, SUCCESSION_PLAN `{person, owner}`). Unlike a share's
  snapshot these labels are the document's CURRENT ones, read at request time — which is exactly
  why they are withheld when the viewer can no longer read the document.

#### Access and visibility

`requireActivityRead` (`authz/Guards.kt`): **self → HR → transitive chain → 403**. Route order:
shape 400s → unknown/soft-deleted target 404 (a deactivated target stays
readable) → guard. HR is audited as `hr.list` resource `activity` with `targetUserId` (+ `area`
when pinned); HR reading their OWN log is self access and is not audited — and, **since the
security audit (LOW-1), it is also NOT an HR-privileged read**: the HR role gets no wider view of its
own log than anyone (an earlier design handed HR the full view there; reversed).

- **Self mode** lists EVERY own row, but `details` and `link` are null when the self viewer can no
  longer read the document in their own right: the fact that they acted is theirs, the document's
  current title is not. Implemented by `ActivityVisibility` — one SQL predicate per area, each
  written next to (and mirroring) the `authz/Guards.kt` read guard with the HR role stripped (the
  sharing "own right" definition), selected as a `CASE` boolean in the label query of the ≤100 page
  rows. The viewer's transitive subordinate set is computed once per request and bound as one
  array. A soft-deleted document is never readable.
- **Chain mode** (a manager in the target's transitive chain): a row is listed ONLY if the document
  is one the viewer can currently read in their OWN right — the same `ActivityVisibility`
  predicate, applied as the WHERE of each union branch (the branch joins the parent document, and
  `teams` for KPIs), so hidden rows are never listed or counted and `total` is exact (hide, never
  redact: the viewer must not learn that the report touched a document they cannot open). The
  viewer's own party roles count (a document the viewer authored is theirs), skip-level managers
  follow the transitive chain, DRAFT goals/reviews and undelivered feedback stay private to their
  author pair, KPIs follow the current-manager derivation (the manager and the chain above at any
  status, live members past DRAFT), journal entries and succession plans follow the OWNER's chain.
  The chain set is computed once per request and bound as one array. **Deliberately excluded:**
  share-granted reads (shares are never a list scope) and the days-off teammate grant (calendar
  parity for one entry is no reason to list a colleague's actions).
- **HR mode** (HR on ANOTHER person's log, audited) shows every row with labels and links (a deleted
  document's link answers 404, the share-list precedent). HR on their OWN log is plain self mode.
- **The viewer's disabled areas** are not added to the union, so `total` stays honest; an `area`
  filter naming one answers an empty page (never 400). Uniform for every role, HR included.
- **Guard authors:** any change to a document read guard must update the matching predicate in
  `ActivityVisibility.kt` — the guard is the oracle and `ActivityVisibilityParityTest` enforces it:
  for every shareable area it runs the SQL predicate (end to end through the service, chain mode
  AND self mode) against `adapter.read(id) != null && guard(role-stripped viewer, doc)` over a
  seeded matrix (statuses × party / chain / skip-level / team member / outsider / requester
  visibility / multi-recipient feedback / soft-deleted documents and teams), and fails on any
  disagreement; a new `ShareableResourceType` without a matrix fails its exhaustiveness check.

#### Share rows (step 3)

Two more union branches read `document_shares` (V87's partial `(withdrawn_by, withdrawn_at)` index
serves the second): `SHARE` — a share the person CREATED (actor = `sharer_id`, dated `created_at`,
eventType `SHARE_CREATED`) — and `SHARE_WITHDRAWAL` — a share the person WITHDREW (actor =
`withdrawn_by`, dated `withdrawn_at`, `SHARE_WITHDRAWN`). The log is actor-only, so an AUTHOR who
withdraws a report's share has the withdrawal row in THEIR log (params `byAuthor: "true"` plus
`sharer`), while the sharer keeps only the creation row. The row's `area` is the share's
`resource_type` (the enum NAME — a stored type this build does not know is filtered by the
enabled-types list, the open-set rule; viewer-disabled areas are excluded just like event rows).
Synthetic ids `<AREA>:SHARE:<shareId>` / `<AREA>:SHARE_WITHDRAWAL:<shareId>`. The union's params
column is `{}` for these branches: the page's share rows are hydrated set-at-a-time from
`document_shares` joined to both parties — `sharee` (and `sharer`) are **live display names**
(a rename shows), `expiresOn` when set, while `details` is the share's **stored creation-time
snapshot** (never a live lookup, so a lapsed share cannot leak the document's later title). `link`
is the adapter's `viewPath`, always present on a share row.

Visibility: self and HR (decision 2, `hr.list`-audited) see every share row; a CHAIN viewer sees a
share row only when the viewer is the document's AUTHOR and the document is not soft-deleted
(`ActivityVisibility.authoredShares` — the per-type SQL twin of each adapter's `isAuthor`: provider /
stored `manager_id` / owner / the KPI team's current manager or the chain above / **a days-off
calendar's PERSON only** (v4.11.0 — a chain manager sees a calendar share row only when they ARE the
person)) — the
`GET /shares?view=document` rule, so the document's subject and a non-author manager never learn of
a share. Share-granted reads grant nothing here. `ActivityVisibilityParityTest` checks the author
predicate against `adapter.isAuthor` (with `read != null`) for every area.
**Pulse team results (v4.12.0)** have their own share-only area `ActivityArea.PULSE_TEAM_RESULTS` (= the type name; pulse has no event trail, so no `EventSource`, `readable` is `Op.FALSE`, `factsFor` empty): a share row carries the team id as `documentId` and `{team}` in `details`, and a chain viewer sees it only as the team's current manager or the chain above (the `authoredShares` twin of `TeamService.managesTeamOrChain`). SPA: the row is worded with the `activity.shareNoun(Of).PULSE_TEAM_RESULTS_named` nouns from the snapshot's `team` ("Shared the pulse survey results of AAA with Ben"), labelled by `documentLabel`, and opens `/pulse?tab=results&team={id}` (`shareOpenPath` — the server `link` is the sharee's "Shared with me" view, so a non-sharee viewer is re-targeted); the area filter is gated by `PULSE_SURVEYS`. Tests: `ActivityLogTest` (area, snapshot, link, area filter, author/chain visibility, HR, gated area), `ActivityVisibilityParityTest` (the team matrix; exhaustive over every `ShareableResourceType`).

#### Days-off rows (step 4, V88 `days_off_events`)

**Calendar share rows (v4.11.0).** The DAYS_OFF area also carries the SHARE rows of the days-off
CALENDAR kind (`ShareableResourceType.DAYS_OFF_CALENDAR.activityArea = DAYS_OFF`, `ActivityArea.DAYS_OFF.shareType
= DAYS_OFF_CALENDAR` — no new area): unlike the area's event rows, a share row has a `documentId` (the
person's user id), a `link` (the sharee's destination — the SPA re-targets it for the sharer) and the
`{person}` snapshot in `details`, and `hydrate` takes the share branch before the person-scoped one.
Visibility is `authoredShares`, not `personScoped`: self and HR see every row, a chain viewer only when
THEY are the calendar's person (the author), never a mere chain manager. `ActivityVisibility.readable(DAYS_OFF)`
stays `Op.FALSE` — it is only applied to document areas' event rows, never reached for this area.
`ActivityVisibilityParityTest` checks the share rows of this area against `adapter.isAuthor` (its
event rows stay with the person-scoped test below).

A PERSON-scoped area: the eighth event table is keyed on the person the action concerns
(`owner_id`) with the actor in `user_id`, so the union branch filters `user_id = target` like every
other and the log row lives in the ACTOR's log — a manager recording leave for a report has the row,
naming the report; an employee's self-create is in their own log. The branch has no parent document:
the union's `document_id` column carries the concerned person's id, which the entry exposes as
`subjectUserId` (+ the LIVE name in `subjectUserName`); `documentId`, `link` and `details` are null
(the frozen facts — dates, type, pool id, days, `onBehalf` — are in the self-describing `params`;
days-off has no per-entry page). Pool-kind and holiday registry actions (ADMIN) are out of scope.

Visibility: self and HR see every row; a CHAIN viewer sees a row iff the person concerned is the
viewer or in the viewer's transitive chain (`ActivityVisibility.personScoped`, the owner-in-chain
rule) — **no status or soft-delete rule**: the trail is a person-scoped record, so a since-deleted
entry's or correction's events stay listed for the chain (`ENTRY_DELETED` is the point). The days-off
teammate grant (calendar parity for one entry) is deliberately not consulted. The viewer's DAYS_OFF
flag gates the area like every other. Parity is pinned by `ActivityVisibilityParityTest` against the
real chain walk (`isInManagementChain`), since days-off has no sharing adapter to be the oracle.

#### Career-position rows (step 5, V89 `career_position_events`)

The same person-scoped shape as days-off, ungated by any feature flag (the career area has none):
`CareerPositionEvents` is the ninth event table (`owner_id` = the person whose timeline was
touched, `user_id` = the acting chain manager), the branch has no parent document, the row lives in
the ACTOR's log and names the concerned person in `subjectUserId`/`subjectUserName`, and chain
visibility is the same owner-in-chain rule (`ActivityVisibility.personScoped`, parity-tested against
`isInManagementChain` together with days-off). Types `POSITION_CREATED` / `POSITION_UPDATED`
(change-only deltas) / `POSITION_DELETED`; params carry dates, the entry ids and their display
names FROZEN at mint time (see "Activity trail" in the career section of `dictionaries.md` for the
decision, the seniority-privacy confirmation and what mints nothing — account deactivation's
position-closing stamp). No `link`/`details`: the SPA derives `/users/:id/career` from
`subjectUserId`.

#### Team-structure rows (v4.18.0, V94 `team_structure_events`)

`TEAM_MEMBERSHIP` is the log of **team-structure actions** — all ADMIN-only writes (`teams.md`): the
eleventh event table, keyed on the TEAM the action concerns (`team_id`; `user_id` = the acting admin,
nullable per V80), forward-only from the V94 deploy (V93's period rows carry no actor). **Actor-only,
owner decision (2026-10-14):** a change shows in the log of the admin who made it, never in the log of
the person it concerned — the affected person's own history is the Teams page's History section
(`GET /users/{id}/team-history`), so no exception to the actor-only rule was needed. The routes append
ONE event after each commit and `audit("team.…")` line (`TeamStructureEventService`,
`teams/TeamStructureEvents.kt`, pure builders): `TEAM_CREATED`, `TEAM_UPDATED` (change-only: rename /
manager handover / roster delta; a PUT changing none mints nothing), `TEAM_DELETED`, `MEMBER_ADDED`,
`MEMBER_REMOVED`, `MEMBERSHIP_CREATED|UPDATED|DELETED`, `MANAGER_PERIOD_CREATED|UPDATED|DELETED` (the last
two groups change-only). Params are ids, ISO dates and **name snapshots** frozen at mint time (`team`, and
`member`/`manager`/`managerFromName`/`managerToName` beside their ids; several people as comma-joined ids
plus `…Names`) next to the change-only `…From`/`…To` deltas — the full vocabulary is in the OpenAPI
`ActivityEntry.params` description. The names come from the service result where it already has them, else
from ONE extra two-statement read (`TeamStructureEventService.names`) per mutation — none of it on a
measured list/read path, so no `QueryBudgetTest` row changed.

The union branch is **open**: `EventSource(TEAM_MEMBERSHIP, TeamStructureEvents, parent = null, open = true)`
adds no chain predicate, because team structure is readable by every authenticated user. So a chain viewer,
HR and the admin themselves all list every row of the target's log, nothing is withheld or redacted, and
there is no feature flag to gate the area (teams have none). The entry carries `documentId` = the team id and
`link` = `/teams/{id}/history`, **null when the team is soft-deleted for an own-right or chain viewer** (the page and `GET /teams/{id}` answer 404 for a deleted team) but kept for the HR auditor (`EVERYTHING` — the deleted-document precedent: its link answers 404); the soft-delete flags come from ONE batched `TeamRecords` read per page, issued only when the page holds team rows, so no `QueryBudgetTest` row changed; `details` and
`subjectUser*` are null (the params are self-describing). `ActivityVisibility.readable` answers `FALSE` for the
area like the other event-only areas (never reached). Pinned by `ActivityVisibilityParityTest` (every viewer, every
mode lists every row, whichever team), `ActivityLogTest` (the admin's rows, the lead/member's empty logs, chain, HR,
area filter, deleted team — link null for own/chain, kept for HR — ungated), `TeamStructureEventsTest` (each route) and `TeamStructureEventMintingTest`.

#### Sign-in rows (step 6, V90 `account_events`)

`ACCOUNT` is the account's own sign-in history: `SIGNED_IN {mfa}` (v4.23.0: a sign-in through the identity provider carries `{sso: "true"}` instead — SSO skips email MFA — and the SPA renders it as "Signed in with SSO"; the OpenAPI activity description documents the param) where `users.last_login_at` is
stamped (the non-MFA login success and the MFA code exchange — never refresh, the MFA challenge, a
failure, a lockout or a deactivated 403) and `SIGNED_OUT` on `/logout`; **no IP, no user agent**
(`AccountEventService`, `activity/`). Owner = actor = the log's own user, so the row carries no
`documentId`/`link`/`details` and no `subjectUser*` (self-evident), and `EventSource(ACCOUNT,
parent = null)` reuses the person-scoped chain predicate (`owner_id` in the viewer's chain ∪ self —
the guard has already required the target in the chain). Ungated by any feature flag. Audience =
the `lastLoginAt` audience: self, chain, HR. **Best-effort**: the write and its purge never fail a
login/logout, and the retention purge is launched fire-and-forget on the Application scope (off the
request path; service-level tests run it inline through `scope = null`). `SIGNED_OUT` is recorded only
when the sign-out reaches the server with a live access token (an idle/expired session's is not), so a
`SIGNED_IN` without a `SIGNED_OUT` is normal. **Retention (decision 3):** the one PURGED trail — rows older than
`activity.accountRetentionDays` (default 90, 0 = forever) are hard-deleted on the write path,
throttled by `activity.accountPurgeIntervalSeconds` (default 3600, 0 = every write), both
boot-validated (`SecurityConfigTest`); the DELETE runs in bounded batches (`purgeBatchSize`, default
5000 rows per short transaction, looping until a batch deletes nothing — v4.12.1, so a large backlog
never hits `statement_timeout`; `AccountEventTest` pins it with a batch size of 2); registered as a soft-delete exception in `persistence.md`
and detailed in "Sign-in history" in `security.md`. Note for tests: every test person's setup
login (`authedClient`) now mints a `SIGNED_IN` row, so assertions about "authored nothing" or an
area set exclude `ACCOUNT` (`ActivityLogTest.docAreas`).

#### Tests

`ActivityLogTest` (the access matrix, seven areas with labels, deleted/KPI-member
readability, the chain section — skip-level goal/feedback/review/KPI/impact/succession visibility,
hidden rows not counted, an ex-chain manager 403, HR + audit, ADMIN/peer 403, 404/deactivated,
paging totals, the order/tiebreak with
injected equal timestamps, filters and bounds, disabled areas, shape-400-before-gate),
`ActivityVisibilityParityTest`, `ActivityUnionPinTest`, the `hr.list` case in `AuditTest`; the
shared `EventLog` mechanics stay
covered by `EventLogTest`.

#### SPA (steps 7–8)

Three flavors of one component (`components/ActivityFeed.tsx`): **My activity** (`/activity`, the
caller's own log — ungated nav leaf in My work + a whirlwind stop; persisted key `activity.own`), a
**report's** log (`/users/:userId/activity`, key `userActivity.managed` — reached from the person
card's Profile "Activity" button — on the card grids where `career` is (the managed view, plus HR
viewers), on UserDetails only for a direct report; the card of the signed-in person routes to
`/activity`) and the **HR auditor's** (key `userActivity.audit`; reached from the User details Audit
block, which now always renders for HR because the activity drill-down is ungated). **The flavor
follows the viewer's role, not `?mode` alone**: HR is checked before the chain server-side, so an
HR viewer of someone else's log always gets the auditor title/hint and the audit settings key (and
the card links carry `mode=audit`). The page asserts no relationship itself: the server's
`403` (a peer opening the URL) renders "You don't have permission to view this activity log." Wording
is client-side and subject-free (`utils/describeActivity.ts`, dispatching to the per-area
describers in `utils/<area>EventText.ts`); see `web/docs/activity-log.md`. e2e:
`activity-log.spec.ts` (throwaway cast: own log, manager sees the sign-in but not the undelivered
draft, HR sees all, the rows appear for the manager once the feedback is sent, a peer is refused).

#### Status — complete

- **Server (steps 1–6):** V87 indexes and the union read model; chain-viewer visibility and its
  parity test; share rows; the days-off (V88), career-position (V89) and sign-in (V90, 90-day
  retention) trails.
- **SPA and release (steps 7–8, in force):** the own/report/audit pages, the person-card and Audit
  block entry points, the nav leaf and tour stop, the e2e journey and the v4.9.0 changelog entry.
  History starts at the v4.9.0 deploy for days-off, career and sign-ins (forward-only); the
  document trails reach back as far as the documents' own histories.
