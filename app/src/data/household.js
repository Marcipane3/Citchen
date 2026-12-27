// household.js — „Who eats with you“ (#322): wer mitisst und wie viel. Rein bis auf den übergebbaren Speicher.
// Liegt NUR auf diesem Gerät (localStorage, auch in der Umzugs-Datei). Die Namen gehen nie an Drive, Freunde oder die KI;
// auf der Einkaufsliste stehen nur die umgerechneten Mengen.
import { parseServings } from "./nutrition.js";

export const HOUSEHOLD_KEY = "kochv2_household"; // [{ name, appetite }]
export const MAX_PEOPLE = 12;
/** Portionen pro Essen je Appetit. Grobe Küchenmaße, keine Ernährungsempfehlung. */
export const APPETITES = Object.freeze({ small: 0.75, normal: 1, large: 1.5 });

const defaultStore = () => (typeof localStorage !== "undefined" ? localStorage : null);

/** Beliebiger Wert → Liste gültiger Personen; der Name darf leer sein. */
export function cleanHousehold(v) {
  return (Array.isArray(v) ? v : []).slice(0, MAX_PEOPLE).filter((p) => p && typeof p === "object").map((p) => ({
    name: typeof p.name === "string" ? p.name.trim().slice(0, 40) : "",
    appetite: Object.hasOwn(APPETITES, p.appetite) ? p.appetite : "normal",
  }));
}

export function getHousehold(store = defaultStore()) {
  try { return cleanHousehold(JSON.parse(store.getItem(HOUSEHOLD_KEY))); } catch (e) { return []; }
}

/** Speichern; eine leere Liste entfernt den Eintrag. Wirft, wenn das Gerät nicht speichern kann. */
export function setHousehold(people, store = defaultStore()) {
  const clean = cleanHousehold(people);
  if (clean.length) store.setItem(HOUSEHOLD_KEY, JSON.stringify(clean));
  else store.removeItem(HOUSEHOLD_KEY);
}

/** Portionen pro Essen, 0 ohne Haushalt. */
export const portionsOf = (people) => people.reduce((sum, p) => sum + APPETITES[p.appetite], 0);

/** 2.25 → "2¼" */
export function portionsText(n) {
  const whole = Math.floor(n), rest = { 0.25: "¼", 0.5: "½", 0.75: "¾" }[n - whole];
  if (n !== whole && !rest) return String(Math.round(n * 100) / 100);
  return (whole || !rest ? String(whole) : "") + (rest || "");
}

/** Faktor für ein Rezept, das `meals` Essen lang reicht. null: kein Haushalt oder keine lesbaren Portionen („1 loaf“, „12 pieces“). */
export function householdFactor(recipe, portions, meals = 1) {
  const servings = parseServings(recipe.servings);
  return portions > 0 && servings?.per === "serving" ? (portions * meals) / servings.count : null;
}
