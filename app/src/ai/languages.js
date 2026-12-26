// languages.js — in welcher Sprache die KI schreibt (Antworten und neue Rezepte). Die Oberfläche bleibt Englisch.
// Pur, ohne Imports. `name` steht im Prompt, `label` in der Auswahl.

export const AI_LANGUAGES = Object.freeze([
  { id: "en", name: "English", label: "English" },
  { id: "da", name: "Danish", label: "Dansk" },
  { id: "de", name: "German", label: "Deutsch" },
  { id: "es", name: "Spanish", label: "Español" },
  { id: "fr", name: "French", label: "Français" },
  { id: "it", name: "Italian", label: "Italiano" },
  { id: "nl", name: "Dutch", label: "Nederlands" },
  { id: "no", name: "Norwegian", label: "Norsk" },
  { id: "pl", name: "Polish", label: "Polski" },
  { id: "pt", name: "Portuguese", label: "Português" },
  { id: "sv", name: "Swedish", label: "Svenska" },
  { id: "tr", name: "Turkish", label: "Türkçe" },
].map(Object.freeze));

export const DEFAULT_AI_LANGUAGE = "en";

/** Unbekannt oder leer → Englisch. */
export const cleanLanguage = (id) => (AI_LANGUAGES.some((l) => l.id === id) ? id : DEFAULT_AI_LANGUAGE);

export const languageName = (id) => AI_LANGUAGES.find((l) => l.id === cleanLanguage(id)).name;

/** Was auch in anderen Sprachen englisch bleibt, weil die App es liest: Küche/Saison (Filter), „X min“ (Timer), Einheiten (Einkaufsliste), Tipps-Labels. */
export const LANGUAGE_EXCEPTIONS = `Keep these exactly as described, because the app reads them: the fixed codes, "cuisine" and "season" in English, times as "X min", units only as "g", "kg", "ml", "l", "tsp" and "tbsp", and the labels "Topping:", "Swap:" and "Everyday upgrade:" in "tips".`;
