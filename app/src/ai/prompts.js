// prompts.js — Prompt-Vorlagen für den Assistenten. Prompts sind Englisch (E2, #196); Antworten und neue Rezepte auch,
// außer der Nutzer wählt in den KI-Einstellungen eine andere Sprache (languages.js);
// feste Werte (category, effort, difficulty, Tages-Kürzel) bleiben die deutschen Enums. Das Modell antwortet mit genau EINEM JSON-Objekt,
// damit die App Vorschläge/Rezepte strukturiert rendern kann (parse.js).

import { CATEGORIES } from "../data/schema.js";
import { getTotalMinutes } from "../data/derive.js";
import { CONTENT_FIELDS } from "./parse.js";
import { cleanGoal, DEFAULT_PRESET, MACRO_LIMITS, MEALS_PER_DAY } from "../data/nutritionGoal.js";
import { pantryLabel, fridgeLabel } from "../features/lager/logic.js";
import { DEFAULT_AI_LANGUAGE, cleanLanguage, languageName, LANGUAGE_EXCEPTIONS } from "./languages.js";
import { cleanOptions, optionsBlock } from "./promptOptions.js";

// A3: Koch-Profil — früher im System-Prompt hartkodiert, jetzt nutzereditierbar
// (Settings → data/settings.js). Diese Defaults sind Marcels Ausgangswerte; sie
// halten den Prompt unverändert, wenn niemand etwas anpasst. Pur & dep-frei,
// damit prompts.js testbar bleibt (settings.js importiert sie von hier).
export const DEFAULT_PROFILE = {
  level: "Beginner to intermediate, pragmatic",
  diet: "Mostly vegetarian (eggs/fish are fine, no meat in the regular shopping)",
  servings: "~4",
  weekday: "Quick, 20–30 min",
  weekend: "More elaborate, experiments, baking",
  shopping: "Danish supermarkets + Middle Eastern bazaars",
  equipment: "Stove, oven, microwave, blender, rice cooker",
  spices: "salt, pepper, paprika, cumin, curry, chili flakes, rosemary, nutmeg, cinnamon",
  notes: "",
};

/**
 * Startprofil für neue Nutzer: nichts Persönliches. DEFAULT_PROFILE bleibt für Geräte, die die App schon vorher
 * hatten (data/settings.js, startNewProfile). Leere Felder fehlen im Prompt.
 */
export const START_PROFILE = {
  level: "", diet: "", servings: "~4", weekday: "Quick, about 30 min", weekend: "", shopping: "",
  equipment: "Stove, oven", spices: "salt, pepper, paprika, curry", notes: "",
};

/** Die deutschen Ausgangswerte bis v3.0-a1. Ein gespeichertes Feld, das noch so lautet, hat niemand geschrieben. */
export const OLD_DEFAULT_PROFILE = {
  level: "Anfänger bis Mittelstufe, pragmatisch",
  diet: "Hauptsächlich vegetarisch (Eier/Fisch ok, kein Fleisch im Regelkauf)",
  weekday: "Schnell, 20–30 Min",
  weekend: "Aufwendiger, Experimente, Backen",
  shopping: "Dänische Supermärkte + Middle-Eastern-Bazaars",
  equipment: "Herd, Backofen, Mikrowelle, Mixer, Reiskocher",
  spices: "Salz, Pfeffer, Paprika, Kreuzkümmel, Curry, Chiliflocken, Rosmarin, Muskat, Zimt",
};

/** Vorrat und Kühlschrank sind mit deutschen Namen gespeichert; im Prompt stehen sie englisch, eigene wie eingegeben. */
const EXTRA_STAPLES_EN = { "Olivenöl": "Olive oil", "Wasser": "Water" };
const stapleEn = (name) => EXTRA_STAPLES_EN[name] || pantryLabel(name);

/** Nährwerte einer Portion für die Kochbuch-Zeile, z. B. "520kcal P18 C60 F20"; ohne Schätzung "". */
function nutritionBit(est) {
  if (!est || est.none || !est.perServing) return "";
  const { kcal, protein, carbs, fat } = est.perServing;
  return `${Math.round(kcal)}kcal P${Math.round(protein)} C${Math.round(carbs)} F${Math.round(fat)}${est.per === "piece" ? " per piece" : ""}`;
}

/**
 * Kompakte Sammlung-Übersicht: eine Zeile pro Rezept (id|Name|Kategorie|…).
 * `nutritionOf(recipe)` → Schätzung aus data/nutrition.js; nur übergeben, wenn ein Ernährungsziel gesetzt ist.
 */
