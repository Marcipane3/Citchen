// prompts.js — Prompt-Vorlagen für den Assistenten. Antworten IMMER auf Deutsch
// (Projektkonvention). Das Modell antwortet mit genau EINEM JSON-Objekt,
// damit die App Vorschläge/Rezepte strukturiert rendern kann (parse.js).

import { CATEGORIES } from "../data/schema.js";
import { getTotalMinutes } from "../data/derive.js";
import { CONTENT_FIELDS } from "./parse.js";
import { cleanGoal, DEFAULT_PRESET } from "../data/nutritionGoal.js";

// A3: Koch-Profil — früher im System-Prompt hartkodiert, jetzt nutzereditierbar
// (Settings → data/settings.js). Diese Defaults sind Marcels Ausgangswerte; sie
// halten den Prompt unverändert, wenn niemand etwas anpasst. Pur & dep-frei,
// damit prompts.js testbar bleibt (settings.js importiert sie von hier).
export const DEFAULT_PROFILE = {
  level: "Anfänger bis Mittelstufe, pragmatisch",
  diet: "Hauptsächlich vegetarisch (Eier/Fisch ok, kein Fleisch im Regelkauf)",
  servings: "~4",
  weekday: "Schnell, 20–30 Min",
  weekend: "Aufwendiger, Experimente, Backen",
  shopping: "Dänische Supermärkte + Middle-Eastern-Bazaars",
  equipment: "Herd, Backofen, Mikrowelle, Mixer, Reiskocher",
  spices: "Salz, Pfeffer, Paprika, Kreuzkümmel, Curry, Chiliflocken, Rosmarin, Muskat, Zimt",
  notes: "",
};

const LANG_NAMES = { de: "Deutsch", en: "Englisch", es: "Spanisch", da: "Dänisch" };

/** Kompakte Sammlung-Übersicht: eine Zeile pro Rezept (id|Name|Kategorie|…). */
export function buildCollectionContext(recipes) {
  return recipes.map((r) => {
    const mins = getTotalMinutes(r);
    const bits = [r.id, r.name, r.category];
    if (mins) bits.push(mins + "min");
    if (r.effort) bits.push(r.effort);
    if (r.cuisine) bits.push(r.cuisine);
    if (r.mealPrep) bits.push("mealprep");
    if (r.toTry) bits.push("neu");
    if (r.rating >= 4) bits.push("★" + r.rating);
    return bits.join("|");
  }).join("\n");
}

/**
 * C3: Das Koch-Profil als Prompt-Block — EINE Quelle für Assistent (System-Prompt) und
 * Erfassung/KI-Ideen (capture/parse.js), damit beide denselben Ton/dieselbe Ernährung treffen.
 */
export function profileBlock(profile = DEFAULT_PROFILE) {
  const p = { ...DEFAULT_PROFILE, ...(profile || {}) };
  return `KOCH-PROFIL:
- ${p.level}. ${p.diet}.
- Immer ${p.servings} Portionen (Reste werden über mehrere Tage gegessen).
- Wochentags: ${p.weekday}. Wochenende: ${p.weekend}.
${p.shopping ? `- Einkauf: ${p.shopping}.\n` : ""}- Ausstattung: ${p.equipment}. Kein Spezialgerät voraussetzen.
${p.notes ? `- ${p.notes}\n` : ""}`;
}

// M3 (#156): Ernährungsziel als Prompt-Text. Nur Orientierung für Vorschläge, kein Plan (Leitplanke Epic M).
const GOAL_TEXT = {
  de: {
    head: "ERNÄHRUNGSZIEL (Orientierung):", preset: "Schwerpunkt", kcal: "Tagesziel Kalorien", protein: "Tagesziel Protein",
    presets: { balanced: "ausgewogen", highProtein: "eiweißreich", lowCarb: "kohlenhydratarm", lowFat: "fettarm", keto: "keto", calorieAware: "kalorienbewusst" },
    guard: "Nutze das Ziel nur als Vorliebe für Vorschläge: keine medizinischen Aussagen, keine Diät- oder Abnehmpläne.",
  },
  en: {
    head: "NUTRITION GOAL (guidance):", preset: "Focus", kcal: "Daily calories", protein: "Daily protein",
    presets: { balanced: "balanced", highProtein: "high protein", lowCarb: "low carb", lowFat: "low fat", keto: "keto", calorieAware: "calorie aware" },
    guard: "Use the goal only as a preference for suggestions: no medical claims, no diet or weight-loss plans.",
  },
  es: {
    head: "OBJETIVO NUTRICIONAL (orientación):", preset: "Enfoque", kcal: "Calorías diarias", protein: "Proteína diaria",
    presets: { balanced: "equilibrado", highProtein: "alto en proteínas", lowCarb: "bajo en carbohidratos", lowFat: "bajo en grasa", keto: "keto", calorieAware: "atento a las calorías" },
    guard: "Usa el objetivo solo como preferencia para las sugerencias: sin afirmaciones médicas, sin planes de dieta ni de adelgazamiento.",
  },
  da: {
    head: "ERNÆRINGSMÅL (rettesnor):", preset: "Fokus", kcal: "Daglige kalorier", protein: "Dagligt protein",
    presets: { balanced: "afbalanceret", highProtein: "proteinrig", lowCarb: "lav kulhydrat", lowFat: "lavt fedtindhold", keto: "keto", calorieAware: "kaloriebevidst" },
    guard: "Brug målet kun som præference for forslag: ingen medicinske påstande, ingen diæt- eller vægttabsplaner.",
  },
};

