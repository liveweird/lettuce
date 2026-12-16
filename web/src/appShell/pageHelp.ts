import type { en } from "../i18n";

export type PageHelpId = keyof typeof en.pageHelp;
export type PageHelpHandle = { pageHelp: PageHelpId };

export function pageHelp(pageHelp: PageHelpId): PageHelpHandle {
  return { pageHelp };
}
