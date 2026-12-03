import { Button, Group, Stack, Text } from "@mantine/core";
import { IconChartLine, IconTableDown } from "@tabler/icons-react";
import { Link as RouterLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { teamKpiCompareLink } from "../utils/teamKpiLinks";

// Out of the layout (no flex gap) yet still in the accessibility tree: the empty bar is only its live region.
const VISUALLY_HIDDEN = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
} as const;

/**
 * The ticked-KPI actions above a Team KPI list: the count (with how many ticks are not on this page), the reasons more rows
 * cannot be ticked, "Show on chart" and — when `dataLink` is given — "Enter data" (back returns to `here`, ticks included), and
 * "Clear selection". Always mounted: with nothing ticked it is just the empty `aria-live` region, so the first tick is announced.
 */
export default function TeamKpiSelectionBar({
  ids,
  offPage = 0,
  notes = [],
  here,
  dataLink,
  onClear,
}: {
  ids: number[];
  /** How many ticked KPIs no row of the current page shows. */
  offPage?: number;
  /** Visible helper lines: why further rows cannot be ticked (the type lock, the cap) — already translated. */
  notes?: string[];
  /** The current in-app URL, so the chart's Back lands on the same tab, filters and ticks. */
  here: string;
  /** The data-entry grid's link; omitted where the viewer holds no pen (the HR "All" tab). */
  dataLink?: string;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const empty = ids.length === 0;
  return (
    <Stack gap={4} style={empty ? VISUALLY_HIDDEN : undefined}>
      <Group gap="sm" align="center" wrap="wrap">
        <Text size="sm" fw={500} role="status" aria-live="polite">
          {empty
            ? ""
            : offPage > 0
              ? t("teamKpi.select.countOffPage", { count: ids.length, offPage })
              : t("teamKpi.select.count", { count: ids.length })}
        </Text>
        {!empty && (
          <>
            <Button component={RouterLink} to={teamKpiCompareLink(ids, here)} leftSection={<IconChartLine size={16} />}>
              {t("teamKpi.select.showOnChart")}
            </Button>
            {dataLink && (
              <Button component={RouterLink} to={dataLink} variant="default" leftSection={<IconTableDown size={16} />}>
                {t("teamKpi.select.enterData")}
              </Button>
            )}
            <Button variant="subtle" size="xs" onClick={onClear}>
              {t("teamKpi.select.clear")}
            </Button>
          </>
        )}
      </Group>
      {!empty &&
        notes.map((note) => (
          <Text key={note} size="xs" c="dimmed">
            {note}
          </Text>
        ))}
    </Stack>
  );
}
