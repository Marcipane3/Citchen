// Tests: „Swipe through dishes“ — Hauptgruppe eines Gerichts, Reihenfolge und Filter der Karten, Einplanen ohne Tageswahl.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { foodGroup } from "../src/data/foodGroup.js";
import { withItems } from "../src/data/items.js";
import { buildIndex, bilingualIndex } from "../src/data/ingredientMatch.js";
import { stockCheck } from "../src/features/cookbook/cooknow.js";
import { seedPantry } from "../src/features/lager/logic.js";
import { rankIdeas, filterIdeas, ideaFilters, deckFrom, DECK_SIZE } from "../src/features/planner/ideas.js";
import { DAYS, carryLocks, currentWeek, emptyWeek, followingWeek, generatePlan, mondayOf, placeInWeek, replaceDay, snapToMonday } from "../src/features/planner/logic.js";

const json = (p) => JSON.parse(readFileSync(new URL("../data/" + p, import.meta.url), "utf8"));
const master = json("ingredients.json");
const index = bilingualIndex(buildIndex(master), buildIndex(master, "en"));
const starters = json("rezepte.snapshot.en.json").recipes.map((r) => withItems(r, index));
const rec = (id, ingredients, rest = {}) => withItems({ id, name: id, category: "Pasta & Nudeln", ingredients, ...rest }, index);
const group = (...lines) => foodGroup(rec("x", lines), index);

const WED = new Date(2026, 11, 30, 18), SUN = new Date(2027, 0, 3, 18);
const quick = { id: "quick", effort: "alltag", totalTime: 20 }, long = { id: "long", effort: "besonders", totalTime: 120 };
const full = (weekOf, over = {}) => ({ id: "p", weekOf, days: DAYS.map((day, i) => ({ day, recipeId: "old" + i, slot: i < 5 ? "alltag" : "besonders", ...over[day] })) });

test("food group: what brings most of the protein, in English and German", () => {
  assertEqual(group("200g pasta", "240g chickpeas"), "legumes");
  assertEqual(group("200g Reis", "300g Lachs"), "fish");
  assertEqual(group("500g potatoes", "4 eggs"), "eggs");
  assertEqual(group("300g pasta", "250g feta"), "cheese");
  assertEqual(group("200g rice", "400g chicken breast", "1 egg"), "meat");
});

test("food group: a little cheese on top does not make it a cheese dish; nothing recognised says nothing", () => {
  assertEqual(group("500g spaghetti", "20g parmesan", "2 zucchini"), "vegetables");
  assertEqual(group("something unknown"), null);
  assertEqual(foodGroup(rec("x", ["200g rice"]), null), null);
});

test("ideas: only main dishes, nothing that is already planned", () => {
  const ideas = rankIdeas(starters, { index, plannedIds: ["r01"], today: WED });
  assert(ideas.length > 40);
  assert(!ideas.some((d) => d.recipe.id === "r01" || d.recipe.category.startsWith("Backen")));
});

test("ideas: what uses up the fridge comes first, recently cooked last, same seed same order", () => {
  const same = { effort: "alltag", totalTime: 25 };
  const list = [rec("again", ["200g rice", "1 leek"], same), rec("plain", ["200g rice"], same), rec("fridge", ["200g rice", "1 leek", "1 fennel"], same)];
  const check = stockCheck({ pantry: seedPantry(), fridge: [{ name: "Lauch" }, { name: "Fenchel" }], index });
  for (let seed = 1; seed < 30; seed++) {
    const ids = rankIdeas(list, { index, check, avoidIds: new Set(["again"]), today: WED, seed }).map((d) => d.recipe.id);
    assert(ids.indexOf("fridge") < ids.indexOf("again"), `seed ${seed}: ${ids}`);
  }
  const order = () => rankIdeas(starters, { index, today: WED, seed: 7 }).map((d) => d.recipe.id).join();
  assertEqual(order(), order());
  const [first] = filterIdeas(rankIdeas(list, { index, check, today: WED }), "home").filter((d) => d.recipe.id === "fridge");
  assertEqual(first.stock.uses.length, 2);
});

test("ideas: a food group already in the week moves back", () => {
  const fish = (id) => rec(id, ["400g salmon", "200g rice"]), beans = rec("beans", ["400g chickpeas", "200g rice"]);
  const wins = (plannedIds) => Array.from({ length: 200 }, (_, seed) =>
    rankIdeas([fish("f1"), fish("f2"), fish("f3"), beans], { index, plannedIds, today: WED, seed })[0].recipe.id).filter((id) => id === "beans").length;
  assert(wins(["f1", "f2"]) > wins([]) + 40);
});

