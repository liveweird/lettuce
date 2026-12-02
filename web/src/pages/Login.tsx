import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, parsePath, useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Anchor,
  Button,
  Center,
  Divider,
  PasswordInput,
  PinInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { isEmail, isNotEmpty, useForm } from "@mantine/form";
import { ApiError } from "../api/http";
import { isMfaChallenge, login, loginOptions, ssoReturnLocation, startSsoLogin, verifyMfa, type MfaChallenge } from "../api/auth";
import { SessionChangedError } from "../api/session";
import { consumeSignedOut } from "../auth";
import AuthCard from "../components/AuthCard";
import { internalReturnLocation } from "../utils/url";

const SSO_ERRORS = ["cancelled", "expired", "failed", "not_allowed"] as const;
type SsoError = (typeof SSO_ERRORS)[number];

function ssoErrorFromHash(hash: string): SsoError | null {
  const code = new URLSearchParams(hash.slice(1)).get("sso_error");
  if (code === null) return null;
  return SSO_ERRORS.find((known) => known === code) ?? "failed";
}

export default function Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signedOut, setSignedOut] = useState<boolean>(() => consumeSignedOut());
  // Email MFA (v2.4.0): non-null switches the card to the code-entry step.
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const [code, setCode] = useState("");
  const [ssoError, setSsoError] = useState<SsoError | null>(() => ssoErrorFromHash(location.hash));
  const options = useQuery({ queryKey: ["loginOptions"], queryFn: loginOptions, retry: false, staleTime: 60_000 });
  const sso = options.data?.sso ?? null;

  useEffect(() => {
    if (location.hash.includes("sso_error")) {
      navigate(
        { pathname: location.pathname, search: location.search },
        { replace: true, state: location.state ?? { from: parsePath(ssoReturnLocation(false)) } },
      );
    }
  }, [location.hash, location.pathname, location.search, location.state, navigate]);

  const form = useForm({
    initialValues: { email: "", password: "" },
    validate: {
      email: isEmail(t("auth.invalidEmail")),
      password: isNotEmpty(t("auth.passwordRequired")),
    },
  });

  function finishSignIn() {
    ssoReturnLocation(true);
    navigate(internalReturnLocation(location.state), { replace: true });
  }

  async function onSubmit(values: { email: string; password: string }) {
    setError(null);
    setSsoError(null);
    setSignedOut(false);
    setSubmitting(true);
    try {
      const data = await login(values);
      if (isMfaChallenge(data)) {
        setChallenge(data);
        setCode("");
        return;
      }
      finishSignIn();
    } catch (err) {
      if (err instanceof SessionChangedError) return;
      if (err instanceof ApiError) {
        setError(
          err.status === 401
            ? t("auth.invalidCredentials")
            : err.status === 403
              ? t("auth.accountDeactivated")
              : err.status === 429
                ? // Two 429s share the status: the lockout (failed attempts) and, since v3.13.3,
                  // the per-account cap on pending sign-in codes — told apart by the detail.
                  err.detail?.includes("sign-in codes")
                  ? t("auth.mfaThrottled")
                  : t("auth.accountLocked")
                : err.status === 503
                  ? t("auth.mfaUnavailable")
                  : t("auth.loginFailedStatus", { status: err.status }),
        );
      } else {
        setError(t("auth.loginFailedGeneric"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function onVerify(event: React.FormEvent) {
    event.preventDefault();
    if (!challenge) return;
    setError(null);
    setSubmitting(true);
    try {
      await verifyMfa(challenge.challengeId, code);
      finishSignIn();
    } catch (err) {
      if (err instanceof SessionChangedError) return;
      if (err instanceof ApiError) {
        setError(
          err.status === 401
            ? t("auth.mfaInvalidCode")
            : err.status === 403
              ? t("auth.accountDeactivated")
              : err.status === 429
                ? t("auth.mfaTooManyAttempts")
                : t("auth.loginFailedStatus", { status: err.status }),
        );
      } else {
        setError(t("auth.loginFailedGeneric"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  function backToSignIn() {
    setChallenge(null);
    setCode("");
    setError(null);
  }

  if (challenge) {
    return (
      <AuthCard title={t("auth.mfaTitle")}>
        <form onSubmit={onVerify} noValidate>
          <Stack>
            <Text size="sm" c="dimmed">
              {t("auth.mfaExplainer", { email: form.values.email })}
            </Text>
            <Center>
              <PinInput
                length={6}
                type="number"
                oneTimeCode
                autoFocus
                role="group"
                aria-label={t("auth.mfaCodeLabel")}
                // Each box gets its own position-specific name (the Mantine default is the same
                // "PinInput" on all six).
                getInputProps={(index) => ({ "aria-label": t("auth.mfaDigitLabel", { index: index + 1, count: 6 }) })}
                value={code}
                onChange={setCode}
              />
            </Center>
            {error && (
              <Alert color="red" variant="light">
                {error}
              </Alert>
            )}
            <Button type="submit" loading={submitting} disabled={code.length < 6} fullWidth>
              {t("auth.mfaVerify")}
            </Button>
            <Anchor component="button" type="button" size="sm" ta="center" onClick={backToSignIn}>
              {t("auth.backToSignIn")}
            </Anchor>
          </Stack>
        </form>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("auth.signIn")}>
      {ssoError && (
        <Alert color="red" variant="light">
          {t(`auth.ssoError.${ssoError}`)}
        </Alert>
      )}
      {sso && (
        <>
          <Button
            type="button"
            variant="default"
            fullWidth
            onClick={() => startSsoLogin((location.state as { from?: Location } | null)?.from)}
          >
            {t("auth.ssoSignIn", { label: sso.label })}
          </Button>
          <Divider label={t("auth.ssoOr")} labelPosition="center" />
        </>
      )}
      {!sso && options.isError && (
        <Alert color="yellow" variant="light">
          <Stack gap="xs" align="start">
            {t("auth.ssoOptionsUnavailable")}
            <Button type="button" size="compact-sm" variant="subtle" loading={options.isFetching} onClick={() => void options.refetch()}>
              {t("auth.retrySsoOptions")}
            </Button>
          </Stack>
        </Alert>
      )}
      <form onSubmit={form.onSubmit(onSubmit)} noValidate>
        <Stack>
          <TextInput
            label={t("common.field.email")}
            type="email"
            name="email"
            autoFocus
            autoComplete="username"
            spellCheck={false}
            required
            withAsterisk={false}
            maxLength={254}
            {...form.getInputProps("email")}
          />
          <PasswordInput
            label={t("auth.password")}
            name="password"
            autoComplete="current-password"
            required
            withAsterisk={false}
            {...form.getInputProps("password")}
          />
          {signedOut && !form.isDirty() && !error && (
            <Alert color="blue" variant="light">
              {t("auth.signedOut")}
            </Alert>
          )}
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <Button type="submit" loading={submitting} fullWidth>
            {t("auth.signIn")}
          </Button>
          <Anchor
            component={RouterLink}
            to="/reset-password"
            size="sm"
            ta="center"
          >
            {t("auth.forgotPassword")}
          </Anchor>
        </Stack>
      </form>
    </AuthCard>
  );
}
