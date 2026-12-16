import { ActionIcon, Tooltip } from "@mantine/core";
import { IconHelpCircle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { PageHelpId } from "../appShell/pageHelp";
import { tutorialLabelKey } from "../tutorials";
import { useTour } from "./tourSupport";

export default function TutorialButton({ pageHelp = "notFound" }: { pageHelp?: PageHelpId }) {
  const { t } = useTranslation();
  const { currentTutorial, startTutorial, openPageHelp } = useTour();
  const label = currentTutorial ? t(tutorialLabelKey(currentTutorial)) : t(`pageHelp.${pageHelp}.title`);

  return (
    <Tooltip label={label} events={{ hover: true, focus: true, touch: false }}>
      <ActionIcon
        variant="subtle"
        color="gray"
        size={44}
        aria-label={label}
        aria-haspopup="dialog"
        data-tour="tutorials"
        onClick={({ currentTarget }) => {
          if (currentTutorial) startTutorial(currentTutorial, currentTarget);
          else openPageHelp(pageHelp, currentTarget);
        }}
      >
        <IconHelpCircle size={18} aria-hidden="true" />
      </ActionIcon>
    </Tooltip>
  );
}
