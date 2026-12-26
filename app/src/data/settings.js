// settings.js — kleine Helfer für nutzereditierbare Einstellungen in IndexedDB
// (Vorratsliste, Theme). Der API-Key liegt bewusst NICHT hier (localStorage,
// gate.js) — die kv-Daten könnten später synchronisiert werden, der Key nie.

import * as db from "./db.js";
import { getInStock } from "./lager.js";
import { GOAL_KEY, cleanGoal } from "./nutritionGoal.js";
import { DEFAULT_AI_LANGUAGE, cleanLanguage } from "../ai/languages.js";
import { DEFAULT_PROFILE, START_PROFILE, OLD_DEFAULT_PROFILE, DEFAULT_INSTRUCTIONS } from "../ai/prompts.js";

const THEME_KEY = "theme"; // "system" | "light" | "dark"
const PROFILE_KEY = "cookProfile"; // A3: nutzereditierbares Koch-Profil
const PROFILE_START_KEY = "cookProfileStart"; // "neutral" = mit START_PROFILE begonnen; fehlt auf Geräten von davor
const LANGUAGE_KEY = "aiLanguage"; // Sprache der KI-Antworten, nur dieses Gerät
const INSTRUCTIONS_KEY = "assistantInstructions"; // Q4.2: nur dieses Gerät — nie synchronisiert, nie in rezepte.json

export { DEFAULT_PROFILE };

/**
 * Vor dem Befüllen der Datenbank: ist das Gerät ganz neu (keine Rezepte, kein Sammlungs-Vermerk, kein Profil),
 * mit dem neutralen Profil beginnen. Davor, damit es auch gilt, wenn das erste Befüllen scheitert.
 */
export async function startNewProfile() {
  const [recipes, meta, profile] = await Promise.all([db.getAll("recipes"), db.kvGet("collection", null), db.kvGet(PROFILE_KEY, null)]);
  if (!recipes.length && !meta && !profile) await db.kvSet(PROFILE_START_KEY, "neutral");
}

/** Womit ein nicht ausgefülltes Profil beginnt. Ohne Vermerk (Gerät von davor) wie bisher. */
async function baseProfile() {
  return (await db.kvGet(PROFILE_START_KEY, null)) === "neutral" ? START_PROFILE : DEFAULT_PROFILE;
}

/**
 * Gespeichertes Profil über die Defaults gelegt (fehlende Felder = Default). Ein Feld mit dem alten deutschen
 * Ausgangswert zählt als nicht ausgefüllt (#196): „Zurücksetzen“ und Speichern schreiben immer alle Felder.
 */
export async function getProfile() {
  const saved = await db.kvGet(PROFILE_KEY, null);
  const own = Object.entries(saved || {}).map(([k, v]) => [k, v === OLD_DEFAULT_PROFILE[k] ? DEFAULT_PROFILE[k] : v]);
  return { ...(await baseProfile()), ...Object.fromEntries(own) };
}

/** Nur bekannte Felder, getrimmt — speichert das Profil. */
export async function setProfile(profile) {
  const clean = {};
  for (const k of Object.keys(DEFAULT_PROFILE)) {
    const v = profile && profile[k] != null ? String(profile[k]).trim() : "";
    clean[k] = v;
  }
  await db.kvSet(PROFILE_KEY, clean);
  return clean;
}

/** Zurück auf die Werte, mit denen dieses Gerät begonnen hat. */
export async function resetProfile() {
  await db.kvDel(PROFILE_KEY);
  return { ...(await baseProfile()) };
}

/** M1 (#138): Ernährungsziel — eigener kv-Schlüssel, nur dieses Gerät, nicht im Koch-Profil. */
export async function getNutritionGoal() {
  return cleanGoal(await db.kvGet(GOAL_KEY, null));
}

export async function setNutritionGoal(goal) {
  const clean = cleanGoal(goal);
  await db.kvSet(GOAL_KEY, clean);
  return clean;
}

export async function resetNutritionGoal() {
  await db.kvDel(GOAL_KEY);
  return cleanGoal(null);
}

/** Q4.2 (#70): Assistenten-Anweisungen (Vorlage aus Q4.1). Nichts gespeichert → mitgelieferter Default. */
export async function getInstructions() {
  const saved = await db.kvGet(INSTRUCTIONS_KEY, null);
  return typeof saved === "string" && saved.trim() !== "" ? saved : DEFAULT_INSTRUCTIONS;
}

/** Speichert den Text wie getippt. Leer (oder gleich dem Default) = Reset: nie ohne Anweisungen. */
export async function setInstructions(text) {
  const s = typeof text === "string" ? text : "";
  if (s.trim() === "" || s === DEFAULT_INSTRUCTIONS) return resetInstructions();
  await db.kvSet(INSTRUCTIONS_KEY, s);
  return s;
}

export async function resetInstructions() {
  await db.kvDel(INSTRUCTIONS_KEY);
  return DEFAULT_INSTRUCTIONS;
}

// Selbstverständliche Basics, die immer als "vorhanden" gelten (Öl/Wasser/Salz …).
const ALWAYS = ["Öl", "Olivenöl", "Wasser", "Salz", "Pfeffer"];

/**
 * Vorhandene Zutaten für die Einkaufslisten-Subtraktion: alles im Lager
 * (Vorrat on + Kühlschrank) plus selbstverständliche Basics.
 */
export async function getStaples() {
  const inStock = await getInStock();
  return [...new Set([...inStock, ...ALWAYS])];
}

/** Sprache, in der die KI schreibt (id aus ai/languages.js). */
export async function getAiLanguage() {
  return cleanLanguage(await db.kvGet(LANGUAGE_KEY, DEFAULT_AI_LANGUAGE));
}

export async function setAiLanguage(id) {
  const clean = cleanLanguage(id);
  await db.kvSet(LANGUAGE_KEY, clean);
  return clean;
}

export async function getTheme() {
  return db.kvGet(THEME_KEY, "system");
}

export async function setTheme(theme) {
  await db.kvSet(THEME_KEY, theme);
  applyTheme(theme);
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  else delete root.dataset.theme; // system
}

export async function initTheme() {
  applyTheme(await getTheme());
}
