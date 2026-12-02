import type { ParseKeys } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Box, Button, Grid, Group, Paper, Skeleton, Stack, Text } from "@mantine/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useOwnSuccessionPlans } from "../hooks/useOwnSuccessionPlans";
import { IconUsersGroup } from "@tabler/icons-react";
import { canAudit, getUserId, isAdmin } from "../api/session";
import { getUser, listUsers, unlinkUserSso, type UserPage } from "../api/users";
import { listAllTeamMembers, listTeams } from "../api/teams";
import EmptyState from "../components/EmptyState";
import InactivePill from "../components/InactivePill";
import PageHeader from "../components/PageHeader";
import ConfirmActionModal from "../components/ConfirmActionModal";
import PersonCard from "../components/PersonCard";
import PersonCardActions, { type PersonCardActionsProps } from "../components/PersonCardActions";
import { hasVisibleActions } from "../components/personCardSupport";
import PersonCardBody from "../components/PersonCardStats";
import { groupTeamRows, type PersonCard as PersonCardData } from "../utils/teamRows";
import { userDetailsLink } from "../utils/userLinks";
import { loadErrorMessage, saveErrorMessage } from "../utils/saveError";
import { showSuccessToast } from "../utils/toast";
import { invalidateUser } from "../utils/userQueries";
import { resolveBackLink } from "../utils/backLink";
import { safeBackParam, boundedReturnPath, readFromParam } from "../utils/url";

// Matches the dashboard card grids' v1.34.0 cap (2 per row) so the single details card
// renders at the same width as its dashboard counterparts.
const PAGE_SIZE = 100;

type Relationship = "manager" | "subordinate" | "peer";

type UserDetailsData = {
  person: PersonCardData;
  /** null = no team relationship to the viewer (an unrelated user, or the viewer themselves). */
  relationship: Relationship | null;
} | null;

// Relationship precedence: their-manager beats my-subordinate beats peer — the first
// caller-relative view containing the user decides the card flavor (and carries exactly
// that flavor's stats, so the card renders like its dashboard counterpart).
const VIEW_TO_RELATIONSHIP = [
  ["managers", "manager"],
  ["managed", "subordinate"],
  ["member", "peer"],
] as const;

// Pages through the open users list until the user's row turns up (the no-relationship
// fallback — the /teams/members views never contain unrelated users or the caller).
async function findUser(userId: number): Promise<UserPage["items"][number] | null> {
  let page = 1;
  for (;;) {
    const result = await listUsers({ page, pageSize: PAGE_SIZE, sort: "id" });
    const found = result.items.find((u) => u.id === userId);
    if (found) return found;
    if (page * PAGE_SIZE >= result.total || result.items.length === 0) return null;
    page += 1;
  }
}

async function fetchUserDetails(userId: number): Promise<UserDetailsData> {
  for (const [view, relationship] of VIEW_TO_RELATIONSHIP) {
    // Rows carry the dashboard stats AND the career profile (v1.32.1) — one fetch per view.
    const rows = (await listAllTeamMembers(view)).filter((r) => r.userId === userId);
    if (rows.length > 0) return { person: groupTeamRows(rows)[0], relationship };
  }
  // No relationship: resolve the basics from the open users list and the id-keyed teams
  // filter instead. No stats — the server only computes them for related pairs — but the
  // career profile rides the users-list row.
  const found = await findUser(userId);
  if (found == null) return null;
  const teams = await listTeams({ page: 1, pageSize: PAGE_SIZE, memberId: userId, sort: "name" });
  return {
    person: {
      userId: found.id,
      name: found.name,
      email: found.email,
      deactivated: found.deactivated,
      teams: teams.items.map((team) => ({ id: team.id, name: team.name })),
      teamNames: teams.items.map((team) => team.name),
      lastOneOnOneDate: null,
      lastOneOnOneOpenItems: null,
      lastFeedbackAt: null,
      lastFeedbackGivenAt: null,
      lastFeedbackReceivedAt: null,
      activeGoalCount: null,
      lastReviewId: null,
      lastReviewPeriodStartMonth: null,
      lastReviewPeriodEndMonth: null,
      lastReviewStatus: null,
      careerPath: found.careerPath,
      careerSpecialization: found.careerSpecialization,
      seniorityLevel: found.seniorityLevel,
      nextVacationStart: null,
      daysOffRemaining: null,
      // Never populated on the open users list (v3.9.1) — the fallback path always gets null.
      lastLoginAt: found.lastLoginAt,
    },
    relationship: null,
  };
}

