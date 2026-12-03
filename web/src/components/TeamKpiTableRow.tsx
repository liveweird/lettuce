import { memo } from "react";
import { Checkbox, Text, Tooltip } from "@mantine/core";
import { IconEye, IconPencil } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { TeamKpiPage } from "../api/teamkpis";
import { formatGoalValue, formatTargetValue } from "../utils/goalValues";
import { teamKpiEditLink, teamKpiViewLink } from "../utils/teamKpiLinks";
import DateCell from "./DateCell";
import PersonCell from "./PersonCell";
import ResponsiveTable from "./ResponsiveTable";
import RowActions from "./RowActions";
import TeamKpiStatusBadge from "./TeamKpiStatusBadge";

type TeamKpiRow = TeamKpiPage["items"][number];

/**
 * One row of the shared Team KPI list: the selection checkbox, then the columns the list shows. A row that cannot be ticked
 * (`unavailableReason`: the other type, or the cap) keeps a disabled checkbox whose accessible name carries the reason, and a
 * tooltip around a wrapper span (a disabled input fires no pointer events) shows it.
 */
const TeamKpiTableRow = memo(function TeamKpiTableRow({
  kpi: k,
  checked,
  unavailableReason,
  onToggle,
  teamColumnVisible,
  creatorColumnVisible,
  currentUserId,
  backParam,
}: {
  kpi: TeamKpiRow;
  checked: boolean;
  /** Why an unticked row cannot be ticked (already translated); `null` when it can. */
  unavailableReason: string | null;
  onToggle: (id: number) => void;
  teamColumnVisible: boolean;
  creatorColumnVisible: boolean;
  currentUserId: number | null;
  backParam: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  // DRAFT-only (the GoalTable idiom, narrowed): everything else opens the view.
  // canManage is the server-computed manager-or-chain capability (v2.26.0).
  const canEdit = k.canManage && k.status === "DRAFT";
  const disabled = !checked && unavailableReason !== null;
  const checkbox = (
    <Checkbox
      aria-label={
        disabled
          ? t("teamKpi.select.unavailableAria", { title: k.title, reason: unavailableReason })
          : t("teamKpi.select.rowAria", { title: k.title })
      }
      checked={checked}
      disabled={disabled}
      onChange={() => onToggle(k.id)}
    />
  );
  return (
    <ResponsiveTable.Tr>
      <ResponsiveTable.Td label={t("teamKpi.select.column")}>
        {disabled ? (
          <Tooltip label={unavailableReason}>
            <span style={{ display: "inline-flex" }}>{checkbox}</span>
          </Tooltip>
        ) : (
          checkbox
        )}
      </ResponsiveTable.Td>
      {teamColumnVisible && (
        <ResponsiveTable.Td label={t("teamKpi.team")}>
          {/* Two lines, like the title: with the selection column a two-word team name no longer fits one. */}
          <Text size="sm" lineClamp={2} style={{ wordBreak: "break-word" }}>
            {k.teamName}
            {/* The managed view keeps a disbanded team's KPIs as history — say so
                (the view-header affordance, on the list). */}
            {k.teamDeleted ? ` (${t("teamKpi.teamDeleted")})` : ""}
          </Text>
        </ResponsiveTable.Td>
      )}
      <ResponsiveTable.Td label={t("teamKpi.title")} primary>
        <Text size="sm" lineClamp={2} style={{ wordBreak: "break-word" }}>
          {k.title}
        </Text>
      </ResponsiveTable.Td>
      {creatorColumnVisible && (
        <ResponsiveTable.Td label={t("common.field.creator")}>
          <PersonCell userId={k.creatorId} name={k.creatorName} deleted={k.creatorDeleted} currentUserId={currentUserId} />
        </ResponsiveTable.Td>
      )}
      <ResponsiveTable.Td label={t("teamKpi.createdAt")}>
        <DateCell value={k.createdAt} mode="date" />
      </ResponsiveTable.Td>
      <ResponsiveTable.Td label={t("common.field.status")}>
        <TeamKpiStatusBadge status={k.status} />
      </ResponsiveTable.Td>
      <ResponsiveTable.Td label={t("teamKpi.target")}>
        {formatTargetValue(k.type, k.targetValue, k.targetDirection, i18n.language)}
      </ResponsiveTable.Td>
      <ResponsiveTable.Td label={t("teamKpi.current")}>{formatGoalValue(k.type, k.currentValue, i18n.language)}</ResponsiveTable.Td>
      <ResponsiveTable.Td actions>
        {canEdit ? (
          <RowActions
            primary={{
              icon: <IconPencil size={16} />,
              label: t("common.action.edit"),
              ariaLabel: t("teamKpi.editAria", { title: k.title }),
              to: teamKpiEditLink(k.id, backParam),
            }}
          />
        ) : (
          <RowActions
            primary={{
              icon: <IconEye size={16} />,
              label: t("common.action.view"),
              ariaLabel: t("teamKpi.viewAria", { title: k.title }),
              to: teamKpiViewLink(k.id, backParam),
            }}
          />
        )}
      </ResponsiveTable.Td>
    </ResponsiveTable.Tr>
  );
});

export default TeamKpiTableRow;