export function buildCollectionContext(recipes, nutritionOf = null) {
  return recipes.map((r) => {
    const mins = getTotalMinutes(r);
    const bits = [r.id, r.name, r.category];
    if (mins) bits.push(mins + "min");
    if (r.effort) bits.push(r.effort);
    if (r.difficulty) bits.push(r.difficulty);
    if (r.cuisine) bits.push(r.cuisine);
    if (r.mealPrep) bits.push("mealprep");
    if (r.toTry) bits.push("new");
    if (r.rating >= 4) bits.push("★" + r.rating);
    const nut = nutritionOf ? nutritionBit(nutritionOf(r)) : "";
    if (nut) bits.push(nut);
    return bits.join("|");
  }).join("\n");
}

/**
 * C3: Das Koch-Profil als Prompt-Block — EINE Quelle für Assistent (System-Prompt) und
 * Erfassung/KI-Ideen (capture/parse.js), damit beide denselben Ton/dieselbe Ernährung treffen.
 */
export function profileBlock(profile = DEFAULT_PROFILE) {
  const p = { ...DEFAULT_PROFILE, ...(profile || {}) };
  // Geleerte Felder fallen ganz weg, statt als "Weekdays: ." im Prompt zu stehen.
  const line = (...parts) => { const s = parts.filter(Boolean).join(" "); return s ? `- ${s}\n` : ""; };
  return "COOKING PROFILE:\n"
    + line(p.level && `${p.level}.`, p.diet && `${p.diet}.`)
    + line(p.servings && `Always ${p.servings} servings (leftovers are eaten over several days).`)
    + line(p.weekday && `Weekdays: ${p.weekday}.`, p.weekend && `Weekend: ${p.weekend}.`)
    + line(p.shopping && `Shopping: ${p.shopping}.`)
    + line(p.equipment && `Equipment: ${p.equipment}.`, "Do not assume special equipment.")
    + line(p.notes);
}

// M3 (#156): Ernährungsziel als Prompt-Text. Nur Orientierung für Vorschläge, kein Plan (Leitplanke Epic M).
// Zahlen, wo es sie gibt: dieselben Grenzen wie die Filter im Kochbuch, damit beide dasselbe meinen.
const GOAL_PRESETS = {
  balanced: "balanced",
  highProtein: `high protein (from ${MACRO_LIMITS.proteinMin} g per serving)`,
  lowCarb: `low carb (up to ${MACRO_LIMITS.carbsMax} g carbs per serving)`,
  lowFat: "low fat (little oil, butter, cream and cheese)",
  keto: "keto (very few carbs, most energy from fat)",
  calorieAware: `calorie aware (under ${MACRO_LIMITS.kcalBelow} kcal per serving)`,
};

/** Ist ein Ziel gesetzt? Das Standardziel (balanced, ohne kcal/Protein) zählt nicht. */
export function hasGoal(goal) {
  const g = cleanGoal(goal);
  return g.preset !== DEFAULT_PRESET || g.dailyKcal !== null || g.dailyProtein !== null;
}

/** M3 (#156): Ziel-Block für den Profil-Slot. Standardziel (balanced, ohne kcal/Protein) → "". */
export function goalBlock(goal) {
  const g = cleanGoal(goal);
  if (!hasGoal(g)) return "";
  const lines = ["NUTRITION GOAL (guidance):", `- Focus: ${GOAL_PRESETS[g.preset]}`];
  const meal = (n) => Math.round(n / MEALS_PER_DAY);
  if (g.dailyKcal !== null) lines.push(`- Daily calories: ${g.dailyKcal} kcal, so about ${meal(g.dailyKcal)} kcal for one main meal`);
  if (g.dailyProtein !== null) lines.push(`- Daily protein: ${g.dailyProtein} g, so about ${meal(g.dailyProtein)} g for one main meal`);
  lines.push("Use the goal only as a preference for suggestions: no medical claims, no diet or weight-loss plans.");
  return lines.join("\n");
}

/** C3: 🛒-Regel — Zutaten außerhalb des Vorrats markieren (die Einkaufsliste nutzt die Marker). */
export function shopMarkerRule(staples = []) {
  const list = Array.isArray(staples) ? staples : [];
  return `Ingredients that are NOT in the pantry get " 🛒" at the end. PANTRY (always at home): ${list.map(stapleEn).join(", ")}`;
}