function SsoAdminPanel({ userId, selfView }: { userId: number; selfView: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const admin = isAdmin();
  const { data: account } = useQuery({
    queryKey: ["user", userId],
    queryFn: () => getUser(userId),
    enabled: Number.isFinite(userId) && userId > 0 && admin && !selfView,
    retry: false,
  });

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      await unlinkUserSso(userId);
      setOpened(false);
      showSuccessToast(t("users.toast.ssoUnlinked"));
      await invalidateUser(queryClient, userId);
    } catch (err) {
      setError(saveErrorMessage(err, t, {
        notFound: "users.unlinkGone",
        conflict: "users.unlinkNeedsPassword",
        failedStatus: "common.error.actionFailedStatus",
        failed: "common.error.actionFailed",
      }));
    } finally {
      setPending(false);
    }
  }

  if (!admin || selfView || !account?.sso) return null;
  return (
    <>
      <Paper withBorder p="md" radius="md">
        <Stack gap="xs">
          <Text size="sm" fw={500}>{t("users.ssoBadge")}</Text>
          {account.hasPassword === false && <Text size="sm" c="dimmed">{t("users.noPasswordHint")}</Text>}
          <Button variant="outline" color="red" onClick={() => { setError(null); setOpened(true); }}>
            {t("users.unlinkSso")}
          </Button>
        </Stack>
      </Paper>
      <ConfirmActionModal
        opened={opened}
        onClose={() => setOpened(false)}
        title={t("users.unlinkTitle")}
        message={
          <>
            {t(account.hasPassword === false ? "users.unlinkBodyNoPassword" : "users.unlinkBody", {
              name: account.name,
              email: account.email,
            })}
            {error && <Alert color="red" variant="light" mt="sm">{error}</Alert>}
          </>
        }
        cancelLabel={t("common.action.cancel")}
        confirmLabel={t("users.unlinkConfirm")}
        onConfirm={() => void confirm()}
        loading={pending}
      />
    </>
  );
}

