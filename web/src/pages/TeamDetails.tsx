import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, Navigate, useParams, useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Center,
  Group,
  Select,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import LoadingSpinner from "../components/LoadingSpinner";
import ResponsiveTable from "../components/ResponsiveTable";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  IconChartLine,
  IconHistory,
  IconPlus,
  IconTrash,
  IconUsers,
} from "@tabler/icons-react";
import { ApiError } from "../api/http";
import { canAudit, getUserId, hasFeature, isAdmin } from "../api/session";
import { listAllUsers } from "../api/users";
import { addTeamMember, getTeam, removeTeamMember } from "../api/teams";
import { showSuccessToast } from "../utils/toast";
import AccountStatusSelect from "../components/AccountStatusSelect";
import ConfirmDeleteModal from "../components/ConfirmDeleteModal";
import FilterPanel from "../components/FilterPanel";
import InactivePill from "../components/InactivePill";
import EmptyState from "../components/EmptyState";
import TableLoadingRow from "../components/TableLoadingRow";
import RowActions from "../components/RowActions";
import { feedbackRowMenu } from "../components/feedbackActionsMenu";
import PersonaChip from "../components/PersonaChip";
import MetaStrip from "../components/MetaStrip";
import PageHeader from "../components/PageHeader";
import { activeOnly, renderUserOption, userOption } from "../components/userOptions";
import TeamMembersTable from "./TeamMembersTable";
import { useDeleteConfirm } from "../hooks/useDeleteConfirm";
import {
  isStatusFilterActive,
  matchesAccountStatus,
  useAccountStatusFilter,
} from "../hooks/useAccountStatusFilter";
import { feedbackAskLink, feedbackProvideLink, userFeedbacksLink } from "../utils/feedbackLinks";
import { userDetailsLink } from "../utils/userLinks";
import { teamDetailsLink, teamHistoryLink } from "../utils/teamLinks";
import { teamKpisLink } from "../utils/teamKpiLinks";
import { loadErrorMessage, saveErrorMessage } from "../utils/saveError";
import { useAllUsers } from "../hooks/useAllUsers";
import { resolveBackLink } from "../utils/backLink";
import { safeBackParam, boundedReturnPath, readFromParam } from "../utils/url";

type MemberRow = { id: number; name: string };

const ROSTER_SETTINGS_KEY = "teamRoster";

