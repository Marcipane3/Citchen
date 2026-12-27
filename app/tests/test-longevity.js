// Tests: „Longevity Kitchen“ (US-20) — jede Aussage hat Quelle und Bewertung, jeder Rezept-Link führt zu einem Starter.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { RATINGS, recipesFor } from "../src/features/longevity/logic.js";
import { DICT } from "../src/i18n.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const { topics, checked } = read("../data/longevity.json");
const snapshot = read("../data/rezepte.snapshot.en.json");
const starters = snapshot.recipes || snapshot;

test("US-20: every claim has a source link, a rating and a note on how well it holds", () => {
  assert(/^\d{4}-\d{2}-\d{2}$/.test(checked));
  assertEqual(new Set(topics.map((x) => x.id)).size, topics.length, "ids eindeutig");
  for (const topic of topics) {
    assert(topic.claims.length > 0, topic.id);
    for (const c of topic.claims) {
      assert(c.text && c.source && c.note, `${topic.id}: ${c.text}`);
      assertEqual(new URL(c.url).protocol, "https:", c.url);
      assert(RATINGS.includes(c.rating), `${topic.id}: ${c.rating}`);
    }
  }
  for (const r of RATINGS) assert(DICT.longevity.rating[r] && DICT.longevity.ratingNote[r], r);
});

test("US-20: every topic is complete and its recipes are starter recipes", () => {
  for (const topic of topics) {
    for (const k of ["icon", "title", "teaser", "body", "kitchen"]) assert(topic[k], `${topic.id}.${k}`);
    assert(!/["']/.test([topic.title, topic.teaser, topic.body, topic.kitchen, ...topic.claims.flatMap((c) => [c.text, c.note, c.source])].join("")), `${topic.id}: gerade Anführungszeichen`);
    assert(topic.recipes.length > 0, topic.id);
    assertEqual(recipesFor(topic, starters).length, topic.recipes.length, topic.id);
  }
});

test("US-20: a deleted recipe is left out, the topic keeps its order", () => {
  const topic = { recipes: ["a", "b", "c"] };
  assertDeepEqual(recipesFor(topic, [{ id: "c" }, { id: "a" }]), [{ id: "a" }, { id: "c" }]);
});
