// items.js — R3.2: abgeleitetes `items[]` am Rezept (ADR-R1 §5). Pur, unit-testbar.
// `ingredients` (Freitext) bleibt der Vertrag und wird hier nie verändert; `items` ist optional und
// abgeleitet. Die Zuordnung läuft über den Zeilentext (`item.text`), nie über die Position: ein
// alter Client, der Zeilen entfernt oder umsortiert, kann so keinen Eintrag an die falsche Zeile hängen.
import { matchLine } from "./ingredientMatch.js";
import { parseIngredient } from "./derive.js";

const isItem = (it) => !!it && typeof it === "object" && !Array.isArray(it) && typeof it.text === "string";

/**
 * Neues `items[]` für ein Rezept (das Rezept selbst bleibt unverändert).
 * - Zeile, zu der es schon Items mit gleichem `text` gibt → diese bleiben (manuelle Korrekturen überleben).
 * - sonst läuft die Zeile durch `matchLine`; ohne Treffer entsteht ein freies Item ohne `ing`.
 * - Items, deren `text` in `ingredients` nicht mehr vorkommt, fallen weg.
 * - `picks` (optional, Zeilentext → Stamm-ID, #164): eine im Editor gewählte Zutat schlägt `matchLine` für
 *   denselben Text; ein vorhandenes Item mit derselben ID bleibt (Mengenkorrektur überlebt). Unbekannte IDs zählen nicht.
 * @param index Ergebnis von buildIndex (oder die Stamm-Datei — dann wird der Index hier gebaut)
 * @returns {object[]} Items in Zeilenreihenfolge
 */
export function relinkItems(recipe, index, picks) {
  const lines = Array.isArray(recipe?.ingredients) ? recipe.ingredients.filter((l) => typeof l === "string") : [];
  const known = new Map(); // text → vorhandene Items dieser Zeile
  for (const it of Array.isArray(recipe?.items) ? recipe.items : []) {
    if (isItem(it)) known.set(it.text, [...(known.get(it.text) || []), it]);
  }
  const count = new Map(); // text → wie oft die Zeile vorkommt
  for (const line of lines) count.set(line, (count.get(line) || 0) + 1);
  const seen = new Map();
  const out = [];
  for (const line of lines) {
    const kept = known.get(line);
    const n = count.get(line);
    const k = seen.get(line) || 0;
    seen.set(line, k + 1);
    // Gleiche Zeile n-mal: die vorhandenen Items verteilen sich gleichmäßig auf die Vorkommen (idempotent);
    // passt die Zahl nicht auf, wird die Zeile neu abgeleitet statt Items zu vervielfachen.
    // Mehr gespeicherte Items je Vorkommen, als matchLine liefert (z. B. eine der gleichen Zeilen wurde
    // entfernt) → neu ableiten, sonst verdoppeln sich die Items.
    let derived = matchLine(line, index);
    const pick = picks && Object.prototype.hasOwnProperty.call(picks, line) && index?.byId?.has(picks[line]) ? picks[line] : null;
    if (pick) {
      if (kept && kept.length === n && kept.every((it) => it.ing === pick)) { out.push(kept[k]); continue; }
      let base = derived[0];
      if (!base.ing) { // matchLine kann die Zeile nicht lesen → Menge aus der Zeile selbst, sonst bleibt der Nährwert leer
        const p = parseIngredient(line);
        base = { ...base };
        if (p.amount !== null) base.amount = p.amount;
        if (p.amountHigh !== null) base.amountMax = p.amountHigh;
        if (p.unit) base.unit = p.unit;
      }
      out.push({ ...base, ing: pick }); // die Wahl schlägt ein gespeichertes Item mit gleichem Text
      continue;
    }
    // Ein gespeichertes Item ohne `ing` darf einen frischen Treffer nicht verdecken (Stamm gewachsen).
    if (kept && kept.some((it) => !it.ing) && derived.some((d) => d.ing)) { out.push(...derived); continue; }
    if (kept && kept.length % n === 0 && kept.length / n <= derived.length) {
      const per = kept.length / n;
      out.push(...kept.slice(k * per, (k + 1) * per));
    } else out.push(...derived);
  }
  return out;
}

/**
 * #164: `items` für das Speichern aus dem Formular. Geschrieben wird nur, wenn in diesem Speichern mindestens
 * eine Zeile gewählt wurde (`picks`) oder das Rezept schon gespeicherte `items` hat (die sonst veraltern).
 * Sonst `null` = nichts schreiben; das Rezept bleibt wie heute (Anzeige leitet `items` weiter ab).
 */
export function itemsForSave(recipe, index, picks) {
  const picked = !!picks && Object.keys(picks).length > 0;
  if (!index?.byName?.size || (!picked && !Array.isArray(recipe?.items))) return null;
  return relinkItems(recipe, index, picks);
}

/** Stabile Form für den Vergleich (Schlüsselreihenfolge egal). */
const stable = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

/**
 * Das Rezept mit relinkten Items. Ändert sich nichts, kommt DASSELBE Objekt zurück (kein Churn);
 * ohne Index (Stamm nicht geladen) bleibt das Rezept, wie es ist.
 */
export function withItems(recipe, index) {
  if (!recipe || !index?.byName?.size) return recipe;
  const items = relinkItems(recipe, index);
  if (Array.isArray(recipe.items) && stable(recipe.items) === stable(items)) return recipe;
  return { ...recipe, items };
}

/**
 * R5.1: Zeilen von `ingredients`, die nicht (vollständig) auf den Stamm passen — frei von Zuordnung,
 * in Zeilenreihenfolge, jede Zeile einmal. Ohne Index (Stamm nicht geladen) lässt sich nichts beurteilen → [].
 * Das Rezept bleibt unverändert; es wird nichts nach `items` geschrieben.
 */
export function unmatchedLines(recipe, index) {
  if (!index?.byName?.size || !Array.isArray(recipe?.ingredients)) return [];
  const lines = recipe.ingredients.filter((l) => typeof l === "string");
  const items = relinkItems(recipe, index);
  const free = new Set(items.filter((it) => !it.ing).map((it) => it.text));
  return [...new Set(lines)].filter((l) => free.has(l));
}
