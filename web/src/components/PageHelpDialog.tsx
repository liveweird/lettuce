import { Modal, Stack, Text } from "@mantine/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PageHelpId } from "../appShell/pageHelp";
import { asSupportedLanguage, loadPageHelpDetails } from "../i18n";
import { isSectionTutorial } from "../tutorials/sectionTours";
import LoadingSpinner from "./LoadingSpinner";

export default function PageHelpDialog({ id, onClose }: { id: PageHelpId; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const language = asSupportedLanguage(i18n.resolvedLanguage);
  const sectionHelp = isSectionTutorial(id);
  const [loaded, setLoaded] = useState<{
    language: typeof language;
    state: "ready" | "error";
  } | null>(null);
  const state = sectionHelp
    ? "ready"
    : loaded?.language === language ? loaded.state : "loading";

  useEffect(() => {
    if (sectionHelp) return;
    let active = true;
    loadPageHelpDetails(language).then(() => {
      if (active) setLoaded({ language, state: "ready" });
    }).catch(() => {
      if (active) setLoaded({ language, state: "error" });
    });
    return () => {
      active = false;
    };
  }, [language, sectionHelp]);

  const paragraphs = isSectionTutorial(id)
    ? [
        t(`pageHelp.${id}.intro`),
        t(`pageHelp.${id}.detail`),
        id === "shares" || id === "integrationClients" ? t(`pageHelp.${id}.note`) : null,
      ].filter(Boolean)
    : [t(`pageHelpDetails.${id}.intro`), t(`pageHelpDetails.${id}.detail`)];
  return (
    <Modal
      opened
      onClose={onClose}
      title={t(`pageHelp.${id}.title`)}
      centered
      returnFocus={false}
      attributes={{ header: { role: "presentation" } }}
      closeButtonProps={{ "aria-label": t("common.action.close") }}
    >
      <Stack gap="sm" align={state === "loading" ? "center" : "stretch"}>
        {state === "ready"
          ? paragraphs.map((text) => <Text key={text} size="sm">{text}</Text>)
          : state === "loading"
            ? <LoadingSpinner size="sm" />
            : <Text role="alert" size="sm" c="red">{t("common.error.actionFailed")}</Text>}
      </Stack>
    </Modal>
  );
}
