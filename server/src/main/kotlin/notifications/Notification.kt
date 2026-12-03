package ch.nokillswit.notifications

import ch.nokillswit.infra.paging.PageResponse
import ch.nokillswit.users.Feature
import kotlinx.serialization.Serializable

/**
 * The kind of notification, driving both the recipient's wording and its params. Values are
 * produced by feedbacks/FeedbackNotifications.kt, oneonones/OneOnOneNotifications.kt,
 * goals/GoalNotifications.kt, teamkpis/TeamKpiNotifications.kt,
 * reviews/PerformanceReviewNotifications.kt, daysoff/DaysOffNotifications.kt,
 * pulse/PulseNotifications.kt, impactlog/ImpactLogNotifications.kt,
 * sharing/ShareNotifications.kt (one `*_SHARED` / `*_SHARE_WITHDRAWN` pair per shareable kind, v4.8.0, plus the
 * mass-share summary types),
 * and the password-change paths (users/UserRoutes.kt,
 * auth/AuthRoutes.kt); the SPA renders each one in the viewer's language from
 * `notifications.event.*` keys.
 */
@Serializable
enum class NotificationType {
    FEEDBACK_REQUESTED_TO_PROVIDER,
    FEEDBACK_REQUESTED_TO_REQUESTER,
    FEEDBACK_SENT_TO_SUBJECT,
    FEEDBACK_SENT_TO_PROVIDER,
    FEEDBACK_SENT_TO_REQUESTER,
    FEEDBACK_SENT_TO_MANAGER,
    FEEDBACK_REJECTED_TO_REQUESTER,
    FEEDBACK_PICKED_UP_TO_REQUESTER,
    FEEDBACK_WITHDRAWN_TO_SUBJECT,
    FEEDBACK_WITHDRAWN_TO_REQUESTER,
    FEEDBACK_DELETED_TO_REQUESTER,
    // The lazy expiry sweep (v3.8.0 — FeedbackService.expireOverdueRequests) auto-rejecting an
    // overdue REQUESTED row; both parties are told.
    FEEDBACK_REQUEST_EXPIRED_TO_REQUESTER,
    FEEDBACK_REQUEST_EXPIRED_TO_PROVIDER,
    ONE_ON_ONE_CREATED_TO_SUBORDINATE,
    ONE_ON_ONE_CREATED_TO_MANAGER,
    GOAL_ACTIVATED_TO_SUBORDINATE,
    GOAL_DEACTIVATED_TO_SUBORDINATE,
    GOAL_ARCHIVED_TO_SUBORDINATE,
    GOAL_REOPENED_TO_SUBORDINATE,
    GOAL_PROGRESS_UPDATED_TO_SUBORDINATE,
    GOAL_PROGRESS_UPDATED_TO_MANAGER,
    TEAM_KPI_ACTIVATED_TO_MEMBER,
    TEAM_KPI_DEACTIVATED_TO_MEMBER,
    TEAM_KPI_ARCHIVED_TO_MEMBER,
    TEAM_KPI_REOPENED_TO_MEMBER,
    TEAM_KPI_VALUE_RECORDED_TO_MEMBER,
    TEAM_KPI_VALUE_CORRECTED_TO_MEMBER,
    TEAM_KPI_VALUE_REMOVED_TO_MEMBER,
    // v4.25.0: ONE summary per KPI for a data-grid save that changed two or more points.
    TEAM_KPI_VALUES_UPDATED_TO_MEMBER,
    PERFORMANCE_REVIEW_PUBLISHED_TO_SUBORDINATE,
    PERFORMANCE_REVIEW_UNPUBLISHED_TO_SUBORDINATE,
    // The v3.9.0 lifecycle-free fan-out (create/delete alike — see daysoff/DaysOffNotifications.kt).
    DAYS_OFF_CREATED,
    DAYS_OFF_DELETED,
    DAYS_OFF_CORRECTED_TO_OWNER,
    DAYS_OFF_ALLOWANCE_CHANGED,
    PULSE_CYCLE_SCHEDULED,
    PULSE_CYCLE_OPENED,
    PULSE_RESULTS_AVAILABLE,
    PULSE_CYCLE_CANCELLED,
    IMPACT_ENTRY_CREATED_TO_MANAGER,
    IMPACT_ENTRY_UPDATED_TO_MANAGER,
    IMPACT_ENTRY_DELETED_TO_MANAGER,
    CAREER_POSITION_STARTED_TO_USER,
    // Document sharing (v4.8.0, sharing/ShareNotifications.kt): one SHARED + one SHARE_WITHDRAWN
    // type per shareable area, so the feature mapping, the preference grouping and the per-noun
    // Polish wording stay precise (days-off ENTRIES are not shareable; the calendar is, since v4.11.0). The sharee hears when a
    // share starts and when it is withdrawn; the sharer hears too when someone else (the
    // document's author) withdrew it.
    FEEDBACK_SHARED,
    FEEDBACK_SHARE_WITHDRAWN,
    ONE_ON_ONE_SHARED,
    ONE_ON_ONE_SHARE_WITHDRAWN,
    GOAL_SHARED,
    GOAL_SHARE_WITHDRAWN,
    TEAM_KPI_SHARED,
    TEAM_KPI_SHARE_WITHDRAWN,
    PERFORMANCE_REVIEW_SHARED,
    PERFORMANCE_REVIEW_SHARE_WITHDRAWN,
    // Mass share (v4.10.0): ONE summary notice per sharee per batch — the per-share
    // PERFORMANCE_REVIEW_SHARED never fires for a batch's rows.
    PERFORMANCE_REVIEWS_BATCH_SHARED,
    IMPACT_ENTRY_SHARED,
    IMPACT_ENTRY_SHARE_WITHDRAWN,
    // Content-free by decision: names only the sharer and the kind of document (see
    // .claude/docs/features/succession-plans.md — the no-notifications posture's one exception).
    SUCCESSION_PLAN_SHARED,
    SUCCESSION_PLAN_SHARE_WITHDRAWN,
    // v4.11.0, the person-scoped kind: a PERSON'S days-off calendar is shared (resource id = user
    // id). Unlike succession these name the person (`{sharer, person}`); the batch type is the
    // second summary notice (calendars), linking the sharee's "Shared with me" calendar scope.
    DAYS_OFF_CALENDAR_SHARED,
    DAYS_OFF_CALENDAR_SHARE_WITHDRAWN,
    DAYS_OFF_CALENDARS_BATCH_SHARED,
    // v4.12.0, the team-scoped kind: a TEAM's pulse results are shared (resource id = team id).
    // Names the team (`{sharer, team}`); not batchable, so no summary type.
    PULSE_RESULTS_SHARED,
    PULSE_RESULTS_SHARE_WITHDRAWN,
    PASSWORD_CHANGED,
    // An administrator reactivated the recipient's deactivated account (V44). Feature-neutral and
    // locked on like PASSWORD_CHANGED; params {} (the admin is deliberately not named). Minted
    // only after the reactivation commit, when the account is active again — the one notice a
    // deactivated person's account can receive, because it is minted for an ACTIVE recipient.
    ACCOUNT_REACTIVATED,
}

