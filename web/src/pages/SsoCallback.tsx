import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import { Alert, Anchor, Stack } from "@mantine/core";
import { exchangeSsoCode, ssoReturnLocation } from "../api/auth";
import { ApiError } from "../api/http";
import { SessionChangedError } from "../api/session";
import AuthCard from "../components/AuthCard";
import CenteredLoader from "../components/CenteredLoader";
import { saveErrorMessage } from "../utils/saveError";

/** Consumes the fragment hand-off exactly once, including under React StrictMode. */
export default function SsoCallback() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [code] = useState(() => new URLSearchParams(location.hash.slice(1)).get("code") ?? "");
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    if (!started.current) {
      started.current = true;
      navigate({ pathname: location.pathname }, { replace: true });
      if (code) {
        exchangeSsoCode(code).then(
          () => {
            if (mounted.current) navigate(ssoReturnLocation(true), { replace: true });
          },
          (err: unknown) => {
            if (!mounted.current) return;
            if (err instanceof SessionChangedError) {
              navigate("/login", { replace: true });
              return;
            }
            setError(
              err instanceof ApiError && err.status === 401
                ? t("auth.ssoLinkInvalid")
                : err instanceof ApiError && err.status === 429
                  ? t("auth.ssoExchangeThrottled")
                  : saveErrorMessage(err, t, { failed: "auth.ssoCallbackFailed" }),
            );
          },
        );
      }
    }
    return () => {
      mounted.current = false;
    };
  }, [code, location.pathname, navigate, t]);

  const failure = error ?? (code ? null : t("auth.ssoLinkInvalid"));
  return (
    <AuthCard title={t("auth.ssoCallbackTitle")}>
      {failure ? (
        <Stack>
          <Alert color="red" variant="light">{failure}</Alert>
          <Anchor component={RouterLink} to="/login" size="sm" ta="center">
            {t("auth.backToSignIn")}
          </Anchor>
        </Stack>
      ) : (
        <CenteredLoader />
      )}
    </AuthCard>
  );
}
