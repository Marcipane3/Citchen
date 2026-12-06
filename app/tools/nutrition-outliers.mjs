// nutrition-outliers.mjs — L3: listet Rezepte, deren Kalorienschätzung unplausibel wirkt (zum Nachprüfen von Hand).
// Aufruf: node app/tools/nutrition-outliers.mjs. Nur Lesen, kein Netz, Exit-Code immer 0 (Bericht, kein Gate).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { estimateNutrition } from "../src/data/nutrition.js";
import { buildIndex } from "../src/data/ingredientMatch.js";
import { withItems } from "../src/data/items.js";

export const KCAL_LOW = 100;
export const KCAL_HIGH = 1200;
const WEIGHT = { "no number": 3, "servings unparseable": 2, "kcal/serving < 100": 1, "kcal/serving > 1200": 1 };

/**
 * Pur: verändert weder Rezepte noch Stamm.
 * @returns {{ rows: Array<{id,name,kcal,matched,reasons:string[],reason:string}>, summary: string, counts: object }}
 *  `rows` enthält nur Ausreißer, schlechteste zuerst.
 */
export function findOutliers(recipes, master) {
  const index = buildIndex(master);
  const list = Array.isArray(recipes) ? recipes : [];
  let none = 0, approx = 0;
  const rows = [];
  for (const r of list) {
    const est = estimateNutrition(r, index);
    const reasons = [];
    let kcal = null;
    if (!est || est.none) {
      none++;
      reasons.push("no number");
    } else {
      if (est.approx) approx++;
      if (!est.perServing) reasons.push("servings unparseable");
      else {
        kcal = est.perServing.kcal;
        if (kcal < KCAL_LOW) reasons.push("kcal/serving < 100");
        if (kcal > KCAL_HIGH) reasons.push("kcal/serving > 1200");
      }
    }
    if (!reasons.length) continue;
    rows.push({ id: r?.id ?? "", name: r?.name ?? "", kcal, matched: est ? est.matched : 0, reasons, reason: reasons.join(", ") });
  }
  const score = (row) => Math.max(...row.reasons.map((x) => WEIGHT[x]));
  rows.sort((a, b) => score(b) - score(a) || b.reasons.length - a.reasons.length || String(a.id).localeCompare(String(b.id)));
  const counts = { recipes: list.length, none, approx, outliers: rows.length };
  return { rows, counts, summary: `${list.length} recipes · ${none} none · ${approx} approx · ${rows.length} outliers` };
}

/** Der Snapshot hat kein items[] — wie die App (store.js) vorher mit dem Stamm verknüpfen. Pur. */
export function linkRecipes(recipes, master) {
  const index = buildIndex(master);
  return (Array.isArray(recipes) ? recipes : []).map((r) => withItems(r, index));
}

function main() {
  const data = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
  const read = (f) => JSON.parse(readFileSync(join(data, f), "utf8"));
  const { rows, summary } = (() => {
    const master = read("ingredients.json");
    return findOutliers(linkRecipes(read("rezepte.snapshot.json").recipes, master), master);
  })();
  console.log(["id", "name", "kcal/serving", "matched %", "reason"].join("\t"));
  for (const r of rows) {
    console.log([r.id, r.name, r.kcal == null ? "–" : r.kcal, Math.round(r.matched * 100), r.reason].join("\t"));
  }
  console.log(summary);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
