// logic.js — PURE Wochenplan-Generator (deterministisch via Seed, kein DOM/DB/KI).
// Regeln (03_FEATURES §3 / 02_DATA_SCHEMA §5):
//  - Mo–Fr: bevorzugt effort=alltag und ≤30 Min; Sa/So: bevorzugt effort=besonders.
//  - Rotation: avoidIds (kürzlich geplant/gekocht) werden gemieden.
//  - Geschmack: was mit 1–2 Sternen (👎) bewertet ist, kommt nie von selbst in den Plan; Lieblingsgerichte öfter.
//  - Abwechslung: nicht zweimal dieselbe Küche hintereinander, max. 2× pro Woche.
//  - Saison: passende Saison belohnt, falsche bestraft.
//  - Reste-Tage (optional): Mo→Di und Mi→Do als Leftover eines Meal-Prep-Gerichts.
//  - Locks: gesperrte Tage bleiben unangetastet.

import { getTotalMinutes } from "../../data/derive.js";
import { dayString, parseDay } from "../../data/mealLog.js";
import { isDisliked, isLoved } from "../../data/taste.js";

export const DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Nur Hauptgericht-Kategorien landen im Abendessens-Plan. */
export const MEAL_CATEGORIES = [
  "Schnelle Wochentags-Gerichte", "Pasta & Nudeln", "Reis & Getreide",
  "Suppen & Eintöpfe", "Salate & leichte Gerichte", "Wochenend-Gerichte",
  "Vegetarische Hauptgerichte", "Deutsche Hausmannskost",
  "Middle Eastern & Mediterran", "Asiatisch inspiriert",
];

/** Deterministischer RNG (mulberry32). */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Jahreszeit zum Datum (für Saison-Scoring). */
export function seasonOf(date) {
  const m = (date instanceof Date ? date : new Date(date)).getMonth() + 1;
  if (m === 12 || m <= 2) return "Winter";
  if (m <= 5) return "Frühling";
  if (m <= 8) return "Sommer";
  return "Herbst";
}

function seasonMatches(recipeSeason, current) {
  if (!recipeSeason) return null; // keine Angabe → neutral
  const rs = recipeSeason.toLowerCase();
  if (rs.includes(current.toLowerCase())) return true;
  if (rs === "spätsommer" && (current === "Sommer" || current === "Herbst")) return true;
  return false;
}

/** Wochentag eines Datums, Mo = 0. */
export const weekdayIndex = (date) => (new Date(date).getDay() + 6) % 7;

