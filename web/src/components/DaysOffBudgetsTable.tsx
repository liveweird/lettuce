import { Alert, Badge, Group, Modal, Select, Stack, Text } from "@mantine/core";
import TeamBadges from "./TeamBadges";
import ResponsiveTable from "./ResponsiveTable";
import { IconAdjustments, IconBeach } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getUserId } from "../api/session";
import { listDaysOffBudgets, type DaysOffBudget } from "../api/daysoff";
import { formatDays } from "../utils/daysOffCost";
import DaysOffCorrections from "./DaysOffCorrections";
import EmptyState from "./EmptyState";
import RowActions from "./RowActions";
import PersonCell from "./PersonCell";
import TableLoadingRow from "./TableLoadingRow";
import AccountStatusSelect from "./AccountStatusSelect";
import InactivePill from "./InactivePill";
import {
  isStatusFilterActive,
  matchesAccountStatus,
  useAccountStatusFilter,
} from "../hooks/useAccountStatusFilter";

const COLUMN_COUNT = 9;

/**
 * The manager's budget overview: one row per (report, paid pool) for the picked calendar year
 * (current ±1 — carry-over makes the neighbors the only interesting ones); since v3.2.0 a
 * person spans as many rows as they hold pools (the default first — the Pool column names it).
 * Direct reports by default, or the caller's whole transitive chain with `includeIndirect`
 * (v3.13.0) — the Team column (the person's teams within the caller's scope) shows where a
 * widened row sits. Corrections are chain-editable (v2.33.0), so every row here — direct or
 * indirect — stays manage-capable via the server-computed `canCorrect`; the action opens the
 * modal on that row's pool.
 */
