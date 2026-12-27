// Tests: „Who eats with you“ (#322) — Portionen, Umrechnen für Einkaufsliste und Kochmodus, Umzugs-Datei.
import { test, assertEqual, assertDeepEqual } from "./runner.js";
import { HOUSEHOLD_KEY, cleanHousehold, getHousehold, householdFactor, portionsOf, portionsText, setHousehold } from "../src/data/household.js";
import { aggregateIngredients } from "../src/features/shopping/logic.js";
import { getFactor, setFactor } from "../src/features/cooking/portions.js";
import { scaleLine } from "../src/data/derive.js";
import { mealsPerRecipe, mealsToCook } from "../src/features/planner/logic.js";
import { buildMoveFile, parseMoveFile } from "../src/data/moveFile.js";
import { buildSystemPrompt } from "../src/ai/prompts.js";

const two = [{ name: "A", appetite: "normal" }, { name: "B", appetite: "normal" }];
const rec = (id, servings, ...ingredients) => ({ id, name: id, servings, ingredients });
const memStore = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const amounts = (r, factor) => aggregateIngredients([r], { staples: [], factorById: { [r.id]: factor } }).items.map((x) => [x.name, x.amount, x.unit]);

test("household: two normal eaters and a recipe for 4 → half the amounts", () => {
  const r = rec("x", "~4", "400g pasta 🛒", "2 onions 🛒", "3 eggs 🛒");
  const factor = householdFactor(r, portionsOf(two));
  assertEqual(factor, 0.5);
  assertDeepEqual(amounts(r, factor), [["pasta", 200, "g"], ["onions", 1, null], ["eggs", 2, null]]);
});

test("household: a leftover day doubles what is bought; recipes without readable servings stay as written", () => {
  assertEqual(householdFactor(rec("x", "4"), 2, 2), 1);
  for (const s of ["1 loaf", "12 pieces", "1 tray", "", null]) assertEqual(householdFactor(rec("x", s), 2), null);
  assertEqual(householdFactor(rec("x", "4"), 0), null, "ohne Haushalt wird nichts umgerechnet");
});

test("household: whole things are rounded up only after adding up, weights and spoons stay exact", () => {
  const a = rec("a", "4", "1 egg 🛒", "1 can chickpeas 🛒", "3 tbsp tahini 🛒", "250g feta 🛒"), b = rec("b", "4", "1 egg 🛒");
  const { items } = aggregateIngredients([a, b], { staples: [], factorById: { a: 0.5, b: 0.5 } });
  assertDeepEqual(items.map((x) => x.amount), [1, 1, 1.5, 125]);
  // Ohne Umrechnen bleibt „½“ aus dem Rezept, wie es ist.
  assertEqual(aggregateIngredients([rec("c", "4", "½ cucumber 🛒")], { staples: [] }).items[0].amount, 0.5);
});

test("household: odd fractions become shoppable amounts", () => {
  const r = rec("x", "4", "1 tsp cumin 🛒", "3 tbsp tahini 🛒", "1 pinch saffron 🛒", "125g feta 🛒", "3 cloves garlic 🛒");
  assertDeepEqual(aggregateIngredients([r], { staples: [], factorById: { x: 0.375 } }).items.map((x) => x.amount), [0.5, 1.25, 1, 47, 2]);
});

