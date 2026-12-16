import { useTranslation } from "react-i18next";
import classes from "./TutorialConceptIllustration.module.css";

export type TutorialConceptIllustrationKind = "carryOver" | "leaveBudget" | "pulsePrivacy" | "impactStory";

function CarryOverIllustration() {
  const { t } = useTranslation();
  return (
    <div className={classes.flow} aria-hidden="true">
      <div className={classes.card}>
        <strong>{t("tutorials.illustrations.carryOver.previous")}</strong>
        <span className={classes.open}>{t("tutorials.illustrations.carryOver.open")}</span>
      </div>
      <span className={classes.arrow}>→</span>
      <div className={`${classes.card} ${classes.brandCard}`}>
        <strong>{t("tutorials.illustrations.carryOver.next")}</strong>
        <span>{t("tutorials.illustrations.carryOver.carried")}</span>
      </div>
      <span className={classes.arrow}>→</span>
      <div className={classes.card}>
        <strong>{t("tutorials.illustrations.carryOver.done")}</strong>
        <span className={classes.resolved}>✓ {t("tutorials.illustrations.carryOver.resolved")}</span>
      </div>
    </div>
  );
}

function LeaveBudgetIllustration() {
  const { t } = useTranslation();
  return (
    <div className={classes.equation} aria-hidden="true">
      <span className={classes.value}>{t("tutorials.illustrations.leaveBudget.allowance")}</span>
      <b>+</b>
      <span className={classes.value}>{t("tutorials.illustrations.leaveBudget.carryOver")}</span>
      <b>±</b>
      <span className={classes.value}>{t("tutorials.illustrations.leaveBudget.corrections")}</span>
      <b>−</b>
      <span className={classes.value}>{t("tutorials.illustrations.leaveBudget.used")}</span>
      <b>=</b>
      <span className={`${classes.value} ${classes.result}`}>{t("tutorials.illustrations.leaveBudget.remaining")}</span>
    </div>
  );
}

function PulsePrivacyIllustration() {
  const { t } = useTranslation();
  return (
    <div className={classes.privacy} aria-hidden="true">
      <div className={classes.responses}>
        <span>●</span><span>●</span><span>●</span>
        <small>{t("tutorials.illustrations.pulsePrivacy.encrypted")}</small>
      </div>
      <span className={classes.arrow}>→</span>
      <div className={classes.threshold}>
        <strong>{t("tutorials.illustrations.pulsePrivacy.threshold")}</strong>
        <small>{t("tutorials.illustrations.pulsePrivacy.minimum")}</small>
      </div>
      <span className={classes.arrow}>→</span>
      <div className={`${classes.card} ${classes.brandCard}`}>
        <strong>{t("tutorials.illustrations.pulsePrivacy.aggregate")}</strong>
        <span>{t("tutorials.illustrations.pulsePrivacy.noNames")}</span>
      </div>
    </div>
  );
}

function ImpactStoryIllustration() {
  const { t } = useTranslation();
  const sections = ["happened", "contribution", "impact", "evidence"] as const;
  return (
    <div className={classes.story} aria-hidden="true">
      {sections.map((section, index) => (
        <div className={classes.storyPart} key={section}>
          <span>{index + 1}</span>
          <strong>{t(`tutorials.illustrations.impactStory.${section}`)}</strong>
        </div>
      ))}
    </div>
  );
}

const ILLUSTRATIONS = {
  carryOver: CarryOverIllustration,
  leaveBudget: LeaveBudgetIllustration,
  pulsePrivacy: PulsePrivacyIllustration,
  impactStory: ImpactStoryIllustration,
} as const;

export default function TutorialConceptIllustration({ kind }: { kind: TutorialConceptIllustrationKind }) {
  const { t } = useTranslation();
  const Illustration = ILLUSTRATIONS[kind];
  return (
    <figure className={classes.figure}>
      <Illustration />
      <figcaption className={classes.visuallyHidden}>
        {t(`tutorials.illustrations.${kind}.description`)}
      </figcaption>
    </figure>
  );
}
