import { Button, Group, Text } from "@mantine/core";
import { IconChartLine } from "@tabler/icons-react";
import { Link as RouterLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { teamKpiCompareLink } from "../utils/teamKpiLinks";

/** The ticked-KPI actions above a Team KPI list: the count, "Show on chart" (back returns to `here`, ticks included) and "Clear selection". */
export default function TeamKpiSelectionBar({
  ids,
  here,
  onClear,
}: {
  ids: number[];
  /** The current in-app URL, so the chart's Back lands on the same tab, filters and ticks. */
  here: string;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Group gap="sm" align="center" wrap="wrap">
      <Text size="sm" fw={500} aria-live="polite">
        {t("teamKpi.select.count", { count: ids.length })}
      </Text>
      <Button component={RouterLink} to={teamKpiCompareLink(ids, here)} leftSection={<IconChartLine size={16} />}>
        {t("teamKpi.select.showOnChart")}
      </Button>
      <Button variant="subtle" size="xs" onClick={onClear}>
        {t("teamKpi.select.clear")}
      </Button>
    </Group>
  );
}