test("cooking mode: every amount in a line is scaled, sizes and notes are not", () => {
  const half = (line) => scaleLine(line, 0.5);
  assertEqual(half("Dough: 125g flour, 125g butter (cold), 1 egg, 2 tbsp cold water"), "Dough: 63g flour, 63g butter (cold), ½ egg, 1 tbsp cold water");
  assertEqual(half("Béchamel: 50g butter, 50g flour, 600ml milk"), "Béchamel: 25g butter, 25g flour, 300ml milk");
  assertEqual(half("150g button mushrooms 🛒, 1 onion, 200ml heavy cream"), "75g button mushrooms 🛒, ½ onion, 100ml heavy cream");
  assertEqual(half("Sauce: 3 tbsp tahini 🛒, 1 lemon 🛒, water, salt"), "Sauce: 1 ½ tbsp tahini 🛒, ½ lemon 🛒, water, salt");
  assertDeepEqual(amounts(rec("x", "4", "Béchamel: 50g butter 🛒, 600ml milk 🛒"), 0.5), [["butter", 25, "g"], ["milk", 300, "ml"]]);
  assertEqual(half("2 potatoes, 2 cm cubes"), "1 potatoes, 2 cm cubes");
  assertEqual(half("2 onions (about 150g, 1 red)"), "1 onions (about 150g, 1 red)");
  assertEqual(half("2 onions or 4 shallots"), "1 onions or 2 shallots");
  assertEqual(scaleLine("350g pasta, ½ tsp chili, 1 onion, ⅓ cup milk", 1.25), "438g pasta, ¾ tsp chili, 1 ¼ onion, ½ cup milk");
  assertEqual(half("70% dark chocolate"), "70% dark chocolate");
  assertEqual(half("Salt, pepper"), "Salt, pepper");
});

test("household: appetite counts, portions read like in a kitchen", () => {
  assertEqual(portionsOf(cleanHousehold([{ name: "A", appetite: "small" }, { appetite: "large" }, { appetite: "giant" }])), 3.25);
  assertDeepEqual([0.75, 1, 2.5, 3.25].map(portionsText), ["¾", "1", "2½", "3¼"]);
});

test("household: storage survives nonsense and removes an empty list", () => {
  const s = memStore();
  s.setItem(HOUSEHOLD_KEY, "{broken");
  assertDeepEqual(getHousehold(s), []);
  setHousehold(two, s);
  assertDeepEqual(getHousehold(s), two);
  setHousehold([], s);
  assertEqual(s.getItem(HOUSEHOLD_KEY), null);
});

test("cooking mode: an own choice is kept even if it is the recipe’s size; the household’s size is not stored", () => {
  const store = memStore();
  setFactor("x", 1, { store, usual: 0.5 });
  assertEqual(getFactor("x", store), 1);
  setFactor("x", 0.5, { store, usual: 0.5 });
  assertEqual(getFactor("x", store), null);
});

test("plan: meals per recipe with leftovers and repeats; cooking counts only this week’s next cooking day", () => {
  const plan = { weekOf: "2026-12-28", days: [
    { day: "Mo", recipeId: "a" }, { day: "Di", recipeId: "a", leftoverOf: "Mo" }, { day: "Mi", recipeId: "b" }, { day: "Do", recipeId: null }, { day: "Fr", recipeId: "b" }] };
  assertDeepEqual(mealsPerRecipe(plan), { a: 2, b: 2 });
  const today = new Date(2026, 11, 30);
  assertDeepEqual(["a", "b", "c"].map((id) => mealsToCook(plan, id, today)), [2, 1, 1]);
  assertEqual(mealsToCook(plan, "a", new Date(2027, 0, 5)), 1);
  assertEqual(mealsToCook(undefined, "a", today), 1);
  plan.days[0].cooked = true;
  assertDeepEqual(mealsPerRecipe(plan), { b: 2 }, "Gekochtes und seine Reste sind schon gekauft");
  assertEqual(mealsToCook(plan, "a", today), 1);
});

test("household: moves with the move file, and names are not in the AI prompt", () => {
  const { data } = parseMoveFile(JSON.stringify(buildMoveFile({ household: [{ name: "Zebulon", appetite: "large", email: "x@y" }] })));
  assertDeepEqual(data.household, [{ name: "Zebulon", appetite: "large" }]);
  assertDeepEqual(buildMoveFile({ household: "nope" }).data, {});
  globalThis.localStorage = { getItem: (k) => (k === HOUSEHOLD_KEY ? JSON.stringify(data.household) : null), setItem() {}, removeItem() {} };
  try { assertEqual(JSON.stringify(buildSystemPrompt({ recipes: [], staples: [], profile: {}, goal: null })).includes("Zebulon"), false); } finally { delete globalThis.localStorage; }
});
