// cooknow.js — „Was kann ich jetzt kochen?“ (#251). PURE, unit-getestet, kein DOM/DB.
// Zählt nur, was im Lager steht (Vorrat an + Kühlschrank). Anders als die Einkaufsliste nimmt die Karte
// NICHT an, dass Eier, Zwiebeln oder Milch immer da sind: „jetzt kochen“ muss stimmen.

import { isDisliked } from "../../data/taste.js";
import { aggregateIngredients, stripNote } from "../shopping/logic.js";
import { DEFAULT_PANTRY, getInStockNames } from "../lager/logic.js";

export const MAX_ROWS = 3;
export const MAX_MISSING = 2;

/** Teig, Soße, Starter: Bausteine, keine Antwort auf „was koche ich jetzt?“. */
const NOT_A_MEAL = new Set(["Grundrezepte & Basissoßen", "Sourdough & Sauerteig"]);
const OPTIONAL = /\boptional(?:e[rnsm]?)?\b|\bnach Belieben\b/i;

/** Hat hier schon jemand etwas eingetragen? Der Vorrat ist ab Werk komplett „an“, das sagt noch nichts. */
export function isStockUntouched(pantry, fridge) {
  if (fridge?.length) return false;
  const on = (pantry || []).filter((p) => p.on);
  return !on.length || (on.length === pantry.length && pantry.length === DEFAULT_PANTRY.length && !pantry.some((p) => p.custom));
}

/** Namen der Zutaten, die für dieses Rezept fehlen (je Artikel einmal, ohne „optional“). */
export function missingFor(recipe, inStock, index = null) {
  const ingredients = (recipe.ingredients || []).filter((x) => !OPTIONAL.test(x)).map((x) => x.replace(/🛒/gu, "").trim());
  // Ohne 🛒 entscheidet allein das Lager. Wasser hat jeder; mit Öl im Haus scheitert nichts am Olivenöl.
  const staples = inStock.includes("Öl") ? ["Wasser", "Olivenöl"] : ["Wasser"];
  return aggregateIngredients([{ id: recipe.id, ingredients }], { staples, inStock, index }).items.map((i) => stripNote(i.name) || i.name);
}

/* Das Kochbuch zeichnet bei jedem ♥ und jedem Abgleich neu; gerechnet wird nur, was sich geändert hat. */
const caches = [];
function cached(slot, inStock, index) {
  const key = JSON.stringify(inStock);
  if (caches[slot]?.key !== key || caches[slot].index !== index) caches[slot] = { key, index, map: new Map() };
  const { map } = caches[slot];
  return (r) => {
    const k = r.ingredients.join("\n");
    if (!map.has(k)) map.set(k, missingFor(r, inStock, index));
    return map.get(k);
  };
}

/**
 * Blick ins Lager je Rezept: (r) → { missing: [Namen], uses: [Namen aus dem Kühlschrank] }.
 * null, solange niemand das Lager gepflegt hat.
 */
export function stockCheck({ pantry = [], fridge = [], index = null } = {}) {
  if (isStockUntouched(pantry, fridge)) return null;
  const missingNow = cached(0, getInStockNames(pantry, fridge), index);
  const missingDry = cached(1, getInStockNames(pantry, []), index);
  return (r) => {
    const missing = missingNow(r);
    return { missing, uses: fridge.length ? missingDry(r).filter((x) => !missing.includes(x)) : [] };
  };
}

/**
 * Die besten Rezepte für jetzt: höchstens `MAX_MISSING` fehlen, wenigste zuerst; bei Gleichstand gewinnt,
 * was mehr aus dem Kühlschrank verbraucht, dann ♥, dann die Bewertung. Mit 1–2 Sternen (👎) steht es hinter allen anderen.
 * Rückgabe: { untouched, rows: [{ id, name, missing: [Namen] }] }
 */
export function cookNow(recipes, { pantry = [], fridge = [], index = null } = {}) {
  const check = stockCheck({ pantry, fridge, index });
  if (!check) return { untouched: true, rows: [] };
  const hits = [];
  for (const r of recipes) {
    if (!r.ingredients?.length || NOT_A_MEAL.has(r.category)) continue;
    const { missing, uses } = check(r);
    if (missing.length > MAX_MISSING) continue;
    hits.push({ r, missing, fresh: uses.length });
  }
  hits.sort((a, b) => isDisliked(a.r) - isDisliked(b.r) || a.missing.length - b.missing.length || b.fresh - a.fresh
    || !!b.r.favorite - !!a.r.favorite || (b.r.rating || 0) - (a.r.rating || 0));
  return { untouched: false, rows: hits.slice(0, MAX_ROWS).map(({ r, missing }) => ({ id: r.id, name: r.name, missing })) };
}

/** Höhe der Bildschirmtastatur über dem unteren Rand (iOS und Android verkleinern nur den sichtbaren Ausschnitt). */
export function keyboardInset(innerHeight, vv) {
  if (!vv || vv.scale > 1.01) return 0; // hineingezoomt ist keine Tastatur
  return Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
}