export default function TeamDetails() {
  const { t } = useTranslation();
  const params = useParams<{ id: string }>();
  // The org chart opens this page with ?from=org, My teams with ?from=myTeams — back links
  // return there instead of the teams list (the UserDetails origin idiom). Since v4.6.0 an
  // explicit `?back=` (PersonCell/TeamBadges and the other shared emitters send the page they
  // were clicked on) wins the destination; a recognised `from` keeps naming the label, else a
  // back-only visit is labelled after where it returns to (`resolveBackLink`).
  const [searchParams] = useSearchParams();
  const fromParam = readFromParam(searchParams);
  const recognisedFrom: "org" | "myTeams" | null =
    fromParam === "org" || fromParam === "myTeams" ? fromParam : null;
  const backOverride = safeBackParam(searchParams);
  const originDefault =
    recognisedFrom === "org"
      ? ({ labelKey: "feedback.origin.org", to: "/org" } as const)
      : recognisedFrom === "myTeams"
        ? ({ labelKey: "dashboard.tabs.myTeams", to: "/?tab=myTeams" } as const)
        : ({ labelKey: "teams.title", to: "/teams" } as const);
  const resolvedBack = resolveBackLink({
    fromLabelKey: recognisedFrom != null || backOverride == null ? originDefault.labelKey : undefined,
    backOverride,
    defaultTo: originDefault.to,
  });
  const backTo = resolvedBack.to;
  const backLabel = t("feedback.backToLabel", { label: t(resolvedBack.labelKey) });
  const id = Number(params.id);
  const idIsValid = Number.isFinite(id) && id > 0;
  const queryClient = useQueryClient();
  // Non-admins get a read-only roster: no add picker, no remove buttons.
  const canManage = isAdmin();
  // Everyone may provide feedback for a member — except themselves (provider ≠ subject).
  const currentUserId = getUserId();

  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  // The roster's Status filter (v4.24.0): deactivated members are hidden by default, like every
  // other list of people; the list is fetched whole, so it filters client-side.
  const [statusFilter, setStatusFilter] = useAccountStatusFilter(ROSTER_SETTINGS_KEY);
  const [addError, setAddError] = useState<string | null>(null);

  const {
    data: team,
    isLoading: teamLoading,
    isError: teamIsError,
    error: teamError,
  } = useQuery({
    queryKey: ["team", id],
    queryFn: () => getTeam(id),
    enabled: idIsValid,
    retry: false,
  });

  const {
    data: allMembers,
    isLoading: membersLoading,
    isError: membersIsError,
    error: membersError,
  } = useQuery({
    queryKey: ["teamMembersList", id],
    // ALL pages (the single-page-picker lesson, applied to the roster half too): a single
    // page of 100 would hide members 101+ from the roster AND wrongly offer them as addable.
    // Client-sorted by name below.
    queryFn: () => listAllUsers({ teamId: id }),
    enabled: idIsValid,
  });

  // The add-picker candidates come from the shared org-wide pool. Client-sorted by name below.
  const { userPool, usersError } = useAllUsers(idIsValid && canManage);

  const addMutation = useMutation({
    mutationFn: (userId: number) => addTeamMember(id, userId),
    onSuccess: async () => {
      setSelectedUser(null);
      setAddError(null);
      await queryClient.invalidateQueries({ queryKey: ["teamMembersList", id] });
      showSuccessToast(t("teams.toast.memberAdded"));
    },
    onError: (err) => {
      setAddError(
        saveErrorMessage(err, t, {
          forbidden: "teams.modifyForbidden",
          notFound: "teams.teamGone",
          invalid: "teams.addMemberInvalid",
          failedStatus: "teams.addFailedStatus",
          failed: "teams.addFailedNetwork",
        }),
      );
    },
  });

  const removeConfirm = useDeleteConfirm<MemberRow>({
    mutationFn: (row) => removeTeamMember(id, row.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["teamMembersList", id] });
    },
    successMessage: t("teams.toast.memberRemoved"),
  });

  if (!idIsValid) return <Navigate to="/teams" replace />;

  const members = [...(allMembers ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const memberIds = new Set(members.map((m) => m.id));
  const shownMembers = members.filter((m) => matchesAccountStatus(statusFilter, m.deactivated === true));
  // The hint shows only when the DEFAULT filter really hides someone.
  const inactiveHidden = !isStatusFilterActive(statusFilter) && shownMembers.length < members.length;
  // Only active people can be ADDED (the picker rule); members deactivated after joining stay
  // on the team — the Status filter decides whether the roster shows them.
  const addOptions = activeOnly(userPool ?? [])
    .filter((u) => !memberIds.has(u.id) && u.id !== team?.managerId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((u) => userOption(u.id, u.name, (u.teams ?? []).map((teamRef) => teamRef.name)));

  function add() {
    if (selectedUser) addMutation.mutate(Number(selectedUser));
  }

  const teamNotFound = teamIsError && teamError instanceof ApiError && teamError.status === 404;

  // The adaptive body (v2.5.5): the team's current manager gets the subordinates card grid;
  // the roster renders for everyone else — and ALSO for an admin-manager (stacked), since
  // the roster is the app's only membership add/remove UI.
  const isManager = team != null && team.managerId === currentUserId;
  const showRoster = !isManager || canManage;
  // Every outgoing link's return target: this page with its own origin preserved (the `from`
  // key and the `back` override), so the Back-to round-trip (My teams / org chart / whatever sent
  // us here) survives any detour — the grid's drill-downs, the roster, the KPI list.
  // Bounded so a team ↔ user round-trip cannot grow the URL without limit (boundedReturnPath).
  const backHere = boundedReturnPath(
    teamDetailsLink(id, {
      from: recognisedFrom ?? undefined,
      back: backOverride ?? undefined,
    }),
  );

  if (teamLoading) {
    return (
      <Stack gap="md">
        <Title order={1} size="h2">{t("teams.detailsTitle")}</Title>
        <Center py="xl">
          <LoadingSpinner />
        </Center>
      </Stack>
    );
  }

  if (teamNotFound || teamIsError) {
    return (
      <Stack gap="md">
        <Title order={1} size="h2">{t("teams.detailsTitle")}</Title>
        <Alert color="red" variant="light">
          {teamNotFound
            ? t("teams.teamNotFound")
            : t("teams.loadTeamFailed", {
                suffix: teamError instanceof ApiError ? ` (${teamError.status})` : "",
              })}
        </Alert>
        <Group justify="flex-end">
          <Button component={RouterLink} to={backTo} variant="default">
            {backLabel}
          </Button>
        </Group>
      </Stack>
    );
  }

  // The Team-KPIs drill-down (v3.24.0): the current manager (or chain above, via the
  // server-computed canManageKpis) always gets it; an HR auditor gets it too, as the org-wide
  // auditor view of that team's KPIs — the teams.kpis label, the My-teams row action's
  // (MyTeamsTable.tsx) wording; this is a single page-level action so its own visible text
  // is the accessible name, no per-team aria-label override needed (unlike that per-row button).
  const showKpisLink = hasFeature("TEAM_KPIS") && team != null && (team.canManageKpis === true || canAudit());

  return (
    <Stack gap="md">
      <PageHeader
        back={{ to: backTo, label: backLabel }}
        title={t("teams.detailsTitle")}
        actions={
          <>
            {showKpisLink && (
              <Button
                component={RouterLink}
                to={teamKpisLink(id, { from: "team", back: backHere })}
                leftSection={<IconChartLine size={16} />}
                variant="default"
              >
                {t("teams.kpis")}
              </Button>
            )}
            {/* The dated manager line and membership periods (v4.17.0) — open to everyone. */}
            <Button
              component={RouterLink}
              to={teamHistoryLink(id, { back: backHere })}
              leftSection={<IconHistory size={16} />}
              variant="default"
            >
              {t("teams.history.button")}
            </Button>
          </>
        }
      />

      {/* The team's identity fields — the name, and the manager as the standard clickable
          persona (the v2.5.2 name-link idiom; deleted and one's own persona stay plain). */}
      {team && (
        <MetaStrip
          items={[
            { key: "name", label: t("common.field.name"), value: <Text size="sm">{team.name}</Text> },
            {
              key: "manager",
              label: t("common.field.manager"),
              value: team.managerDeleted ? (
                <Text size="sm" c="dimmed">
                  {team.managerName}
                  {t("teams.deletedSuffix")}
                </Text>
              ) : (
                <PersonaChip
                  name={team.managerName ?? ""}
                  to={
                    team.managerId !== currentUserId
                      ? userDetailsLink(team.managerId, team.managerName, "members", id, { back: backHere })
                      : undefined
                  }
                  ariaLabel={t("users.detailsFor", { name: team.managerName })}
                />
              ),
            },
          ]}
        />
      )}

      {/* The team's manager sees their subordinates as the dashboard card grid (v2.5.5 —
          the former /teams/:id/subordinates view, merged here). An admin-manager gets the
          grid AND the roster-management section below (the roster is the only add/remove
          UI); everyone else gets the roster alone. */}
      {isManager && (
        <>
          <Title order={2} size="h3">{t("teams.subordinates")}</Title>
          <Text size="sm" c="dimmed">
            {t("dashboard.teamSubordinatesHint")}
          </Text>
          <TeamMembersTable
            view="managed"
            teamId={id}
            settingsKey="teamSubordinates"
            backTo={backHere}
            emptyMessage={t("dashboard.empty.teamMembers")}
          />
        </>
      )}

      {showRoster && (
        <>
      <Title order={2} size="h3">{t("teams.members")}</Title>

      <FilterPanel activeFilterCount={isStatusFilterActive(statusFilter) ? 1 : 0} storageKey={ROSTER_SETTINGS_KEY}>
        <AccountStatusSelect value={statusFilter} onChange={setStatusFilter} />
      </FilterPanel>

      {canManage && (
        <Group align="flex-end" gap="sm">
          <Select
            label={t("teams.addUser")}
            placeholder={t("teams.pickUser")}
            data={addOptions}
            renderOption={renderUserOption}
            value={selectedUser}
            onChange={setSelectedUser}
            searchable
            clearable
            nothingFoundMessage={t("teams.noUsersAvailable")}
            error={usersError ? t("common.error.optionsFailed") : undefined}
            w={280}
          />
          <Button
            leftSection={<IconPlus size={16} />}
            onClick={add}
            disabled={!selectedUser}
            loading={addMutation.isPending}
          >
            {t("teams.add")}
          </Button>
        </Group>
      )}

      {canManage && addError && (
        <Alert color="red" variant="light" title={t("teams.addMemberFailed")} onClose={() => setAddError(null)} withCloseButton>
          {addError}
        </Alert>
      )}

      {membersIsError && (
        <Alert color="red" variant="light" title={t("teams.loadMembersFailed")}>
          {loadErrorMessage(membersError, t)}
        </Alert>
      )}

      <ResponsiveTable density="compact">
        <ResponsiveTable.Thead>
          <ResponsiveTable.Tr>
            <ResponsiveTable.Th>{t("common.field.name")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("common.field.email")}</ResponsiveTable.Th>
            <ResponsiveTable.Th actions aria-label={t("common.table.actions")} />
          </ResponsiveTable.Tr>
        </ResponsiveTable.Thead>
        <ResponsiveTable.Tbody>
          {membersLoading && !allMembers ? (
            <TableLoadingRow colSpan={3} />
          ) : shownMembers.length > 0 ? (
            shownMembers.map((m) => (
              <ResponsiveTable.Tr key={m.id}>
                <ResponsiveTable.Td label={t("common.field.name")}>
                  {/* The name links to the relationship-aware read-only card view — everyone,
                      except one's own row (the card flavors describe the viewer's relationship
                      to someone else); the members origin threads the teamId back here. */}
                  <Group gap="xs" wrap="nowrap">
                    <PersonaChip
                      name={m.name}
                      to={m.id !== currentUserId ? userDetailsLink(m.id, m.name, "members", id, { back: backHere }) : undefined}
                      ariaLabel={t("users.detailsFor", { name: m.name })}
                    />
                    {m.deactivated && <InactivePill />}
                  </Group>
                </ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("common.field.email")} primary>
                  <Text size="sm">
                    {m.email}
                  </Text>
                </ResponsiveTable.Td>
                <ResponsiveTable.Td actions>
                  <RowActions
                    name={m.name}
                    menus={
                      m.id !== currentUserId && hasFeature("FEEDBACKS")
                        ? [
                            feedbackRowMenu(t, {
                              provideTo: feedbackProvideLink(m.id, backHere),
                              askTo: feedbackAskLink(m.id, backHere),
                              listTo: userFeedbacksLink(m.id, m.name, "members", id, undefined, undefined, { back: backHere }),
                              name: m.name,
                            }),
                          ]
                        : []
                    }
                    items={
                      canManage
                        ? [
                            {
                              icon: <IconTrash size={14} />,
                              label: t("teams.remove"),
                              ariaLabel: t("teams.removeAria", { name: m.name }),
                              color: "red",
                              onClick: () => removeConfirm.requestDelete({ id: m.id, name: m.name }),
                            },
                          ]
                        : []
                    }
                  />
                </ResponsiveTable.Td>
              </ResponsiveTable.Tr>
            ))
          ) : !membersIsError ? (
            <ResponsiveTable.Tr>
              <ResponsiveTable.Td colSpan={3}>
                <EmptyState
                    icon={<IconUsers size={32} stroke={1.2} color="var(--mantine-color-dimmed)" />}
                    label={members.length > 0 ? t("teams.noMembersMatch") : t("teams.noMembersYet")}
                  />
              </ResponsiveTable.Td>
            </ResponsiveTable.Tr>
          ) : null}
        </ResponsiveTable.Tbody>
      </ResponsiveTable>

      <Text size="sm" c="dimmed">
        {t("common.table.total", { count: shownMembers.length })}
      </Text>
      {inactiveHidden && (
        <Text size="sm" c="dimmed">
          {t("users.inactiveHiddenHint")}
        </Text>
      )}
        </>
      )}

      <ConfirmDeleteModal
        confirm={removeConfirm}
        title={t("teams.removeModalTitle")}
        errorTitle={t("teams.removeMemberFailed")}
        confirmLabel={t("teams.remove")}
        body={(row) => (
          <>
            {t("teams.removeConfirmLead")} <strong>{row.name}</strong>{" "}
            {t("teams.removeConfirmMid")} <strong>{team?.name}</strong>?
          </>
        )}
      />
    </Stack>
  );
}