export default function DaysOffBudgetsTable({
  includeIndirect,
}: {
  /** Widen from direct reports to the whole transitive subtree (v3.13.0) — the calendar/list
   * idiom. */
  includeIndirect?: boolean;
} = {}) {
  const { t, i18n } = useTranslation();
  const currentUserId = getUserId();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  // Whose corrections modal is open (the manager's edit surface — v1.43.0), on which pool.
  const [correctionsFor, setCorrectionsFor] = useState<DaysOffBudget | null>(null);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["daysOffBudgets", "managed", year, includeIndirect],
    queryFn: () => listDaysOffBudgets("managed", year, { includeIndirect }),
  });
  // The Status filter (v4.24.0): deactivated reports are hidden by default; the table is one
  // unpaged read, so it filters client-side.
  const [statusFilter, setStatusFilter] = useAccountStatusFilter("daysOff.budgets");
  const rows = (data ?? []).filter((b) => matchesAccountStatus(statusFilter, b.deactivated === true));
  const inactiveHidden = !isStatusFilterActive(statusFilter) && rows.length < (data?.length ?? 0);
  const days = (v: number) => formatDays(v, i18n.language);
  const poolsOf = (userId: number) =>
    (data ?? [])
      .filter((b) => b.userId === userId && !b.poolArchived)
      .map((b) => ({ id: b.poolTypeId, name: b.poolName }));

  return (
    <Stack gap="sm">
      {/* The compact toolbar line (v2.32.1, matching the drill-down's budget strip): the
          year Select drops its stacked label (aria-label keeps it accessible) so title and
          picker share a centerline. */}
      <Group justify="space-between" align="center">
        <Text size="sm" fw={600}>
          {t("daysOff.budget.teamTitle")}
        </Text>
        <Group gap="xs">
          <Select
            size="xs"
            aria-label={t("daysOff.budget.year")}
            data={[currentYear - 1, currentYear, currentYear + 1].map((y) => String(y))}
            value={String(year)}
            onChange={(v) => v && setYear(Number(v))}
            allowDeselect={false}
            w={90}
          />
          <AccountStatusSelect value={statusFilter} onChange={setStatusFilter} compact />
        </Group>
      </Group>

      {isError && (
        <Alert color="red" variant="light">
          {t("daysOff.budget.loadError")}
        </Alert>
      )}

      <ResponsiveTable density="wide">
        <ResponsiveTable.Thead>
          <ResponsiveTable.Tr>
            <ResponsiveTable.Th>{t("daysOff.calendar.personColumn")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("teams.team")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("daysOff.pool.label")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("daysOff.budget.allowance")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("daysOff.budget.carriedOver")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("daysOff.budget.corrected")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("daysOff.budget.used")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("daysOff.budget.remaining")}</ResponsiveTable.Th>
            <ResponsiveTable.Th actions aria-label={t("common.table.actions")} />
          </ResponsiveTable.Tr>
        </ResponsiveTable.Thead>
        <ResponsiveTable.Tbody>
          {isLoading && !data ? (
            <TableLoadingRow colSpan={COLUMN_COUNT} />
          ) : rows.length > 0 ? (
            rows.map((b) => (
              <ResponsiveTable.Tr key={`${b.userId}-${b.poolTypeId}`}>
                <ResponsiveTable.Td label={t("daysOff.calendar.personColumn")}>
                  {/* The person cell repeats on every pool row — a sortable, filterable
                      flat table beats rowspans for the reading order. */}
                  <Group gap="xs" wrap="nowrap">
                    <PersonCell
                      userId={b.userId}
                      name={b.userName}
                      deleted={b.userDeleted}
                      currentUserId={currentUserId}
                    />
                    {b.deactivated && <InactivePill />}
                  </Group>
                </ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("teams.team")}>
                  <TeamBadges teams={b.teams ?? []} />
                </ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("daysOff.pool.label")}>
                  <Group gap={6} wrap="wrap">
                    <Text size="sm" span>
                      {b.poolName}
                    </Text>
                    {b.poolArchived && (
                      <Badge size="xs" variant="light" color="gray">
                        {t("daysOff.pool.archived")}
                      </Badge>
                    )}
                  </Group>
                </ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("daysOff.budget.allowance")}>{b.allowance != null ? days(b.allowance) : "—"}</ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("daysOff.budget.carriedOver")}>{days(b.carriedOver)}</ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("daysOff.budget.corrected")}>{b.corrected === 0 ? "—" : `${b.corrected > 0 ? "+" : ""}${days(b.corrected)}`}</ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("daysOff.budget.used")}>{days(b.used)}</ResponsiveTable.Td>
                <ResponsiveTable.Td label={t("daysOff.budget.remaining")}>
                  <Text size="sm" fw={600} span>
                    {days(b.remaining)}
                  </Text>
                </ResponsiveTable.Td>
                <ResponsiveTable.Td actions>
                  {/* ONE corrections entry per person (on their default row — the modal's Pool
                      select reaches the extra pools), so the action label stays unique. */}
                  {b.isDefault && (
                    <RowActions
                      primary={{
                        icon: <IconAdjustments size={16} />,
                        label: t("daysOff.corrections.title"),
                        ariaLabel: t("daysOff.corrections.openAria", { name: b.userName }),
                        onClick: () => setCorrectionsFor(b),
                      }}
                    />
                  )}
                </ResponsiveTable.Td>
              </ResponsiveTable.Tr>
            ))
          ) : !isError ? (
            <ResponsiveTable.Tr>
              <ResponsiveTable.Td colSpan={COLUMN_COUNT}>
                <EmptyState
                  icon={<IconBeach size={32} stroke={1.2} color="var(--mantine-color-dimmed)" />}
                  label={t(inactiveHidden ? "users.inactiveHiddenHint" : "daysOff.budget.noReports")}
                />
              </ResponsiveTable.Td>
            </ResponsiveTable.Tr>
          ) : null}
        </ResponsiveTable.Tbody>
      </ResponsiveTable>
      {inactiveHidden && rows.length > 0 && (
        <Text size="sm" c="dimmed">
          {t("users.inactiveHiddenHint")}
        </Text>
      )}

      <Modal
        opened={correctionsFor != null}
        onClose={() => setCorrectionsFor(null)}
        title={t("daysOff.corrections.modalTitle", { name: correctionsFor?.userName ?? "" })}
        size="lg"
      >
        {correctionsFor && (
          <DaysOffCorrections
            userId={correctionsFor.userId}
            defaultYear={year}
            canManage
            pools={poolsOf(correctionsFor.userId)}
          />
        )}
      </Modal>
    </Stack>
  );
}