/**
 * Q4.1 (#69): Die Assistenten-Anweisungen als Vorlage. Editierbar ist nur dieser Teil
 * (Persona, Stil, Regel 1); der Ausgabe-Vertrag (OUTPUT_CONTRACT) bleibt fest im Code.
 * Jede Variable steht für einen ganzen Prompt-Block inkl. Überschrift.
 */
export const TEMPLATE_VARIABLES = ["profile", "stock", "fridge", "recipes", "language"];

export const DEFAULT_INSTRUCTIONS = `You are the cooking assistant in a personal cookbook app.

{profile}
{stock}

{fridge}

{recipes}

RULES:
1. ALWAYS answer in {language}, short and clear. Write recipe content ("recipe": name, ingredients, steps, tips, cuisine, season) in {language} too. Some recipes in the cookbook are in German: use their names exactly as they are.`;

// Fester Ausgabe-Vertrag (Regeln 2–4): parse.js verlässt sich darauf, darum nicht editierbar.
const OUTPUT_CONTRACT = `
2. Answer with EXACTLY ONE JSON object (no markdown fence, no text before or after):
   - Suggestions: {"type":"suggestions","intro":"1 sentence","items":[{"id":"r… or null","name":"…","reason":"1 sentence"}]} — 3 to 5 items. "id" only if the recipe REALLY is in the cookbook (exact id from the list). New ideas: id=null.
   - Full recipe: {"type":"recipe","intro":"1 sentence","recipe":{…}} — schema below.
   - Change a recipe (only if the message contains an ATTACHED RECIPE): {"type":"update","id":"r…","intro":"1 sentence","recipe":{…}} — "id" = the id of the attached recipe; "recipe" = the COMPLETE changed recipe in the schema below. Keep the language of the attached recipe: if it is in German, write the changes in German too, and copy every line you do not change exactly. Heart, rating, notes, photos and cooking data do not exist here; they stay as they are.
   - A wish for a change WITHOUT an attached recipe: do not guess, answer {"type":"change","id":"r…","intro":"1 sentence"} — exact id from the cookbook list. If it is not clear which recipe is meant, ask with text.
   - Delete a recipe (only when explicitly asked): {"type":"delete","id":"r…","intro":"1 sentence"} — EXACTLY ONE exact id from the cookbook list, never a list. Only recipes the user created can be deleted; the app's starter recipes cannot (the app refuses).
   - Otherwise: {"type":"text","text":"…"}
3. Recipe schema (flat, schema v3). The German values of "category", "effort" and "difficulty" are fixed internal codes: use them exactly in these fields and never in text the user reads.
   {"name":str,"category":str (EXACTLY one of: ${CATEGORIES.join(" / ")}),"time":"25 min","servings":"~4","effort":"alltag" (everyday)|"besonders" (special),"difficulty":"einfach" (easy)|"mittel" (medium)|"aufwändig" (challenging),"cuisine":str,"prepTime":int,"cookTime":int,"totalTime":int,"mealPrep":bool,"toTry":true,"season":str|"","tags":[str],"ingredients":[str],"steps":[str],"tips":str}
   - ingredients: one ingredient per entry, with amount ("400g chickpeas (canned)", "2 tbsp olive oil"). Metric units, tsp and tbsp. Ingredients that are NOT in the pantry get " 🛒" at the end.
   - steps: short steps that can be numbered; write times as "X min" (the app turns them into timers).
   - tips: one string in the form "Topping: … Swap: … Everyday upgrade: …".
4. Prefer suggestions from the cookbook (rotation: avoid what was cooked recently, if known); at most 1–2 new ideas.`;

// Nur bei eigener Vorlage: Regel 1 ist dann editierbar und kann fehlen oder noch „auf Deutsch“ verlangen
// (Vorlagen von vor v3) — neue Rezepte sind trotzdem englisch.
const ENGLISH_CONTENT_RULE = `
5. Write new recipe content (name, ingredients, steps, tips, cuisine, season) ALWAYS in English, whatever the text above says.`;

/** Andere Sprache gewählt: diese Regel gilt mit und ohne eigene Vorlage (alte Vorlagen verlangen noch fest „English“). */
const otherLanguageRule = (name) => `
5. Write everything the user reads in ${name}, whatever the text above says: "intro", "reason", "text", names of new ideas, and all content of new recipes. Exceptions: names of cookbook recipes stay exactly as they are, and a changed ATTACHED RECIPE keeps its own language. ${LANGUAGE_EXCEPTIONS}`;

