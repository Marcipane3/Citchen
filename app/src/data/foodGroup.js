// foodGroup.js — wofür steht ein Gericht vor allem: Hülsenfrüchte, Fisch, Eier, Käse, Fleisch oder Gemüse?
// Pur, ohne DOM. Abgeleitet aus items[] und Zutaten-Stamm, nie gespeichert. Es zählt, was das meiste Eiweiß bringt.
// KEINE Aussage „vegetarisch“: In einem Gemüsegericht kann etwas Speck stecken.
import { gramsOf } from "./ingredientMatch.js";

export const FOOD_GROUPS = ["legumes", "fish", "eggs", "cheese", "meat", "vegetables"];

const LEGUMES = new Set([
  "chickpeas-canned", "chickpeas-dried", "kidney-beans-canned", "white-beans-canned", "white-beans-dried", "black-beans-canned",
  "butter-beans-canned", "lentils-brown", "lentils-red", "lentils-puy", "lentils-beluga", "split-peas", "mung-beans", "chana-dal",
  "chickpea-flour", "broad-beans", "edamame", "tofu", "tempeh", "hummus",
]);
const FISH = new Set([
  "tuna-canned", "tuna-fresh", "salmon", "smoked-salmon", "cod", "white-fish", "sea-bass", "trout", "mackerel", "halibut",
  "anchovies", "sardines", "shrimp", "squid", "octopus", "mussels", "scallops", "crab",
]);
const FRESH_CHEESE = new Set(["quark", "cottage-cheese", "labneh"]);
/** Darunter ist es Beiwerk (Ei im Teig, Parmesan obendrauf) und das Gericht zählt als Gemüse. */
export const MIN_SHARE = 0.2;

/** Gruppe einer Zutat aus dem Stamm, null für alles, was keine Hauptrolle spielt (Reis, Gewürze, Obst …). */
export function ingredientGroup(rec) {
  if (!rec) return null;
  if (LEGUMES.has(rec.id)) return "legumes";
  if (FISH.has(rec.id)) return "fish";
  if (rec.id === "egg") return "eggs";
  if (rec.aisle === "cheese" || FRESH_CHEESE.has(rec.id)) return "cheese";
  return rec.aisle === "meat-fish" ? "meat" : null;
}

/** Hauptgruppe eines Rezepts, null wenn sich nichts sagen lässt (Stamm nicht geladen, keine Zutat erkannt). */
export function foodGroup(recipe, index) {
  const items = (recipe?.items || []).filter((x) => x.ing && x.optional !== true);
  if (!index?.byId || !items.length) return null;
  const sum = {};
  let all = 0, unweighed = null;
  for (const item of items) {
    const rec = index.byId.get(item.ing);
    const group = ingredientGroup(rec);
    const g = gramsOf(item, index);
    if (!(g > 0)) { unweighed ||= group; continue; } // „Feta nach Geschmack“: nur, wenn sonst nichts in Frage kommt
    const protein = (g * (rec?.per100?.protein || 0)) / 100;
    all += protein;
    if (group) sum[group] = (sum[group] || 0) + protein;
  }
  const best = Object.keys(sum).sort((a, b) => sum[b] - sum[a])[0];
  if (best && sum[best] >= MIN_SHARE * all) return best;
  return unweighed || "vegetables";
}
