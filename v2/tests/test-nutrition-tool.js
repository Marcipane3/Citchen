// Tests: nutrition-outliers (L3) — findOutliers ist pur und meldet die vier Ausreißer-Gründe.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { findOutliers, linkRecipes } from "../tools/nutrition-outliers.mjs";

const ing = (id, de, per100) => ({ id, names: { de, en: id, es: id, da: id }, base: "g", shop: "g", ...(per100 ? { per100 } : {}) });
const MASTER = { version: 1, ingredients: [
  ing("oil", "Öl", { kcal: 900, protein: 0, carbs: 0, fat: 100 }),
  ing("lettuce", "Salat", { kcal: 15, protein: 1, carbs: 2, fat: 0 }),
  ing("mystery", "Mystery"),
] };
const it = (o) => ({ text: "t", buy: false, optional: false, ...o });
const R = (id, items, servings = "2") => ({ id, name: id, servings, items });

const OK = R("ok", [it({ ing: "oil", amount: 100, unit: "g" })], "2"); // 450 kcal
const LOW = R("low", [it({ ing: "lettuce", amount: 100, unit: "g" })], "2"); // 7.5
const HIGH = R("high", [it({ ing: "oil", amount: 300, unit: "g" })], "2"); // 1350
const NONE = R("none", [it({ ing: "mystery", amount: 100, unit: "g" })]);
const BADSERV = R("badserv", [it({ ing: "oil", amount: 100, unit: "g" })], "1 Laib");

const reasonsOf = (res, id) => res.rows.find((r) => r.id === id)?.reasons;

test("outliers: kcal/serving < 100 is flagged", () => {
  assertDeepEqual(reasonsOf(findOutliers([LOW], MASTER), "low"), ["kcal/serving < 100"]);
});
test("outliers: kcal/serving > 1200 is flagged", () => {
  assertDeepEqual(reasonsOf(findOutliers([HIGH], MASTER), "high"), ["kcal/serving > 1200"]);
});
test("outliers: matched < 0.5 is flagged as no number", () => {
  assertDeepEqual(reasonsOf(findOutliers([NONE], MASTER), "none"), ["no number"]);
});
test("outliers: unparseable servings is flagged", () => {
  assertDeepEqual(reasonsOf(findOutliers([BADSERV], MASTER), "badserv"), ["servings unparseable"]);
});
test("outliers: plausible recipe is not listed", () => {
  assertEqual(findOutliers([OK], MASTER).rows.length, 0);
});
test("outliers: sorted worst-first with summary line", () => {
  const res = findOutliers([OK, LOW, BADSERV, NONE, HIGH], MASTER);
  assertDeepEqual(res.rows.map((r) => r.id), ["none", "badserv", "high", "low"]);
  assertEqual(res.summary, "5 recipes · 1 none · 0 approx · 4 outliers");
});
test("outliers: recipes without items count as none", () => {
  const res = findOutliers([{ id: "n", name: "n", servings: "2" }], MASTER);
  assertDeepEqual(reasonsOf(res, "n"), ["no number"]);
});
test("outliers: does not mutate inputs", () => {
  const recipes = [OK, LOW, HIGH, NONE, BADSERV];
  const a = JSON.stringify([recipes, MASTER]);
  findOutliers(recipes, MASTER);
  assertEqual(JSON.stringify([recipes, MASTER]), a);
});
test("outliers: tool is not part of the SW shell", async () => {
  const { readFileSync } = await import("node:fs");
  const sw = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  assert(!sw.includes("nutrition-outliers"));
});

const realData = (f) => JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8"));
test("outliers: real snapshot without items: most recipes get a number after linking", () => {
  const master = realData("ingredients.json");
  const recipes = realData("rezepte.snapshot.json").recipes;
  const before = findOutliers(recipes, master).counts.none;
  const after = findOutliers(linkRecipes(recipes, master), master).counts.none;
  assert(after < before, `linking should reduce none (${before} -> ${after})`);
});
test("outliers: real snapshot reports far fewer than all recipes as outliers", () => {
  const master = realData("ingredients.json");
  const res = findOutliers(linkRecipes(realData("rezepte.snapshot.json").recipes, master), master);
  assert(res.counts.none < res.counts.recipes / 2, res.summary);
});