const isEnglish = (language) => cleanLanguage(language) === DEFAULT_AI_LANGUAGE;

const VARIABLE_RE = new RegExp("\\{(" + TEMPLATE_VARIABLES.join("|") + ")\\}", "g");

/** Welche der fünf Variablen kommen in der Vorlage nicht vor? (feste Reihenfolge; für die Warnung in Q4.2) */
export function missingVariables(template) {
  const text = typeof template === "string" ? template : "";
  return TEMPLATE_VARIABLES.filter((v) => !text.includes("{" + v + "}"));
}

/** Q4.2 (#70): Der Text, den buildSystemPrompt hinter EIGENE Anweisungen hängt (fester Vertrag +
 *  Sprach-Regel) — für die Read-only-Ansicht in den Einstellungen; eine Quelle, keine Kopie. */
export function appendedFixedPart(language = DEFAULT_AI_LANGUAGE) {
  return OUTPUT_CONTRACT + (isEnglish(language) ? ENGLISH_CONTENT_RULE : otherLanguageRule(languageName(language)));
}

/** Q4.2: „Wieder einfügen“ — fehlende Variablen ans Textende, jede in einer eigenen Zeile. */
export function addBackVariables(text, missing) {
  const base = typeof text === "string" ? text : "";
  if (!missing || !missing.length) return base;
  return base + (base === "" || base.endsWith("\n") ? "" : "\n") + missing.map((v) => "{" + v + "}").join("\n");
}

export function buildSystemPrompt({ recipes, staples, fridge = [], profile = DEFAULT_PROFILE, goal = null, nutritionOf = null, template = null, language = DEFAULT_AI_LANGUAGE }) {
  const p = { ...DEFAULT_PROFILE, ...(profile || {}) };
  const goalText = goalBlock(goal);
  const nutrition = goalText && nutritionOf ? nutritionOf : null; // ohne Ziel bleibt die Liste so kurz wie bisher
  const custom = typeof template === "string" && template.trim() !== "" && template !== DEFAULT_INSTRUCTIONS;
  const blocks = {
    profile: profileBlock(p) + (goalText ? goalText + "\n" : ""),
    stock: `PANTRY (always at home — everything else has to be bought):
${(staples || []).map(stapleEn).join(", ")}${p.spices ? `
Spices only: ${p.spices}. Other spices count as to be bought.` : ""}`,
    fridge: (fridge || []).length
      ? `FRESH IN THE FRIDGE (available now — use up first):
${fridge.map((f) => (f.menge ? `${fridgeLabel(f.name)} (${f.menge})` : fridgeLabel(f.name))).join(", ")}`
      : "",
    recipes: `COOKBOOK (id|name|category|minutes|effort|difficulty|cuisine|…):
${nutrition ? "At the end of a line: estimated kcal, protein (P), carbs (C) and fat (F) in g per serving. Compare these numbers with the nutrition goal and name them in the reason or note. A recipe without numbers has no estimate: do not invent one.\n" : ""}${buildCollectionContext(recipes, nutrition)}`,
    language: languageName(language),
  };
  let text = custom ? template : DEFAULT_INSTRUCTIONS;
  // Küche und Saison bleiben immer englisch (Filter), siehe LANGUAGE_EXCEPTIONS.
  if (!isEnglish(language)) text = text.replace("tips, cuisine, season) in {language}", "tips) in {language}");
  if (!blocks.fridge) {
    // Leerer Kühlschrank: eine Zeile, die nur aus {fridge} besteht, fällt samt ihrer Leerzeilen weg.
    text = text
      .replace(/^[ \t]*\{fridge\}[ \t]*\n+/, "")
      .replace(/\n+[ \t]*\{fridge\}[ \t]*(?=\n|$)/g, "");
  }
  // Ein Durchgang: Platzhalter in eingesetzten Daten (Rezeptname, Profil-Notiz) bleiben Text.
  return text.replace(VARIABLE_RE, (_, name) => blocks[name]) + (custom || !isEnglish(language) ? appendedFixedPart(language) : OUTPUT_CONTRACT);
}

/** Vorgaben (promptOptions.js) hinter eine Nachricht hängen; ohne Auswahl bleibt sie, wie sie ist. */
export function withOptions(message, options) {
  const block = optionsBlock(options);
  return block ? `${message}\n\n${block}` : message;
}

