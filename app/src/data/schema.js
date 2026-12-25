// schema.js — Schema-Konstanten, Validierung, ID-Vergabe.
// Vertrag: SCHEMA.md (v3, flach). Auf der Platte/Drive bleibt IMMER das flache
// v3-Format — v1 und der Chat-Claude-Workflow lesen dieselbe Datei.
// Strukturierte Sichten (tags/tipps/Mengen) liefert derive.js NUR im Speicher.

export const SCHEMA_VERSION = 3;

export const CATEGORIES = Object.freeze([
  "Frühstück & Brunch",
  "Schnelle Wochentags-Gerichte",
  "Pasta & Nudeln",
  "Reis & Getreide",
  "Suppen & Eintöpfe",
  "Salate & leichte Gerichte",
  "Wochenend-Gerichte",
  "Vegetarische Hauptgerichte",
  "Deutsche Hausmannskost",
  "Middle Eastern & Mediterran",
  "Asiatisch inspiriert",
  "Backen: Brot & Herzhaftes",
  "Backen: Süßes & Kuchen",
  "Muffins & Kleingebäck",
  "Sourdough & Sauerteig",
  "Grundrezepte & Basissoßen",
]);

export const EFFORT_VALUES = Object.freeze(["", "alltag", "besonders"]);
export const DIFFICULTY_VALUES = Object.freeze(["", "einfach", "mittel", "aufwändig"]);

/** Alle Rezept-Felder des Vertrags (SCHEMA.md). Der Datei-Import übernimmt nur diese (#36). */
export const RECIPE_FIELDS = Object.freeze([
  "id", "name", "category", "time", "servings", "lastCooked", "rating", "favorite", "cookedCount",
  "image", "photos", "feedback", "ingredients", "steps", "tips", "effort", "difficulty", "cuisine",
  "prepTime", "cookTime", "totalTime", "mealPrep", "toTry", "season", "tags", "origin", "forkedFrom", "items",
]);

/**
 * Persönliche Felder: gehören dem Nutzer, nicht dem Rezeptinhalt (G2-Q1). Sie verlassen das Gerät
 * nicht per Export, kommen per Import nicht herein und zählen beim Inhaltsvergleich nicht mit.
 * EINZIGE Definition — Export und Import lesen sie von hier (#36).
 */
export const PERSONAL_FIELDS = Object.freeze(["photos", "feedback", "favorite", "rating", "cookedCount", "lastCooked"]);

/**
 * Hülle einer Rezept-Datei prüfen — gemeinsam für Drive-Sync (inspectRemote) und Datei-Import:
 * "notObject" (null, Zahl, Array …) · "noRecipes" (kein `recipes`-Array) ·
 * "newerFormat" (version > SCHEMA_VERSION: diese App versteht das Format nicht) · null = in Ordnung.
 */
export function envelopeProblem(json) {
  if (!json || typeof json !== "object" || Array.isArray(json)) return "notObject";
  if (!Array.isArray(json.recipes)) return "noRecipes";
  if (typeof json.version === "number" && json.version > SCHEMA_VERSION) return "newerFormat";
  return null;
}

/**
 * Herkunft (#72, G3-Q1): `origin: "user"` = vom Nutzer in der App angelegt; fehlt das Feld, ist es ein
 * Grundrezept. EINZIGE Definition. Jeder andere Wert (später z. B. "shared") zählt nicht als eigenes Rezept.
 */
export const ORIGIN_USER = "user";
export function isUserRecipe(recipe) { return !!recipe && recipe.origin === ORIGIN_USER; }

/**
 * Eigene Version (R6.1, #142): wird der INHALT eines Grundrezepts (kein String-`origin`) bearbeitet, wird es
 * an Ort und Stelle zur eigenen Version: `origin: "user"` + `forkedFrom: <seine id>`. ♥, Bewertung, Notiz,
 * Fotos, Koch-Daten und die abgeleiteten `items` sind kein Inhalt. `origin` und `forkedFrom` gehören dieser
 * Regel, nie der Bearbeitung: danach gilt wieder der Wert von vorher (nur Strings), dann die Regel.
 */
