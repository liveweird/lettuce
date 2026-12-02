import {
  isUniqueIdConflict,
  userFormValidation,
  type UserFormValues,
} from "../utils/userForm";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Link as RouterLink,
  Navigate,
  useNavigate,
  useParams,
} from "react-router-dom";
import {
  Alert,
  Button,
  Center,
  Checkbox,
  Container,
  Paper,
  Stack,
} from "@mantine/core";
import LoadingSpinner from "../components/LoadingSpinner";
import { useForm } from "@mantine/form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/http";
import { getUserId, isAdmin } from "../api/session";
import { getUser, setUserLanguage, updateUser } from "../api/users";
import { asSupportedLanguage, switchLanguage } from "../i18n";
import { showSuccessToast } from "../utils/toast";
import DiscardGuard from "../components/DiscardGuard";
import FormFooter from "../components/FormFooter";
import PageHeader from "../components/PageHeader";
import UserFormFields from "../components/UserFormFields";
import { useDiscardGuard } from "../hooks/useDiscardGuard";
import { saveErrorMessage } from "../utils/saveError";
import { invalidateUser } from "../utils/userQueries";

const canonicalEmail = (email: string) => email.trim().toLowerCase();

export default function EditUser() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // The shared form vocabulary (utils/userForm.ts) — the language rides its own endpoint
  // (v2.21.0), never the whole-user PUT (see onSubmit).
  const form = useForm<UserFormValues>({
    initialValues: {
      name: "",
      email: "",
      roles: [],
      uniqueId: "",
      language: "en",
    },
    validate: userFormValidation(t),
  });
  const { requestCancel, guardProps } = useDiscardGuard({ isDirty: () => form.isDirty(), to: "/users" });

  const idIsValid = Number.isFinite(id) && id > 0;

  const { data, isLoading, isError, error: fetchError } = useQuery({
    queryKey: ["user", id],
    queryFn: () => getUser(id),
    enabled: idIsValid && isAdmin(),
    retry: false,
  });

  // Derived, not effect-set (the PulseSettingsCard precedent): initialize applies once.

  if (data && !form.initialized) {
      form.initialize({
        name: data.name,
        email: data.email,
        roles: [...data.roles],
        uniqueId: data.uniqueId ?? "",
        language: asSupportedLanguage(data.language),
        ssoApprovedEmail: data.ssoEmailLinkAllowed ? canonicalEmail(data.email) : null,
      });
  }

  if (!isAdmin()) return <Navigate to="/users" replace />;
  if (!idIsValid) return <Navigate to="/users" replace />;

  const canApproveSso = typeof data?.ssoEmailLinkAllowed === "boolean";

  async function onSubmit(values: UserFormValues) {
    setError(null);
    if (data?.hasPassword === false && values.roles.some((role) => role === "ADMIN" || role === "HR")) {
      setError(t("users.passwordRequiredForProtection"));
      return;
    }
    setSubmitting(true);
    try {
      const email = canonicalEmail(values.email);
      const approved = values.ssoApprovedEmail === email;
      const approvalChanged = approved !== data?.ssoEmailLinkAllowed || (approved && email !== canonicalEmail(data?.email ?? ""));
      await updateUser(id, {
        name: values.name,
        email: values.email,
        roles: values.roles,
        ...(values.uniqueId.trim() !== "" ? { uniqueId: values.uniqueId.trim() } : {}),
        ...(canApproveSso && approvalChanged ? { ssoEmailLinkAllowed: approved } : {}),
      });
      // The language rides its own endpoint (v2.21.0) — saved only when actually changed,
      // AFTER the main update so a failed save never half-applies.
      if (data && values.language !== asSupportedLanguage(data.language)) {
        await setUserLanguage(id, values.language);
        // Editing one's own account applies the language immediately (the features self-edit
        // precedent); others pick it up at their next sign-in or token refresh.
        if (getUserId() === id) switchLanguage(values.language).catch((e) => console.error("Language switch failed", e));
      }
      await invalidateUser(queryClient, id);
      showSuccessToast(t("users.toast.updated"));
      navigate("/users", { replace: true });
    } catch (err) {
      // A duplicate email or unique id is a field-level problem, not a page-level one —
      // the ProblemDetail detail decides which field (both clashes share the 409).
      if (isUniqueIdConflict(err)) {
        form.setFieldError("uniqueId", t("users.uniqueIdAlreadyInUse"));
      } else if (err instanceof ApiError && err.status === 409) {
        form.setFieldError("email", t("users.emailAlreadyInUse"));
      } else {
        setError(
          saveErrorMessage(err, t, {
            forbidden: "users.noPermissionEdit",
            notFound: "users.userNoLongerExists",
            failedStatus: "users.editFailedStatus",
            failed: "users.editFailedNetwork",
          }),
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  const notFound = isError && fetchError instanceof ApiError && fetchError.status === 404;

  return (
    <>
      <PageHeader title={t("users.editUser")} mb="lg" />
      <Container size="sm" px={0}>
        <Paper withBorder shadow="sm" p="xl" radius="md">
          {isLoading ? (
            <Center py="xl">
              <LoadingSpinner />
            </Center>
          ) : notFound ? (
            <Stack>
              <Alert color="red" variant="light">
                {t("users.userNotFound")}
              </Alert>
              <FormFooter>
                <Button component={RouterLink} to="/users" variant="default">
                  {t("users.backToUsers")}
                </Button>
              </FormFooter>
            </Stack>
          ) : isError ? (
            <Stack>
              <Alert color="red" variant="light">
                {t("users.loadUserFailed", {
                  suffix: fetchError instanceof ApiError ? ` (${fetchError.status})` : "",
                })}
              </Alert>
              <FormFooter>
                <Button component={RouterLink} to="/users" variant="default">
                  {t("users.backToUsers")}
                </Button>
              </FormFooter>
            </Stack>
          ) : (
            <form onSubmit={form.onSubmit(onSubmit)} noValidate>
              <Stack>
                {/* The paid days-off allowance left this form in v2.32.0 — a manager edits
                    it on the person's days-off drill-down (/users/:id/days-off). */}
                <UserFormFields form={form} />
                {canApproveSso && (
                  <Checkbox
                    label={t("users.ssoEmailApproval")}
                    description={t("users.ssoEmailApprovalHint")}
                    disabled={!form.values.email.trim()}
                    checked={form.values.ssoApprovedEmail === canonicalEmail(form.values.email)}
                    onChange={(event) => form.setFieldValue(
                      "ssoApprovedEmail",
                      event.currentTarget.checked ? canonicalEmail(form.values.email) : null,
                    )}
                  />
                )}
                {error && (
                  <Alert color="red" variant="light">
                    {error}
                  </Alert>
                )}
                <FormFooter>
                  <Button type="button" variant="default" onClick={requestCancel}>
                    {t("common.action.cancel")}
                  </Button>
                  <Button type="submit" loading={submitting}>
                    {t("common.action.save")}
                  </Button>
                </FormFooter>
              </Stack>
            </form>
          )}
        </Paper>
      </Container>

      <DiscardGuard {...guardProps} />
    </>
  );
}