/** M3 (#156): Ziel-Block für den Profil-Slot. Standardziel (balanced, ohne kcal/Protein) → "". */
export function goalBlock(goal, lang = "de") {
  const g = cleanGoal(goal);
  if (g.preset === DEFAULT_PRESET && g.dailyKcal === null && g.dailyProtein === null) return "";
  const x = GOAL_TEXT[lang] || GOAL_TEXT.de;
  const lines = [x.head, `- ${x.preset}: ${x.presets[g.preset]}`];
  if (g.dailyKcal !== null) lines.push(`- ${x.kcal}: ${g.dailyKcal} kcal`);
  if (g.dailyProtein !== null) lines.push(`- ${x.protein}: ${g.dailyProtein} g`);
  lines.push(x.guard);
  return lines.join("\n");
}

/** C3: 🛒-Regel — Zutaten außerhalb des Vorrats markieren (die Einkaufsliste nutzt die Marker). */
export function shopMarkerRule(staples = []) {
  const list = Array.isArray(staples) ? staples : [];
  return `Zutaten, die NICHT im Vorrat sind, bekommen am Ende " 🛒". VORRAT (immer da): ${list.join(", ")}`;
}

/**
 * Q4.1 (#69): Die Assistenten-Anweisungen als Vorlage. Editierbar ist nur dieser Teil
 * (Persona, Stil, Regel 1); der Ausgabe-Vertrag (OUTPUT_CONTRACT) bleibt fest im Code.
 * Jede Variable steht für einen ganzen Prompt-Block inkl. Überschrift.
 */
export const TEMPLATE_VARIABLES = ["profile", "stock", "fridge", "recipes", "language"];

export const DEFAULT_INSTRUCTIONS = `Du bist der Koch-Assistent in einer persönlichen Kochbuch-App.

{profile}
{stock}

{fridge}

{recipes}

REGELN:
1. Antworte IMMER auf {language}, kurz und klar. AUSNAHME: Rezept-Inhalte ("recipe": name, ingredients, steps, tips, cuisine, season) IMMER auf Deutsch — die Rezeptdatei ist deutsch; nur "intro", "reason" und "text" in {language}.`;

// Fester Ausgabe-Vertrag (Regeln 2–4): parse.js verlässt sich darauf, darum nicht editierbar.
const OUTPUT_CONTRACT = `
2. Antworte mit GENAU EINEM JSON-Objekt (ohne Markdown-Zaun, ohne Text davor/danach):
   - Vorschläge: {"type":"suggestions","intro":"1 Satz","items":[{"id":"r… oder null","name":"…","reason":"1 Satz"}]} — 3 bis 5 Stück. "id" nur, wenn das Rezept WIRKLICH im Kochbuch steht (exakte id aus der Liste). Neue Ideen: id=null.
   - Vollrezept: {"type":"recipe","intro":"1 Satz","recipe":{…}} — Schema unten.
   - Rezept ändern (nur, wenn ein ANGEHÄNGTES REZEPT in der Nachricht steht): {"type":"update","id":"r…","intro":"1 Satz","recipe":{…}} — "id" = die id des angehängten Rezepts; "recipe" = das KOMPLETTE geänderte Rezept im Schema unten, auf Deutsch. Herz, Bewertung, Notizen, Fotos und Koch-Daten gibt es hier nicht; die bleiben.
   - Änderungswunsch OHNE angehängtes Rezept: nicht raten, sondern {"type":"change","id":"r…","intro":"1 Satz"} — exakte id aus der Kochbuch-Liste. Ist das Rezept nicht eindeutig, frag mit text nach.
   - Rezept löschen (nur auf ausdrücklichen Wunsch): {"type":"delete","id":"r…","intro":"1 Satz"} — GENAU EINE exakte id aus der Kochbuch-Liste, nie eine Liste. Gelöscht werden können nur Rezepte, die der Nutzer selbst angelegt hat; Grundrezepte der App nicht (die App lehnt das ab).
   - Sonst: {"type":"text","text":"…"}
3. Rezept-Schema (flach, Schema v3):
   {"name":str,"category":str (EXAKT eine von: ${CATEGORIES.join(" / ")}),"time":"25 Min","servings":"~4","effort":"alltag"|"besonders","difficulty":"einfach"|"mittel"|"aufwändig","cuisine":str,"prepTime":int,"cookTime":int,"totalTime":int,"mealPrep":bool,"toTry":true,"season":str|"","tags":[str],"ingredients":[str],"steps":[str],"tips":str}
   - ingredients: eine Zutat pro Eintrag, mit Menge ("400g Kichererbsen (Dose)"). Zutaten, die NICHT im Vorrat sind, bekommen am Ende " 🛒".
   - steps: kurze, nummerierbare Schritte; Zeitangaben als "X Min" schreiben (die App macht daraus Timer).
   - tips: ein String nach der Konvention "Topping: … Swap: … Alltags-Upgrade: …".
4. Vorschläge bevorzugt aus dem Kochbuch (Rotation: zuletzt Gekochtes meiden, wenn bekannt); höchstens 1–2 neue Ideen.`;

