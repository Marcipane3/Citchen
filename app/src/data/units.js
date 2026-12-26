// units.js — R2.1: die EINE Einheiten-Tabelle (ADR-R1 §4). Neutrale ids, angezeigt wird Englisch; `de` steht für
// alte Zeilen, in denen eine deutsche Einheit stehen bleibt.
// Pur, unit-testbar. `factor` rechnet in `base` (g oder ml) um; Zähl-Einheiten haben keinen festen
// Faktor — ihr Gewicht steht je Zutat in ingredients.json (`units`).

const mass = (factor, name) => ({ kind: "mass", base: "g", factor, names: { de: name, en: name } });
const volume = (factor, de, en) => ({ kind: "volume", base: "ml", factor, names: { de, en } });
const count = (de, en) => ({ kind: "count", base: null, factor: null, names: { de, en } });

export const UNITS = {
  g: mass(1, "g"),
  kg: mass(1000, "kg"),
  oz: mass(28.35, "oz"), // #258: US-Rezepte; angezeigt wie geschrieben, gerechnet in g
  lb: mass(453.6, "lb"),
  ml: volume(1, "ml", "ml"),
  l: volume(1000, "l", "l"),
  tsp: volume(5, "TL", "tsp"),
  tbsp: volume(15, "EL", "tbsp"),
  cup: volume(250, "Tasse", "cup"),
  piece: count("Stück", "piece"),
  clove: count("Zehe", "clove"),
  slice: count("Scheibe", "slice"),
  bunch: count("Bund", "bunch"),
  can: count("Dose", "can"),
  packet: count("Päckchen", "packet"),
  jar: count("Glas", "jar"),
  tub: count("Becher", "tub"),
  cube: count("Würfel", "cube"),
  cm: count("cm", "cm"),
  pinch: { kind: "vague", base: "g", factor: 0.5, names: { de: "Prise", en: "pinch" } },
};

export const UNIT_IDS = Object.keys(UNITS);

// Was heute in den (deutschen) Rezeptzeilen steht → id. Schlüssel klein, ohne Punkt am Ende.
const FROM_TEXT = {
  el: "tbsp", tl: "tsp", liter: "l", "päckchen": "packet", pck: "packet", dose: "can", dosen: "can",
  prise: "pinch", prisen: "pinch", zehe: "clove", zehen: "clove", scheibe: "slice", scheiben: "slice",
  "stück": "piece", bund: "bunch", glas: "jar", becher: "tub", "würfel": "cube", tasse: "cup", tassen: "cup",
  // Englische Plurale (die ids selbst sind schon der Singular)
  cups: "cup", cloves: "clove", cans: "can", pinches: "pinch", slices: "slice", bunches: "bunch",
  packets: "packet", pieces: "piece", jars: "jar", tubs: "tub", cubes: "cube", tsps: "tsp", tbsps: "tbsp",
  teaspoon: "tsp", teaspoons: "tsp", tablespoon: "tbsp", tablespoons: "tbsp",
  ounce: "oz", ounces: "oz", lbs: "lb", pound: "lb", pounds: "lb",
};

/** Einheit aus einer Rezeptzeile ("EL", "Pck.", "Dosen", "g") → Einheiten-id, unbekannt → null. */
export function unitFromText(text) {
  if (typeof text !== "string") return null;
  const key = text.trim().toLowerCase().replace(/\.$/, "");
  if (Object.hasOwn(UNITS, key)) return key;
  return Object.hasOwn(FROM_TEXT, key) ? FROM_TEXT[key] : null;
}

/** Anzeige einer gespeicherten Einheit: „EL“ → "tbsp", „Stück“ → "pieces"; Unbekanntes wie gespeichert. */
export function unitLabel(text, amount = 1) {
  const id = unitFromText(text);
  if (!id) return text;
  const name = UNITS[id].names.en;
  if (amount <= 1 || !(UNITS[id].kind === "count" || id === "cup" || id === "pinch") || id === "cm") return name;
  return name + (/ch$/.test(name) ? "es" : "s");
}
