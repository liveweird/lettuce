import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Paper, Stack, Text } from "@mantine/core";
import { MAX_BATCH_CHANGES, saveTeamKpiValueBatch } from "../api/teamkpis";
import { hasFeature } from "../api/session";
import CenteredLoader from "../components/CenteredLoader";
import DiscardGuard from "../components/DiscardGuard";
import FormFooter from "../components/FormFooter";
import PageHeader from "../components/PageHeader";
import TeamKpiGridTable from "../components/TeamKpiGridTable";
import TeamKpiLeftOutNotice from "../components/TeamKpiLeftOutNotice";
import { useDiscardGuard } from "../hooks/useDiscardGuard";
import { useSelectedTeamKpis } from "../hooks/useSelectedTeamKpis";
import { useGridColumns, useTeamKpiGrid } from "../hooks/useTeamKpiGrid";
import { buildBatchRequest } from "../utils/teamKpiGrid";
import { describeSaveFailure } from "../utils/teamKpiGridSave";
import { invalidateTeamKpis } from "../utils/teamKpiQueries";
import { parseKpiIds } from "../utils/teamKpiSelection";
import { showSuccessToast } from "../utils/toast";
import { loadErrorMessage } from "../utils/saveError";
import { safeBackParam } from "../utils/url";

const DEFAULT_BACK_TO = "/team-kpis";

/**
 * The data-entry grid (`/team-kpis/data?ids=12,15&back=…`, v4.25.0): the selected KPIs as columns, their dates as rows, ONE
 * atomic Save through the batch endpoint. A form page — no top back link, it leaves through the footer (the discard guard covers
 * unsaved typing). The grid keeps only what the user typed (`useTeamKpiGrid`); a rejected save marks the cells the server named
 * (pointers mapped back through `buildBatchRequest().locate`) or says which KPIs cannot be written, and keeps the typing.
 */
export default function TeamKpiDataGrid() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const ids = parseKpiIds(searchParams.get("ids"));
  const backTo = safeBackParam(searchParams) ?? DEFAULT_BACK_TO;
  const { loading, error, loaded, unreadable } = useSelectedTeamKpis(ids);
  const columns = useGridColumns(loaded);
  const grid = useTeamKpiGrid(columns, locale);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const { requestCancel, guardProps } = useDiscardGuard({ isDirty: () => grid.isDirty, to: backTo });

  if (!hasFeature("TEAM_KPIS")) return <Navigate to="/" replace />;

  async function save() {
    setSaveMessage(null);
    grid.setServerErrors([]);
    if (grid.invalid.length > 0) {
      setSaveMessage(t("teamKpi.grid.error.fixInvalid", { count: grid.invalid.length }));
      grid.requestFocus(grid.invalid[0].date, grid.invalid[0].kpiId);
      return;
    }
    if (grid.changes.length > MAX_BATCH_CHANGES) {
      setSaveMessage(t("teamKpi.grid.error.tooManyChanges", { max: MAX_BATCH_CHANGES }));
      return;
    }
    const { body, locate } = buildBatchRequest(columns, grid.changes);
    setSaving(true);
    try {
      await saveTeamKpiValueBatch(body);
      await invalidateTeamKpis(queryClient, body.kpis.map((entry) => entry.kpiId));
      showSuccessToast(t("teamKpi.toast.saved"));
      navigate(backTo, { replace: true });
    } catch (err) {
      const failure = describeSaveFailure(err, t, columns, locate);
      grid.setServerErrors(failure.cells);
      if (failure.cells.length > 0) grid.requestFocus(failure.cells[0].date, failure.cells[0].kpiId);
      if (failure.refetch) void invalidateTeamKpis(queryClient, ids);
      setSaveMessage(failure.message);
      setSaving(false);
    }
  }

  const close = (
    <FormFooter sticky>
      <Button variant="default" onClick={() => navigate(backTo)}>
        {t("common.action.close")}
      </Button>
    </FormFooter>
  );
  const header = <PageHeader title={t("teamKpi.grid.title")} description={t("teamKpi.grid.hint")} mb="lg" />;

  if (ids.length === 0 || (!loading && !error && loaded.length === 0)) {
    return (
      <Paper withBorder shadow="sm" p="xl" radius="md">
        <Stack gap="md">
          {header}
          <Text c="dimmed">{t("teamKpi.select.nothingSelected")}</Text>
          <TeamKpiLeftOutNotice unreadable={unreadable.length} otherType={[]} noData={[]} />
          {close}
        </Stack>
      </Paper>
    );
  }
  if (loading || error) {
    return (
      <Paper withBorder shadow="sm" p="xl" radius="md">
        <Stack gap="md">
          {header}
          {loading ? (
            <CenteredLoader />
          ) : (
            <Alert color="red" variant="light">
              {loadErrorMessage(error, t)}
            </Alert>
          )}
          {close}
        </Stack>
      </Paper>
    );
  }

  const allReadOnly = columns.every((column) => column.readOnly !== null);
  return (
    <Paper withBorder shadow="sm" p="xl" radius="md">
      <Stack gap="md">
        {header}
        <TeamKpiLeftOutNotice unreadable={unreadable.length} otherType={[]} noData={[]} />
        {allReadOnly && (
          <Alert color="gray" variant="light" role="status">
            {t("teamKpi.grid.allReadOnly")}
          </Alert>
        )}
        <TeamKpiGridTable grid={grid} columns={columns} locale={locale} />
        {saveMessage && (
          <Alert color="red" variant="light">
            {saveMessage}
          </Alert>
        )}
        {allReadOnly ? (
          close
        ) : (
          <FormFooter sticky>
            <Button variant="default" onClick={requestCancel} disabled={saving}>
              {t("common.action.cancel")}
            </Button>
            <Button onClick={() => void save()} loading={saving} disabled={saving || !grid.isDirty}>
              {t("common.action.save")}
            </Button>
          </FormFooter>
        )}
      </Stack>
      <DiscardGuard {...guardProps} />
    </Paper>
  );
}
