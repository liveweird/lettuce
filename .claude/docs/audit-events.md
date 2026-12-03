### Audit events

The catalog of every audit event emitted today (moved verbatim from `.claude/docs/observability.md`, which keeps the helper, the marker and the rules). Each bullet is one `audit("area.event", …)` call site or a family of sibling events. **A new security-relevant mutation or denial path emits an `audit(...)` event AND gets a line here in the same commit.**

#### Authentication and sessions

- `login.success` / `login.failure` (with `reason`) / `login.lockout` / `login.rejected_locked`
- `login.sso_success` (userId, outcome: existing/linked/created) / `login.sso_failure` (reason, `ip` — the same source as `login.failure`'s — and, where available, userId, email, provider subject and host)
- `logout` (SSO provider sign-out can also report `sso` as redirected, unsupported or unavailable)
- `refresh.rejected` (with `reason`)
- `password.changed` / `password.change_denied`
- `password_reset.requested` / `password_reset.throttled` / `password_reset.unknown_email` / `password_reset.deactivated` (deactivated account silently skipped) / `password_reset.completed` / `password_reset.send_failed`
- `login.mfa_challenge` / `login.mfa_success` / `login.mfa_failure` (with `reason`: unknown_challenge/expired/wrong_code/too_many_attempts/user_gone; also `ip` since checkup #36/C6 — the `login.failure` sibling field, missing from the other reasons until then) / `login.mfa_send_failed` / `login.mfa_unavailable` / `login.mfa_throttled` (with `ip`/`email`/`userId` — checkup #36 Tier D: the account already has `security.mfa.maxPendingChallenges` live pending challenges, so no new one is minted and no email sent) (the v2.4.0 email-MFA flow — never the code itself)

- `password_reset.sso_only` records a skipped reset for a passwordless user (email and userId).

#### Authorization

- `authz.denied` (every 403, with method/path/caller — emitted by the `StatusPages` handlers for `ForbiddenException` and for an `ItemizedProblemException` with status 403, i.e. the team-KPI batch save; the latter adds `resourceIds`, the comma-joined ids of the denied KPIs, ids only)

#### Users

- `user.sso_linked` (userId, issuerHost and `subject` — the provider subject) / `user.sso_unlinked` (byUserId, targetUserId, host and deleted). Automatic provisioning records `user.created` with `via=sso`.
- `user.sso_email_approval_changed` records administrator approval or revocation and automatic clearing after an email change (byUserId, targetUserId and approved).

- `user.created` (also once per mass-import row) / `user.deleted` / `user.updated` (name/email changes, with `nameFrom`/`nameTo`, `emailFrom`/`emailTo` deltas only when they changed — email is the login identifier; the pre-v2.15.0 `careerPathFrom/To`-style entry-id deltas are historical — career changes moved to the `career_position.*` events) / `user.deactivated` / `user.reactivated` (the V44 reversible account disable; since v2.17.0 also `careerPositionId` + `careerPositionEndDate` on deactivate / `careerPositionId` on reactivate — only when a final career position was actually closed/reopened, omitted otherwise) / `user.roles_changed` (comma-joined sorted `from`/`to` sets, `""` = none) / `user.features_changed` (the V46 per-user feature flags — byUserId/targetUserId + comma-joined sorted `from`/`to` disabled sets, `""` = none; emitted only on an actual change)
- `user.email_notifications_changed` (the V51 email-mirror opt-out — byUserId/targetUserId + boolean `from`/`to`; emitted only on an actual change)
- `user.language_changed` (the V61 per-user language, v2.21.0 — byUserId/targetUserId + `from`/`to` codes; emitted only on an actual change)
- `user.notification_preferences_changed` (the V84 per-type/per-channel notification preferences, v4.0.0 — byUserId/targetUserId + sorted `from`/`to` `TYPE:CHANNEL` sets, `""` = none; emitted only on an actual change)
- `users.imported` (batch summary: totals per status)

#### HR auditor reads

- `hr.read` / `hr.list` (the HR auditor's cross-user reads — see `.claude/docs/authorization.md`; ids only, never content; since v2.25.0 `hr.read` also covers resource `careerPositions` — the career-timeline GET — and since v2.36.0 resource `impactLog` (the impact-log entry/events GETs; `hr.list` covers its `view=user` auditor list) and since v2.42.0 resource `successionPlans` (the plan/events GETs — events since v2.46.0; `hr.list` covers its `view=user` auditor list) and since v3.24.0 resources `teamKpis` (with `teamId` when a filter pins teams — the sorted comma-joined ids since v4.13.0) and `daysOffBudgets` — the two v3.24.0 auditor list views — and since v3.25.0 resource `daysOffCalendar` (the org-wide calendar scope, with `teamId` when narrowed — comma-joined likewise) and since v4.3.0 the `view=all` sweep on performance-reviews rides the SAME resource name as its `view=user` sibling, `performanceReview`, with `periodId` when a filter pins one period. Since v4.9.0 `hr.list` also covers resource `activity` (the HR read of another person's activity log, `GET /api/v1/users/{id}/activity` — `byUserId`, `targetUserId`, and `area` when the request pinned one; HR reading their OWN log is self access and emits nothing). **Registered exception**: the seniority and last-login values HR sees on the OPEN users/teams-members lists (the v2.25.0 field-level ride-along) are deliberately NOT audited — a per-page-load event for one metadata field would be noise, not signal; the record-level timeline read is the audited surface)

#### Teams

- `team.created` / `team.updated` (with `managerFrom`/`managerTo` and `membersAdded`/`membersRemoved` deltas only when they changed — team mutations shape the management chain and hence feedback read scope; since v4.17.0 a handover also carries `managerPeriodId`, the manager period now covering today) / `team.deleted` (v4.17.0: `membershipsEnded`, `futureRowsRemoved` — the deletion day closes the dated structure) / `team.member_added` (`membershipId`, `startDate` = today, `reopened: true` when a period removed earlier the same day was reopened) / `team.member_removed` (`endDate` = yesterday, or `hardDeleted: true` when the period started today)
- `team.membership_created` / `team.membership_updated` / `team.membership_deleted` and `team.manager_period_created` / `team.manager_period_updated` / `team.manager_period_deleted` (v4.17.0 — an ADMIN edits the dated team structure through the sub-resources; since v4.18.0 every one of the eleven `team.*` events above is also mirrored into the `team_structure_events` activity trail, V94, with name snapshots — the trail's `TEAM_UPDATED` is change-only (a PUT changing none of name/manager/roster mints no event, and it carries `nameFrom`/`nameTo`) while the `team.updated` audit line fires on EVERY PUT; byUserId/teamId/membershipId|periodId/memberUserId|managerId, the dates, change-only `…From`/`…To` deltas — nothing minted for a PUT that changes nothing — plus `mergedIntoPeriodId`/`absorbedByPeriodId` when a manager period merged into a neighbour, and `removedPeriodIds` (comma-joined) on the three manager-period events when an automatic equal-manager merge deleted other rows; ids and dates only)

#### Admin-managed content

- `alert.created/updated/deleted` (admin-authored broadcast content)
- `template.created/updated/deleted`
- `dictionary.updated` (with the dictionary name + added/renamed/removed counts — one event per successful whole-document save)
- `review_period.created` / `review_period.deleted` (the admin-managed review-period timeline; with the month bounds on create)
- `public_holiday.created` / `public_holiday.deleted` (the admin-managed holiday registry; with the date on create)

#### Days off

- `days_off_correction.created` / `days_off_correction.updated` / `days_off_correction.deleted` (v2.4.1 — a manager mutates a subordinate's paid-leave entitlement; byUserId/targetUserId/correctionId/year/operation/days deltas, never the encrypted comment)
- `days_off.recorded` (v2.29.0 — a manager records a days-off entry on a report's behalf; chain-wide since v2.33.0; byUserId/targetUserId/requestId/type/`poolTypeId` (v3.2.0, null for UNPAID)/startDate/endDate/days)
- `days_off.deleted` (v3.9.0 — the days_off.cancelled successor, the request/approval lifecycle dropped: the owner or a chain manager soft-deletes an entry; byUserId/targetUserId/requestId/type/`poolTypeId`/startDate/endDate/days)
- `days_off.allowance_changed` (v2.32.0 — a chain manager sets/changes a user's paid days-off allowance; byUserId/targetUserId/`poolTypeId` (v3.2.0 — the pool kind; a fresh extra-pool grant is this event with no `allowanceFrom`)/`allowanceFrom` only when previously set/`allowanceTo`; emitted only on an actual change — the pre-v2.32.0 `user.updated` `allowanceFrom/To` deltas and `user.created` `allowance` field are historical)
- `days_off_pool.archived` (v3.2.0 — a chain manager archives a user's extra paid pool; byUserId/targetUserId/poolId/poolTypeId/allowance)
- `days_off_pool_type.created` / `days_off_pool_type.updated` / `days_off_pool_type.archived` (v3.2.0 — ADMIN curates the paid pool kinds registry; byUserId/poolTypeId, `name` + `carriesOver` on create, `nameFrom/To` + `carriesOverFrom/To` deltas only when changed on update — plus `grantsAffected`, the active-grant count a carry-over flip recomputed (v3.2.1) — `name` + the cascaded `grantsArchived` count on archive)

#### Document sharing

- `share.created` (v4.8.0 document sharing — byUserId/shareId/shareeId/resourceType/resourceId/`expiresOn`, `role` always `sharer`, `notified` — false when the per-(sharer, sharee) daily notification cap swallowed the SHARED notice, the share still exists; never document content) / `share.withdrawn` (byUserId/shareId/sharerId/shareeId/resourceType/resourceId, `role` = sharer|author, `wasActive` — false when the share had already expired and was stamped silently, `notified` — false when the sharee-facing notice was silent (already expired, or swallowed by the per-pair daily notification cap; the sharer's own copy on an author withdrawal is never capped); shares are never written to the documents' `*_events` histories) / `share.batch_created` (v4.10.0 mass share — ONE event per `POST /shares/batch`, never per-share `share.created`: byUserId/batchId (null when nothing was created)/resourceType/comma-joined resourceIds + shareeIds, the four counts, forbidden/notFound resource ids, `expiresOn`, `notifiedShareeIds`; ids only)

#### Career positions

- `career_position.created` / `career_position.updated` / `career_position.deleted` (v2.15.0 — a chain manager mutates a user's career timeline; byUserId/targetUserId/positionId always, plus `startDate` + the set entry ids on create, `startDate` on delete, and `startDateFrom/To`/`careerPathFrom/To`-style deltas on update — ids, never values)

#### Integration API

- `integration_client.created` / `integration_client.revoked` (v3.0.0 — admin key management; byUserId/clientId, name on create — never key material)
- `integration.request` (every executed integration GraphQL request: clientId/clientName/operationName/rootFields — never query text or variables) / `integration.auth_failed` (with `reason`: missing_or_malformed/unknown_or_revoked — the API answer stays a uniform 401)

#### Pulse

- pulse set (v2.0.0): `pulse_cycle.scheduled` / `pulse_cycle.updated` (date deltas only when changed) / `pulse_cycle.opened` (participantCount) / `pulse_cycle.closed` (responseCount) / `pulse_cycle.cancelled` (fromStatus) and `pulse_settings.updated` (deltas) — pulse HR reads ride `hr.read` with resources `pulseResults`/`pulseComments`/`pulseParticipation`/`pulseTrend` (`pulseComparison` existed v2.10.0–v2.12.0 and `pulseTrendComparison` v2.11.0–v2.14.0 only — historical rows may carry them).

#### Notes on deltas and what is not audited

The `user.updated` deltas also cover, since v2.19.0, the unique id (`uniqueIdFrom`/`uniqueIdTo` — the event fires on a unique-id-only change too); `user.created` carries `uniqueId` when set (v2.19.0) and `language` when non-default (v2.21.0) — its pre-v2.15.0 career ids are historical. Feedback mutations are NOT in this list — `feedback_events` is their dedicated per-record trail.
