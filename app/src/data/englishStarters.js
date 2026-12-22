// englishStarters.js — E2.3 (#197): die mitgelieferten Starter-Rezepte von Deutsch auf Englisch umstellen.
// Pur, ohne I/O. Nur Text, den die App geliefert hat, wird ersetzt; was jemand geschrieben hat, bleibt:
//  - name, ingredients, steps und tips müssen ALLE noch dem deutschen Starter derselben id entsprechen.
//    Ist eins davon bearbeitet, bleibt das ganze Rezept deutsch (nie halb übersetzt).
//  - `time` und `servings` folgen nur, wenn auch sie noch wie geliefert sind („12 Stücke“ → "12 pieces").
//  - Notizen, Bewertung, ♥, Koch-Daten, Fotos, Bild, category, origin/forkedFrom bleiben unberührt.
// Es gibt kein Marker-Feld: ein umgestelltes Rezept passt nicht mehr auf den deutschen Starter, ein zweiter Lauf
// ändert also nichts, und zwei Geräte kommen auf dasselbe Ergebnis.
import { parseIngredient } from "./derive.js";

const TEXT_FIELDS = ["name", "ingredients", "steps", "tips"];
const EXTRA_FIELDS = ["time", "servings"];

/** Leerraum und leere Zeilen zählen nicht: das Formular schneidet sie beim Speichern ab. */
const norm = (v) => (Array.isArray(v)
  ? JSON.stringify(v.map((x) => (typeof x === "string" ? x.trim() : x)).filter((x) => x !== ""))
  : typeof v === "string" ? v.trim() : v ?? "");
const same = (a, b) => norm(a) === norm(b);
const allSame = (r, starter) => TEXT_FIELDS.every((f) => same(r[f], starter[f]));

/** id → { de, en }. Nur Starter, die es in beiden Sprachen mit gleich vielen Zutatenzeilen gibt. */
export function buildStarterMap(deRecipes, enRecipes) {
  const en = new Map((enRecipes || []).map((r) => [r.id, r]));
  const map = new Map();
  for (const de of deRecipes || []) {
    const e = en.get(de.id);
    if (e && e.ingredients?.length === de.ingredients?.length) map.set(de.id, { de, en: e });
  }
  return map;
}

/**
 * Gespeicherte `items` hängen am Zeilentext: jedes bekommt die englische Zeile, `ing` und Mengen bleiben.
 * Steht dieselbe deutsche Zeile zweimal da und sind die englischen verschieden, verteilen sich die Items
 * gleichmäßig; geht das nicht auf, fallen sie weg (die Anzeige leitet sie neu ab).
 */
function englishItems(items, deLines, enLines) {
  const texts = new Map(); // deutsche Zeile → englische Zeilen ihrer Vorkommen
  deLines.forEach((l, i) => texts.set(l.trim(), [...(texts.get(l.trim()) || []), enLines[i]]));
  const keyOf = (it) => (it && typeof it.text === "string" ? it.text.trim() : null);
  const total = new Map();
  for (const it of items) total.set(keyOf(it), (total.get(keyOf(it)) || 0) + 1);
  const seen = new Map();
  const out = [];
  for (const it of items) {
    const key = keyOf(it), lines = texts.get(key);
    if (!lines) continue;
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    const per = total.get(key) / lines.length;
    if (!Number.isInteger(per) && new Set(lines).size > 1) continue;
    const text = Number.isInteger(per) ? lines[Math.floor(n / per)] : lines[0];
    const { prep, group, ...rest } = it; // beides ist aus dem deutschen Text abgeleitet
    const g = group ? parseIngredient(text).group : null;
    out.push({ ...rest, text, ...(g ? { group: g } : {}) });
  }
  return out;
}

/** Unberührter deutscher Starter → dasselbe Rezept mit englischem Text; alles andere → dasselbe Objekt. */
export function toEnglish(recipe, map) {
  const s = recipe && map ? map.get(recipe.id) : null;
  if (!s || !allSame(recipe, s.de) || allSame(recipe, s.en)) return recipe;
  const out = { ...recipe };
  for (const f of TEXT_FIELDS) out[f] = Array.isArray(s.en[f]) ? s.en[f].slice() : s.en[f];
  for (const f of EXTRA_FIELDS) if (typeof recipe[f] === "string" && same(recipe[f], s.de[f]) && typeof s.en[f] === "string") out[f] = s.en[f];
  if (Array.isArray(recipe.items)) out.items = englishItems(recipe.items, s.de.ingredients, s.en.ingredients);
  return out;
}

/** Ganze Sammlung; ändert sich nichts, kommt DIESELBE Liste zurück. */
export function toEnglishAll(recipes, map) {
  if (!Array.isArray(recipes) || !map?.size) return recipes;
  const out = recipes.map((r) => toEnglish(r, map));
  return out.some((r, i) => r !== recipes[i]) ? out : recipes;
}

/** Steht in mindestens einem Textfeld der englische Starter-Text (und lautet der deutsche anders)? */
const speaksEnglish = (r, s) => !!r && TEXT_FIELDS.some((f) => same(r[f], s.en[f]) && !same(s.de[f], s.en[f]));

/**
 * Basis für den Drei-Wege-Merge (recipeMerge.js), wenn `local` und `remote` schon durch toEnglish gelaufen sind.
 * Eine deutsche Basis wird englisch, sobald eine der beiden Seiten vom englischen Text ausgeht; sonst sähe jedes
 * unberührte Rezept wie „bearbeitet“ aus (und ein gelöschtes käme zurück). Haben BEIDE Seiten den deutschen
 * Starter bearbeitet, bleibt die Basis deutsch: dann wird wie immer Feld für Feld zusammengeführt.
 * Zeit und Portionen folgen dem Text nicht immer: hat eine Seite noch den alten Wert und die andere einen eigenen,
 * bleibt er in der Basis, damit nur der eigene als Änderung zählt.
 */
export function alignBase(base, local, remote, map) {
  if (!Array.isArray(base) || !map?.size) return base;
  const L = new Map(local.map((r) => [r.id, r])), R = new Map(remote.map((r) => [r.id, r]));
  const out = base.map((b) => {
    const s = b ? map.get(b.id) : null;
    if (!s) return b;
    const l = L.get(b.id), r = R.get(b.id);
    if (!(r && allSame(r, s.en)) && !speaksEnglish(l, s)) return b;
    const e = toEnglish(b, map);
    if (e === b || !l || !r) return e;
    const own = (x, f) => !same(x[f], b[f]) && !same(x[f], e[f]);
    const keep = EXTRA_FIELDS.filter((f) => (same(l[f], b[f]) && own(r, f)) || (same(r[f], b[f]) && own(l, f)));
    return keep.length ? { ...e, ...Object.fromEntries(keep.map((f) => [f, b[f]])) } : e;
  });
  return out.some((b, i) => b !== base[i]) ? out : base;
}
