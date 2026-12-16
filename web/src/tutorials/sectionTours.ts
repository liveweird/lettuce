import type { TourStepDef } from "../components/tourSupport";

// The short tours cover sidebar destinations that do not have a feature walkthrough.
// A title anchor stays available even when a list is empty or the caller can only read it.
const PAGE_TITLE = "#main-content h1";
const SECTIONS = {
  dashboard: { home: "/", target: '[data-tour="dashboard-people"]' },
  kudos: { home: "/kudos" },
  career: { home: "/career", target: '[data-tour="career-tabs"]' },
  shares: { home: "/shares" },
  activity: { home: "/activity", target: '[data-tour="activity-toolbar"]' },
  users: { home: "/users" },
  teams: { home: "/teams" },
  orgChart: { home: "/org" },
  templates: { home: "/templates" },
  reviewPeriods: { home: "/review-periods" },
  publicHolidays: { home: "/public-holidays" },
  leavePools: { home: "/days-off-pools" },
  pulseCycles: { home: "/pulse-cycles" },
  featureFlags: { home: "/feature-flags" },
  integrationClients: { home: "/integration-clients" },
  alerts: { home: "/alerts" },
  careerPaths: { home: "/dictionaries/career-paths" },
  careerSpecializations: { home: "/dictionaries/career-specializations" },
  seniorityLevels: { home: "/dictionaries/seniority-levels" },
  pulseRotatingQuestions: { home: "/dictionaries/pulse-rotating-questions" },
} satisfies Record<string, { home: string; target?: string }>;

export type SectionTutorialId = keyof typeof SECTIONS;

export function isSectionTutorial(id: string): id is SectionTutorialId {
  return Object.hasOwn(SECTIONS, id);
}

const sharesSteps: readonly TourStepDef[] = [
  { target: "body", placement: "center", contentKey: "pageHelp.shares.intro" },
  {
    target: '[data-tour="shares-with-me"]',
    placement: "bottom",
    contentKey: "pageHelp.shares.detail",
    navTo: "/shares?tab=withMe",
  },
  {
    target: '[data-tour="shares-by-me"]',
    placement: "bottom",
    contentKey: "pageHelp.shares.note",
    navTo: "/shares?tab=byMe",
  },
];

export function sectionTutorial(id: SectionTutorialId) {
  const section = SECTIONS[id];
  const steps: readonly TourStepDef[] = id === "shares" ? sharesSteps : [
    { target: "body", placement: "center", contentKey: `pageHelp.${id}.intro` },
    {
      target: "target" in section ? section.target : PAGE_TITLE,
      placement: "bottom",
      contentKey: `pageHelp.${id}.detail`,
    },
    ...(id === "integrationClients" ? [{
      target: "body",
      placement: "center",
      contentKey: "pageHelp.integrationClients.note",
    } satisfies TourStepDef] : []),
  ];
  return { id, home: section.home, steps };
}

export const SECTION_TUTORIAL_IDS = Object.keys(SECTIONS).filter(isSectionTutorial);
