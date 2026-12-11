// Tests: Anzeige der Nährwerte (L2.2, #126) — pure Formatter + Rezept bleibt beim Berechnen unverändert.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { formatKcal, formatMacros, estimateNutrition } from "../src/data/nutrition.js";
import { buildIndex } from "../src/data/ingredientMatch.js";

const est = (o = {}) => ({ perServing: { kcal: 520.4, protein: 18.5, carbs: 60, fat: 20.25 }, per: "serving", approx: false, none: false, ...o });

test("formatKcal: exact value without ≈", () => assertEqual(formatKcal(est(), "en"), "520 kcal"));
test("formatKcal: approx value with ≈", () => assertEqual(formatKcal(est({ approx: true }), "en"), "≈ 520 kcal"));
test("formatKcal: none / null / no servings → empty", () => {
  assertEqual(formatKcal(est({ none: true, perServing: null }), "de"), "");
  assertEqual(formatKcal(null, "de"), "");
  assertEqual(formatKcal(est({ perServing: null, per: null }), "de"), "");
});
test("formatMacros: kcal + protein/carbs/fat, ≈ under the same rule", () => {
  const m = formatMacros(est({ approx: true }), "en");
  assertEqual(m.kcal, "≈ 520 kcal");
  assertEqual(m.protein, "≈ 18.5 g");
  assertEqual(m.fat, "≈ 20.3 g");
  assertEqual(formatMacros(est(), "de").protein, "18,5 g");
  assertEqual(formatMacros(est({ none: true, perServing: null }), "de"), null);
});
test("formatMacros: per piece is passed through", () => assertEqual(formatMacros(est({ per: "piece" }), "de").per, "piece"));
test("view: estimating does not change the recipe (never written to rezepte.json)", () => {
  const master = buildIndex({ version: 1, ingredients: [{ id: "rice", names: { de: "Reis", en: "rice", es: "rice", da: "rice" }, base: "g", shop: "g", per100: { kcal: 350, protein: 7, carbs: 78, fat: 1 } }] });
  const r = { id: "x", name: "x", servings: "2", items: [{ text: "t", buy: false, optional: false, ing: "rice", amount: 200, unit: "g" }] };
  const before = JSON.stringify(r);
  const e = estimateNutrition(r, master);
  assert(formatKcal(e, "en") === "350 kcal");
  assertEqual(JSON.stringify(r), before);
  assert(!("nutrition" in r) && !("kcal" in r));
});
