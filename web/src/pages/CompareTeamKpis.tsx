import { lazy, Suspense, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Skeleton, Stack, Switch, Text } from "@mantine/core";
import { hasFeature } from "../api/session";
import CenteredLoader from "../components/CenteredLoader";
import FiguresDisclosure from "../components/FiguresDisclosure";
import PageHeader from "../components/PageHeader";
import ResponsiveTable from "../components/ResponsiveTable";
import TeamKpiLeftOutNotice from "../components/TeamKpiLeftOutNotice";
import { useSelectedTeamKpis } from "../hooks/useSelectedTeamKpis";
import { backLabelKey } from "../utils/backLink";
import { formatIsoDate } from "../utils/datetime";
import { formatGoalValue, formatTargetValue } from "../utils/goalValues";
import { loadErrorMessage } from "../utils/saveError";
import { buildCompareRows, buildFigureRows, partitionForChart, type LoadedKpi } from "../utils/teamKpiCompare";
import { parseKpiIds } from "../utils/teamKpiSelection";
import { safeBackParam } from "../utils/url";

// A lazy chunk (recharts + the charts stylesheet): the entry bundle never carries them.
const TeamKpiCompareChart = lazy(() => import("../components/TeamKpiCompareChart"));

const DEFAULT_BACK_TO = "/team-kpis";

/** "Team · Title" — names a KPI on the chart, in the numbers table and in the left-out notice. */
function kpiLabel({ kpi }: LoadedKpi): string {
  return `${kpi.teamName} · ${kpi.title}`;
}

/**
 * The comparison page (`/team-kpis/compare?ids=12,15,19&back=…`): the selected KPIs' data points as one line each on a shared time
 * axis, with their targets as dashed lines (switchable) and the numbers behind a disclosure. The selection lives in the URL, so a
 * link works for anyone who can read the KPIs; an id the caller cannot open, a KPI of the other type and a KPI without points are
 * named in a notice instead of failing the page. Two requests per KPI (the document and its points — `useSelectedTeamKpis`).
 */
export default function CompareTeamKpis() {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const [showTargets, setShowTargets] = useState(true);
  const ids = parseKpiIds(searchParams.get("ids"));
  const { loading, error, loaded, unreadable } = useSelectedTeamKpis(ids);

  if (!hasFeature("TEAM_KPIS")) return <Navigate to="/" replace />;

  const backTo = safeBackParam(searchParams) ?? DEFAULT_BACK_TO;
  const locale = i18n.language;
  const { drawn, otherType, noData } = partitionForChart(loaded);
  const type = drawn[0]?.kpi.type;
  const header = (
    <PageHeader
      back={{ to: backTo, label: t("feedback.backToLabel", { label: t(backLabelKey(backTo)) }) }}
      title={t("teamKpi.compare.title")}
      description={showTargets ? `${t("teamKpi.compare.hint")} ${t("teamKpi.compare.hintTargets")}` : t("teamKpi.compare.hint")}
    />
  );

  if (ids.length === 0 || (!loading && !error && loaded.length === 0)) {
    return (
      <Stack gap="md">
        {header}
        <Text c="dimmed">{t("teamKpi.select.nothingSelected")}</Text>
        <TeamKpiLeftOutNotice unreadable={unreadable.length} otherType={[]} noData={[]} />
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      {header}
      {loading ? (
        <CenteredLoader />
      ) : error ? (
        <Alert color="red" variant="light">
          {loadErrorMessage(error, t)}
        </Alert>
      ) : (
        <>
          <TeamKpiLeftOutNotice unreadable={unreadable.length} otherType={otherType.map(kpiLabel)} noData={noData.map(kpiLabel)} />
          {type && (
            <Stack gap="sm">
              <Switch
                label={t("teamKpi.compare.showTargets")}
                checked={showTargets}
                onChange={(event) => setShowTargets(event.currentTarget.checked)}
              />
              {/* One line has no legend (house rule: from two lines up) — its label is the caption. */}
              {drawn.length === 1 && <Text size="sm" fw={500}>{kpiLabel(drawn[0])}</Text>}
              <Suspense fallback={<Skeleton height={320} radius="sm" />}>
                <TeamKpiCompareChart
                  rows={buildCompareRows(drawn)}
                  lines={drawn.map((item) => ({
                    label: kpiLabel(item),
                    target: item.kpi.targetValue,
                    targetLabel: formatTargetValue(item.kpi.type, item.kpi.targetValue, item.kpi.targetDirection, locale),
                  }))}
                  type={type}
                  showTargets={showTargets}
                  ariaLabel={t("teamKpi.compare.chartAria")}
                />
              </Suspense>
              <FiguresDisclosure showLabel={t("teamKpi.compare.showFigures")} hideLabel={t("teamKpi.compare.hideFigures")}>
                <ResponsiveTable mode="matrix" density="normal">
                  <ResponsiveTable.Thead>
                    <ResponsiveTable.Tr>
                      <ResponsiveTable.Th primary>{t("teamKpi.date")}</ResponsiveTable.Th>
                      {drawn.map((item) => (
                        <ResponsiveTable.Th key={item.kpi.id}>{kpiLabel(item)}</ResponsiveTable.Th>
                      ))}
                    </ResponsiveTable.Tr>
                  </ResponsiveTable.Thead>
                  <ResponsiveTable.Tbody>
                    <ResponsiveTable.Tr>
                      <ResponsiveTable.Td label={t("teamKpi.date")} primary>
                        {t("teamKpi.target")}
                      </ResponsiveTable.Td>
                      {drawn.map((item) => (
                        <ResponsiveTable.Td key={item.kpi.id} label={kpiLabel(item)}>
                          {formatTargetValue(item.kpi.type, item.kpi.targetValue, item.kpi.targetDirection, locale)}
                        </ResponsiveTable.Td>
                      ))}
                    </ResponsiveTable.Tr>
                    {buildFigureRows(drawn).map((row) => (
                      <ResponsiveTable.Tr key={row.date}>
                        <ResponsiveTable.Td label={t("teamKpi.date")} primary>
                          {formatIsoDate(row.date, locale)}
                        </ResponsiveTable.Td>
                        {drawn.map((item, index) => (
                          <ResponsiveTable.Td key={item.kpi.id} label={kpiLabel(item)}>
                            {row.values[index] === null ? "—" : formatGoalValue(item.kpi.type, row.values[index], locale)}
                          </ResponsiveTable.Td>
                        ))}
                      </ResponsiveTable.Tr>
                    ))}
                  </ResponsiveTable.Tbody>
                </ResponsiveTable>
              </FiguresDisclosure>
            </Stack>
          )}
        </>
      )}
    </Stack>
  );
}