// Nur bei eigener Vorlage: Regel 1 (hält Rezept-Inhalte deutsch) ist dann editierbar und kann
// fehlen — gespeicherte Daten bleiben trotzdem kanonisch deutsch (Projektregel 2).
const GERMAN_CONTENT_RULE = `
5. Rezept-Inhalte (name, ingredients, steps, tips, cuisine, season) IMMER auf Deutsch — die Rezeptdatei ist deutsch, egal was oben steht.`;

const VARIABLE_RE = new RegExp("\\{(" + TEMPLATE_VARIABLES.join("|") + ")\\}", "g");

/** Welche der fünf Variablen kommen in der Vorlage nicht vor? (feste Reihenfolge; für die Warnung in Q4.2) */
export function missingVariables(template) {
  const text = typeof template === "string" ? template : "";
  return TEMPLATE_VARIABLES.filter((v) => !text.includes("{" + v + "}"));
}

/** Q4.2 (#70): Der Text, den buildSystemPrompt hinter EIGENE Anweisungen hängt (fester Vertrag +
 *  Deutsch-Regel) — für die Read-only-Ansicht in den Einstellungen; eine Quelle, keine Kopie. */
export function appendedFixedPart() {
  return OUTPUT_CONTRACT + GERMAN_CONTENT_RULE;
}

/** Q4.2: „Wieder einfügen“ — fehlende Variablen ans Textende, jede in einer eigenen Zeile. */
export function addBackVariables(text, missing) {
  const base = typeof text === "string" ? text : "";
  if (!missing || !missing.length) return base;
  return base + (base === "" || base.endsWith("\n") ? "" : "\n") + missing.map((v) => "{" + v + "}").join("\n");
}

export function buildSystemPrompt({ recipes, staples, fridge = [], profile = DEFAULT_PROFILE, goal = null, lang = "de", template = null }) {
  const p = { ...DEFAULT_PROFILE, ...(profile || {}) };
  const goalText = goalBlock(goal, lang);
  const custom = typeof template === "string" && template.trim() !== "" && template !== DEFAULT_INSTRUCTIONS;
  const blocks = {
    profile: profileBlock(p) + (goalText ? goalText + "\n" : ""),
    stock: `VORRAT (immer da — alles andere muss gekauft werden):
${(staples || []).join(", ")}
Gewürze nur: ${p.spices}. Andere Gewürze gelten als zu kaufen.`,
    fridge: (fridge || []).length
      ? `FRISCH IM KÜHLSCHRANK (jetzt verfügbar — bevorzugt verwerten):
${fridge.map((f) => f.menge ? `${f.name} (${f.menge})` : f.name).join(", ")}`
      : "",
    recipes: `KOCHBUCH (id|Name|Kategorie|Minuten|Aufwand|Küche|…):
${buildCollectionContext(recipes)}`,
    language: LANG_NAMES[lang] || "Deutsch",
  };
  let text = custom ? template : DEFAULT_INSTRUCTIONS;
  if (!blocks.fridge) {
    // Leerer Kühlschrank: eine Zeile, die nur aus {fridge} besteht, fällt samt ihrer Leerzeilen weg.
    text = text
      .replace(/^[ \t]*\{fridge\}[ \t]*\n+/, "")
      .replace(/\n+[ \t]*\{fridge\}[ \t]*(?=\n|$)/g, "");
  }
  // Ein Durchgang: Platzhalter in eingesetzten Daten (Rezeptname, Profil-Notiz) bleiben Text.
  return text.replace(VARIABLE_RE, (_, name) => blocks[name]) + (custom ? appendedFixedPart() : OUTPUT_CONTRACT);
}