// The relationship-aware read-only view of one user: the same person card the Dashboard
// grids render, flavor picked by how the viewed user relates to the viewer. Reached from
// the Users list (`from=users`, the default) and a team's roster (`from=members` + teamId).
export default function UserDetails() {
  const { t } = useTranslation();
  const params = useParams<{ userId: string }>();
  const userId = Number(params.userId);
  const idIsValid = Number.isFinite(userId) && userId > 0;
  const [search] = useSearchParams();
  const nameParam = search.get("name");
  const teamIdRaw = Number(search.get("teamId"));
  const teamId = Number.isFinite(teamIdRaw) && teamIdRaw > 0 ? teamIdRaw : undefined;
  // The members origin needs its teamId to link back to that roster; teams is the teams list's
  // manager chip; org is the org-chart canvas; career is the Career page's Team pyramid tab
  // (v2.16.0). Anything else degrades to the users list.
  const fromParam = readFromParam(search);
  const originKey: "users" | "members" | "teams" | "org" | "career" =
    fromParam === "members" && teamId != null
      ? "members"
      : fromParam === "teams" || fromParam === "org" || fromParam === "career"
        ? fromParam
        : "users";
  const originTargets: Record<typeof originKey, { labelKey: ParseKeys; to: string }> = {
    members: { labelKey: "feedback.origin.members", to: `/teams/${teamId}/details` },
    teams: { labelKey: "feedback.origin.teams", to: "/teams" },
    org: { labelKey: "feedback.origin.org", to: "/org" },
    career: { labelKey: "feedback.origin.career", to: "/career?tab=pyramid" },
    users: { labelKey: "feedback.origin.users", to: "/users" },
  };
  // An explicit return override (v4.6.0 — PersonCell and the other shared emitters send the page
  // they were clicked on) wins the destination; a RECOGNISED `from` key keeps naming the label,
  // else a back-only visit is labelled after where it returns to (`resolveBackLink`).
  const backOverride = safeBackParam(search);
  const recognisedFrom = fromParam === "users" || originKey !== "users" ? originKey : null;
  const origin = resolveBackLink({
    fromLabelKey:
      recognisedFrom != null || backOverride == null ? originTargets[originKey].labelKey : undefined,
    backOverride,
    defaultTo: originTargets[originKey].to,
  });
  const selfView = userId === getUserId();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["userDetails", userId],
    queryFn: () => fetchUserDetails(userId),
    enabled: idIsValid,
  });
  // The viewer's own OPEN plans (v2.47.0) — enabled-gated to the resolved managed flavor.
  // MUST stay above the early return (Rules of Hooks — the checkup-29 lint fix).
  const { openPlanByUserId } = useOwnSuccessionPlans(
    idIsValid && data?.relationship === "subordinate",
  );

  if (!idIsValid) return <Navigate to="/users" replace />;

  const person = data?.person ?? null;
  const relationship = data?.relationship ?? null;
  // The ?name= param is only the pre-load hint (the useUserDisplayName rule): once the lookup
  // has settled without a person (`data === null`) it is dropped, so an unknown id never titles
  // the page with a URL-carried name; a failed lookup keeps the hint like the pool hook does.
  const name = person?.name ?? (data === null ? null : nameParam);
  // Where the create flows' Cancel returns: this page, with its own params preserved.
  // The origin survives the round-trip: the recognised `from` key (or the default users key
  // when the URL carried neither), plus the override — a back-only visit is never re-labelled
  // from=users on the way back.
  // Bounded so a user ↔ team round-trip cannot grow the URL without limit (boundedReturnPath).
  const backHere = boundedReturnPath(
    userDetailsLink(
      userId,
      name,
      recognisedFrom ?? (backOverride == null ? originKey : undefined),
      originKey === "members" ? teamId : undefined,
      { back: backOverride ?? undefined },
    ),
  );

  // Undefined when the viewer gets no actions — PersonCardBody then renders no buttons at
  // all (the self-view case). Every drill-down carries `from=details` + `back=backHere`
  // (v1.39.0): the round-trip returns HERE with this page's own origin intact, whatever
  // screen the details page itself was reached from.
  const actions: PersonCardActionsProps | undefined =
    person == null || selfView
      ? undefined
      : relationship === "manager"
        ? {
            // The /?tab=managers card's actions (users.* labels), returning here instead
            // of the tab.
            userId: person.userId,
            name: person.name,
            labels: "users",
            deactivated: person.deactivated,
            back: backHere,
            drillFrom: "details",
            drillBack: backHere,
            // The career timeline is self/chain/HR-only since v2.25.0 — auditors only here.
            show: {
              career: canAudit(),
              provide: true,
              ask: true,
              feedbacks: true,
              oneOnOnes: true,
              goals: true,
            },
          }
        : relationship === "subordinate"
          ? {
              // The /?tab=subordinates card's actions (teams.* labels) — a found row means
              // a direct report, so the direct-only affordances all apply; `manages` keeps
              // them on the drill-downs (the details origin alone can't prove the
              // relationship).
              userId: person.userId,
              name: person.name,
              labels: "teams",
              deactivated: person.deactivated,
              back: backHere,
              drillFrom: "details",
              drillBack: backHere,
              manages: true,
              successionPlanId: openPlanByUserId.get(person.userId)?.id,
              show: {
                career: true,
                activity: true,
                succession: openPlanByUserId.has(person.userId),
                provide: true,
                ask: true,
                request: true,
                newOneOnOne: true,
                feedbacks: true,
                oneOnOnes: true,
                goals: true,
                reviews: true,
                impactLog: true,
                daysOff: true,
              },
            }
          : {
              // The /?tab=peers card's actions (teams.* labels), for found peers and
              // unrelated users alike.
              userId: person.userId,
              name: person.name,
              labels: "teams",
              deactivated: person.deactivated,
              back: backHere,
              drillFrom: "details",
              drillBack: backHere,
              // Career timeline: peers/unrelated lost the read in v2.25.0 — auditors only.
              show: { career: canAudit(), provide: true, ask: true, feedbacks: true },
            };

  // Whether any audit drill-down survives the viewer's feature flags (v1.53.0) — with all
  // seven features disabled the HR-audit block renders nothing, so it should not exist.
  const auditBlockHasActions = hasVisibleActions(
    {
      labels: "users",
      audit: true,
      show: { activity: true, feedbacks: true, oneOnOnes: true, goals: true, reviews: true, daysOff: true, impactLog: true, succession: true },
    },
    ["activity", "feedbacks", "oneOnOnes", "goals", "reviews", "daysOff", "impactLog", "succession"],
  );

  return (
    <Stack gap="md">
      <PageHeader
        back={{ to: origin.to, label: t("feedback.backToLabel", { label: t(origin.labelKey) }) }}
        title={name ?? t("users.detailsTitle")}
        // A deactivated account is marked beside the name (the card below stays unmarked, so the
        // pill is not doubled); active people get none.
        badge={person?.deactivated ? <InactivePill /> : undefined}
        description={relationship ? t(`users.relationship.${relationship}`) : undefined}
      />

      {isError ? (
        <Alert color="red" variant="light" title={t("users.loadUserFailed", { suffix: "" })}>
          {loadErrorMessage(error, t)}
        </Alert>
      ) : isLoading ? (
        <Grid gap="md">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Skeleton height={170} radius="md" />
          </Grid.Col>
        </Grid>
      ) : person ? (
        // The card (stats only) beside its actions panel (v3.4.0) — the dashboard card's
        // buttons, full-text, in a side column, plus the HR-audit block under them. The
        // card keeps its `li` (PersonCard renders one) inside a one-item list.
        <Grid gap="md">
          <Grid.Col span={{ base: 12, md: 7 }}>
            <Box component="ul" m={0} p={0} style={{ listStyle: "none" }}>
              <PersonCard
                name={person.name}
                email={person.email}
                teams={person.teams}
                body={
                  // Only view=managed rows carry the last-review and days-off stats, so those
                  // sections show for a direct report and not for a manager (whose row never
                  // has the data). Self/unrelated get no relationship stats, but the Profile
                  // section always shows.
                  <PersonCardBody
                    person={person}
                    stats={relationship ?? "none"}
                    showSeniorityWhenUnset={relationship === "subordinate" || selfView}
                    showLastReview={relationship === "subordinate"}
                    showDaysOff={relationship === "subordinate"}
                    showLastLogin={relationship === "subordinate" || selfView}
                    successionReviewedAt={openPlanByUserId.get(person.userId)?.lastReviewedAt}
                  />
                }
              />
            </Box>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 5 }}>
            <Stack gap="md">
              {actions != null && (
                <Paper withBorder p="md" radius="md">
                  <Stack gap="xs">
                    <Text size="sm" fw={500}>
                      {t("users.detailsActions")}
                    </Text>
                    <Group gap="xs">
                      <PersonCardActions {...actions} />
                    </Group>
                  </Stack>
                </Paper>
              )}
              <SsoAdminPanel userId={userId} selfView={selfView} />
              {canAudit() && !selfView && person != null && auditBlockHasActions && (
                // The HR auditor entry point: read-only drill-downs into EVERYTHING this person
                // is a party to (both directions, every status), regardless of the viewer's own
                // relationship to them. Server-side this is view=user; HR usage is audit-logged.
                // Feature flags bind HR too (v1.53.0) — a disabled feature drops its drill-down.
                // The activity log is ungated (v4.9.0), so for HR the block never disappears.
                <Paper withBorder p="md" radius="md">
                  <Stack gap="xs">
                    <Text size="sm" fw={500}>
                      {t("users.audit.title")}
                    </Text>
                    <Text size="sm" c="dimmed">
                      {t("users.audit.hint", { name: person.name })}
                    </Text>
                    <Group gap="xs">
                      <PersonCardActions
                        userId={person.userId}
                        name={person.name}
                        labels="users"
                        drillFrom="details"
                        drillBack={backHere}
                        audit
                        show={{ activity: true, feedbacks: true, oneOnOnes: true, goals: true, reviews: true, daysOff: true, impactLog: true, succession: true }}
                      />
                    </Group>
                  </Stack>
                </Paper>
              )}
            </Stack>
          </Grid.Col>
        </Grid>
      ) : (
        <EmptyState
          icon={<IconUsersGroup size={32} stroke={1.2} color="var(--mantine-color-dimmed)" />}
          label={t("users.userNotFound")}
        />
      )}
    </Stack>
  );
}