/** Montag der Woche eines Datums als JJJJ-MM-TT, nach der Uhr des Geräts (toISOString wäre nach Mitternacht noch der Vortag). */
export function mondayOf(date) {
  const d = new Date(date);
  d.setDate(d.getDate() - weekdayIndex(d));
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

/** Gespeicherter Wochenbeginn. Bis v3.0-a2 stand hier der UTC-Tag, kurz nach Mitternacht also ein Sonntag: auf den nächsten Montag rücken. */
export function snapToMonday(weekOf) {
  const [y, m, d] = String(weekOf).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return weekOf;
  if (weekdayIndex(date) === 6) date.setDate(date.getDate() + 1);
  return mondayOf(date);
}

/** So lange pausiert ein Lieblingsgericht nach dem Kochen; alles andere diesen und den nächsten Monat. */
export const LOVED_REST_DAYS = 14;

/**
 * Rotation: IDs, die gerade nicht wieder dran sind. recent = zuletzt geplante IDs, meals = Ess-Protokoll dieses Geräts.
 * Am Rezept steht nur der Monat; den Tag kennt das Protokoll. Fehlt er dort (z. B. auf einem anderen Gerät gekocht),
 * (ein paar Tage davor gelten auch: „Gekocht“ wird oft später angetippt), zählt der späteste mögliche Tag des Monats.
 */
export function restingIds(recipes, { recent = [], meals = [], today = new Date() } = {}) {
  const monthName = (d) => d.toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  const now = dayString(today), since = dayString(today, -LOVED_REST_DAYS);
  const lastDay = new Date(today.getFullYear(), today.getMonth(), 0);
  const latest = { [monthName(lastDay)]: dayString(lastDay), [monthName(today)]: now };
  const eaten = new Map(); // meals ist nach Tag sortiert: der letzte Eintrag gewinnt
  for (const m of meals) if (m.recipeId && m.date <= now) eaten.set(m.recipeId, m.date);
  const out = new Set(recent);
  for (const r of recipes) {
    const end = latest[r.lastCooked];
    if (!end) continue;
    const day = eaten.get(r.id);
    const cooked = day && day >= dayString(parseDay(end.slice(0, 7) + "-01"), -6) ? day : end;
    if (!isLoved(r) || cooked > since) out.add(r.id);
  }
  return out;
}

/** Wie gut passt ein Gericht an diesen Tag (Zeit, Aufwand, Abwechslung, Saison, lange nicht gekocht)? */
export function score(r, { slot, prevCuisine, cuisineCount, currentSeason, avoidIds }) {
  let s = 0;
  const mins = getTotalMinutes(r);
  if (slot === "alltag") {
    if (r.effort === "alltag") s += 3;
    else if (r.effort === "besonders") s -= 2;
    if (mins !== null && mins <= 30) s += 2;
    else if (mins !== null && mins <= 40) s += 1;
    else if (mins !== null && mins > 60) s -= 2;
  } else {
    if (r.effort === "besonders") s += 3;
    if (mins !== null && mins >= 40) s += 1;
    if (r.toTry) s += 1; // Wochenende = Experimente
  }
  if (r.cuisine) {
    if (prevCuisine && r.cuisine === prevCuisine) s -= 2;
    if ((cuisineCount.get(r.cuisine) || 0) >= 2) s -= 1.5;
  }
  const sm = seasonMatches(r.season, currentSeason);
  if (sm === true) s += 1;
  else if (sm === false) s -= 2;
  if (avoidIds.has(r.id)) s -= 3;
  if (isLoved(r)) s += 2;
  return s;
}

/**
 * Erzeugt einen 7-Tage-Plan.
 * options:
 *  - weekOf: ISO-Datum (Montag); default: aktueller Montag
 *  - avoidIds: Set kürzlich geplanter/gekochter Rezept-IDs (Rotation)
 *  - locked: { "Mo": dayEntry, ... } — bleibt unverändert
 *  - leftovers: true → Mo→Di & Mi→Do als Reste-Tage (Meal-Prep bevorzugt)
 *  - seed: Zahl für deterministische Auswahl
 * Rückgabe: { id, weekOf, days:[{day, recipeId, slot, leftoverOf?}], createdAt }
 */
export function generatePlan(recipes, {
  weekOf = mondayOf(new Date()),
  avoidIds = new Set(),
  locked = {},
  leftovers = false,
  seed = 1,
  now = () => new Date().toISOString(),
} = {}) {
  const rng = makeRng(seed);
  const pool = recipes.filter((r) => MEAL_CATEGORIES.includes(r.category));
  const wanted = pool.filter((r) => !isDisliked(r));
  const currentSeason = seasonOf(weekOf);

  const usedIds = new Set(Object.values(locked).map((e) => e && e.recipeId).filter(Boolean));
  const cuisineCount = new Map();
  for (const e of Object.values(locked)) {
    if (!e || !e.recipeId) continue;
    const r = pool.find((x) => x.id === e.recipeId);
    if (r && r.cuisine) cuisineCount.set(r.cuisine, (cuisineCount.get(r.cuisine) || 0) + 1);
  }

  const days = [];
  let prevCuisine = null;
  let leftoverFrom = null; // {day, recipeId} wartet auf Reste-Tag

  for (let i = 0; i < 7; i++) {
    const day = DAYS[i];
    const slot = i < 5 ? "alltag" : "besonders";

    if (locked[day] && locked[day].recipeId) {
      const entry = { ...locked[day], day, locked: true };
      days.push(entry);
      const r = pool.find((x) => x.id === entry.recipeId);
      prevCuisine = r && r.cuisine ? r.cuisine : prevCuisine;
      leftoverFrom = null;
      continue;
    }

    // Reste-Tag: Di erbt Mo, Do erbt Mi (wenn Vortag Meal-Prep war)
    if (leftovers && leftoverFrom && (day === "Di" || day === "Do")) {
      days.push({ day, recipeId: leftoverFrom.recipeId, slot, leftoverOf: leftoverFrom.day });
      leftoverFrom = null;
      continue;
    }

    let candidates = wanted.filter((r) => !usedIds.has(r.id) && !avoidIds.has(r.id));
    if (candidates.length < 3) candidates = wanted.filter((r) => !usedIds.has(r.id)); // Rotation lockern
    if (!candidates.length) { days.push({ day, recipeId: null, slot }); continue; }

    // Reste-Modus: an Koch-Tagen Meal-Prep bevorzugen
    const wantMealPrep = leftovers && (day === "Mo" || day === "Mi");
    const scored = candidates
      .map((r) => ({ r, s: score(r, { slot, prevCuisine, cuisineCount, currentSeason, avoidIds }) + (wantMealPrep && r.mealPrep ? 2 : 0) }))
      .sort((a, b) => b.s - a.s);

    const top = scored.slice(0, Math.min(5, scored.length));
    const pick = top[Math.floor(rng() * top.length)].r;

    days.push({ day, recipeId: pick.id, slot });
    usedIds.add(pick.id);
    if (pick.cuisine) cuisineCount.set(pick.cuisine, (cuisineCount.get(pick.cuisine) || 0) + 1);
    prevCuisine = pick.cuisine || prevCuisine;
    if (wantMealPrep && pick.mealPrep) leftoverFrom = { day, recipeId: pick.id };
    else leftoverFrom = null;
  }

  return { id: "plan_" + weekOf, weekOf, days, createdAt: now() };
}

/**
 * Gesperrte Tage für „Neue Woche“: { "Mo": dayEntry, … }. Das Gericht bleibt, „gekocht“ nicht: der neue Plan beginnt
 * ungekocht (sonntags zählt mondayOf noch zur alten Woche). Reste-Tage sind nie echte Nutzer-Locks. Eine gewischte
 * Auswahl (`picked`) gilt nur für ihre Woche: Beginnt mit `weekOf` eine andere, kommt sie nicht mit.
 */
export function carryLocks(plan, weekOf = plan && plan.weekOf) {
  const locked = {};
  for (const d of (plan && plan.days) || []) {
    if (!d.locked || d.leftoverOf || (d.picked && weekOf !== plan.weekOf)) continue;
    const { cooked, ...rest } = d;
    locked[d.day] = rest;
  }
  return locked;
}

/** Woche ohne Vorschläge: nur, was gesperrt mitkommt. */
export function emptyWeek(weekOf, locked = {}, now = () => new Date().toISOString()) {
  const days = DAYS.map((day, i) => (locked[day]
    ? { ...locked[day], day, locked: true }
    : { day, recipeId: null, slot: i < 5 ? "alltag" : "besonders" }));
  return { id: "plan_" + weekOf, weekOf, days, createdAt: now() };
}

/** Plan für „diese Woche“: ein Plan aus einer früheren Woche wird durch eine leere ersetzt, ein kommender bleibt. */
export function currentWeek(plan, today) {
  const weekOf = mondayOf(today);
  return plan && plan.weekOf >= weekOf ? plan : emptyWeek(weekOf, carryLocks(plan, weekOf));
}

/** Leere Woche nach der des Plans. */
export function followingWeek(plan) {
  const [y, m, d] = plan.weekOf.split("-").map(Number);
  const weekOf = mondayOf(new Date(y, m - 1, d + 7));
  return emptyWeek(weekOf, carryLocks(plan, weekOf));
}

/**
 * Ein ausgesuchtes Gericht einplanen, ohne nach dem Tag zu fragen: ab heute der erste leere Tag, sonst der erste
 * bloße Vorschlag. Gesperrtes, Gekochtes und Reste-Tage bleiben. Aufwändiges kommt möglichst aufs Wochenende, Schnelles
 * auf einen Wochentag. Ändert `plan.days`. → { day, replaced: id | null } oder null, wenn kein Tag mehr frei ist.
 */
export function placeInWeek(plan, recipe, today, isTaken = (d) => !!d.cooked) {
  const from = plan.weekOf === mondayOf(today) ? weekdayIndex(today) : 0;
  const open = plan.days.filter((d) => DAYS.indexOf(d.day) >= from && !d.leftoverOf && !isTaken(d) && !(d.locked && d.recipeId));
  const mins = getTotalMinutes(recipe);
  const slot = recipe.effort === "besonders" || (mins !== null && mins > 60) ? "besonders" : "alltag";
  const first = (list) => list.find((d) => d.slot === slot) || list[0];
  const entry = first(open.filter((d) => !d.recipeId)) || first(open);
  if (!entry) return null;
  const replaced = entry.recipeId;
  entry.recipeId = recipe.id;
  entry.locked = true;
  entry.picked = true;
  // Reste gibt es vom neuen Gericht, nicht von dem, das gerade herausgefallen ist.
  for (const d of plan.days) if (d.leftoverOf === entry.day) d.recipeId = recipe.id;
  return { day: entry.day, replaced };
}

/**
 * Kalorien und Protein der Woche für eine Person: eine Portion von jedem geplanten Essen, Reste-Tage inklusive.
 * estOf(recipeId) → Ergebnis von estimateNutrition (oder null). Ohne Portionsangabe oder „pro Stück“ zählt ein Tag nicht mit.
 * Rückgabe: { planned, counted, approx, total: { kcal, protein }, average: { kcal, protein } } oder null, wenn nichts zählbar ist.
 */
export function weekNutrition(plan, estOf) {
  const days = ((plan && plan.days) || []).filter((d) => d.recipeId);
  const ests = days.map((d) => estOf(d.recipeId)).filter(isDinner);
  if (!ests.length) return null;
  const sum = (k) => ests.reduce((s, e) => s + e.perServing[k], 0);
  const total = { kcal: sum("kcal"), protein: sum("protein") };
  return {
    planned: days.length, counted: ests.length, approx: ests.some((e) => e.approx), total,
    average: { kcal: total.kcal / ests.length, protein: total.protein / ests.length },
  };
}

/** Taugt die Schätzung als „eine Portion Abendessen“? */
export function isDinner(est) { return !!(est && !est.none && est.perServing && est.per !== "piece"); }

/** Einen Tag neu besetzen (`fresh` = neuer Eintrag); alle anderen bleiben, auch leere. Reste-Tage folgen ihrem Kochtag. */
export function replaceDay(plan, fresh) {
  const days = plan.days.map((d) => {
    if (d.day === fresh.day) return { ...fresh, locked: false };
    return d.leftoverOf === fresh.day ? { ...d, recipeId: fresh.recipeId } : d;
  });
  return { ...plan, days };
}

/** Wie viele Essen muss jedes Rezept des Plans hergeben? Reste-Tage und Wiederholungen zählen mit, schon Gekochtes nicht. → { [id]: Anzahl } */
export function mealsPerRecipe(plan) {
  const cooked = new Set(plan.days.filter((d) => d.cooked).map((d) => d.day));
  const out = {};
  for (const d of plan.days) if (d.recipeId && !cooked.has(d.leftoverOf || d.day)) out[d.recipeId] = (out[d.recipeId] || 0) + 1;
  return out;
}

/** Für wie viele Essen wird dieses Rezept diese Woche beim nächsten Mal gekocht: 1, mit Reste-Tagen mehr. */
export function mealsToCook(plan, recipeId, today) {
  if (!plan || !plan.weekOf || snapToMonday(plan.weekOf) !== mondayOf(today)) return 1;
  const next = plan.days.find((d) => d.recipeId === recipeId && !d.leftoverOf && !d.cooked);
  return next ? 1 + plan.days.filter((d) => d.leftoverOf === next.day && d.recipeId === recipeId).length : 1;
}

/** Rezept-IDs eines Plans (für Rotation/Einkauf; Reste-Tage nicht doppelt). */
export function planRecipeIds(plan, { unique = true } = {}) {
  const ids = (plan.days || []).filter((d) => d.recipeId && !d.leftoverOf).map((d) => d.recipeId);
  return unique ? [...new Set(ids)] : ids;
}
