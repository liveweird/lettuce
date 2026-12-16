// Types shared by every per-feature tutorial (tutorials/*.tsx) and the registry (index.ts).
// Kept separate from tourSupport.ts so that module can type-import TutorialId without a runtime
// cycle (verbatimModuleSyntax erases `import type` at build time either way).
import type { Feature } from "../api/session";
import type { TourStepDef } from "../components/tourSupport";
import type { SectionTutorialId } from "./sectionTours";

/** IDs for feature walkthroughs with their own step definitions (see the recipe in
 *  web/docs/tutorials.md). */
export type FeatureTutorialId =
  | "feedbacks"
  | "goals"
  | "daysOff"
  | "performanceReviews"
  | "oneOnOnes"
  | "impactLog"
  | "teamKpis"
  | "pulse"
  | "succession";

export type TutorialId = FeatureTutorialId | SectionTutorialId;

export type TutorialDef = {
  id: TutorialId;
  /** The tutorial's own feature gate (the tour provider checks this before starting it) — omitted
   *  for a feature-ungated area, mirroring TourStepDef's optional `feature`. */
  feature?: Feature;
  /** Where Finish/Abandon land the caller — never `markSeen`d, so the tutorial can always be
   *  replayed. */
  home: string;
  steps: readonly TourStepDef[];
};
