import { memo, useId } from "react";
import { Table, Text, VisuallyHidden } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { formatIsoDate } from "../utils/datetime";
import { formatGoalValue } from "../utils/goalValues";
import { cellState, formatCellNumber, type GridColumn } from "../utils/teamKpiGrid";
import { describeCell } from "../utils/teamKpiGridCopy";
import ResponsiveTable from "./ResponsiveTable";
import classes from "./TeamKpiGrid.module.css";

/**
 * One date row of the grid. Memoised: the draft and the server errors are passed per row (`cells` / `errors` keep their identity
 * until THIS row changes), so a keystroke re-renders one row. Editable cells are plain text inputs carrying `data-row` / `data-col`
 * (and `data-date` / `data-kpi`) — the grid's delegated key, focus and paste handlers read them; read-only cells are plain text.
 * A cell's accessible NAME is always "KPI, date"; its state or error (new value, changed, will be removed, "Enter a number", a
 * server message) is a visually hidden note the input points at with `aria-describedby` (sighted users get the error outline and
 * the status line under the table).
 */
const TeamKpiGridRow = memo(function TeamKpiGridRow({
  date,
  row,
  columns,
  cells,
  errors,
  locale,
  onChange,
  onCommit,
}: {
  date: string;
  /** The row's index among the shown rows. */
  row: number;
  columns: readonly GridColumn[];
  cells: Readonly<Record<number, string>> | undefined;
  errors: Readonly<Record<number, string>> | undefined;
  locale: string;
  onChange: (date: string, kpiId: number, text: string) => void;
  onCommit: (date: string, kpiId: number) => void;
}) {
  const { t } = useTranslation();
  const dateLabel = formatIsoDate(date, locale);
  const noteIdPrefix = useId();
  return (
    <ResponsiveTable.Tr>
      <Table.Th scope="row" role="rowheader" data-primary className={classes.rowHeader}>
        {dateLabel}
      </Table.Th>
      {columns.map((column, col) => {
        const kpiId = column.kpi.id;
        const saved = column.original.get(date);
        if (column.readOnly) {
          return (
            <ResponsiveTable.Td key={kpiId} label={column.label}>
              <Text size="sm" className={classes.readOnlyValue}>
                {saved === undefined ? "—" : formatGoalValue(column.kpi.type, saved, locale)}
              </Text>
            </ResponsiveTable.Td>
          );
        }
        const text = cells?.[kpiId];
        const state = cellState(column, date, text, locale);
        const serverError = errors?.[kpiId];
        const message = describeCell(state, serverError, column, locale, t);
        const dataState = serverError ? "invalid" : state.kind === "unchanged" ? undefined : state.kind;
        const noteId = message ? `${noteIdPrefix}-${kpiId}` : undefined;
        return (
          <ResponsiveTable.Td key={kpiId} label={column.label} className={classes.cell} data-state={dataState}>
            <input
              type="text"
              // A NUMBER may be negative and decimal-pad keyboards (iOS) have no minus sign; a PERCENTAGE never is.
              inputMode={column.kpi.type === "PERCENTAGE" ? "decimal" : "text"}
              autoComplete="off"
              className={classes.input}
              data-row={row}
              data-col={col}
              data-date={date}
              data-kpi={kpiId}
              value={text ?? (saved === undefined ? "" : formatCellNumber(saved, locale))}
              placeholder={state.kind === "removed" ? formatCellNumber(state.old, locale) : undefined}
              aria-label={t("teamKpi.grid.cellAria", { kpi: column.label, date: dateLabel })}
              aria-describedby={noteId}
              aria-invalid={dataState === "invalid" || undefined}
              onChange={(event) => onChange(date, kpiId, event.currentTarget.value)}
              onBlur={() => onCommit(date, kpiId)}
            />
            {noteId && <VisuallyHidden id={noteId}>{message}</VisuallyHidden>}
          </ResponsiveTable.Td>
        );
      })}
    </ResponsiveTable.Tr>
  );
});

export default TeamKpiGridRow;
