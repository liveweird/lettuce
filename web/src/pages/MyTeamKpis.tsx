import { Button, Stack, Tabs, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { Link as RouterLink, Navigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { canAudit, hasFeature } from "../api/session";
import { useIsManager } from "../hooks/useIsManager";
import { useCurrentPath } from "../hooks/useCurrentPath";
import { teamKpiCreateLink } from "../utils/teamKpiLinks";
import { SELECTION_PARAM } from "../utils/teamKpiSelection";
import TeamKpiTable from "./TeamKpiTable";
import EmptyCtaLink from "../components/EmptyCtaLink";
import PageHeader from "../components/PageHeader";
import TutorialButton from "../components/TutorialButton";

const TABS = ["own", "managed", "all"] as const;
type TeamKpisTab = (typeof TABS)[number];

function isTeamKpisTab(value: string | null): value is TeamKpisTab {
  return TABS.includes(value as TeamKpisTab);
}

// The nav "Team KPIs" page. Tab "My teams' KPIs" is the unpinned own view — every active or
// archived KPI of the teams the caller belongs to (drafts stay private to the manager+chain).
// Tab "Managed KPIs" (renamed in v2.26.0 — with the Reports scope it also lists KPIs OTHER
// managers set for subtree teams; managers only, the MyGoals gate) is the unpinned managed
// view, every status, with the Creator column, the direct-vs-indirect scope filter, and the
// "New team KPI" entry point. The useIsManager probe stays correct for the subtree scope:
// every manager in anyone's subtree directly manages at least one team. Tab "All teams"
// (v3.24.0, HR-only — canAudit()) is the org-wide auditor view backed by GET ?view=all.
export default function MyTeamKpis() {
  const { t } = useTranslation();
  const here = useCurrentPath();
  const [searchParams, setSearchParams] = useSearchParams();

  const isManager = useIsManager();
  const auditor = canAudit();

  // Per-user feature flag (v1.53.0): the whole page area is hidden when disabled.
  if (!hasFeature("TEAM_KPIS")) return <Navigate to="/" replace />;

  const requestedTab = searchParams.get("tab");
  const activeTab: TeamKpisTab =
    isTeamKpisTab(requestedTab) &&
    (requestedTab === "own"
      || (requestedTab === "managed" && isManager)
      || (requestedTab === "all" && auditor))
      ? requestedTab
      : "own";

  function selectTab(value: string | null) {
    if (!isTeamKpisTab(value)) return;
    setSearchParams((params) => {
      params.set("tab", value);
      // Tabs never share a selection (v4.25.0).
      params.delete(SELECTION_PARAM);
      return params;
    });
  }

  return (
    <Stack gap="md">
      <PageHeader
        title={t("teamKpi.sectionTitle")}
        actions={
          <>
            {isManager && (
              <Button
                component={RouterLink}
                to={teamKpiCreateLink(undefined, "/team-kpis?tab=managed", here)}
                leftSection={<IconPlus size={16} />}
                data-tour="team-kpis-new"
              >
                {t("teamKpi.newKpi")}
              </Button>
            )}
            <TutorialButton id="teamKpis" tourId="team-kpis-tutorial" />
          </>
        }
      />
      <Tabs value={activeTab} onChange={selectTab} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="own" data-tour="team-kpis-own">
            {t("teamKpi.tab.own")}
          </Tabs.Tab>
          {isManager && (
            <Tabs.Tab value="managed" data-tour="team-kpis-managed">
              {t("teamKpi.tab.managed")}
            </Tabs.Tab>
          )}
          {auditor && (
            <Tabs.Tab value="all">
              {t("teamKpi.tab.all")}
            </Tabs.Tab>
          )}
        </Tabs.List>

        <Tabs.Panel value="own" pt="md">
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              {t("teamKpi.myKpisHint")}
            </Text>
            {/* No backTo: the detail pages already default their return target to /team-kpis. */}
            <TeamKpiTable view="own" tourId="team-kpis-filters" />
          </Stack>
        </Tabs.Panel>
        {isManager && (
          <Tabs.Panel value="managed" pt="md">
            <Stack gap="md">
              <Text size="sm" c="dimmed">
                {t("teamKpi.managedKpisHint")}
              </Text>
              <TeamKpiTable
                view="managed"
                tourId="team-kpis-managed-filters"
                withReportsScope
                backTo="/team-kpis?tab=managed"
                emptyAction={
                  <EmptyCtaLink to={teamKpiCreateLink(undefined, "/team-kpis?tab=managed")}>{t("teamKpi.emptyCta")}</EmptyCtaLink>
                }
              />
            </Stack>
          </Tabs.Panel>
        )}
        {auditor && (
          <Tabs.Panel value="all" pt="md">
            <Stack gap="md">
              <Text size="sm" c="dimmed">
                {t("teamKpi.allKpisHint")}
              </Text>
              <TeamKpiTable view="all" settingsKey="teamKpis.all" />
            </Stack>
          </Tabs.Panel>
        )}
      </Tabs>
    </Stack>
  );
}