const NOT_EDITED_CONTENT = new Set(["id", "origin", "forkedFrom", "items", ...PERSONAL_FIELDS]);
/** Leer und fehlend sind gleich ("" · false · [] · null), Leerraum zählt nicht: das Formular schreibt
 *  `season: ""` oder `mealPrep: false` auch in Rezepte ohne das Feld — Speichern ohne Änderung ist keine Bearbeitung. */
function editValue(v) {
  if (typeof v === "string") return v.trim() || undefined;
  if (Array.isArray(v)) {
    const a = v.map((x) => (typeof x === "string" ? x.trim() : x)).filter((x) => x !== "" && x !== undefined && x !== null);
    return a.length ? JSON.stringify(a) : undefined;
  }
  if (v === false || v === null || v === undefined) return undefined;
  return JSON.stringify(v);
}
export function contentEdited(before, after) {
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!NOT_EDITED_CONTENT.has(k) && editValue(before[k]) !== editValue(after[k])) return true;
  }
  return false;
}
/** #209: nur die Felder, die sich zwischen `before` und `after` unterscheiden (Werte aus `after`). */
export function changedFields(before, after) {
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));
}
/** Felder aus `fields`, deren gespeicherter Wert im Rezept ungültig ist (z. B. `time: 30` aus einer Fremd-Datei). */
export function repairedFields(recipe, fields) {
  const ok = { id: "x", name: "x", category: CATEGORIES[0] };
  return Object.fromEntries(Object.entries(fields).filter(([k]) => !validateRecipe({ ...ok, [k]: recipe[k] }).valid));
}
export function withOwnership(before, after) {
  const out = { ...after };
  for (const k of ["origin", "forkedFrom"]) {
    if (typeof before[k] === "string") out[k] = before[k]; else delete out[k];
  }
  if (out.origin === undefined && contentEdited(before, after)) {
    out.origin = ORIGIN_USER;
    out.forkedFrom = before.id;
  }
  return out;
}

const isStr = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isBool = (v) => typeof v === "boolean";
const isStrArr = (v) => Array.isArray(v) && v.every(isStr);

/** Validiert ein einzelnes Rezept gegen Schema v3. Gibt {valid, errors[]} zurück. */
export function validateRecipe(r) {
  const errors = [];
  if (!r || typeof r !== "object" || Array.isArray(r)) {
    return { valid: false, errors: ["not a recipe object"] };
  }
  if (!isStr(r.id) || !r.id.trim()) errors.push("id is missing or empty");
  if (!isStr(r.name) || !r.name.trim()) errors.push("name is missing or empty");
  if (!CATEGORIES.includes(r.category)) errors.push(`category is not valid: ${JSON.stringify(r.category)}`);

  // Optionale Felder: nur Typen prüfen, wenn vorhanden
  // origin: nur der Typ zählt — ein späterer Wert macht eine Datei in dieser App nie ungültig (#72).
  const optStr = ["time", "servings", "lastCooked", "image", "feedback", "tips", "cuisine", "season", "origin", "forkedFrom"];
  for (const f of optStr) {
    if (r[f] !== undefined && !isStr(r[f])) errors.push(`${f} must be text`);
  }
  if (r.rating !== undefined && (!isNum(r.rating) || r.rating < 0 || r.rating > 5)) {
    errors.push("rating must be a number from 0 to 5");
  }
  if (r.favorite !== undefined && !isBool(r.favorite)) errors.push("favorite must be true or false");
  if (r.cookedCount !== undefined && (!isNum(r.cookedCount) || r.cookedCount < 0)) {
    errors.push("cookedCount must be a number ≥ 0");
  }
  if (r.ingredients !== undefined && !isStrArr(r.ingredients)) errors.push("ingredients must be a list of texts");
  if (r.steps !== undefined && !isStrArr(r.steps)) errors.push("steps must be a list of texts");
  if (r.tags !== undefined && !isStrArr(r.tags)) errors.push("tags must be a list of texts");
  if (r.effort !== undefined && !EFFORT_VALUES.includes(r.effort)) errors.push(`effort is not valid: ${JSON.stringify(r.effort)}`);
  if (r.difficulty !== undefined && !DIFFICULTY_VALUES.includes(r.difficulty)) errors.push(`difficulty is not valid: ${JSON.stringify(r.difficulty)}`);
  for (const f of ["prepTime", "cookTime", "totalTime"]) {
    if (r[f] !== undefined && (!isNum(r[f]) || r[f] < 0)) errors.push(`${f} must be a number ≥ 0`);
  }
  for (const f of ["mealPrep", "toTry"]) {
    if (r[f] !== undefined && !isBool(r[f])) errors.push(`${f} must be true or false`);
  }
  // items (R3.2): optional, abgeleitet — nur die Form prüfen: Array von Objekten mit String-`text`.
  if (r.items !== undefined) {
    if (!itemsShapeOk(r.items)) errors.push("items must be a list of {text, …}");
  }
  if (r.photos !== undefined) {
    const ok = Array.isArray(r.photos) &&
      r.photos.every((p) => p && typeof p === "object" && isStr(p.id));
    if (!ok) errors.push("photos must be a list of {id, added}");
  }
  return { valid: errors.length === 0, errors };
}

