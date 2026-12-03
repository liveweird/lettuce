import type { TFunction } from "i18next";
import { formatGoalValue } from "./goalValues";
import type { CellState, GridColumn } from "./teamKpiGrid";

/** What a cell says about itself beyond its value: the state wording, or the error (a server one wins) that blocks the save; `null` = nothing to say. */
export function describeCell(
  state: CellState,
  serverError: string | undefined,
  column: GridColumn,
  locale: string,
  t: TFunction,
): string | null {
  if (serverError) return serverError;
  switch (state.kind) {
    case "invalid":
      return t(state.errorKey);
    case "added":
      return t("teamKpi.grid.state.added");
    case "corrected":
      return t("teamKpi.grid.state.corrected", { old: formatGoalValue(column.kpi.type, state.old, locale) });
    case "removed":
      return t("teamKpi.grid.state.removed", { old: formatGoalValue(column.kpi.type, state.old, locale) });
    default:
      return null;
  }
}
