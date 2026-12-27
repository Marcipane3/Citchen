// Tests: „Longevity Kitchen“ (US-20) — jede Aussage hat Quelle und Bewertung, jeder Rezept-Link führt zu einem Starter.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { RATINGS, recipesFor, topicOfDay, dayKey } from "../src/features/longevity/logic.js";
import { DICT } from "../src/i18n.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const { topics, checked } = read("../data/longevity.json");
const daily = read("../data/longevity-daily.json");
const dailyTexts = read("../data/longevity-daily-texts.json");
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

test("Daily topic: every topic has a text with sources, ratings, starter recipes and an overview card", () => {
  assertDeepEqual(daily.map((x) => x.id).sort(), Object.keys(dailyTexts).sort());
  assertEqual(new Set(daily.map((x) => x.id)).size, daily.length, "ids eindeutig");
  for (const { id, icon, title, fact } of daily) {
    const text = dailyTexts[id];
    assert(icon && title && fact.length <= 110, `${id}: Satz für die Startseite`);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(text.checked), id);
    assert(text.body.length > 1 && text.tips.length > 1 && text.claims.length > 0, id);
    const words = [...text.body, ...text.tips].join(" ").split(/\s+/).length;
    assert(words >= 100 && words <= 320, `${id}: ${words} Wörter, höchstens zwei Minuten`);
    assert(!/["']/.test([title, fact, ...text.body, ...text.tips, ...text.claims.flatMap((c) => [c.text, c.note, c.source])].join("")), `${id}: gerade Anführungszeichen`);
    for (const c of text.claims) {
      assert(c.text && c.source && c.note && RATINGS.includes(c.rating), `${id}: ${c.text}`);
      assertEqual(new URL(c.url).protocol, "https:", c.url);
    }
    assert(text.recipes.length > 0, id);
    assertEqual(recipesFor(text, starters).length, text.recipes.length, `${id}: Rezepte`);
    assert(text.overview.length > 0 && text.overview.every((o) => topics.some((x) => x.id === o)), `${id}: Übersichtskarte`);
  }
});

test("Daily topic: each topic once per round, never twice in a row, the same on every device", () => {
  const day = (n) => new Date(2027, 0, 1 + n);
  for (const size of [1, 3, 20, 60]) {
    const ids = Array.from({ length: size }, (_, i) => "t" + i);
    const seen = Array.from({ length: size * 12 }, (_, n) => topicOfDay(ids, day(n)));
    const start = Array.from({ length: size }, (_, n) => n).find((n) => Math.floor(Date.UTC(2027, 0, 1 + n) / 864e5) % size === 0);
    for (let r = start; r + size <= seen.length; r += size) assertEqual(new Set(seen.slice(r, r + size)).size, size, `Runde ab Tag ${r}`);
    if (size > 2) assert(seen.every((id, n) => n === 0 || id !== seen[n - 1]), `${size}: zweimal hintereinander`);
  }
  const ids = ["a", "b", "c", "d", "e"];
  assertEqual(topicOfDay(ids, new Date(2027, 2, 5, 0, 5)), topicOfDay(ids, new Date(2027, 2, 5, 23, 55)), "ganzer Kalendertag");
  assertEqual(dayKey(new Date(2027, 2, 5, 23, 55)), "2027-03-05");
});
