import { useState } from "react";
import { Alert, Group, Pill, Select, Stack, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconChecklist, IconExternalLink, IconHistory } from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { listOpenActionItems, type OpenActionItemPage, type OpenActionItemView } from "../api/oneonones";
import { getUserId } from "../api/session";
import ActionItemHistoryModal from "../components/ActionItemHistoryModal";
import ClearableTextInput from "../components/ClearableTextInput";
import DateCell from "../components/DateCell";
import EmptyState from "../components/EmptyState";
import FilterPanel from "../components/FilterPanel";
import PaginationBar from "../components/PaginationBar";
import PersonCell from "../components/PersonCell";
import ResponsiveTable from "../components/ResponsiveTable";
import RowActions from "../components/RowActions";
import SortHeader from "../components/SortHeader";
import TableLoadingRow from "../components/TableLoadingRow";
import { useCurrentPath } from "../hooks/useCurrentPath";
import { useIsManagerStatus } from "../hooks/useIsManager";
import { useManagedReports } from "../hooks/useManagedReports";
import { usePagedSort } from "../hooks/usePagedSort";
import { isOneOf, isString, useStoredState, writeStoredJson } from "../hooks/useStoredState";
import { formatIsoDate, todayIsoDate } from "../utils/datetime";
import { oneOnOneEditLink, oneOnOneViewLink } from "../utils/oneOnOneLinks";
import { loadErrorMessage } from "../utils/saveError";

const SORT_FIELDS = ["dueDate", "meetingDate", "counterpartName"] as const;
type SortField = (typeof SORT_FIELDS)[number];

const OWNER_FILTERS = ["ALL", "ME", "THEM"] as const;
type OwnerFilter = (typeof OWNER_FILTERS)[number];

const VIEWS = ["both", "managed", "own"] as const satisfies readonly OpenActionItemView[];

const STORE_KEY = "oneOnOnes.openActionItems";

type OpenItemRow = OpenActionItemPage["items"][number];

/** A row seen from the caller: the other party, and which side of the pair the caller is on. */
function perspective(row: OpenItemRow, currentUserId: number | null) {
  const callerManages = row.managerId === currentUserId;
  return {
    callerManages,
    counterpartId: callerManages ? row.subordinateId : row.managerId,
    counterpartName: callerManages ? row.subordinateName : row.managerName,
    // The owner is "You" when it is the caller's side of the pair (ViewOneOnOne's ownerDisplay rule).
    ownedByCaller: (row.owner === "MANAGER") === callerManages,
  };
}

// The hub tab's person filter: `?with=` (the Dashboard badge links) or the pre-v4.24.0
// `?subordinateId=`; digits only, else ignored.
function parsePersonId(raw: string | null): number | undefined {
  return raw != null && /^\d+$/.test(raw) ? Number(raw) : undefined;
}

/**
 * The caller's list of unresolved 1:1 action items (v4.19.0; both sides since v4.24.0): every
 * pair's LATEST meeting the caller is in — with their reports, with their managers, or both —
 * items of either owner. Read-only — a row links to its meeting (resolving happens in the editor)
 * and to the item's history.
 */