test("ideas: filters appear only when a dish fits; untouched stock offers no “all at home”", () => {
  const ideas = rankIdeas([rec("a", ["200g rice", "300g salmon"], { totalTime: 20 }), rec("b", ["300g chickpeas"], { totalTime: 50 })],
    { index, check: stockCheck({ pantry: seedPantry(), fridge: [], index }), today: WED });
  assertDeepEqual(ideaFilters(ideas), ["all", "quick", "legumes", "fish"]);
  assertDeepEqual(filterIdeas(ideas, "fish").map((d) => d.recipe.id), ["a"]);
  assertDeepEqual(filterIdeas(ideas, "quick").map((d) => d.recipe.id), ["a"]);
});

test("ideas: five cards at a time, the last batch leads back to the top", () => {
  const list = Array.from({ length: 12 }, (_, i) => i);
  assertEqual(DECK_SIZE, 5);
  assertDeepEqual(deckFrom(list, 0), { cards: [0, 1, 2, 3, 4], next: 5, nextCount: 5 });
  assertDeepEqual(deckFrom(list, 5), { cards: [5, 6, 7, 8, 9], next: 10, nextCount: 2 });
  assertDeepEqual(deckFrom(list, 10), { cards: [10, 11], next: 0, nextCount: 0 });
});

test("mondayOf: right after midnight it is already the new day", () => {
  assertEqual(mondayOf(new Date(2026, 11, 28, 0, 15)), "2026-12-28");
  assertEqual(mondayOf(new Date(2027, 0, 3, 23, 59)), "2026-12-28");
});

test("a week stored just after midnight by an older version still counts as the same week", () => {
  assertEqual(snapToMonday("2026-12-27"), "2026-12-28");
  assertEqual(snapToMonday("2026-12-28"), "2026-12-28");
  assertEqual(snapToMonday("2026-12-29"), "2026-12-28");
  assertEqual(snapToMonday("x"), "x");
});

test("reroll: only that day and its leftovers change, empty days stay empty", () => {
  const plan = emptyWeek("2026-12-28");
  placeInWeek(plan, quick, WED);
  assertDeepEqual(replaceDay(plan, { day: "Fr", recipeId: "new", slot: "alltag" }).days.map((d) => d.recipeId), [null, null, "quick", null, "new", null, null]);
  const left = replaceDay(full("2026-12-28", { Do: { leftoverOf: "Mi" } }), { day: "Mi", recipeId: "new", slot: "alltag" });
  assertDeepEqual(left.days.slice(1, 5).map((d) => d.recipeId), ["old1", "new", "new", "old4"]);
});

test("this week: an empty day from today on, quick on a weekday, elaborate at the weekend", () => {
  const plan = currentWeek(null, WED);
  assertEqual(plan.weekOf, "2026-12-28");
  assertEqual(placeInWeek(plan, quick, WED).day, "Mi");
  assertEqual(placeInWeek(plan, { ...quick, id: "q2" }, WED).day, "Do");
  assertEqual(placeInWeek(plan, long, WED).day, "Sa");
  assertDeepEqual(plan.days[2], { day: "Mi", recipeId: "quick", slot: "alltag", locked: true, picked: true });
});

test("this week: replaces a suggestion, never a locked, cooked or leftover day", () => {
  const plan = full("2026-12-28", { Mi: { locked: true }, Do: { cooked: true }, Fr: { leftoverOf: "Do" } });
  assertDeepEqual(placeInWeek(plan, quick, WED), { day: "Sa", replaced: "old5" });
  assertDeepEqual(placeInWeek(plan, long, WED), { day: "So", replaced: "old6" });
  assertEqual(placeInWeek(plan, { ...quick, id: "q2" }, WED), null);
  assertDeepEqual(plan.days.map((d) => d.recipeId), ["old0", "old1", "old2", "old3", "old4", "quick", "long"]);
});

test("this week: leftovers follow the new dish", () => {
  const plan = full("2026-12-28", { Do: { leftoverOf: "Mi", recipeId: "old2" } });
  placeInWeek(plan, quick, WED);
  assertEqual(plan.days[3].recipeId, "quick");
});

test("an old week gives way to an empty one, next week’s plan stays", () => {
  const old = full("2026-12-21", { Mo: { locked: true }, Di: { locked: true, picked: true } });
  const now = currentWeek(old, WED);
  assertDeepEqual(now.days.map((d) => d.recipeId), ["old0", null, null, null, null, null, null]);
  const next = followingWeek(now);
  assertEqual(next.weekOf, "2027-01-04");
  assertEqual(currentWeek(next, SUN), next);
  assertEqual(placeInWeek(next, quick, SUN).day, "Di"); // Montag ist festgehalten
});

test("New week keeps picked dishes in the same week and drops them in the next", () => {
  const plan = emptyWeek("2026-12-28");
  placeInWeek(plan, starters.find((r) => r.id === "r01"), WED);
  const day = plan.days.find((d) => d.recipeId === "r01").day;
  const again = generatePlan(starters, { weekOf: "2026-12-28", locked: carryLocks(plan), seed: 3 });
  assertEqual(again.days.find((d) => d.day === day).recipeId, "r01");
  assertEqual(again.days.find((d) => d.day === day).picked, true);
  assertDeepEqual(carryLocks(plan, "2027-01-04"), {});
});
