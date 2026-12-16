import { Stack, Tabs } from "@mantine/core";
import { IconUserDown, IconUserStar, IconUsers, IconUsersGroup } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router-dom";
import DashboardHero from "../components/DashboardHero";
import PageHeader from "../components/PageHeader";
import { isOneOf, useStoredState } from "../hooks/useStoredState";
import ManagersTable from "./ManagersTable";
import MyTeamsTable from "./MyTeamsTable";
import TeamMembersTable from "./TeamMembersTable";

const TABS = ["managers", "peers", "subordinates", "myTeams"] as const;
type DashboardTab = (typeof TABS)[number];

function isDashboardTab(value: string | null): value is DashboardTab {
  return TABS.includes(value as DashboardTab);
}

export default function Dashboard() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  // The last-picked tab is remembered per device (v3.4.0); an explicit ?tab= always wins,
  // and the default stays "managers" (a manager-aware async default would flash).
  const [storedTab, setStoredTab] = useStoredState<DashboardTab>("dashboard.tab", "managers", isOneOf(TABS));
  const activeTab: DashboardTab = isDashboardTab(requestedTab) ? requestedTab : storedTab;

  function selectTab(value: string | null) {
    if (!isDashboardTab(value)) return;
    setStoredTab(value);
    setSearchParams((params) => {
      params.set("tab", value);
      return params;
    });
  }

  // The reviews tab moved to /performance?tab=managed (v1.45.0) — keep old bookmarks and
  // notification landings working instead of silently falling back to the managers tab.
  if (requestedTab === "reviews") return <Navigate to="/performance?tab=managed" replace />;

  return (
    <Stack gap="md">
      <PageHeader title={t("dashboard.title")} />
      <DashboardHero />
      <Tabs value={activeTab} onChange={selectTab} keepMounted={false}>
        <Tabs.List data-tour="dashboard-people">
          <Tabs.Tab
            value="managers"
            data-tour="dashboard-managers"
            leftSection={<IconUserStar size={16} aria-hidden="true" />}
          >
            {t("dashboard.tabs.managers")}
          </Tabs.Tab>
          <Tabs.Tab value="peers" leftSection={<IconUsers size={16} aria-hidden="true" />}>
            {t("dashboard.tabs.peers")}
          </Tabs.Tab>
          <Tabs.Tab
            value="subordinates"
            data-tour="dashboard-subordinates"
            leftSection={<IconUserDown size={16} aria-hidden="true" />}
          >
            {t("dashboard.tabs.subordinates")}
          </Tabs.Tab>
          <Tabs.Tab
            value="myTeams"
            data-tour="dashboard-myTeams"
            leftSection={<IconUsersGroup size={16} aria-hidden="true" />}
          >
            {t("dashboard.tabs.myTeams")}
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="managers" pt="md">
          <ManagersTable />
        </Tabs.Panel>
        <Tabs.Panel value="peers" pt="md">
          <TeamMembersTable view="member" emptyMessage={t("dashboard.empty.teammates")} />
        </Tabs.Panel>
        <Tabs.Panel value="subordinates" pt="md">
          <TeamMembersTable view="managed" emptyMessage={t("dashboard.empty.teamMembers")} />
        </Tabs.Panel>
        <Tabs.Panel value="myTeams" pt="md">
          <MyTeamsTable />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
