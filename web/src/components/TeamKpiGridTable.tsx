import { useEffect, useRef, useState, type ClipboardEvent, type FocusEvent, type KeyboardEvent } from "react";
import { Alert, Badge, Button, Group, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { TeamKpiGrid } from "../hooks/useTeamKpiGrid";
import { todayIsoDate } from "../utils/datetime";
import { formatTargetValue } from "../utils/goalValues";
import { cellState, type GridColumn } from "../utils/teamKpiGrid";
import { describeCell } from "../utils/teamKpiGridCopy";
import { nextCell } from "../utils/teamKpiGridKeys";
import DateField from "./DateField";
import ResponsiveTable from "./ResponsiveTable";
import TeamKpiGridRow from "./TeamKpiGridRow";

interface CellAddress {
  row: number;
  col: number;
  date: string;
  kpiId: number;
}

/** The grid cell an event came from (`null` for anything that is not one of its inputs). */
function cellOf(target: EventTarget): CellAddress | null {
  if (!(target instanceof HTMLInputElement) || target.dataset.row === undefined) return null;
  return {
    row: Number(target.dataset.row),
    col: Number(target.dataset.col),
    date: target.dataset.date as string,
    kpiId: Number(target.dataset.kpi),
  };
}

/**
 * The dates x KPIs matrix of the data-entry grid: the "add a date" control, the table itself (one memoised row per date) and its
 * status line. Keyboard, focus and paste are ONE delegated handler each on the wrapper — the rows stay dumb. `grid` is the state
 * (`useTeamKpiGrid`); the page owns saving.
 */
export default function TeamKpiGridTable({ grid, columns, locale }: { grid: TeamKpiGrid; columns: readonly GridColumn[]; locale: string }) {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<{ date: string; kpiId: number } | null>(null);
  const [newDate, setNewDate] = useState(todayIsoDate());
  const [addError, setAddError] = useState<string | null>(null);
  const [pasteNotice, setPasteNotice] = useState<{ error: boolean; text: string } | null>(null);

  const editableCols = columns.flatMap((column, index) => (column.readOnly ? [] : [index]));
  const hasEditable = editableCols.length > 0;
  const { focusRequest, clearFocusRequest } = grid;

  useEffect(() => {
    if (!focusRequest) return;
    const byKpi = focusRequest.kpiId === null ? "" : `[data-kpi="${focusRequest.kpiId}"]`;
    wrapperRef.current?.querySelector<HTMLInputElement>(`input[data-date="${focusRequest.date}"]${byKpi}`)?.focus();
    // Consumed: a table that remounts (loading, error, back) must not replay it.
    clearFocusRequest();
  }, [focusRequest, clearFocusRequest]);

  function focusCell(row: number, col: number) {
    wrapperRef.current?.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const cell = cellOf(event.target);
    if (!cell || event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      grid.revertCell(cell.date, cell.kpiId);
      return;
    }
    const input = event.target as HTMLInputElement;
    const target = nextCell({
      key: event.key,
      shiftKey: event.shiftKey,
      row: cell.row,
      col: cell.col,
      caretStart: input.selectionStart ?? 0,
      caretEnd: input.selectionEnd ?? 0,
      textLength: input.value.length,
      rowCount: grid.shownDates.length,
      editableCols,
    });
    if (target) {
      event.preventDefault();
      focusCell(target.row, target.col);
    }
  }

  function handleFocus(event: FocusEvent<HTMLDivElement>) {
    const cell = cellOf(event.target);
    if (!cell) return;
    (event.target as HTMLInputElement).select();
    setFocused({ date: cell.date, kpiId: cell.kpiId });
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    const cell = cellOf(event.target);
    const anchor = cell ? { date: cell.date, col: cell.col } : null;
    const result = grid.paste(event.clipboardData.getData("text/plain"), anchor);
    if (result.kind === "native") return;
    event.preventDefault();
    if (result.kind === "error") setPasteNotice({ error: true, text: t(result.errorKey, result.params) });
    else {
      const notes = [
        ...(result.skippedReadOnly ? [t("teamKpi.grid.paste.skippedReadOnly")] : []),
        ...(result.mappedByPosition ? [t("teamKpi.grid.paste.mappedByPosition")] : []),
      ];
      setPasteNotice(notes.length > 0 ? { error: false, text: notes.join(" ") } : null);
    }
  }

  function submitNewDate() {
    if (newDate === "") setAddError(t("teamKpi.validation.dateRequired"));
    else if (newDate > todayIsoDate()) setAddError(t("teamKpi.validation.dateInFuture"));
    else {
      setAddError(null);
      grid.addDate(newDate);
    }
  }

  const focusedColumn = focused ? columns.find((column) => column.kpi.id === focused.kpiId) : undefined;
  const focusedMessage =
    focused && focusedColumn
      ? describeCell(
          cellState(focusedColumn, focused.date, grid.draft.cells[focused.date]?.[focused.kpiId], locale),
          grid.serverErrors[focused.date]?.[focused.kpiId],
          focusedColumn,
          locale,
          t,
        )
      : null;
  const focusedBlocked =
    focused && focusedColumn
      ? (grid.serverErrors[focused.date]?.[focused.kpiId] !== undefined ||
        cellState(focusedColumn, focused.date, grid.draft.cells[focused.date]?.[focused.kpiId], locale).kind === "invalid")
      : false;

  return (
    <Stack gap="sm">
      {hasEditable && (
        <>
          <Text size="sm" c="dimmed">
            {t("teamKpi.grid.pasteHint")}
          </Text>
          <Group align="flex-start" gap="sm" wrap="wrap">
            <DateField label={t("teamKpi.date")} value={newDate} maxIso={todayIsoDate()} onChange={setNewDate} error={addError} w={180} />
            <Button variant="default" mt={25} onClick={submitNewDate}>
              {t("teamKpi.grid.addDate")}
            </Button>
          </Group>
        </>
      )}
      {pasteNotice && (
        <Alert color={pasteNotice.error ? "red" : "gray"} variant="light" role={pasteNotice.error ? "alert" : "status"}>
          {pasteNotice.text}
        </Alert>
      )}
      <div ref={wrapperRef} onKeyDown={handleKeyDown} onFocus={handleFocus} onBlur={() => setFocused(null)} onPaste={handlePaste}>
        <ResponsiveTable mode="matrix" density="normal" minWidth={Math.max(480, 160 + columns.length * 170)}>
          <ResponsiveTable.Thead>
            <ResponsiveTable.Tr>
              <ResponsiveTable.Th primary>{t("teamKpi.date")}</ResponsiveTable.Th>
              {columns.map((column) => (
                <ResponsiveTable.Th key={column.kpi.id}>
                  <Stack gap={2} align="flex-end">
                    <Text size="sm" fw={600} ta="right">
                      {column.label}
                    </Text>
                    <Text size="xs" c="dimmed" fw={400}>
                      {t("teamKpi.target")}: {formatTargetValue(column.kpi.type, column.kpi.targetValue, column.kpi.targetDirection, locale)}
                    </Text>
                    {column.readOnly && (
                      <Badge variant="light" color="gray" size="sm" style={{ maxWidth: "100%" }}>
                        {t(`teamKpi.grid.readOnly.${column.readOnly}`)}
                      </Badge>
                    )}
                  </Stack>
                </ResponsiveTable.Th>
              ))}
            </ResponsiveTable.Tr>
          </ResponsiveTable.Thead>
          <ResponsiveTable.Tbody>
            {grid.shownDates.length === 0 ? (
              <ResponsiveTable.Tr>
                <ResponsiveTable.Td colSpan={columns.length + 1}>
                  <Text size="sm" c="dimmed">
                    {t("teamKpi.grid.empty")}
                  </Text>
                </ResponsiveTable.Td>
              </ResponsiveTable.Tr>
            ) : (
              grid.shownDates.map((date, row) => (
                <TeamKpiGridRow
                  key={date}
                  date={date}
                  row={row}
                  columns={columns}
                  cells={grid.draft.cells[date]}
                  errors={grid.serverErrors[date]}
                  locale={locale}
                  onChange={grid.setCell}
                  onCommit={grid.commitCell}
                />
              ))
            )}
          </ResponsiveTable.Tbody>
        </ResponsiveTable>
      </div>
      {grid.olderHidden && (
        <Group>
          <Button variant="subtle" size="xs" onClick={grid.showOlder}>
            {t("teamKpi.grid.showOlder")}
          </Button>
        </Group>
      )}
      {hasEditable && (
        <Text role="status" size="sm" c={focusedBlocked ? "var(--lettuce-ink-error)" : "dimmed"}>
          {focusedBlocked && focusedMessage
            ? focusedMessage
            : grid.changes.length > 0
              ? t("teamKpi.grid.summary", { count: grid.changes.length })
              : t("teamKpi.grid.noChanges")}
        </Text>
      )}
    </Stack>
  );
}
