// mealLog.js — „Your week“ (#321): was wann gegessen wurde, je Lebensmittelgruppe, und die Wochenziele. Rein, ohne DOM/IndexedDB.
// Bleibt auf diesem Gerät (kv, auch in der Umzugs-Datei): nie in rezepte.json oder an die KI.
import { FOOD_GROUPS } from "./foodGroup.js";

export const LOG_KEY = "mealLog";
export const TARGETS_KEY = "balanceTargets";
export const MAX_MEALS = 400;
const MAX_IMPORT = 2000;
export const TARGET_MAX = 7;

/** Abendessen pro Woche [min, max]. Unsere eigenen Startwerte, KEINE amtliche Empfehlung (so steht es auch in der Oberfläche). */
export const DEFAULT_TARGETS = Object.freeze({
  legumes: [1, 3], fish: [1, 2], eggs: [0, 2], cheese: [0, 2], meat: [0, 2], vegetables: [1, 3],
});

/** Kalendertag des Geräts als JJJJ-MM-TT, um `days` verschoben (über Kalendertage, damit die Zeitumstellung nichts verschiebt). */
export function dayString(date, days = 0) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

/** "JJJJ-MM-TT" → Datum in der Zeit des Geräts (new Date(text) wäre UTC). */
export function parseDay(day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && dayString(parseDay(v)) === v;
const isId = (v, max) => typeof v === "string" && v !== "" && v.length <= max;

/** Eine gekochte Mahlzeit. Die id ist Tag + Rezept: dasselbe Kochen zählt so nur einmal, egal wo es angetippt wurde. leftover: Rest für einen späteren Tag, beim Kochen vorab eingetragen. */
export const cookedMeal = (date, recipeId, group, leftover = false) => ({ id: `${date}|${recipeId}`, date, group, recipeId, ...(leftover && { leftover }) });

/** Beliebiger Wert → gültiger Eintrag { id, date, group | null, recipeId | null, leftover? } oder undefined. */
export function cleanMeal(x) {
  if (!x || typeof x !== "object" || !isId(x.id, 160) || !isDay(x.date)) return undefined;
  const recipeId = isId(x.recipeId, 100) ? x.recipeId : null;
  const group = FOOD_GROUPS.includes(x.group) ? x.group : null;
  return recipeId || group ? { id: x.id, date: x.date, group, recipeId, ...(x.leftover === true && { leftover: true }) } : undefined;
}

export const cleanMeals = (v) => (Array.isArray(v) ? v : []).map(cleanMeal).filter(Boolean);

/** Einträge aufnehmen: gleiche id nur einmal (Gekochtes ersetzt den Rest von diesem Tag), nach Tag sortiert, die ältesten fallen über MAX_MEALS weg. */
export function addMeals(log, meals) {
  const byId = new Map();
  for (const m of [...cleanMeals(log), ...cleanMeals(meals)]) if (!byId.has(m.id) || (byId.get(m.id).leftover && !m.leftover)) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-MAX_MEALS);
}

/** Protokoll aus einer Datei: höchstens MAX_IMPORT Einträge und nichts weit in der Zukunft, das sonst alles Neue verdrängte. */
export function importedMeals(v, today = new Date()) {
  if (!Array.isArray(v) || v.length > MAX_IMPORT) return undefined;
  const latest = dayString(today, 14);
  return addMeals([], cleanMeals(v).filter((m) => m.date <= latest));
}

/** Beliebige Eingabe → vollständige Ziele; ungültige Gruppen bekommen den Startwert, vertauschte Grenzen werden gedreht. */
export function cleanTargets(input) {
  const ok = (n) => Number.isInteger(n) && n >= 0 && n <= TARGET_MAX;
  return Object.fromEntries(FOOD_GROUPS.map((g) => {
    const v = input && typeof input === "object" ? input[g] : null;
    const range = Array.isArray(v) && ok(v[0]) && ok(v[1]) ? v : DEFAULT_TARGETS[g];
    return [g, [Math.min(...range), Math.max(...range)]];
  }));
}

/** Tag i (Mo = 0) der Woche ab `weekOf`. */
export const weekDay = (weekOf, i) => dayString(parseDay(weekOf), i);

