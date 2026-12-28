// Tests: „How was it?“ — 👍 👌 👎 als Sterne, und was Wochenplan, Wischkarten und „What can I cook now?“ daraus machen.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { isDisliked, isLoved, ratingFor, verdictOf } from "../src/data/taste.js";
import { validateRecipe } from "../src/data/schema.js";
import { cookNow } from "../src/features/cookbook/cooknow.js";
import { rankIdeas } from "../src/features/planner/ideas.js";
import { generatePlan, restingIds } from "../src/features/planner/logic.js";

const rec = (id, rest = {}) => ({ id, name: id, category: "Pasta & Nudeln", ingredients: ["200g pasta"], ...rest });
const many = (n, rest) => Array.from({ length: n }, (_, i) => rec("r" + i, rest));
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

test("taste: a tap sets the stars, fitting stars stay as they are", () => {
  assertDeepEqual(["up", "ok", "down"].map((v) => ratingFor(v, 0)), [5, 3, 1]);
  assertDeepEqual([ratingFor("up", 4), ratingFor("down", 2), ratingFor("down", 5), ratingFor("up", 1)], [4, 2, 1, 5]);
  assertDeepEqual([undefined, 0, 1, 2, 3, 4, 5].map(verdictOf), [null, null, "down", "down", "ok", "up", "up"]);
  for (const v of ["up", "ok", "down"]) assert(validateRecipe(rec("a", { rating: ratingFor(v, 0) })).valid, v);
});

test("taste: 👎 counts more than an older ♥", () => {
  assert(isLoved({ favorite: true }) && isLoved({ rating: 4 }) && !isLoved({ rating: 3 }) && !isLoved({}));
  assert(isDisliked({ rating: 1, favorite: true }) && !isLoved({ rating: 1, favorite: true }));
});

test("week plan: 👎 never comes back by itself, not even when dishes run out", () => {
  const list = [...many(5), rec("bad1", { rating: 1 }), rec("bad2", { rating: 2, favorite: true })];
  for (const seed of SEEDS) {
    const ids = generatePlan(list, { weekOf: "2026-12-28", seed }).days.map((d) => d.recipeId);
    assert(!ids.includes("bad1") && !ids.includes("bad2"), `Seed ${seed}`);
    assertEqual(ids.filter(Boolean).length, 5);
  }
});

test("week plan: a 👎 dish on a locked day stays", () => {
  const locked = { Mo: { day: "Mo", recipeId: "bad", locked: true } };
  assertEqual(generatePlan([...many(9), rec("bad", { rating: 1 })], { weekOf: "2026-12-28", locked }).days[0].recipeId, "bad");
});

test("week plan: a 👍 dish is planned more often than before", () => {
  // Die anderen passen besser zur Jahreszeit; das holt nur ein deutlicher Vorsprung auf.
  const hits = (rest) => SEEDS.filter((seed) => generatePlan([...many(40, { season: "Winter" }), rec("x", rest)], { weekOf: "2026-12-28", seed })
    .days.some((d) => d.recipeId === "x")).length;
  assert(hits({ rating: 5 }) > hits({}) + 10, `${hits({ rating: 5 })} gegen ${hits({})}`);
});

test("swipe cards: 👎 is gone, 👍 comes early", () => {
  const list = [...many(30), rec("bad", { rating: 1 }), rec("good", { rating: 5 })];
  const ranks = SEEDS.map((seed) => {
    const ids = rankIdeas(list, { seed }).map((d) => d.recipe.id);
    assert(!ids.includes("bad"), `Seed ${seed}`);
    return ids.indexOf("good");
  });
  assert(ranks.filter((i) => i < 5).length > SEEDS.length / 2, ranks.join(" "));
});

test("rotation: a favourite rests two weeks, everything else this month and the next", () => {
  const today = new Date(2026, 11, 28, 18);
  const dec = "Dezember 2026", nov = "November 2026";
  const list = [
    rec("plain", { lastCooked: nov }), rec("old", { lastCooked: "Oktober 2026" }), rec("planned"),
    rec("loved", { lastCooked: dec, rating: 5 }), rec("lovedFresh", { lastCooked: dec, rating: 5 }),
    rec("lovedNoLog", { lastCooked: dec, favorite: true }), rec("lovedNov", { lastCooked: nov, favorite: true }),
    rec("lovedPartner", { lastCooked: dec, rating: 5 }),
  ];
  const meals = [
    { recipeId: "lovedPartner", date: "2026-11-20" }, { recipeId: "loved", date: "2026-12-10" },
    { recipeId: "lovedFresh", date: "2026-12-01" }, { recipeId: "lovedFresh", date: "2026-12-20" },
  ];
  assertDeepEqual([...restingIds(list, { recent: ["planned"], meals, today })].sort(), ["lovedFresh", "lovedNoLog", "lovedPartner", "plain", "planned"]);
  // Geplant am 30.11., am 1.12. angetippt: Das Rezept sagt Dezember, das Protokoll kennt den Tag.
  const late = [{ recipeId: "loved", date: "2026-11-30" }];
  assert(!restingIds([list[3]], { meals: late, today: new Date(2026, 11, 14) }).has("loved"));
  assert(restingIds([list[3]], { meals: late, today: new Date(2026, 11, 10) }).has("loved"));
  // Anfang Januar: „Dezember“ ohne Tag kann gestern gewesen sein.
  assert(restingIds([list[5]], { today: new Date(2027, 0, 3) }).has("lovedNoLog"));
});

test("cook now: 👎 stands behind every other dish", () => {
  const rows = cookNow([rec("bad", { rating: 1 }), rec("missing", { ingredients: ["200g pasta", "1 mango"] })], { fridge: [{ name: "pasta" }] }).rows;
  assertDeepEqual(rows.map((r) => r.id), ["missing", "bad"]);
});
