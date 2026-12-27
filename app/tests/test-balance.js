// Tests: „Your week“ (#321) — Ess-Protokoll, Wochenstand aus Gekochtem und Geplantem, Ziele, Umzugs-Datei.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { MAX_MEALS, DEFAULT_TARGETS, addMeals, cleanMeal, cleanTargets, cookedMeal, dayString, dropMoved, mealDates, weekBalance } from "../src/data/mealLog.js";
import { buildMoveFile, parseMoveFile, planMoveImport } from "../src/data/moveFile.js";
import { DAYS } from "../src/features/planner/logic.js";

const WEEK = "2026-12-28", WED = new Date(2026, 11, 30, 18);
const GROUPS = { lentils: "legumes", salmon: "fish", steak: "meat" };
const groupOf = (id) => GROUPS[id] || null;
const plan = (over = {}, weekOf = WEEK) => ({ weekOf, days: DAYS.map((day) => ({ day, recipeId: null, ...over[day] })) });
const balance = (log, p = null, today = WED) => weekBalance({ weekOf: WEEK, today, log, plan: p, groupOf });
const other = (date, group, id = date + group) => ({ id, date, group, recipeId: null });

test("balance: a dish cooked today counts once, also when tapped in the plan and in the recipe", () => {
  const meal = cookedMeal("2026-12-30", "lentils", "legumes");
  const log = addMeals(addMeals([], [meal]), [meal]);
  assertEqual(log.length, 1);
  const { groups } = balance(log, plan({ Mi: { recipeId: "lentils", cooked: true } }));
  assertDeepEqual(groups.legumes, { eaten: 1, planned: 0 });
});

test("balance: planned dishes from today on are only planned; past ones nobody ticked don’t count at all", () => {
  const { groups, known, soFar } = balance([], plan({ Mo: { recipeId: "steak" }, Mi: { recipeId: "lentils" }, Fr: { recipeId: "salmon" } }));
  assertDeepEqual(groups.meat, { eaten: 0, planned: 0 });
  assertDeepEqual(groups.legumes, { eaten: 0, planned: 1 });
  assertDeepEqual(groups.fish, { eaten: 0, planned: 1 });
  assertDeepEqual([known, soFar], [0, 3]);
});

test("balance: a dish cooked from the cookbook is no longer planned for later this week", () => {
  const { groups } = balance([cookedMeal("2026-12-30", "salmon", "fish")], plan({ Fr: { recipeId: "salmon" } }));
  assertDeepEqual(groups.fish, { eaten: 1, planned: 0 });
});

test("balance: “something else” counts for its day; two fish meals on one day are two", () => {
  const { groups, known } = balance([other("2026-12-29", "fish", "a"), other("2026-12-29", "fish", "b"), other("2026-12-27", "fish", "c")]);
  assertDeepEqual(groups.fish, { eaten: 2, planned: 0 });
  assertEqual(known, 1);
});

test("balance: a plan for another week doesn’t show in this one", () => {
  assertDeepEqual(balance([], plan({ Fr: { recipeId: "salmon" } }, "2027-01-04")).groups.fish, { eaten: 0, planned: 0 });
});

test("balance: a group that was unknown when cooking is looked up again later", () => {
  assertEqual(balance([cookedMeal("2026-12-30", "salmon", null)]).groups.fish.eaten, 1);
  const { meals, known } = balance([cookedMeal("2026-12-30", "mystery", null)]);
  assertDeepEqual([meals[0].group, known], [null, 1]);
});

test("mealDates: the planned day when ticked late, today when cooked early or from an old plan", () => {
  const p = plan({ Mo: { recipeId: "lentils" }, Fr: { recipeId: "salmon" } });
  assertDeepEqual(mealDates(p, "Mo", WED), ["2026-12-28"]);
  assertDeepEqual(mealDates(p, "Fr", WED), ["2026-12-30"]);
  assertDeepEqual(mealDates(plan({ Mo: { recipeId: "lentils" } }, "2026-12-21"), "Mo", WED), ["2026-12-30"]);
  assertDeepEqual(mealDates(plan({ So: { recipeId: "lentils" } }, "2026-12-21"), "So", new Date(2026, 11, 28, 9)), ["2026-12-27"]);
});

test("leftovers: planned until their day comes, then eaten; gone if the plan puts something else there", () => {
  const p = plan({ Mi: { recipeId: "lentils", cooked: true }, Do: { recipeId: "lentils", leftoverOf: "Mi" } });
  assertDeepEqual(mealDates(p, "Mi", WED), ["2026-12-30", "2026-12-31"]);
  const log = addMeals([], mealDates(p, "Mi", WED).map((d, i) => cookedMeal(d, "lentils", "legumes", i > 0)));
  assertDeepEqual(balance(log, p).groups.legumes, { eaten: 1, planned: 1 });
  assertDeepEqual(balance(log, p, new Date(2026, 11, 31, 20)).groups.legumes, { eaten: 2, planned: 0 });
  assertEqual(dropMoved(log, p, WED).length, 2);
  assertDeepEqual(dropMoved(log, plan({ Do: { recipeId: "steak" } }), WED).map((m) => m.date), ["2026-12-30"]);
  assertEqual(dropMoved(log, plan({}, "2027-01-04"), WED).length, 2, "ein Plan für nächste Woche lässt diese in Ruhe");
  // Noch nicht gekocht: beide Tage nur geplant.
  const open = plan({ Mi: { recipeId: "lentils" }, Do: { recipeId: "lentils", leftoverOf: "Mi" } });
  assertDeepEqual(balance([], open).groups.legumes, { eaten: 0, planned: 2 });
});

