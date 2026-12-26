// nutritionGoal.js — M1 (#138): Ernährungsziel des Kochprofils. Rein, ohne DOM/IndexedDB.
// Bleibt auf diesem Gerät (kv "nutritionGoal"): nie in rezepte.json, einkaufsliste.json oder Freunde-Inbox.
// Bewusst kein Kalorien-Vorschlag und keine Diät-Wortwahl (Leitplanke Epic M).

export const GOAL_KEY = "nutritionGoal";
export const GOAL_PRESETS = ["balanced", "highProtein", "lowCarb", "lowFat", "keto", "calorieAware"];
export const DEFAULT_PRESET = "balanced";
export const KCAL_RANGE = [800, 6000];
export const PROTEIN_RANGE = [10, 400];
/** Grenzen pro Portion für „viel Protein“, „leicht“, „wenig Kohlenhydrate“ (Filter im Kochbuch und Ernährungsziel im Prompt). */
export const MACRO_LIMITS = Object.freeze({ proteinMin: 25, kcalBelow: 500, carbsMax: 20 });
/** Faustregel für den Prompt: eine Hauptmahlzeit ist etwa ein Drittel des Tages. */
export const MEALS_PER_DAY = 3;

function intIn(v, [min, max]) {
  if (typeof v === "string") { if (!/^\s*\d+\s*$/.test(v)) return null; v = Number(v); }
  return Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/** Beliebige Eingabe → { preset, dailyKcal, dailyProtein } (ungültig → balanced / null). */
export function cleanGoal(input) {
  const g = input && typeof input === "object" ? input : {};
  return {
    preset: GOAL_PRESETS.includes(g.preset) ? g.preset : DEFAULT_PRESET,
    dailyKcal: intIn(g.dailyKcal, KCAL_RANGE),
    dailyProtein: intIn(g.dailyProtein, PROTEIN_RANGE),
  };
}

/** Welche Felder sind ausgefüllt, aber außerhalb des erlaubten Bereichs? Leer = gültig (kein Ziel). */
export function goalRangeErrors(input) {
  const g = input && typeof input === "object" ? input : {};
  const blank = (v) => v == null || (typeof v === "string" && v.trim() === "");
  const bad = (v, range) => !blank(v) && intIn(v, range) === null;
  return { dailyKcal: bad(g.dailyKcal, KCAL_RANGE), dailyProtein: bad(g.dailyProtein, PROTEIN_RANGE) };
}

/**
 * Anteil einer Portion (oder eines Stücks) am Tagesziel in Prozent: { kcal, protein }, je null ohne Zielwert.
 * `est` kommt aus estimateNutrition. null, wenn es nichts zu zeigen gibt.
 */
export function goalShare(est, goal) {
  if (!est || est.none || !est.perServing) return null;
  const g = cleanGoal(goal);
  const pct = (v, target) => (target !== null && Number.isFinite(v) ? Math.round((v / target) * 100) : null);
  const share = { kcal: pct(est.perServing.kcal, g.dailyKcal), protein: pct(est.perServing.protein, g.dailyProtein) };
  return share.kcal === null && share.protein === null ? null : share;
}
