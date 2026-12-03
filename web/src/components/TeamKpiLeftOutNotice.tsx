import { Alert, List } from "@mantine/core";
import { useTranslation } from "react-i18next";

/**
 * What a KPI selection could not show, and why: ids the caller cannot open (or that are gone), KPIs of the other type, KPIs
 * without data points. Renders nothing when nothing was left out. `names` are "Team · Title" labels.
 */
export default function TeamKpiLeftOutNotice({
  unreadable,
  otherType,
  noData,
}: {
  unreadable: number;
  otherType: string[];
  noData: string[];
}) {
  const { t } = useTranslation();
  if (unreadable === 0 && otherType.length === 0 && noData.length === 0) return null;
  return (
    <Alert color="gray" variant="light" role="status">
      <List size="sm" listStyleType="none" spacing={2}>
        {unreadable > 0 && <List.Item>{t("teamKpi.leftOut.unreadable", { count: unreadable })}</List.Item>}
        {otherType.length > 0 && <List.Item>{t("teamKpi.leftOut.otherType", { names: otherType.join(", ") })}</List.Item>}
        {noData.length > 0 && <List.Item>{t("teamKpi.leftOut.noData", { names: noData.join(", ") })}</List.Item>}
      </List>
    </Alert>
  );
}
