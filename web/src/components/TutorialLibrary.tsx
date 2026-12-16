import { Button, Modal, SimpleGrid, Stack } from "@mantine/core";
import { IconPlayerPlay } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { tutorialLabelKey } from "../tutorials";
import type { TutorialId } from "../tutorials/types";

export default function TutorialLibrary({ ids, onClose, onQuickTour, onTutorial }: {
  ids: readonly TutorialId[];
  onClose: () => void;
  onQuickTour: () => void;
  onTutorial: (id: TutorialId) => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      opened
      onClose={onClose}
      title={t("appShell.nav.tutorials")}
      size="lg"
      centered
      returnFocus={false}
      attributes={{ header: { role: "presentation" } }}
      closeButtonProps={{ "aria-label": t("tour.nav.close") }}
    >
      <Stack gap="md" align="start">
        <Button data-autofocus leftSection={<IconPlayerPlay size={16} aria-hidden="true" />} onClick={onQuickTour}>
          {t("appShell.nav.appTour")}
        </Button>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" w="100%">
          {ids.map((id) => (
            <Button
              key={id}
              variant="subtle"
              color="gray"
              size="sm"
              justify="flex-start"
              styles={{ root: { height: "auto", minHeight: 36 }, label: { whiteSpace: "normal", textAlign: "start" } }}
              onClick={() => onTutorial(id)}
            >
              {t(tutorialLabelKey(id))}
            </Button>
          ))}
        </SimpleGrid>
      </Stack>
    </Modal>
  );
}
