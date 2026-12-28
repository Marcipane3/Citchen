// cooknow.js — „Was kann ich jetzt kochen?“ (#251). PURE, unit-getestet, kein DOM/DB.
// Zählt nur, was im Lager steht (Vorrat an + Kühlschrank). Anders als die Einkaufsliste nimmt die Karte
// NICHT an, dass Eier, Zwiebeln oder Milch immer da sind: „jetzt kochen“ muss stimmen.

import { isDisliked } from "../../data/taste.js";
import { aggregateIngredients, isPreserved, stripNote } from "../shopping/logic.js";
import { clearPaprika } from "../../data/catalog.js";
import { DEFAULT_PANTRY, getInStockNames, germanFridgeName, sameFridgeName } from "../lager/logic.js";
import { isDue } from "../lager/fresh.js";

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
  const ingredients = (recipe.ingredients || []).filter((x) => !OPTIONAL.test(x)).map((x) => clearPaprika(x.replace(/🛒/gu, "").trim())); // vor dem Zerlegen: "salt, pepper, paprika" ist das Pulver
  // Ohne 🛒 entscheidet allein das Lager. Wasser hat jeder; mit Öl im Haus scheitert nichts am Olivenöl.
  const staples = inStock.includes("Öl") ? ["Wasser", "Olivenöl"] : ["Wasser"];
  return aggregateIngredients([{ id: recipe.id, ingredients }], { staples, inStock, index }).items.map((i) => stripNote(i.name) || i.name);
}

const OPTIONAL_ALL = new RegExp(OPTIONAL.source, "gi");
/** „honey or banana for serving“, „chives/parsley“, „Feta (optional)“: vielleicht drin, vielleicht nicht („1/2 onion“ schon). */
const MAYBE = new RegExp(`${OPTIONAL.source}|(?<!\\p{L})(?:or|oder)(?!\\p{L})|\\p{L}\\s*/\\s*\\p{L}|\\b(?:for|to) serv(?:e|ing)\\b|zum Servieren`, "iu");
/** „1 Dose Tomaten“, „spinach (frozen)“: gekocht wurde wohl nicht die frische Ware. */
const TINNED = /(?<!\p{L})(?:cans?|tins?|jars?|dosen?|glas|gläser)(?!\p{L})/iu;
/** „1 TL Paprika“, „Salz, Pfeffer, Paprika“: das Gewürz. Die Schote steht mit Anzahl oder Gewicht da. */
const PAPRIKA = /(?<!\p{L})paprika(?!\p{L})/iu;
const PAPRIKA_FRESH = /[\d½¼¾]\s*(?:k?g\s+)?(?:(?!(?:tl|el|tsps?|tbsps?|teaspoons?|tablespoons?|prisen?|pinch(?:es)?)(?!\p{L}))\p{L}+\s+)?paprika(?!\p{L})/iu;
const isSure = (x) => !MAYBE.test(x) && !TINNED.test(x) && !isPreserved(x) && (!PAPRIKA.test(x) || PAPRIKA_FRESH.test(x));

/** Im Kühlschrank steht oft nur der Oberbegriff (die Kachel „Hähnchen“), im Rezept das genaue Stück. */
const COVERS = {
  "Hähnchen": ["Hähnchenbrust", "Hähnchenschenkel", "Hähnchenflügel"],
  "Hackfleisch": ["Rinderhackfleisch", "Schweinehackfleisch", "Lammhackfleisch", "Putenhackfleisch"],
  "Tomaten": ["Kirschtomaten"],
};

/**
 * Was vom Kühlschrank in diesem Gericht steckt (#323) → [{ item, sure }], jeder Artikel einmal.
 * sure: false, wenn ihn nur eine Zeile nennt, die auch ohne ihn auskommt (MAYBE).
 */
export function fridgeUsedBy(recipe, fridge, index = null) {
  const lines = (recipe.ingredients || []).map((x) => {
    const line = { id: recipe.id, ingredients: [x.replace(OPTIONAL_ALL, "").replace(/\(\s*\)/g, "")] };
    return { line, sure: isSure(x), all: missingFor(line, [], index).length };
  });
  const items = fridge.filter((f, i) => fridge.findIndex((x) => sameFridgeName(x.name, f.name)) === i);
  const hitBy = (names) => lines.filter(({ line, all }) => all && missingFor(line, names, index).length < all);
  const direct = items.map((f) => hitBy([germanFridgeName(f.name)]));
  const named = new Set(direct.flat());
  return items.flatMap((item, i) => {
    // Der Oberbegriff zählt nur, wo das genaue Stück nicht selbst im Kühlschrank steht.
    const hits = [...direct[i], ...hitBy(COVERS[germanFridgeName(item.name)] || []).filter((x) => !named.has(x))];
    return hits.length ? [{ item, sure: hits.some((x) => x.sure) }] : [];
  });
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
 * Blick ins Lager je Rezept: (r) → { missing: [Namen], uses: [Namen aus dem Kühlschrank], soon: [davon bald zu verbrauchen] }.
 * null, solange niemand das Lager gepflegt hat.
 */
export function stockCheck({ pantry = [], fridge = [], index = null, today = new Date() } = {}) {
  if (isStockUntouched(pantry, fridge)) return null;
  const missingNow = cached(0, getInStockNames(pantry, fridge), index);
  const missingDry = cached(1, getInStockNames(pantry, []), index);
  const rest = fridge.filter((f) => !isDue(f, today, index));
  const missingRest = cached(2, getInStockNames(pantry, rest), index);
  return (r) => {
    const missing = missingNow(r), without = (check) => check(r).filter((x) => !missing.includes(x));
    return { missing, uses: fridge.length ? without(missingDry) : [], soon: rest.length < fridge.length && missingDry(r).length > missing.length ? without(missingRest) : [] };
  };
}

/**
 * Die besten Rezepte für jetzt: höchstens `MAX_MISSING` fehlen, wenigste zuerst; bei Gleichstand gewinnt,
 * was mehr Baldfälliges, dann was mehr aus dem Kühlschrank verbraucht, dann ♥, dann die Bewertung.
 * Mit 1–2 Sternen (👎) steht es hinter allen anderen.
 * Rückgabe: { untouched, rows: [{ id, name, missing: [Namen], soon: [Namen] }] }
 */
export function cookNow(recipes, { pantry = [], fridge = [], index = null, today = new Date() } = {}) {
  const check = stockCheck({ pantry, fridge, index, today });
  if (!check) return { untouched: true, rows: [] };
  const hits = [];
  for (const r of recipes) {
    if (!r.ingredients?.length || NOT_A_MEAL.has(r.category)) continue;
    const { missing, uses, soon } = check(r);
    if (missing.length > MAX_MISSING) continue;
    hits.push({ r, missing, soon, fresh: uses.length });
  }
  hits.sort((a, b) => isDisliked(a.r) - isDisliked(b.r) || a.missing.length - b.missing.length
    || b.soon.length - a.soon.length || b.fresh - a.fresh
    || !!b.r.favorite - !!a.r.favorite || (b.r.rating || 0) - (a.r.rating || 0));
  return { untouched: false, rows: hits.slice(0, MAX_ROWS).map(({ r, missing, soon }) => ({ id: r.id, name: r.name, missing, soon })) };
}

/** Höhe der Bildschirmtastatur über dem unteren Rand (iOS und Android verkleinern nur den sichtbaren Ausschnitt). */
export function keyboardInset(innerHeight, vv) {
  if (!vv || vv.scale > 1.01) return 0; // hineingezoomt ist keine Tastatur
  return Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
}