export function suggestUserPrompt({ isWeekend, extra, options }) {
  const o = cleanOptions(options);
  // Selbst gewählte Zeit oder Schwierigkeit: der Satz zum Wochentag würde ihr widersprechen.
  const ctx = o.time || o.difficulty ? `It is a ${isWeekend ? "weekend day" : "weekday"}.` : isWeekend
    ? "It is the weekend — something more elaborate or an experiment is fine."
    : "It is a weekday — quick and simple (20–30 min).";
  return `What should I cook today? ${ctx}${extra ? " Wish: " + extra : ""} Give 3–5 suggestions as suggestions JSON.`;
}

/** Fehlende/leere Eingabe → "" (nie "undefined"/"null" im Prompt). */
function textOrEmpty(v) {
  return typeof v === "string" ? v.trim() : "";
}

export function leftoverUserPrompt(ingredients) {
  return `Use up leftovers: I have ${textOrEmpty(ingredients) || "a few leftovers"}. What can I cook with them? Prefer recipes from my cookbook, otherwise 1–2 new ideas. Give suggestions JSON.`;
}

/** „Koch aus dem, was ich hab“: nutzt Vorrat + Kühlschrank (stehen schon im
 *  System-Prompt). Frische Sachen werden hier nochmal betont — bevorzugt
 *  verwerten, bevor sie schlecht werden. */
export function fromStockUserPrompt({ fridge = [] } = {}) {
  const fresh = (fridge || []).map((f) => f.name && fridgeLabel(f.name)).filter(Boolean);
  const freshLine = fresh.length
    ? ` Use up the fresh things from the fridge first (${fresh.join(", ")}) before they go bad.`
    : "";
  return `Cook from what I have right now: suggest dishes that need only ingredients from my pantry and fridge if possible — at most 1–2 things I would still have to buy.${freshLine} Prefer recipes from my cookbook, otherwise 1–2 new ideas. Give suggestions JSON.`;
}

export function generateUserPrompt(wish) {
  return `Invent a new recipe for my cookbook: ${textOrEmpty(wish) || "something that fits"}. It must not duplicate an existing recipe. Give recipe JSON (complete, following the schema, toTry=true).`;
}

export function elaborateUserPrompt(name) {
  return `Work out the suggestion${textOrEmpty(name) ? ` "${textOrEmpty(name)}"` : ""} as a complete recipe. Give recipe JSON (following the schema, toTry=true).`;
}

/** Planner-KI-Hook: Wochenplan nach Wunsch anpassen. */
export function planUserPrompt({ wish, plan, lockedDays }) {
  const current = plan.days.map((d) => `${d.day}: ${d.recipeId || "—"}${d.leftoverOf ? " (leftovers from " + d.leftoverOf + ")" : ""}`).join("\n");
  return `Adjust my weekly plan. Wish: ${wish}
Current plan (day codes Mo=Monday, Di=Tuesday, Mi=Wednesday, Do=Thursday, Fr=Friday, Sa=Saturday, So=Sunday):
${current}
Locked (do NOT change): ${lockedDays.length ? lockedDays.join(", ") : "none"}
Rules: Mo–Fr quick and everyday, Sa/So may be more elaborate. Use only recipe ids from my cookbook, no repeats within the week, main dishes only (no cakes, baking or basic recipes).
Answer as JSON: {"type":"plan","days":{"Mo":"r…","Di":"r…","Mi":"r…","Do":"r…","Fr":"r…","Sa":"r…","So":"r…"},"note":"1 sentence"}`;
}

/**
 * G3.2 (#73): Das angehängte Rezept (wie gespeichert, alle Inhaltsfelder, nichts Persönliches)
 * als Block für die Nutzernachricht — die Kochbuch-Liste im System-Prompt hat nur eine Zeile pro Rezept.
 */
export function attachedRecipeBlock(recipeDe) {
  const content = { id: recipeDe.id };
  for (const f of CONTENT_FIELDS) if (recipeDe[f] !== undefined) content[f] = recipeDe[f];
  return `ATTACHED RECIPE (word for word, schema v3):
${JSON.stringify(content, null, 1)}`;
}

/** Änderungswunsch zum angehängten Rezept → update-JSON. */
export function changeUserPrompt(recipeDe, wish) {
  return `${attachedRecipeBlock(recipeDe)}

Change this recipe. Wish: ${wish}
Give update JSON with "id":"${recipeDe.id}" and the complete changed recipe.`;
}