function itemsShapeOk(items) {
  return Array.isArray(items) && items.every((it) => it && typeof it === "object" && !Array.isArray(it) && isStr(it.text));
}

/**
 * `items` ist abgeleitet und wird neu aufgebaut: ein kaputter Wert darf nie ein Rezept blockieren.
 * Gibt das Rezept ohne ungültiges `items` zurück (dasselbe Objekt, wenn nichts zu tun ist).
 */
export function withoutBadItems(r) {
  if (!r || typeof r !== "object" || r.items === undefined || itemsShapeOk(r.items)) return r;
  const { items: _drop, ...rest } = r;
  return rest;
}

/** Validiert die ganze Sammlung {version, updated, recipes}. */
export function validateCollection(data) {
  const errors = [];
  if (!data || typeof data !== "object") return { valid: false, errors: ["no data"] };
  if (!isNum(data.version)) errors.push("version is missing");
  if (!Array.isArray(data.recipes)) {
    errors.push("recipes is missing");
    return { valid: false, errors };
  }
  const ids = new Set();
  data.recipes.forEach((r, i) => {
    const res = validateRecipe(r);
    if (!res.valid) errors.push(`recipe[${i}] (${r && r.id}): ${res.errors.join("; ")}`);
    if (r && r.id) {
      if (ids.has(r.id)) errors.push(`Doppelte ID: ${r.id}`);
      ids.add(r.id);
    }
  });
  return { valid: errors.length === 0, errors };
}

/**
 * ID-Fabrik: "r" + Timestamp; bei Kollision (Batch / gleiche Millisekunde)
 * wird der Timestamp inkrementiert, bis die ID frei ist.
 */
export function makeIdFactory(existingIds = [], now = Date.now) {
  const used = new Set(existingIds);
  let last = 0;
  return function nextId() {
    let ts = Math.max(now(), last + 1);
    while (used.has("r" + ts)) ts++;
    last = ts;
    const id = "r" + ts;
    used.add(id);
    return id;
  };
}

/**
 * v1-Parität (normalize): fehlende optionale Felder mit Defaults füllen.
 * Verändert das Original nicht; gibt ein neues Objekt zurück.
 */
export function withDefaults(r) {
  const out = { ...r };
  if (typeof out.rating !== "number") out.rating = 0;
  if (!Array.isArray(out.photos)) out.photos = [];
  if (typeof out.favorite !== "boolean") out.favorite = false;
  if (typeof out.cookedCount !== "number") out.cookedCount = 0;
  if (typeof out.image !== "string") out.image = out.image || "";
  if (typeof out.feedback !== "string") out.feedback = "";
  return out;
}
