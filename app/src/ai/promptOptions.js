// promptOptions.js — Vorgaben für eine Anfrage an den Assistenten (Schwierigkeit, Zeit, Portionen …).
// Pur und Node-testbar: Auswahl → Prompt-Block, und der Abgleich, ob ein Vorschlag die Vorgaben einhält.
// Beschriftungen stehen in i18n (assistant.opt.<Gruppe>.<Wert>).

import { getTotalMinutes } from "../data/derive.js";

/** Reihenfolge = Reihenfolge auf dem Bildschirm. Je Gruppe höchstens ein Wert, außer `multi`. */
export const OPTION_GROUPS = Object.freeze([
  { id: "difficulty", values: ["easy", "medium", "challenging"] },
  { id: "time", values: ["20", "40", "60", "any"] },
  { id: "servings", values: ["1", "2", "4", "6"] },
  { id: "meal", values: ["breakfast", "main", "side", "sweet"] },
  { id: "diet", values: ["vegetarian", "vegan", "fish", "meat"] },
  { id: "extras", values: ["onePot", "fewIngredients", "mealPrep", "kids"], multi: true },
].map(Object.freeze));

const DIFFICULTY_CODE = { easy: "einfach", medium: "mittel", challenging: "aufwändig" };

const LINES = {
  difficulty: {
    easy: `Difficulty: easy. Few, simple steps and no special technique ("difficulty":"einfach").`,
    medium: `Difficulty: medium. Some cooking experience is fine ("difficulty":"mittel").`,
    challenging: `Difficulty: challenging. A real project with technique or several components ("difficulty":"aufwändig").`,
  },
  time: { any: "Time: does not matter, long dishes are welcome." },
  meal: {
    breakfast: "Kind of dish: breakfast or brunch.",
    main: "Kind of dish: a main dish.",
    side: "Kind of dish: a side dish, starter or small salad.",
    sweet: "Kind of dish: a dessert or something sweet to bake.",
  },
  diet: {
    vegetarian: "Diet: vegetarian. No meat, no fish, no gelatine.",
    vegan: "Diet: vegan. No animal products at all (no meat, fish, eggs, dairy or honey).",
    fish: "Diet: with fish or seafood.",
    meat: "Diet: with meat.",
  },
  extras: {
    onePot: "One pot: everything is cooked in a single pot, pan or tray.",
    fewIngredients: "Few ingredients: at most 6, not counting salt, pepper, oil and water.",
    mealPrep: `Meal prep: keeps for several days and reheats well ("mealPrep":true).`,
    kids: "Good for children: mild, no alcohol, nothing very spicy.",
  },
};

const timeLine = (min) => `Total time: at most ${min} min, preparation and waiting included ("totalTime" is ${min} or less).`;
const servingsLine = (n) => `Servings: exactly ${n} ("servings":"${n}", all amounts for ${n}).`;

/** Nur bekannte Gruppen und Werte; leere Gruppen fallen weg. Ein Wert je Gruppe, bei `multi` eine Liste. */
export function cleanOptions(options) {
  const out = {};
  for (const g of OPTION_GROUPS) {
    const v = options?.[g.id];
    if (g.multi) {
      const list = Array.isArray(v) ? g.values.filter((x) => v.includes(x)) : [];
      if (list.length) out[g.id] = list;
    } else if (g.values.includes(v)) out[g.id] = v;
  }
  return out;
}

/** Tippen auf einen Wert: an, oder wieder aus. */
export function toggleOption(options, group, value) {
  const next = cleanOptions(options);
  if (OPTION_GROUPS.find((g) => g.id === group)?.multi) {
    const list = next[group] || [];
    next[group] = list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  } else next[group] = next[group] === value ? undefined : value;
  return cleanOptions(next);
}

/** Gewählte Werte als [Gruppe, Wert] in fester Reihenfolge. */
export const optionList = (options) => Object.entries(cleanOptions(options)).flatMap(([g, v]) => [v].flat().map((x) => [g, x]));

/** Block für die Nutzernachricht; ohne Auswahl "". Steht bei der Nachricht, nicht im System-Prompt: der bleibt so im Cache. */
export function optionsBlock(options) {
  const list = optionList(options);
  if (!list.length) return "";
  const lines = list.map(([g, v]) => {
    if (g === "servings") return servingsLine(v);
    return LINES[g][v] || timeLine(v);
  });
  return `OPTIONS FOR THIS MESSAGE (picked by the user in the app):
${lines.map((l) => "- " + l).join("\n")}
How to use the options:
- Every dish you suggest or invent must meet ALL of them. They win over the cooking profile (level, diet, servings, weekday and weekend). They never win over an allergy, an intolerance or a food the profile rules out for health or religious reasons.
- Suggest a cookbook recipe only if its line in the cookbook list shows no conflict with them. The number of servings is never a conflict there, because the app scales recipes. If fewer than 3 cookbook recipes fit, fill up with new ideas (id=null); more than 2 new ideas are fine then.
- If they cannot all be met, say in "intro" which one is not met.
- If the message is not about finding or inventing a dish, ignore them. They do not apply to later messages.`;
}

/**
 * Hält ein Rezept die Vorgaben ein, die sich nachrechnen lassen? → [{ option, value }] mit dem, was nicht passt.
 * Fehlende Angaben zählen nicht als Verstoß. `servings` nur bei neuen Rezepten: gespeicherte rechnet die App um.
 */
export function optionMisses(options, recipe, { isNew = false } = {}) {
  const o = cleanOptions(options), out = [];
  if (!recipe) return out;
  const min = getTotalMinutes(recipe);
  if (o.time && o.time !== "any" && min > Number(o.time)) out.push({ option: "time", value: min });
  if (o.difficulty && recipe.difficulty && recipe.difficulty !== DIFFICULTY_CODE[o.difficulty]) out.push({ option: "difficulty", value: recipe.difficulty });
  if (isNew && o.servings) {
    // Nur „4“, „~4“ oder „3–4“ lassen sich vergleichen, „1 cake (8 slices)“ nicht.
    const m = String(recipe.servings || "").match(/^~?\s*(\d+)(?:\s*[-–]\s*(\d+))?$/);
    const n = Number(o.servings);
    if (m && (n < Number(m[1]) || n > Number(m[2] || m[1]))) out.push({ option: "servings", value: recipe.servings });
  }
  return out;
}