/**
 * The feature each notification type belongs to — null (PASSWORD_CHANGED, ACCOUNT_REACTIVATED) = feature-neutral,
 * never filtered. Backs the per-user feature-flag exclusion in the recipient's list/total
 * (V46): rows whose type maps to a disabled feature are hidden (and uncounted) while the flag
 * is off, and reappear on re-enable — minting is never suppressed. The exhaustive `when`
 * forces every future type to pick a side.
 */
val NotificationType.feature: Feature?
    get() = when (this) {
        NotificationType.FEEDBACK_REQUESTED_TO_PROVIDER,
        NotificationType.FEEDBACK_REQUESTED_TO_REQUESTER,
        NotificationType.FEEDBACK_SENT_TO_SUBJECT,
        NotificationType.FEEDBACK_SENT_TO_PROVIDER,
        NotificationType.FEEDBACK_SENT_TO_REQUESTER,
        NotificationType.FEEDBACK_SENT_TO_MANAGER,
        NotificationType.FEEDBACK_REJECTED_TO_REQUESTER,
        NotificationType.FEEDBACK_PICKED_UP_TO_REQUESTER,
        NotificationType.FEEDBACK_WITHDRAWN_TO_SUBJECT,
        NotificationType.FEEDBACK_WITHDRAWN_TO_REQUESTER,
        NotificationType.FEEDBACK_DELETED_TO_REQUESTER,
        NotificationType.FEEDBACK_REQUEST_EXPIRED_TO_REQUESTER,
        NotificationType.FEEDBACK_REQUEST_EXPIRED_TO_PROVIDER,
        NotificationType.FEEDBACK_SHARED,
        NotificationType.FEEDBACK_SHARE_WITHDRAWN,
        -> Feature.FEEDBACKS
        NotificationType.ONE_ON_ONE_CREATED_TO_SUBORDINATE,
        NotificationType.ONE_ON_ONE_CREATED_TO_MANAGER,
        NotificationType.ONE_ON_ONE_SHARED,
        NotificationType.ONE_ON_ONE_SHARE_WITHDRAWN,
        -> Feature.ONE_ON_ONES
        NotificationType.GOAL_ACTIVATED_TO_SUBORDINATE,
        NotificationType.GOAL_DEACTIVATED_TO_SUBORDINATE,
        NotificationType.GOAL_ARCHIVED_TO_SUBORDINATE,
        NotificationType.GOAL_REOPENED_TO_SUBORDINATE,
        NotificationType.GOAL_PROGRESS_UPDATED_TO_SUBORDINATE,
        NotificationType.GOAL_PROGRESS_UPDATED_TO_MANAGER,
        NotificationType.GOAL_SHARED,
        NotificationType.GOAL_SHARE_WITHDRAWN,
        -> Feature.GOALS
        NotificationType.TEAM_KPI_ACTIVATED_TO_MEMBER,
        NotificationType.TEAM_KPI_DEACTIVATED_TO_MEMBER,
        NotificationType.TEAM_KPI_ARCHIVED_TO_MEMBER,
        NotificationType.TEAM_KPI_REOPENED_TO_MEMBER,
        NotificationType.TEAM_KPI_VALUE_RECORDED_TO_MEMBER,
        NotificationType.TEAM_KPI_VALUE_CORRECTED_TO_MEMBER,
        NotificationType.TEAM_KPI_VALUE_REMOVED_TO_MEMBER,
        NotificationType.TEAM_KPI_VALUES_UPDATED_TO_MEMBER,
        NotificationType.TEAM_KPI_SHARED,
        NotificationType.TEAM_KPI_SHARE_WITHDRAWN,
        -> Feature.TEAM_KPIS
        NotificationType.PERFORMANCE_REVIEW_PUBLISHED_TO_SUBORDINATE,
        NotificationType.PERFORMANCE_REVIEW_UNPUBLISHED_TO_SUBORDINATE,
        NotificationType.PERFORMANCE_REVIEW_SHARED,
        NotificationType.PERFORMANCE_REVIEW_SHARE_WITHDRAWN,
        NotificationType.PERFORMANCE_REVIEWS_BATCH_SHARED,
        -> Feature.PERFORMANCE_REVIEWS
        NotificationType.DAYS_OFF_CREATED,
        NotificationType.DAYS_OFF_DELETED,
        NotificationType.DAYS_OFF_CORRECTED_TO_OWNER,
        NotificationType.DAYS_OFF_ALLOWANCE_CHANGED,
        NotificationType.DAYS_OFF_CALENDAR_SHARED,
        NotificationType.DAYS_OFF_CALENDAR_SHARE_WITHDRAWN,
        NotificationType.DAYS_OFF_CALENDARS_BATCH_SHARED,
        -> Feature.DAYS_OFF
        NotificationType.PULSE_CYCLE_SCHEDULED,
        NotificationType.PULSE_CYCLE_OPENED,
        NotificationType.PULSE_RESULTS_AVAILABLE,
        NotificationType.PULSE_CYCLE_CANCELLED,
        NotificationType.PULSE_RESULTS_SHARED,
        NotificationType.PULSE_RESULTS_SHARE_WITHDRAWN,
        -> Feature.PULSE_SURVEYS
        NotificationType.IMPACT_ENTRY_CREATED_TO_MANAGER,
        NotificationType.IMPACT_ENTRY_UPDATED_TO_MANAGER,
        NotificationType.IMPACT_ENTRY_DELETED_TO_MANAGER,
        NotificationType.IMPACT_ENTRY_SHARED,
        NotificationType.IMPACT_ENTRY_SHARE_WITHDRAWN,
        -> Feature.IMPACT_LOG
        NotificationType.SUCCESSION_PLAN_SHARED,
        NotificationType.SUCCESSION_PLAN_SHARE_WITHDRAWN,
        -> Feature.SUCCESSION_PLANS
        // Career positions ride the ungated users area (v2.15.0) — feature-neutral like the
        // password notice, never filtered by a flag.
        NotificationType.CAREER_POSITION_STARTED_TO_USER,
        NotificationType.PASSWORD_CHANGED,
        NotificationType.ACCOUNT_REACTIVATED,
        -> null
    }

/**
 * Internal create input. There is no public create endpoint: notifications are generated as a
 * side-effect of other activities and minted via [NotificationService.create]. [params] carries the
 * interpolation values (party names as proper nouns) the localized message needs.
 */
@Serializable
data class Notification(
    val recipientId: UInt,
    val type: NotificationType,
    val params: Map<String, String> = emptyMap(),
    val link: String? = null,
)

@Serializable
data class NotificationResponse(
    val id: UInt,
    val recipientId: UInt,
    // Epoch milliseconds; when the notification was generated. Server-managed.
    val timestamp: Long,
    val type: NotificationType,
    val params: Map<String, String> = emptyMap(),
    val link: String?,
    val wasSeen: Boolean,
)

typealias NotificationPageResponse = PageResponse<NotificationResponse>
