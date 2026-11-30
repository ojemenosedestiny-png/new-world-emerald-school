/** When and where the Christmas decorations show. Kept tiny: the decorations themselves load only when needed. */
export type FestiveMode = "full" | "lite";

/** 30 November to 6 January (Epiphany), in the visitor's own time. */
export function isFestiveSeason(now = new Date()) {
  const m = now.getMonth(), d = now.getDate();
  return m === 11 || (m === 10 && d >= 30) || (m === 0 && d <= 6);
}
/** The season a date belongs to (December's year), so hiding the decorations lasts one season only. */
export const seasonKey = (now = new Date()) => String(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
export const FESTIVE_STORE = "nwe-festive-hidden";
export function festiveHidden(now = new Date()) {
  try { return localStorage.getItem(FESTIVE_STORE) === seasonKey(now); } catch { return false; }
}
export function hideFestive(now = new Date()) {
  try { localStorage.setItem(FESTIVE_STORE, seasonKey(now)); } catch { /* hidden for this visit only */ }
}

/**
 * The public website gets everything; portals a lighter touch; never while a student writes an exam, at the gate
 * scanner, on a printable ticket or on sign-in screens.
 */
export function festiveMode(path: string): FestiveMode | null {
  const p = path.replace(/\/+$/, "") || "/";
  if (/^\/portal\/exam\//.test(p) || p === "/admin/funfair/checkin" || p.startsWith("/funfair/ticket/") || /^\/sign-(in|up)(\/|$)/.test(p) || p === "/portal/activate") return null;
  if (p === "/" || p === "/commerce" || p === "/funfair") return "full";
  return "lite";
}