test("leftovers replaced on their own day are gone; the same dish really cooked that day stays", () => {
  const THU = new Date(2026, 11, 31, 18), p = plan({ Mi: { recipeId: "lentils", cooked: true }, Do: { recipeId: "steak" } });
  const log = [cookedMeal("2026-12-30", "lentils", "legumes"), cookedMeal("2026-12-31", "lentils", "legumes", true)];
  assertDeepEqual(dropMoved(log, p, THU).map((m) => m.date), ["2026-12-30"]);
  const cooked = addMeals(log, [cookedMeal("2026-12-31", "lentils", "legumes")]);
  assertEqual(cooked.length, 2);
  assertEqual(dropMoved(cooked, p, THU).length, 2);
});

test("“Cooked today” on a planned day is today, whatever day was planned; a plan without a date works too", () => {
  const p = plan({ Mo: { recipeId: "lentils" }, Di: { recipeId: "lentils", leftoverOf: "Mo" }, Do: { recipeId: "lentils", leftoverOf: "Mo" } });
  assertDeepEqual(mealDates(p, "Mo", WED, { now: true }), ["2026-12-30", "2026-12-31"]);
  assertDeepEqual(mealDates({ days: p.days }, "Mo", WED), ["2026-12-30"]);
  assertDeepEqual(dropMoved([], { days: p.days }, WED), []);
});

test("balance: a dish planned twice stays planned once after the first; leftovers of a dish cooked elsewhere stay planned", () => {
  const twice = plan({ Mo: { recipeId: "salmon", cooked: true }, Fr: { recipeId: "salmon" } });
  assertDeepEqual(balance([cookedMeal("2026-12-28", "salmon", "fish")], twice).groups.fish, { eaten: 1, planned: 1 });
  const rest = plan({ Mi: { recipeId: "lentils" }, Do: { recipeId: "lentils", leftoverOf: "Mi" } });
  assertDeepEqual(balance([cookedMeal("2026-12-30", "lentils", "legumes")], rest).groups.legumes, { eaten: 1, planned: 1 });
});

test("move file: meals far in the future are dropped, so they can’t push out the real ones", () => {
  const far = Array.from({ length: MAX_MEALS }, (_, i) => other("9999-12-31", "fish", "f" + i));
  const { data } = parseMoveFile(JSON.stringify({ kind: "citchen-move", version: 1, data: { meals: [...far, other("2026-12-01", "meat", "a"), other("2026-12-01", "meat", "a")] } }));
  assertDeepEqual(data.meals.map((m) => m.id), ["a"]);
});

test("a removed meal stays removed: the cooked day in the plan does not bring it back", () => {
  assertDeepEqual(balance([], plan({ Mi: { recipeId: "lentils", cooked: true }, Do: { recipeId: "lentils", leftoverOf: "Mi" } })).groups.legumes, { eaten: 0, planned: 0 });
});

test("dayString: calendar days across both clock changes and the new year", () => {
  assertEqual(dayString(new Date(2026, 9, 24, 23, 30), 1), "2026-10-25");
  assertEqual(dayString(new Date(2026, 9, 25, 23, 30), 1), "2026-10-26");
  assertEqual(dayString(new Date(2027, 2, 28, 0, 30), -1), "2027-03-27");
  assertEqual(dayString(new Date(2026, 11, 31, 12), 1), "2027-01-01");
});

test("meal log: broken entries drop out, the oldest go first, the order of saving doesn’t matter", () => {
  for (const bad of [null, "x", {}, { id: "a", date: "2026-02-30", group: "fish" }, { id: "a", date: "2026-12-30", group: "pizza" }, { id: "", date: "2026-12-30", group: "fish" }]) assertEqual(cleanMeal(bad), undefined);
  const many = Array.from({ length: MAX_MEALS + 5 }, (_, i) => other(dayString(new Date(2025, 0, 1), i), "fish"));
  const log = addMeals([], many.reverse());
  assertEqual(log.length, MAX_MEALS);
  assertEqual(log[0].date, "2025-01-06");
});

test("targets: defaults per group, swapped limits are turned round, nonsense falls back", () => {
  assertDeepEqual(cleanTargets(null), { ...DEFAULT_TARGETS });
  const t = cleanTargets({ fish: [3, 1], meat: [0, 99], eggs: "x", legumes: [0, 0] });
  assertDeepEqual([t.fish, t.meat, t.eggs, t.legumes], [[1, 3], DEFAULT_TARGETS.meat, DEFAULT_TARGETS.eggs, [0, 0]]);
});

test("move file: the meal log is merged without a question, own targets are only replaced after asking", () => {
  const old = { meals: [other("2026-12-28", "fish", "a"), { id: "b", date: "nope" }], balanceTargets: { fish: [2, 4] } };
  const { data } = parseMoveFile(JSON.stringify(buildMoveFile(old)));
  assertDeepEqual(data.meals.map((m) => m.id), ["a"]);
  const p = planMoveImport(data, { meals: [other("2026-12-29", "meat", "c")], balanceTargets: { fish: [1, 1] } });
  assertDeepEqual(p.merge.meals.map((m) => m.id), ["a", "c"]);
  assertDeepEqual(p.conflicts, ["balance"]);
  assertDeepEqual(p.replace.balanceTargets.fish, [2, 4]);
  assert(planMoveImport(data, { meals: data.meals }).unchanged.includes("meals"));
});