export function suggestUserPrompt({ isWeekend, extra }) {
  const ctx = isWeekend
    ? "Es ist Wochenende — etwas Aufwendigeres oder ein Experiment ist ok."
    : "Es ist ein Wochentag — schnell und unkompliziert (20–30 Min).";
  return `Was koche ich heute? ${ctx}${extra ? " Wunsch: " + extra : ""} Gib 3–5 Vorschläge als suggestions-JSON.`;
}

/** Fehlende/leere Eingabe → "" (nie "undefined"/"null" im Prompt). */
function textOrEmpty(v) {
  return typeof v === "string" ? v.trim() : "";
}

export function leftoverUserPrompt(ingredients) {
  return `Reste verwerten: Ich habe ${textOrEmpty(ingredients) || "ein paar Reste"}. Was kann ich damit kochen? Bevorzugt Rezepte aus meinem Kochbuch, sonst 1–2 neue Ideen. Gib suggestions-JSON.`;
}

/** „Koch aus dem, was ich hab“: nutzt Vorrat + Kühlschrank (stehen schon im
 *  System-Prompt). Frische Sachen werden hier nochmal betont — bevorzugt
 *  verwerten, bevor sie schlecht werden. */
export function fromStockUserPrompt({ fridge = [] } = {}) {
  const fresh = (fridge || []).map((f) => f.name).filter(Boolean);
  const freshLine = fresh.length
    ? ` Verwerte bevorzugt die frischen Sachen aus dem Kühlschrank (${fresh.join(", ")}), bevor sie schlecht werden.`
    : "";
  return `Koch aus dem, was ich gerade habe: Schlage Gerichte vor, die möglichst nur Zutaten aus meinem Vorrat und Kühlschrank brauchen — höchstens 1–2 Dinge, die ich noch zukaufen müsste.${freshLine} Bevorzugt Rezepte aus meinem Kochbuch, sonst 1–2 neue Ideen. Gib suggestions-JSON.`;
}

export function generateUserPrompt(wish) {
  return `Erfinde ein neues Rezept für mein Kochbuch: ${textOrEmpty(wish) || "etwas Passendes"}. Es darf kein Duplikat eines vorhandenen Rezepts sein. Gib recipe-JSON (vollständig, schema-konform, toTry=true).`;
}

export function elaborateUserPrompt(name) {
  return `Arbeite den Vorschlag${textOrEmpty(name) ? ` "${textOrEmpty(name)}"` : ""} als vollständiges Rezept aus. Gib recipe-JSON (schema-konform, toTry=true).`;
}

/** Planner-KI-Hook: Wochenplan nach Wunsch anpassen. */
export function planUserPrompt({ wish, plan, lockedDays }) {
  const current = plan.days.map((d) => `${d.day}: ${d.recipeId || "—"}${d.leftoverOf ? " (Reste von " + d.leftoverOf + ")" : ""}`).join("\n");
  return `Passe meinen Wochenplan an. Wunsch: ${wish}
Aktueller Plan:
${current}
Gesperrt (NICHT ändern): ${lockedDays.length ? lockedDays.join(", ") : "keine"}
Regeln: Mo–Fr schnell/alltagstauglich, Sa/So darf aufwendig sein. Nur Rezept-IDs aus meinem Kochbuch verwenden, keine Wiederholung in der Woche, Hauptgerichte (keine Kuchen/Backen/Grundrezepte).
Antworte als JSON: {"type":"plan","days":{"Mo":"r…","Di":"r…","Mi":"r…","Do":"r…","Fr":"r…","Sa":"r…","So":"r…"},"note":"1 Satz"}`;
}

/**
 * G3.2 (#73): Das angehängte Rezept (deutsches Original, alle Inhaltsfelder, nichts Persönliches)
 * als Block für die Nutzernachricht — die Kochbuch-Liste im System-Prompt hat nur eine Zeile pro Rezept.
 */
export function attachedRecipeBlock(recipeDe) {
  const content = { id: recipeDe.id };
  for (const f of CONTENT_FIELDS) if (recipeDe[f] !== undefined) content[f] = recipeDe[f];
  return `ANGEHÄNGTES REZEPT (im Wortlaut, Schema v3):
${JSON.stringify(content, null, 1)}`;
}

/** Änderungswunsch zum angehängten Rezept → update-JSON. */
export function changeUserPrompt(recipeDe, wish) {
  return `${attachedRecipeBlock(recipeDe)}

Ändere dieses Rezept. Wunsch: ${wish}
Gib update-JSON mit "id":"${recipeDe.id}" und dem kompletten geänderten Rezept.`;
}