/**
 * An welchem Tag wurde ein geplantes Gericht gegessen? Am geplanten, wenn der heute oder in den letzten sechs Tagen war
 * („Gekocht“ wird oft später angetippt), sonst heute; mit `now: true` („Heute gekocht“) immer heute. Danach kommen seine
 * Reste-Tage: sie zählen an ihrem eigenen Tag, bis dahin nur als geplant.
 */
export function mealDates(plan, day, today, { now = false } = {}) {
  const date = dayString(today);
  if (!plan.weekOf) return [date];
  const at = (d) => weekDay(plan.weekOf, plan.days.indexOf(d));
  const entry = plan.days.find((d) => d.day === day);
  const planned = at(entry);
  const eaten = !now && planned <= date && planned >= dayString(today, -6) ? planned : date;
  return [eaten, ...plan.days.filter((d) => d.leftoverOf === day && d.recipeId === entry.recipeId).map(at).filter((d) => d > eaten)];
}

/** Vorab eingetragene Reste ab heute fallen weg, wenn der Plan dieser Woche an dem Tag etwas anderes hat. */
export function dropMoved(log, plan, today) {
  if (!plan.weekOf) return cleanMeals(log);
  const now = dayString(today), end = weekDay(plan.weekOf, 7);
  const still = new Set(plan.days.map((d, i) => (d.leftoverOf ? `${weekDay(plan.weekOf, i)}|${d.recipeId}` : "")));
  return cleanMeals(log).filter((m) => !m.leftover || m.date < now || m.date < plan.weekOf || m.date >= end || still.has(m.id));
}

/** Kochtage einer Woche, die noch offen sind. Ein Gericht, das außerhalb des Plans gekocht wurde, erledigt einen davon. */
function openDays(plan, meals) {
  const extra = new Map();
  const add = (id, n) => extra.set(id, (extra.get(id) || 0) + n);
  for (const m of meals) if (m.recipeId && !m.leftover) add(m.recipeId, 1);
  const cooking = plan.days.filter((d) => d.recipeId && !d.leftoverOf);
  for (const d of cooking) if (d.cooked) add(d.recipeId, -1);
  return new Set(cooking.filter((d) => {
    if (d.cooked) return false;
    if (!(extra.get(d.recipeId) > 0)) return true;
    add(d.recipeId, -1);
    return false;
  }));
}

/**
 * Stand einer Woche. groupOf(recipeId) → Gruppe oder null.
 * → { groups: { [Gruppe]: { eaten, planned } }, known, soFar, meals }: `known` von `soFar` bisherigen Tagen haben einen Eintrag.
 * Geplant ist, was ab heute im Plan steht und noch nicht gekocht ist, dazu Reste-Tage, die noch kommen.
 */
export function weekBalance({ weekOf, today, log, plan, groupOf }) {
  const now = dayString(today), end = weekDay(weekOf, 7);
  const groups = Object.fromEntries(FOOD_GROUPS.map((g) => [g, { eaten: 0, planned: 0 }]));
  const meals = cleanMeals(log).filter((m) => m.date >= weekOf && m.date < end)
    .map((m) => ({ ...m, group: m.group || groupOf(m.recipeId), planned: m.date > now }));
  for (const m of meals) if (m.group) groups[m.group][m.planned ? "planned" : "eaten"]++;
  if (plan && plan.weekOf === weekOf) {
    const open = openDays(plan, meals);
    const cooked = new Set(plan.days.filter((d) => d.cooked).map((d) => d.day)); // deren Reste stehen schon im Protokoll
    plan.days.forEach((d, i) => {
      if (!d.recipeId || weekDay(weekOf, i) < now || !(d.leftoverOf ? !cooked.has(d.leftoverOf) : open.has(d))) return;
      const group = groupOf(d.recipeId);
      if (group) groups[group].planned++;
    });
  }
  const soFar = Array.from({ length: 7 }, (_, i) => weekDay(weekOf, i)).filter((d) => d <= now);
  return { groups, known: soFar.filter((d) => meals.some((m) => m.date === d)).length, soFar: soFar.length, meals };
}
