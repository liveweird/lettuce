import { Group, Paper, Skeleton, Text, ThemeIcon, Tooltip } from "@mantine/core";
import {
  IconClipboardText,
  IconHeartRateMonitor,
  IconInbox,
  IconInfoCircle,
  IconMessage2,
  IconTargetArrow,
  IconUsersGroup,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { hasFeature } from "../api/session";
import { getDashboardSummary } from "../api/dashboard";
import { formatIsoDate } from "../utils/datetime";
import classes from "./DashboardHero.module.css";

const signedDelta = (delta: number) => (delta > 0 ? `+${delta}` : String(delta));

// One stat tile: sentence-case label, semibold proportional-figure value, a light brand icon.
// The whole tile is a link to the screen the number comes from — text stays in text tokens.
function StatTile({
  label,
  value,
  to,
  icon,
  hint,
  actionable = false,
}: {
  label: string;
  value: string;
  to: string;
  icon: React.ReactNode;
  /** Draws attention to a task the user can act on now, without changing its semantics. */
  actionable?: boolean;
  /** Optional comment shown as a hover tooltip on a hint icon after the value — never a
   * visible sub-line, so every tile keeps the same height. Dimmed on purpose: the trend is
   * a fact, not an error state. */
  hint?: string;
}) {
  return (
    <Paper
      component={RouterLink}
      to={to}
      withBorder
      radius="md"
      p="sm"
      className={classes.tile}
      data-actionable={actionable || undefined}
    >
      <Group gap="sm" wrap="nowrap" align="center">
        <ThemeIcon
          variant={actionable ? "filled" : "light"}
          size={34}
          radius="md"
          className={classes.icon}
        >
          {icon}
        </ThemeIcon>
        <div className={classes.content}>
          <Text size="xs" c="dimmed" className={classes.label}>
            {label}
          </Text>
          <Group gap={6} wrap="nowrap" align="center">
            <Text fw={650} lh={1.15} className={classes.value}>
              {value}
            </Text>
            {hint != null && (
              <Tooltip label={hint}>
                <IconInfoCircle
                  size={16}
                  color="var(--mantine-color-dimmed)"
                  role="img"
                  aria-label={hint}
                />
              </Tooltip>
            )}
          </Group>
        </div>
      </Group>
    </Paper>
  );
}

/**
 * The Dashboard's at-a-glance row: personal, actionable counts for everyone plus two manager
 * tiles (gated on having direct reports; the reviews tile additionally needs a review period
 * covering today). One caller-scoped query; renders skeletons while loading and NOTHING on
 * error or malformed data — the hero must never break the dashboard (the AlertsBanner rule).
 */
export default function DashboardHero() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? "en";
  const { data, isLoading } = useQuery({
    queryKey: ["dashboardSummary"],
    queryFn: getDashboardSummary,
    staleTime: 60 * 1000,
  });

  if (isLoading) {
    return (
      <div className={classes.grid} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} radius="md" className={classes.skeleton} />
        ))}
      </div>
    );
  }
  if (data == null || typeof data.pendingFeedbackRequests !== "number") return null;

  const isManager = data.directReports > 0;
  // Per-user feature flags (v1.53.0): a tile hides with its feature — the summary endpoint
  // itself stays ungated, so the counts are present but deliberately unrendered.
  const showReviews = isManager && data.currentPeriodId != null && hasFeature("PERFORMANCE_REVIEWS");
  const showFeedback = hasFeature("FEEDBACKS");
  const tiles = [
    showFeedback ? (
      <StatTile
        key="requests"
        label={t("dashboard.hero.pendingRequests")}
        value={String(data.pendingFeedbackRequests)}
        to="/feedback?tab=provided"
        icon={<IconMessage2 size={20} aria-hidden="true" />}
        actionable={data.pendingFeedbackRequests > 0}
      />
    ) : null,
    hasFeature("GOALS") ? (
      <StatTile
        key="goals"
        label={t("dashboard.hero.activeGoals")}
        value={String(data.activeGoals)}
        to="/goals"
        icon={<IconTargetArrow size={20} aria-hidden="true" />}
      />
    ) : null,
    showFeedback ? (
      <StatTile
        key="received"
        label={t("dashboard.hero.received30d")}
        value={String(data.feedbackReceived30d)}
        to="/feedback?tab=received"
        icon={<IconInbox size={20} aria-hidden="true" />}
        hint={
          // Per-field narrowing, NOT part of the shape probe above: an older server without
          // the field simply renders no trend hint.
          typeof data.feedbackReceivedPrev30d === "number"
            ? `${signedDelta(data.feedbackReceived30d - data.feedbackReceivedPrev30d)} ${t("dashboard.hero.vsPrev30d")}`
            : undefined
        }
      />
    ) : null,
    isManager ? (
      <StatTile
        key="reports"
        label={t("dashboard.hero.directReports")}
        value={String(data.directReports)}
        to="/?tab=subordinates"
        icon={<IconUsersGroup size={20} aria-hidden="true" />}
      />
    ) : null,
    showReviews ? (
      <StatTile
        key="reviews"
        label={t("dashboard.hero.reviewsDone")}
        value={`${data.currentPeriodReviewsDone ?? 0}/${data.directReports}`}
        to="/performance?tab=managed"
        icon={<IconClipboardText size={20} aria-hidden="true" />}
      />
    ) : null,
    hasFeature("PULSE_SURVEYS") && typeof data.pulseOpenCloseDate === "string" ? (
      // Only participants of an OPEN cycle get the field (per-field narrowing — an older
      // server simply renders no tile); the wording flips once they've submitted.
      <StatTile
        key="pulse"
        label={
          data.pulseSubmitted === true
            ? t("dashboard.hero.pulseSubmitted")
            : t("dashboard.hero.pulseOpen")
        }
        value={formatIsoDate(data.pulseOpenCloseDate, locale)}
        to="/pulse?tab=survey"
        icon={<IconHeartRateMonitor size={20} aria-hidden="true" />}
        actionable={data.pulseSubmitted !== true}
      />
    ) : null,
  ].filter((tile) => tile != null);
  if (tiles.length === 0) return null;
  return (
    <div className={classes.summary}>
      <div className={classes.grid} data-metrics={tiles.length}>{tiles}</div>
    </div>
  );
}
