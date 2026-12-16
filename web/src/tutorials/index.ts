// Registry for contextual header help and the account menu library.
import { DAYS_OFF_TUTORIAL } from "./daysOff";
import { FEEDBACKS_TUTORIAL } from "./feedbacks";
import { GOALS_TUTORIAL } from "./goals";
import { IMPACT_LOG_TUTORIAL } from "./impactLog";
import { ONE_ON_ONES_TUTORIAL } from "./oneOnOnes";
import { PERFORMANCE_REVIEWS_TUTORIAL } from "./performanceReviews";
import { PULSE_TUTORIAL } from "./pulse";
import { SUCCESSION_TUTORIAL } from "./succession";
import { TEAM_KPIS_TUTORIAL } from "./teamKpis";
import type { ParseKeys } from "i18next";
import { isSectionTutorial, sectionTutorial, SECTION_TUTORIAL_IDS } from "./sectionTours";
import type { FeatureTutorialId, TutorialDef, TutorialId } from "./types";
import { isGroup, type NavSection } from "../appShell/navModel";

const FEATURE_TUTORIALS: Record<FeatureTutorialId, TutorialDef> = {
  feedbacks: FEEDBACKS_TUTORIAL,
  goals: GOALS_TUTORIAL,
  daysOff: DAYS_OFF_TUTORIAL,
  performanceReviews: PERFORMANCE_REVIEWS_TUTORIAL,
  oneOnOnes: ONE_ON_ONES_TUTORIAL,
  impactLog: IMPACT_LOG_TUTORIAL,
  teamKpis: TEAM_KPIS_TUTORIAL,
  pulse: PULSE_TUTORIAL,
  succession: SUCCESSION_TUTORIAL,
};

export function getTutorial(id: TutorialId): TutorialDef {
  return isSectionTutorial(id) ? sectionTutorial(id) : FEATURE_TUTORIALS[id];
}

function homePathname(home: string) {
  return home.split("?")[0];
}

const ids: TutorialId[] = [
  ...Object.keys(FEATURE_TUTORIALS) as FeatureTutorialId[],
  ...SECTION_TUTORIAL_IDS,
];
const idsByPath = new Map(ids.map((id) => [homePathname(getTutorial(id).home), id]));

export function tutorialForPath(path: string) {
  return idsByPath.get(path.toLowerCase());
}

/** Library order and audience follow the already-resolved sidebar. */
export function tutorialsForNav(sections: readonly NavSection[]) {
  return sections.flatMap((section) => section.entries.flatMap((entry) => {
    const leaves = isGroup(entry) ? entry.children : [entry];
    return leaves.map((leaf) => tutorialForPath(leaf.to)).filter((id) => id !== undefined);
  }));
}

export function tutorialLabelKey(id: TutorialId): ParseKeys {
  return isSectionTutorial(id) ? `pageHelp.${id}.title` : `tutorials.${id}.launch`;
}
