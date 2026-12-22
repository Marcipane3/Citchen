// Tests: Foto-Erfassung mit vielen Kochbuchseiten — Gruppen, Rest nach Abbruch, Kosten, Prompt-Regeln, Quelle.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { groupPhotos, remainingPhotos, estimateCost, stopsQueue } from "../src/features/capture/photoQueue.js";
import { buildBulkPrompt, withBookSource, cleanBook } from "../src/features/capture/parse.js";
import { parseTipps } from "../src/data/derive.js";
import { AiError } from "../src/ai/client.js";

const p = (id, joined = false) => ({ id, joined });
const ids = (groups) => groups.map((g) => g.map((x) => x.id).join("+"));

test("photos: joined page belongs to the recipe before it; the first photo always starts one", () => {
  assertDeepEqual(ids(groupPhotos([p("a"), p("b", true), p("c")])), ["a+b", "c"]);
  assertDeepEqual(ids(groupPhotos([p("a", true), p("b")])), ["a", "b"]);
  assertDeepEqual(groupPhotos([]), []);
});

test("photos: after a stop, failed and unread groups stay selected with their joins", () => {
  const groups = groupPhotos([p("a"), p("b"), p("c", true), p("d"), p("e", true)]);
  const rest = remainingPhotos(groups, 2, [groups[1]]); // a gelesen, b+c gescheitert, d+e offen
  assertDeepEqual(ids(groupPhotos(rest)), ["b+c", "d+e"]);
  assertDeepEqual(remainingPhotos(groups, 3), []);
});

test("photos: account and network errors stop the queue, a bad page does not", () => {
  for (const k of ["auth", "offline", "ratelimit", "overloaded", "credit", "nokey"]) assert(stopsQueue(new AiError("x", k)), k);
  assert(!stopsQueue(new AiError("x", "refusal")));
  assert(!stopsQueue({ kind: "parse", code: "noRecipe" }));
  for (const s of [403, 404, 500, 503]) assert(stopsQueue(new AiError("x", "api", s)), String(s));
  assert(!stopsQueue(new AiError("x", "api", 400)), "eine einzelne abgelehnte Anfrage hält nicht an");
});

test("photos: cost estimate grows with pages and stays in the cent range per page", () => {
  const one = estimateCost([[p("a")]]), eighty = estimateCost(Array.from({ length: 80 }, (_, i) => [p(i)]));
  assert(one > 0.01 && one < 0.04, String(one));
  assert(Math.abs(eighty - 80 * one) < 1e-9);
  assert(estimateCost([[p("a"), p("b")]]) < 2 * one, "eine Doppelseite ist billiger als zwei Rezepte");
});

test("book prompt: exact amounts, steps in own words, page number; without a book neither", () => {
  const book = buildBulkPrompt({ pages: 2, book: "Ottolenghi – Simple" });
  assert(book.includes("these 2 photos") && book.includes("Ottolenghi – Simple"));
  assert(book.includes("in your own words") && book.includes("amounts, times and temperatures exactly") && book.includes('"page": int'));
  const own = buildBulkPrompt({ pages: 1 });
  assert(own.includes("this photo") && !own.includes("your own words") && !own.includes('"page"'));
});

test("book title is cleaned before it reaches the prompt", () => {
  assertEqual(cleanBook('  Ottolenghi\n"Simple"  '), "Ottolenghi Simple");
  assertEqual(cleanBook("x".repeat(500)).length, 120);
  assertEqual(cleanBook(undefined), "");
});

test("book source lands in tips as its own segment, with the page when it is plausible", () => {
  const a = withBookSource({ tips: "Swap: Feta statt Ricotta" }, "Ottolenghi – Simple", 45);
  assertEqual(a.tips, "Swap: Feta statt Ricotta. Source: Ottolenghi – Simple, p. 45.");
  const parsed = parseTipps(a.tips);
  assertEqual(parsed.variationen.join(), "Feta statt Ricotta.");
  assert(parsed.rest.includes("Ottolenghi – Simple, p. 45"));
  assertEqual(withBookSource({ tips: "" }, "Simple", "abc").tips, "Source: Simple.");
  assertEqual(withBookSource({ tips: "T" }, "", 3).tips, "T");
});
