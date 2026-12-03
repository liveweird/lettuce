import { CATEGORY_PALETTE } from "./chartColors";

/** The most KPIs one comparison can hold: one chart colour each, and the palette never cycles (D1). */
export const MAX_SELECTED_KPIS = CATEGORY_PALETTE.length;

const KPI_ID_TOKEN = /^[1-9]\d{0,9}$/;
/** Ids are unsigned 32-bit on the server: a wider ten-digit token can match nothing. */
const MAX_KPI_ID = 4_294_967_295;

/**
 * The KPI ids of a comma-separated URL value (`?ids=12,15` on the comparison page, `?sel=` on the lists):
 * tokens that are not a positive integer (or exceed the unsigned 32-bit id range) are ignored (a hand-edited link never errors), duplicates are
 * dropped keeping the first-seen order, and only the first `max` survive (an over-long link is cut silently).
 */
export function parseKpiIds(raw: string | null, max: number = MAX_SELECTED_KPIS): number[] {
  if (!raw) return [];
  const ids: number[] = [];
  for (const token of raw.split(",")) {
    if (!KPI_ID_TOKEN.test(token)) continue;
    const id = Number(token);
    if (id > MAX_KPI_ID) continue;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, max);
}

/** The URL form of a selection — the inverse of `parseKpiIds`. */
export function formatKpiIds(ids: number[]): string {
  return ids.join(",");
}

/** The list URL's query parameter that holds the ticked KPIs (`?sel=12,15`). */
export const SELECTION_PARAM = "sel";

/** The selection with `id` ticked (appended) or, when already ticked, unticked. */
export function toggleKpiId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}
