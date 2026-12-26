// Tests: Foto-Erfassung mit vielen Kochbuchseiten — Gruppen, Rest nach Abbruch, Kosten, Prompt-Regeln, Quelle.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { groupPhotos, remainingPhotos, estimateCost, stopsQueue } from "../src/features/capture/photoQueue.js";
import { buildBulkPrompt, withBookSource, cleanBook, parseBulk, parsePhotos } from "../src/features/capture/parse.js";
import { parseTipps } from "../src/data/derive.js";
import { AiError } from "../src/ai/client.js";
import { clearUsage } from "../src/ai/usage.js";
import * as gate from "../src/ai/gate.js";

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

/* ---------- TW-41 (#276): was aus der Antwort der KI wird ---------- */

/** Antwort der KI und die Bild-Verkleinerung des Browsers ersetzen; danach alles wie vorher. */
async function withAnswer(answer, fn) {
  const fakes = {
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ model: "test", stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }] }) }),
    FileReader: class { readAsDataURL() { this.result = "data:image/jpeg;base64,QUJD"; setTimeout(() => this.onload(), 0); } },
    Image: class { width = 10; height = 10; set src(_v) { setTimeout(() => this.onload(), 0); } },
    document: { createElement: () => ({ getContext: () => ({ drawImage() {} }), toBlob: (cb) => cb(new Blob(["x"])) }) },
  };
  const before = Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries(fakes)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  gate.setKey("sk-ant-test-capture");
  try { return await fn(); } finally {
    for (const [k, d] of before) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
    gate.clearKey(); clearUsage();
  }
}
const dish = (name, more = {}) => ({ name, category: "Suppen & Eintöpfe", ingredients: ["1 onion"], steps: ["Fry."], tips: "", ...more });
const fromPhotos = (answer, opts = {}) => withAnswer(answer, () => parsePhotos({ blobs: [new Blob(["x"])], ...opts }));
const fromText = (answer) => withAnswer(answer, () => parseBulk({ text: "Onion soup …" }));
const codeOf = (p) => p.then(() => "ok", (e) => e.code || String(e));

test("TW-41: photos and pasted text keep the valid recipes of an answer and drop the broken ones", async () => {
  const answer = { recipes: [dish("Soup"), { name: "No steps", ingredients: ["1 egg"] }, null, "text", dish("Stew")] };
  for (const read of [fromPhotos, fromText]) assertDeepEqual((await read(answer)).map((r) => r.name), ["Soup", "Stew"], read.name);
});

test("TW-41: an answer without the usual wrapper still counts, for photos and text: one recipe or a bare list", async () => {
  for (const read of [fromPhotos, fromText]) {
    assertDeepEqual((await read(dish("Soup"))).map((r) => r.name), ["Soup"], read.name);
    const list = [dish("Soup"), dish("Stew")];
    assertDeepEqual((await read(list)).map((r) => r.name), ["Soup", "Stew"], read.name);
    assertDeepEqual((await read("Here [2 found]:\n" + JSON.stringify(dish("Soup")))).map((r) => r.name), ["Soup"], read.name + ": Klammern im Begleittext");
    assertDeepEqual((await read("```json\n" + JSON.stringify(list) + "\n```\nEnjoy!")).map((r) => r.name), ["Soup", "Stew"], read.name + ": Zaun und Begleittext");
  }
});

test("TW-41: no usable recipe in the answer → a clear message instead of an empty list", async () => {
  for (const answer of [{}, { recipes: [] }, { recipes: [{ name: "x" }] }]) {
    assertEqual(await codeOf(fromPhotos(answer)), "noRecipe", JSON.stringify(answer));
    assertEqual(await codeOf(fromText(answer)), "noRecipes", JSON.stringify(answer));
  }
});

test("TW-41: with a book, each recipe of the page names its own page in the tips", async () => {
  const answer = { recipes: [dish("Soup", { page: 45 }), dish("Stew", { page: "46" }), dish("Pie")] };
  assertDeepEqual((await fromPhotos(answer, { book: "Simple" })).map((r) => r.tips), ["Source: Simple, p. 45.", "Source: Simple, p. 46.", "Source: Simple."]);
  assertDeepEqual((await fromPhotos(answer)).map((r) => r.tips), ["", "", ""], "ohne Buch keine Quelle");
});