export default function OpenActionItemsTable() {
  const { t } = useTranslation();
  const currentUserId = getUserId();
  const here = useCurrentPath();
  const { isManager, isResolved } = useIsManagerStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const personId = parsePersonId(searchParams.get("with") ?? searchParams.get("subordinateId"));

  // Arriving with a person (the Dashboard badge links) must show that person's FULL open set, so
  // the list matches the badge's count: the stored side/owner/name filters are reset on mount,
  // BEFORE the stored-state hooks below read them, so the very first request is unfiltered.
  useState(() => {
    if (personId != null) {
      writeStoredJson(`${STORE_KEY}.filter.view`, "both");
      writeStoredJson(`${STORE_KEY}.filter.ownedBy`, "ALL");
      writeStoredJson(`${STORE_KEY}.filter.with`, "");
    }
    return null;
  });
  const [storedView, setView] = useStoredState<OpenActionItemView>(
    `${STORE_KEY}.filter.view`, "both", isOneOf(VIEWS),
  );
  // Someone who manages nobody gets no side picker: their list is every pair they are in (only
  // once that is KNOWN — while the role loads, the stored side stands, so a manager's first
  // request is not thrown away; a narrowed stored side waits for the role, so a former manager
  // never fires a doomed `managed` request first).
  const view: OpenActionItemView = isResolved && !isManager ? "both" : storedView;
  const [ownerFilter, setOwnerFilter] = useStoredState<OwnerFilter>(
    `${STORE_KEY}.filter.ownedBy`, "ALL", isOneOf(OWNER_FILTERS),
  );
  const [nameFilter, setNameFilter] = useStoredState(`${STORE_KEY}.filter.with`, "", isString);
  const activeFilterCount =
    (view !== "both" ? 1 : 0) + (ownerFilter !== "ALL" ? 1 : 0) + (nameFilter.trim() ? 1 : 0);
  const [debouncedName] = useDebouncedValue(nameFilter, 300);

  // Soonest due first; undated items trail in both directions (server-side).
  const { page, setPage, pageSize, setPageSize, sortField, sortDir, sortParam, toggleSort } =
    usePagedSort<SortField>(
      "dueDate",
      [debouncedName, ownerFilter, view, personId],
      { key: STORE_KEY, sortFields: SORT_FIELDS },
    );

  const { data, isPending, isError, error } = useQuery({
    queryKey: [
      "oneOnOnes",
      "openActionItems",
      page,
      pageSize,
      sortParam,
      view,
      ownerFilter,
      personId,
      debouncedName,
    ],
    queryFn: () =>
      listOpenActionItems({
        page,
        pageSize,
        sort: sortParam,
        view,
        ownedByMe: ownerFilter === "ALL" ? undefined : ownerFilter === "ME",
        counterpartId: personId,
        counterpartName: debouncedName || undefined,
      }),
    enabled: isResolved || view === "both",
    placeholderData: keepPreviousData,
  });

  // The chip names the person from fetched data only — never from the URL: the rows carry the
  // name; when the page is empty, the caller's own reports pool answers (else a generic label).
  const firstRow = data?.items[0];
  const rowName = firstRow ? perspective(firstRow, currentUserId).counterpartName : undefined;
  const needPool = personId != null && data != null && rowName == null && isManager;
  const { reports } = useManagedReports(needPool);
  const chipName = rowName ?? reports.find((r) => r.userId === personId)?.name;

  function clearPerson() {
    setSearchParams(
      (params) => {
        params.delete("with");
        params.delete("subordinateId");
        return params;
      },
      { replace: true },
    );
  }

  const [historyItem, setHistoryItem] = useState<
    { id: number; managerName: string; subordinateName: string } | null
  >(null);

  const today = todayIsoDate();
  const total = data?.total ?? 0;
  const columnCount = 7;
  const filtered = activeFilterCount > 0 || personId != null;
  const you = t("common.state.you");

  return (
    <Stack gap="md">
      <FilterPanel activeFilterCount={activeFilterCount} storageKey={STORE_KEY}>
        {isManager && (
          <Select
            label={t("oneOnOne.openItems.side")}
            data={[
              { value: "both", label: t("oneOnOne.openItems.sideBoth") },
              { value: "managed", label: t("oneOnOne.openItems.sideManaged") },
              { value: "own", label: t("oneOnOne.openItems.sideOwn") },
            ]}
            value={view}
            onChange={(v) => setView((v as OpenActionItemView | null) ?? "both")}
            allowDeselect={false}
            w={220}
          />
        )}
        <Select
          label={t("oneOnOne.owner")}
          data={[
            { value: "ALL", label: t("common.state.all") },
            { value: "ME", label: you },
            { value: "THEM", label: t("oneOnOne.openItems.ownerThem") },
          ]}
          value={ownerFilter}
          onChange={(v) => setOwnerFilter((v as OwnerFilter | null) ?? "ALL")}
          allowDeselect={false}
          w={180}
        />
        <ClearableTextInput
          label={t("oneOnOne.openItems.with")}
          value={nameFilter}
          onChange={setNameFilter}
          clearLabel={t("oneOnOne.openItems.clearWith")}
        />
      </FilterPanel>

      {personId != null && (
        <Group gap="xs">
          <Pill
            size="md"
            withRemoveButton
            onRemove={clearPerson}
            // Pill hides its remove button from assistive tech by default (it lives inside a
            // PillsInput there); this chip stands alone, so the button is a real, named control.
            removeButtonProps={{
              "aria-hidden": false,
              tabIndex: 0,
              "aria-label": t("oneOnOne.openItems.clearPerson"),
            }}
          >
            {chipName != null
              ? t("oneOnOne.openItems.onlyWith", { name: chipName })
              : t("oneOnOne.openItems.onlyWithFallback")}
          </Pill>
        </Group>
      )}

      {isError && (
        <Alert color="red" variant="light" title={t("oneOnOne.openItems.loadError")}>
          {loadErrorMessage(error, t)}
        </Alert>
      )}

      <ResponsiveTable density="wide">
        <ResponsiveTable.Thead>
          <ResponsiveTable.Tr>
            <ResponsiveTable.Th sortable>
              <SortHeader
                field="counterpartName"
                label={t("oneOnOne.openItems.with")}
                activeField={sortField}
                activeDir={sortDir}
                onToggle={toggleSort}
              />
            </ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("oneOnOne.openItems.item")}</ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("oneOnOne.owner")}</ResponsiveTable.Th>
            <ResponsiveTable.Th sortable>
              <SortHeader
                field="dueDate"
                label={t("oneOnOne.dueDate")}
                activeField={sortField}
                activeDir={sortDir}
                onToggle={toggleSort}
              />
            </ResponsiveTable.Th>
            <ResponsiveTable.Th>{t("oneOnOne.openItems.openSince")}</ResponsiveTable.Th>
            <ResponsiveTable.Th sortable>
              <SortHeader
                field="meetingDate"
                label={t("oneOnOne.meetingDate")}
                activeField={sortField}
                activeDir={sortDir}
                onToggle={toggleSort}
              />
            </ResponsiveTable.Th>
            <ResponsiveTable.Th actions aria-label={t("common.table.actions")} />
          </ResponsiveTable.Tr>
        </ResponsiveTable.Thead>
        <ResponsiveTable.Tbody>
          {isPending && !data ? (
            <TableLoadingRow colSpan={columnCount} />
          ) : data && data.items.length > 0 ? (
            data.items.map((m: OpenItemRow) => {
              const p = perspective(m, currentUserId);
              return (
                <ResponsiveTable.Tr key={m.id}>
                  <ResponsiveTable.Td label={t("oneOnOne.openItems.with")}>
                    <Stack gap={0}>
                      <PersonCell userId={p.counterpartId} name={p.counterpartName} currentUserId={currentUserId} />
                      {/* The other party's role in the pair: the caller manages them, or they manage the caller. */}
                      <Text size="xs" c="dimmed">
                        {p.callerManages ? t("oneOnOne.subordinate") : t("oneOnOne.manager")}
                      </Text>
                    </Stack>
                  </ResponsiveTable.Td>
                  <ResponsiveTable.Td label={t("oneOnOne.openItems.item")} primary>
                    <Text size="sm" lineClamp={2} title={m.content} style={{ whiteSpace: "pre-wrap" }}>
                      {m.content}
                    </Text>
                  </ResponsiveTable.Td>
                  <ResponsiveTable.Td label={t("oneOnOne.owner")}>
                    <Text size="sm">{p.ownedByCaller ? you : p.counterpartName}</Text>
                  </ResponsiveTable.Td>
                  <ResponsiveTable.Td label={t("oneOnOne.dueDate")}>
                    <DueCell dueDate={m.dueDate} today={today} />
                  </ResponsiveTable.Td>
                  <ResponsiveTable.Td label={t("oneOnOne.openItems.openSince")}>
                    <DateCell value={m.firstAppearedOn ?? m.meetingDate} mode="date" />
                  </ResponsiveTable.Td>
                  <ResponsiveTable.Td label={t("oneOnOne.meetingDate")}>
                    <DateCell value={m.meetingDate} mode="date" />
                  </ResponsiveTable.Td>
                  <ResponsiveTable.Td actions>
                    <RowActions
                      name={p.counterpartName}
                      primary={{
                        icon: <IconExternalLink size={16} />,
                        label: t("oneOnOne.openItems.openMeeting"),
                        ariaLabel: t("oneOnOne.openItems.openMeetingAria", { name: p.counterpartName }),
                        // The row's meeting is the pair's latest: its manager edits it (Save/Close
                        // return to this tab, filters included, through the back override); the
                        // report reads it.
                        to: p.callerManages
                          ? oneOnOneEditLink(m.meetingId, "managed", here)
                          : oneOnOneViewLink(m.meetingId, "own", here),
                      }}
                      items={[
                        {
                          icon: <IconHistory size={16} />,
                          label: t("oneOnOne.history"),
                          ariaLabel: t("oneOnOne.openItems.historyOf", { name: p.counterpartName }),
                          onClick: () =>
                            setHistoryItem({
                              id: m.id,
                              managerName: p.callerManages ? you : m.managerName,
                              subordinateName: p.callerManages ? m.subordinateName : you,
                            }),
                        },
                      ]}
                    />
                  </ResponsiveTable.Td>
                </ResponsiveTable.Tr>
              );
            })
          ) : !isError ? (
            <ResponsiveTable.Tr>
              <ResponsiveTable.Td colSpan={columnCount}>
                <EmptyState
                  icon={<IconChecklist size={32} stroke={1.2} color="var(--mantine-color-dimmed)" />}
                  label={filtered ? t("oneOnOne.openItems.noItemsFiltered") : t("oneOnOne.openItems.noItems")}
                />
              </ResponsiveTable.Td>
            </ResponsiveTable.Tr>
          ) : null}
        </ResponsiveTable.Tbody>
      </ResponsiveTable>

      <PaginationBar
        total={total}
        pending={isPending && !data}
        page={page}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        rowsPerPageLabelKey="oneOnOne.rowsPerPage"
      />

      <ActionItemHistoryModal
        itemId={historyItem?.id ?? null}
        onClose={() => setHistoryItem(null)}
        managerName={historyItem?.managerName ?? ""}
        subordinateName={historyItem?.subordinateName ?? ""}
      />
    </Stack>
  );
}

// The due date; a past one is set in the error ink AND spelled out "Overdue" (never colour alone).
// ISO dates compare chronologically as strings; `today` is the viewer's LOCAL calendar day.
function DueCell({ dueDate, today }: { dueDate: string | null; today: string }) {
  const { t, i18n } = useTranslation();
  if (dueDate == null) return <DateCell value={null} />;
  if (dueDate >= today) return <DateCell value={dueDate} mode="date" />;
  return (
    <Stack gap={0}>
      <Text size="sm" component="span" c="var(--lettuce-ink-error)">
        {formatIsoDate(dueDate, i18n.language)}
      </Text>
      <Text size="xs" fw={600} component="span" c="var(--lettuce-ink-error)">
        {t("oneOnOne.openItems.overdue")}
      </Text>
    </Stack>
  );
}
