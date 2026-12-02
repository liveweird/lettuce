import { Button, Stack, Tabs } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { Link as RouterLink, Navigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { hasFeature } from "../api/session";
import { useCurrentPath } from "../hooks/useCurrentPath";
import { oneOnOneCreateLink } from "../utils/oneOnOneLinks";
import { useIsManager } from "../hooks/useIsManager";
import OneOnOneTable from "./OneOnOneTable";
import OpenActionItemsTable from "./OpenActionItemsTable";
import PageHeader from "../components/PageHeader";
import TutorialButton from "../components/TutorialButton";

const TABS = ["own", "managed", "team", "action-items"] as const;
type OneOnOneTab = (typeof TABS)[number];

function isOneOnOneTab(value: string | null): value is OneOnOneTab {
  return TABS.includes(value as OneOnOneTab);
}

export default function OneOnOnes() {
  const { t } = useTranslation();
  const here = useCurrentPath();
  const [searchParams, setSearchParams] = useSearchParams();

  const isManager = useIsManager();

  // Per-user feature flag (v1.53.0): the whole page area is hidden when disabled.
  if (!hasFeature("ONE_ON_ONES")) return <Navigate to="/" replace />;

  const requestedTab = searchParams.get("tab");
  const activeTab: OneOnOneTab =
    isOneOnOneTab(requestedTab) && (requestedTab === "own" || requestedTab === "action-items" || isManager)
      ? requestedTab
      : "own";

  function selectTab(value: string | null) {
    if (!isOneOnOneTab(value)) return;
    setSearchParams((params) => {
      params.set("tab", value);
      // The Dashboard badge links' person filter belongs to the action-items tab only.
      params.delete("with");
      params.delete("subordinateId");
      return params;
    });
  }

  return (
    <Stack gap="md">
      <PageHeader
        title={t("oneOnOne.sectionTitle")}
        actions={
          <>
            {isManager && (
              <Button
                component={RouterLink}
                to={oneOnOneCreateLink(undefined, undefined, here)}
                leftSection={<IconPlus size={16} />}
                data-tour="one-on-one-new"
              >
                {t("oneOnOne.newMeeting")}
              </Button>
            )}
            <TutorialButton id="oneOnOnes" tourId="one-on-one-tutorial" />
          </>
        }
      />
      <Tabs value={activeTab} onChange={selectTab} keepMounted={false}>
        <Tabs.List>
          {isManager && (
            <Tabs.Tab value="managed" data-tour="one-on-one-managed">
              {t("oneOnOne.tab.managed")}
            </Tabs.Tab>
          )}
          <Tabs.Tab value="own" data-tour="one-on-one-own">
            {t("oneOnOne.tab.own")}
          </Tabs.Tab>
          {isManager && (
            <Tabs.Tab value="team" data-tour="one-on-one-team">
              {t("oneOnOne.tab.team")}
            </Tabs.Tab>
          )}
          {/* Everyone's (v4.24.0): the open items of every 1:1 the caller is in, either side. */}
          <Tabs.Tab value="action-items" data-tour="one-on-one-action-items">
            {t("oneOnOne.tab.actionItems")}
          </Tabs.Tab>
        </Tabs.List>

        {isManager && (
          <Tabs.Panel value="managed" pt="md">
            <OneOnOneTable view="managed" />
          </Tabs.Panel>
        )}
        <Tabs.Panel value="own" pt="md">
          <OneOnOneTable view="own" tourId="one-on-one-filters" />
        </Tabs.Panel>
        {isManager && (
          <Tabs.Panel value="team" pt="md">
            <OneOnOneTable view="team" />
          </Tabs.Panel>
        )}
        <Tabs.Panel value="action-items" pt="md">
          <OpenActionItemsTable />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
