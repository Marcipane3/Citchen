// Tests: v2.15.3 — Einkaufsliste: EINE Regel „derselbe Artikel?“ (T5) + Lager schlägt 🛒 (T6).
// FR-01 („Ingwer taucht von selbst und mehrfach auf“) mit echten Zeilen aus den Basis-Rezepten.
// Rein: shopping/logic.js, listMerge.js, friendMerge.js — kein DOM/IndexedDB/Netz.
// Namen der Fälle wie in qa/findings/test-warden.md (TW-09, TW-10, FR01.*) und bug-hunter.md (BH-04…10).
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import {
  needsBuying, inStockMatch, aggregateIngredients, mergeItems, itemLabel, sameKey, findSame,
  addOne, addAmount, badgeOf, splitLine, stripNote, addSummary, dropStaleIng,
} from "../src/features/shopping/logic.js";
import { syncStep, foldSameItems } from "../src/features/shopping/listMerge.js";
import { applyFriendItems } from "../src/features/shopping/friendMerge.js";
import { parseIngredient } from "../src/data/derive.js";
import { buildIndex, bilingualIndex, searchIngredients, matchLine, isNear } from "../src/data/ingredientMatch.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const R = JSON.parse(readFileSync(join(__dirname, "..", "data", "rezepte.snapshot.json"), "utf8")).recipes;

const NOW = "2026-10-26T10:00:00.000Z";
const at = (min) => new Date(Date.parse(NOW) + min * 60000).toISOString();
const recipe = (id, ingredients) => ({ id, name: id, category: "Vegetarische Hauptgerichte", ingredients });
const live = (items, name) => items.filter((x) => !x.deleted && (!name || sameKey(x.nameDe || x.name) === sameKey(name)));
let n = 0;
const nextId = () => "li-t" + String(++n).padStart(4, "0");
/** Zeilen mit Sync-Feldern, wie sie auf der Liste liegen. */
const onList = (items, t = at(0)) => items.map((x) => ({ id: nextId(), updated: t, author: "local", deleted: false, ...x }));

/* ============================================================
   T6 — Lager schlägt 🛒 (BH-04)
   ============================================================ */

test("T6 / BH-04: Lager schlägt 🛒 — „1 Stück Ingwer 🛒“ mit Ingwer im Lager wird nicht gekauft", () => {
  assert(!needsBuying("1 Stück Ingwer 🛒", { recipeUsesMarkers: true, inStock: ["Ingwer"] }));
  assert(needsBuying("1 Stück Ingwer 🛒", { recipeUsesMarkers: true, inStock: ["Reis"] }), "anderes im Lager → kaufen");
  assert(needsBuying("1 Stück Ingwer 🛒", { recipeUsesMarkers: true }), "ohne Lager-Angabe wie bisher");
});

test("T6: Lager-Abgleich auf ganze Wörter — kein „Ei“ in „Reis“, kein „Ingwer“ in „Ingwerpulver“", () => {
  assert(!inStockMatch("Reis", ["Ei"]));
  assert(!inStockMatch("Ingwerpulver", ["Ingwer"]));
  assert(!inStockMatch("Kokosmilch", ["Milch"]));
  assert(inStockMatch("Eier", ["Eier"]));
  assert(inStockMatch("rote Zwiebel", ["Zwiebeln"]), "Einzahl/Mehrzahl");
  assert(inStockMatch("Zwiebeln", ["Zwiebel"]), "Mehrzahl/Einzahl");
  assert(inStockMatch("Mehl", ["Mehl (405)"]), "Klammerzusatz im Lager");
  assert(inStockMatch("Ingwer, gerieben", ["Ingwer"]), "Zubereitungs-Zusatz zählt nicht");
});

test("T6: Thai-Curry → Liste mit Ingwer im Lager → kein Ingwer, übersprungen gezählt", () => {
  const thai = R.find((r) => r.ingredients.includes("1 Stück Ingwer 🛒"));
  const without = aggregateIngredients([thai]);
  const withStock = aggregateIngredients([thai], { inStock: ["Ingwer"] });
  assert(without.items.some((x) => x.nameDe === "Ingwer"), "ohne Lager steht Ingwer drauf");
  assert(!withStock.items.some((x) => x.nameDe === "Ingwer"), "mit Ingwer im Lager nicht");
  assertEqual(withStock.skipped, without.skipped + 1);
});

/* ============================================================
   T5 — derselbe Artikel (TW-09, FR01.*)
   ============================================================ */

test("T5: sameKey — Zusatz und Klammer zählen nicht, Einzahl = Mehrzahl, Beschreibung schon", () => {
  assertEqual(sameKey("Ingwer, gerieben"), sameKey("Ingwer"));
  assertEqual(sameKey("Ingwer (ca. 3 cm)"), sameKey(" ingwer "));
  assertEqual(sameKey("Zwiebel"), sameKey("Zwiebeln"));
  assert(sameKey("passierte Tomaten") !== sameKey("Tomaten"), "„passierte Tomaten“ sind etwas anderes");
  assert(sameKey("Ingwerpulver") !== sameKey("Ingwer"));
  assertEqual(stripNote("Salz, Pfeffer"), "Salz, Pfeffer", "zwei Nomen: nichts abschneiden");
  assertEqual(stripNote("Petersilie, fein gehackt"), "Petersilie");
});

test("T5 / FR01.oneRowPerIngredient: „Ingwer, gerieben“ + 5× „Ingwer“ → EINE Zeile, 6 Stück", () => {
  const recipes = [recipe("a", ["1 Stück Ingwer, gerieben 🛒"]), ...[1, 2, 3, 4, 5].map((i) => recipe("r" + i, ["1 Stück Ingwer 🛒"]))];
  const { items } = aggregateIngredients(recipes);
  assertEqual(items.length, 1);
  assertEqual(items[0].nameDe, "Ingwer", "ohne „, gerieben“");
  assertEqual(items[0].amount, 6);
  assertEqual(items[0].unit, "Stück");
  assertEqual(items[0].sources.length, 6);
});

test("T5 / FR01 mit den echten Basis-Rezepten: alle 7 Ingwer-Rezepte → 1× Ingwer (+ Ingwerpulver separat)", () => {
  const ing = R.filter((r) => r.ingredients.some((i) => /Ingwer/.test(i)));
  assertEqual(ing.length, 7);
  const { items } = aggregateIngredients(ing);
  const rows = items.filter((x) => /ingwer/i.test(x.nameDe)).map((x) => x.nameDe).sort();
  assertDeepEqual(rows, ["Ingwer", "Ingwerpulver"]);
  assertEqual(itemLabel(items.find((x) => x.nameDe === "Ingwer")), "6 pieces Ingwer");
});

test("T5 / FR01.unitVariants: cm, Daumen, ohne Menge, TL, Klammer → alles derselbe Artikel „Ingwer“", () => {
  const lines = ["2 cm Ingwer 🛒", "1 Daumen Ingwer 🛒", "Ingwer 🛒", "1 TL Ingwer, frisch gerieben 🛒", "1 Stück Ingwer (ca. 3 cm) 🛒"];
  for (const l of lines) assertEqual(sameKey(parseIngredient(l).item), "ingwer", l);
  const { items } = aggregateIngredients([recipe("a", lines)]);
  assertEqual(items.length, 1, "eine Zeile");
  assertEqual(itemLabel(items[0]), "2 cm + 1 Daumen + 1 tsp + 1 piece Ingwer");
});

test("T5 / BH-09 / FR01.twoIngredientsInOneLine: „Nelken, Ingwerpulver“ → zwei Artikel; „1,5 kg“ bleibt ganz", () => {
  assertDeepEqual(splitLine("½ TL gemahlene Nelken 🛒, 1 TL Ingwerpulver 🛒"), ["½ TL gemahlene Nelken 🛒", "1 TL Ingwerpulver 🛒"]);
  assertDeepEqual(splitLine("0,5 TL gemahlene Nelken , 1 TL Ingwerpulver 🛒"), ["0,5 TL gemahlene Nelken 🛒", "1 TL Ingwerpulver 🛒"], "🛒 am Ende gilt für beide");
  assertDeepEqual(splitLine("1,5 kg Mehl 🛒"), ["1,5 kg Mehl 🛒"]);
  assertDeepEqual(splitLine("Salz, Pfeffer"), ["Salz, Pfeffer"]);
  const { items } = aggregateIngredients([recipe("a", ["½ TL gemahlene Nelken 🛒, 1 TL Ingwerpulver 🛒"])]);
  assertDeepEqual(items.map((x) => x.nameDe).sort(), ["Ingwerpulver", "gemahlene Nelken"]);
});

test("T5 (Marcel ✓): Kachel-Tipp auf „Ingwer“ zählt in die Rezept-Zeile „2 Stück Ingwer“ → 3 Stück, eine Zeile", () => {
  const items = onList([{ name: "Ingwer", nameDe: "Ingwer", amount: 2, unit: "Stück", cat: "Gemüse", icon: "🫚", qty: 1, done: true }]);
  const row = addOne(items, { name: "Ingwer", cat: "Gemüse", icon: "🫚" }, { now: at(1), id: nextId() });
  assertEqual(items.length, 1);
  assert(row === items[0], "dieselbe Zeile");
  assertEqual(itemLabel(row), "3 pieces Ingwer");
  assertEqual(row.done, false, "wieder offen");
  assertEqual(row.updated, at(1));
  assertEqual(badgeOf(row), "3", "BH-06/UX-11: das Badge zeigt genau diese Zeile");
});

test("T5: Kachel auf eine Gramm-Zeile → dieselbe Zeile, „200g + 1 Ingwer“; Badge = Stückzahl", () => {
  const items = onList([{ name: "Ingwer", amount: 200, unit: "g", cat: "Gemüse", qty: 1, done: false }]);
  assertEqual(badgeOf(items[0]), "✓", "nur Gramm → ✓");
  addOne(items, { name: "Ingwer" }, { now: at(1), id: nextId() });
  assertEqual(items.length, 1);
  assertEqual(itemLabel(items[0]), "200g + 1 Ingwer");
  assertEqual(badgeOf(items[0]), "1");
});

test("T5 / FR01.recipeThenCatalogThenFriend: Rezept, Kachel, Freund → EINE offene Zeile, keine fr-Zeile", () => {
  const { items: agg } = aggregateIngredients([recipe("a", ["1 Stück Ingwer 🛒"])]);
  let list = mergeItems([], agg, at(0)).map((x) => ({ id: "li-r", author: "local", deleted: false, ...x }));
  addOne(list, { name: "Ingwer" }, { now: at(1), id: nextId() });
  list = applyFriendItems(list, [{ id: "u1", name: "Ingwer", author: "Anna" }], { now: at(2) }).items;
  assertEqual(live(list).length, 1);
  assert(!list.some((x) => x.id.startsWith("fr-")), "kein neuer Freundes-Artikel");
  assertEqual(itemLabel(list[0]), "3 pieces Ingwer");
});

test("T5 / BH-07 / FR01.mergeItems.tombstoneBeforeLive: Tombstone + offene Zeile → die offene wird erhöht", () => {
  const existing = onList([
    { name: "Ingwer", nameDe: "Ingwer", amount: 1, unit: "Stück", qty: 1, done: false, deleted: true },
    { name: "Ingwer", nameDe: "Ingwer", amount: 1, unit: "Stück", qty: 1, done: false },
  ]);
  const out = mergeItems(existing, [{ name: "Ingwer", nameDe: "Ingwer", amount: 1, unit: "Stück", qty: 1, done: false, sources: ["x"] }], at(1));
  assertEqual(live(out).length, 1);
  assertEqual(live(out)[0].id, existing[1].id);
  assertEqual(live(out)[0].amount, 2);
  assertEqual(out.find((x) => x.id === existing[0].id).deleted, true, "Tombstone bleibt gelöscht");
});

test("T5 / FR01.mergeItems.idempotentRepeat: dasselbe Rezept zweimal → gleich viele Zeilen (Menge doppelt)", () => {
  const r = R.find((x) => x.ingredients.includes("1 Stück Ingwer, gerieben 🛒"));
  const { items } = aggregateIngredients([r]);
  const once = mergeItems([], items, at(0));
  const twice = mergeItems(once, items, at(1));
  assertEqual(twice.length, once.length);
});

test("T5 / DG-12 / FR01.friend.replayAfterDelete: derselbe Vorschlag nochmal (seen verloren) → keine doppelte id", () => {
  const first = applyFriendItems([], [{ id: "u1", name: "Hafermilch" }], { now: at(0) }).items;
  first[0].deleted = true;                                 // Marcel löscht ihn
  const again = applyFriendItems(first, [{ id: "u1", name: "Hafermilch" }], { now: at(1), seen: [] });
  const ids = again.items.map((x) => x.id);
  assertEqual(new Set(ids).size, ids.length, "ids eindeutig");
  assertEqual(live(again.items).length, 0, "bleibt gelöscht");
  assertEqual(again.added, 0);
});

test("T5: andere Einheiten in einer Zeile — addAmount summiert gleiche Art, „Stück“ = keine Einheit", () => {
  const row = { name: "Joghurt", amount: 200, unit: "g", qty: 1 };
  addAmount(row, 2, "EL");
  addAmount(row, 100, "g");
  assertEqual(itemLabel(row), "300g + 2 tbsp Joghurt");
  const count = { name: "Zitronen", amount: null, unit: null, qty: 1 };
  addAmount(count, 2, "Stück");
  assertEqual(count.qty, 3, "Zählzeile bleibt Zählzeile (mit +/−)");
  assertEqual(count.amount, null);
});

/* ============================================================
   T5 / BH-08 — zwei Geräte, derselbe Artikel (FR01.sync.sameKeyDifferentIdMerge)
   ============================================================ */

test("T5 / BH-08: Marcel und Partner fügen beide Ingwer hinzu → nach dem Abgleich EINE Zeile (2 Stück); 2. Abgleich schreibt nicht", () => {
  const A = [{ id: "li-b", name: "Ingwer", nameDe: "Ingwer", amount: 1, unit: "Stück", qty: 1, done: false, updated: at(1), author: "local", deleted: false }];
  const B = [{ id: "li-a", name: "Ingwer", amount: null, unit: null, qty: 1, done: false, updated: at(2), author: "local", deleted: false }];
  const first = syncStep(A, B, at(3));
  assertEqual(live(first.merged).length, 1);
  const row = live(first.merged)[0];
  assertEqual(row.id, "li-a", "kleinste id bleibt — jedes Gerät wählt dieselbe");
  assertEqual(itemLabel(row), "Ingwer");
  assertEqual(row.qty, 2);
  assertEqual(first.merged.find((x) => x.id === "li-b").deleted, true, "die andere wird Tombstone (erreicht den Partner)");
  const second = syncStep(first.merged, first.merged, at(4));
  assert(!second.writeRemote && !second.writeLocal, "stabil");
  // Das andere Gerät faltet unabhängig genauso → beide landen beim selben Stand.
  const other = syncStep(B, A, at(5));
  assertEqual(live(other.merged)[0].id, "li-a");
  assertEqual(live(other.merged)[0].qty, 2);
});

test("T5: abgehakt und offen werden nicht zusammengelegt (gekauft ≠ noch zu kaufen)", () => {
  const items = onList([
    { name: "Milch", qty: 1, done: true, amount: null, unit: null },
    { name: "Milch", qty: 1, done: false, amount: null, unit: null },
  ]);
  assertEqual(foldSameItems(items, at(1)).filter((x) => !x.deleted).length, 2);
});

test("T5 / FR01.invariant.noDuplicateIds: Rezept → Kachel → Freund → zweites Gerät → Abgleich: ids eindeutig, je Artikel eine offene Zeile", () => {
  const ing = R.filter((r) => r.ingredients.some((i) => /Ingwer/.test(i)));
  const check = (items, step) => {
    const ids = items.map((x) => x.id);
    assertEqual(new Set(ids).size, ids.length, `${step}: ids eindeutig`);
    const keys = items.filter((x) => !x.deleted).map((x) => sameKey(x.nameDe || x.name) + (x.done ? "✓" : ""));
    assertEqual(new Set(keys).size, keys.length, `${step}: je Artikel eine offene Zeile`);
  };
  let A = mergeItems([], aggregateIngredients(ing.slice(0, 4)).items, at(0)).map((x) => ({ id: nextId(), author: "local", deleted: false, ...x }));
  check(A, "Rezepte");
  addOne(A, { name: "Ingwer" }, { now: at(1), id: nextId() });
  check(A, "Kachel");
  A = applyFriendItems(A, [{ id: "u1", name: "Ingwer" }, { id: "u2", name: "Zitronen" }], { now: at(2) }).items;
  check(A, "Freund");
  let B = mergeItems([], aggregateIngredients(ing.slice(3)).items, at(3)).map((x) => ({ id: nextId(), author: "local", deleted: false, ...x }));
  addOne(B, { name: "Zitronen" }, { now: at(4), id: nextId() });
  check(B, "Gerät B");
  const s1 = syncStep(A, B, at(5));
  check(s1.merged, "Abgleich A↔B");
  const s2 = syncStep(B, s1.merged, at(6));
  check(s2.merged, "Abgleich B");
  assertEqual(live(s2.merged, "Ingwer").length, 1);
});

/* ============================================================
   Smoke-Test über alle Basis-Rezepte (TW-13)
   ============================================================ */

test("TW-13: alle Basis-Rezepte → keine Zeile mit „, <Zahl>“ im Namen, keine 🛒 im Namen", () => {
  const { items } = aggregateIngredients(R);
  const bad = items.filter((x) => /,\s+\d/.test(x.nameDe) || /🛒/.test(x.nameDe));
  assertDeepEqual(bad.map((x) => x.nameDe), []);
  const keys = items.map((x) => sameKey(x.nameDe));
  assertEqual(new Set(keys).size, keys.length, "jede Zutat genau einmal");
});

test("T5: findSame bevorzugt die offene Zeile, sonst den Tombstone, sonst null", () => {
  const items = onList([
    { name: "Feta", qty: 1, done: false, amount: null, unit: null, deleted: true },
    { name: "Feta", qty: 2, done: false, amount: null, unit: null },
  ]);
  assertEqual(findSame(items, "feta").qty, 2);
  assertEqual(findSame([items[0]], "Feta").deleted, true);
  assertEqual(findSame(items, "Brot"), null);
});

/* ============================================================
   AR-16 / #175 — Zutaten-Stamm-Id (`ing`) als Schlüssel „dieselbe Zeile?“
   ============================================================ */
const MASTER_IDX = buildIndex(JSON.parse(readFileSync(join(__dirname, "..", "data", "ingredients.json"), "utf8")));
const liveRows = (items) => items.filter((x) => !x.deleted);

test("AR-16: „3 Knoblauchzehen 🛒“ + „1 Knoblauchzehe 🛒“ ergeben EINE Zeile, Menge 4", () => {
  const rs = [recipe("a", ["3 Knoblauchzehen 🛒"]), recipe("b", ["1 Knoblauchzehe 🛒"])];
  const { items } = aggregateIngredients(rs, { index: MASTER_IDX });
  assertEqual(items.length, 1);
  assertEqual(items[0].amount, 4);
  assert(items[0].ing, "Zeile hat ing");
  // zwei getrennte „Auf die Liste“-Läufe (Liste dazwischen gespeichert) ebenfalls
  let list = mergeItems([], aggregateIngredients([rs[0]], { index: MASTER_IDX }).items, at(1));
  list = mergeItems(list, aggregateIngredients([rs[1]], { index: MASTER_IDX }).items, at(2));
  assertEqual(liveRows(list).length, 1);
  assertEqual(liveRows(list)[0].amount, 4);
});

test("AR-16: eine Zeile ohne ing (alte Partner-Datei) faltet weiter per Name (sameKey)", () => {
  const old = onList([{ name: "Feta", nameDe: "Feta", qty: 1 }]);
  const out = mergeItems(old, [{ name: "feta", nameDe: "feta", amount: null, unit: null, qty: 1, ing: "feta" }], at(1));
  assertEqual(liveRows(out).length, 1);
  assertEqual(liveRows(out)[0].ing, "feta", "die Zeile bekommt ing");
});

test("AR-16: Tombstone einer id wird nicht wiederbelebt, solange eine offene Zeile dafür existiert", () => {
  const rows = onList([
    { name: "Knoblauchzehe", nameDe: "Knoblauchzehe", qty: 1, ing: "garlic", deleted: true },
    { name: "Knoblauchzehen", nameDe: "Knoblauchzehen", qty: 1, ing: "garlic" },
  ]);
  const out = mergeItems(rows, [{ name: "Knoblauchzehe", nameDe: "Knoblauchzehe", amount: 1, unit: null, qty: 1, ing: "garlic" }], at(1));
  assertEqual(liveRows(out).length, 1);
  assertEqual(out.filter((x) => x.deleted).length, 1, "Tombstone bleibt Tombstone");
});

test("AR-16: line without matcher hit folds by name only", () => {
  const { items } = aggregateIngredients([recipe("a", ["2 Zauberpulver 🛒", "1 Zauberpulver 🛒"])], { index: MASTER_IDX });
  assertEqual(items.length, 1);
  assertEqual(items[0].ing, undefined);
});

test("AR-16: aggregateIngredients without index behaves as before", () => {
  const rs = [recipe("a", ["3 Knoblauchzehen 🛒"]), recipe("b", ["1 Knoblauchzehe 🛒"])];
  const res = aggregateIngredients(rs);
  assert(res.items.every((i) => i.ing === undefined));
  assertDeepEqual(res, aggregateIngredients(rs, { index: null }));
});

test("AR-16: merged row keeps first name", () => {
  const rs = [recipe("a", ["3 Knoblauchzehen 🛒"]), recipe("b", ["1 Knoblauchzehe 🛒"])];
  const { items } = aggregateIngredients(rs, { index: MASTER_IDX });
  assertEqual(items[0].name, "Knoblauchzehen");
});

test("AR-16: foldSameItems führt zwei offene Zeilen mit gleicher ing zusammen", () => {
  const rows = onList([
    { id: "li-a", name: "Knoblauchzehen", qty: 1, ing: "garlic" },
    { id: "li-b", name: "Knoblauchzehe", qty: 1, ing: "garlic" },
  ]);
  const out = foldSameItems(rows, at(1));
  assertEqual(liveRows(out).length, 1);
});

test("AR-16: foldSameItems merges an open row with ing and an open row without ing of the same name", () => {
  // a1/a2 joinen nur über ing; b1 (ohne ing) hat den Namen von a1 → muss in dieselbe Gruppe.
  assert(sameKey("Knoblauchzehen") !== sameKey("Knoblauch"), "Namen müssen verschieden schlüsseln");
  const rows = onList([
    { id: "a1", name: "Knoblauchzehen", ing: "garlic", qty: 1 },
    { id: "a2", name: "Knoblauch", ing: "garlic", qty: 1 },
    { id: "b1", name: "Knoblauchzehen", qty: 1 },
  ]);
  const out = foldSameItems(rows, at(1));
  assertEqual(liveRows(out).length, 1);
  assertEqual(liveRows(out)[0].id, "a1");
  assertEqual(liveRows(out)[0].qty, 3);
});

test("AR-16: ing row and no-ing row fold the same way on both devices (syncStep)", () => {
  const A = onList([
    { id: "a1", name: "Knoblauchzehen", ing: "garlic", qty: 1 },
    { id: "a2", name: "Knoblauch", ing: "garlic", qty: 1 },
  ]);
  const B = onList([{ id: "b1", name: "Knoblauchzehen", qty: 1 }]);
  const x = syncStep(A, B, at(3));
  const y = syncStep(B, A, at(3));
  assertEqual(liveRows(x.merged).length, 1);
  assertEqual(liveRows(y.merged).length, 1);
  assertEqual(liveRows(x.merged)[0].id, liveRows(y.merged)[0].id);
  assertEqual(liveRows(x.merged)[0].qty, 3);
});

test("AR-16: foldSameItems survivor without ing takes the ing of the folded row", () => {
  const rows = onList([
    { id: "a1", name: "Knoblauchzehen", qty: 3 },
    { id: "b2", name: "Knoblauchzehen", ing: "garlic", qty: 1 },
  ]);
  const out = foldSameItems(rows, at(1));
  assertEqual(liveRows(out).length, 1);
  assertEqual(liveRows(out)[0].id, "a1");
  assertEqual(liveRows(out)[0].ing, "garlic");
  const list = mergeItems(out, [{ name: "Knoblauch", ing: "garlic", amount: 1 }], at(2));
  assertEqual(liveRows(list).length, 1);
});

test("AR-16: addSummary reports a row merged via ing", () => {
  const before = onList([{ id: "k1", name: "Knoblauchzehen", ing: "garlic", qty: 3 }]);
  const after = onList([{ id: "k1", name: "Knoblauchzehen", ing: "garlic", qty: 4 }]);
  const res = addSummary(before, after, [{ name: "Knoblauch", ing: "garlic" }]);
  assertEqual(res.length, 1);
  assertEqual(res[0].merged, true);
});

/* ============================================================
   #228 / DG-27 — Katalog-Kacheln speichern nameDe; Zeilen aus der früheren deutschen App haben keinen
   ============================================================ */
import { CATALOG, catName } from "../src/data/catalog.js";

const tile = (items, it, lang, sec = CATALOG[0]) => addOne(items, {
  name: lang === "en" ? catName(it) : it.name, nameDe: it.name, cat: sec.name, icon: it.icon,
}, { id: nextId(), now: at(1) });

test("#228: catalog tile in English stores nameDe", () => {
  const items = [];
  const row = tile(items, { name: "Vollkornbrot", en: "Whole-grain bread", icon: "🍞" }, "en");
  assertEqual(row.name, "Whole-grain bread");
  assertEqual(row.nameDe, "Vollkornbrot");
  const de = tile([], { name: "Vollkornbrot", en: "Whole-grain bread", icon: "🍞" }, "de");
  assert(!("nameDe" in de), "German tile: name already canonical, no nameDe");
});

test("#228: every catalog item gives the same list row in en and de", () => {
  for (const sec of CATALOG) for (const it of sec.items) {
    const items = [];
    tile(items, it, "en", sec); tile(items, it, "de", sec);
    const rows = items.filter((x) => !x.deleted);
    assertEqual(rows.length, 1, it.name + " must be one row");
    assertEqual(rows[0].qty, 2, it.name + " qty");
    const items2 = [];
    tile(items2, it, "de", sec); tile(items2, it, "en", sec);
    assertEqual(items2.length, 1, it.name + " (de first) must be one row");
  }
});

test("#228: English names that collapse to one key stay separate rows", () => {
  const items = [];
  const a = CATALOG.flatMap((s) => s.items).find((x) => x.name === "Nudeln (Fusilli)");
  const b = CATALOG.flatMap((s) => s.items).find((x) => x.name === "Pasta");
  tile(items, a, "en"); tile(items, b, "en");
  assertEqual(items.length, 2);
  assertDeepEqual(items.map((x) => x.nameDe || x.name).sort(), ["Nudeln (Fusilli)", "Pasta"]);
});

test("#228: badge finds the row added from the other language", () => {
  const items = [];
  const it = { name: "Vollkornbrot", en: "Whole-grain bread", icon: "🍞" };
  tile(items, it, "en");
  assert(findSame(items, it.name), "German key finds the English-added row");
});

test("#228: legacy English row merges with the German tile", () => {
  const items = onList([{ name: "Whole-grain bread", cat: "Brot & Backwaren", icon: "🍞", qty: 1, done: false, amount: null, unit: null }]);
  tile(items, { name: "Vollkornbrot", en: "Whole-grain bread", icon: "🍞" }, "de");
  assertEqual(items.length, 1);
  assertEqual(items[0].qty, 2);
  assertEqual(items[0].name, "Whole-grain bread", "other rows are not rewritten");
});

/* ============================================================
   #243–#247 — eine Zeile zu viel, eine Zeile zu wenig
   ============================================================ */
const translated = () => onList([{ name: "sweet potatoes", nameDe: "Süßkartoffeln", amount: 2, unit: null, qty: 1 }]);

test("#243: free text joins the translated recipe row", () => {
  const items = translated();
  addOne(items, { name: "sweet potatoes" }, { id: "x" });
  assertEqual(items.length, 1);
  assertEqual(items[0].amount, 3);
});

test("#243: a friend's suggestion joins the translated recipe row", () => {
  const { items } = applyFriendItems(translated(), [{ id: "f1", name: "Sweet potatoes", author: "Anna" }], { now: at(1) });
  assertEqual(live(items).length, 1);
  assertEqual(live(items)[0].amount, 3);
});

test("#243: free text prefers the row with that exact name over a translated one, and an open row over a deleted one", () => {
  const items = onList([{ name: "Pasta", nameDe: "Nudeln (Fusilli)", qty: 1 }, { name: "Pasta", qty: 1 }]);
  assertEqual(addOne(items, { name: "Pasta" }, { id: "x" }), items[1]);
  const gone = [...onList([{ name: "sweet potatoes", qty: 1, deleted: true }]), ...translated()];
  assertEqual(addOne(gone, { name: "sweet potatoes" }, { id: "x" }), gone[1]);
});

const names = (...lines) => aggregateIngredients(lines.map((l, i) => recipe("q" + i, [l])), { index: MASTER_IDX }).items.map((x) => x.nameDe);

test("#244: a word that changes the product keeps its own row", () => {
  assertDeepEqual(names("400 g passierte Tomaten 🛒", "3 Tomaten 🛒"), ["passierte Tomaten", "Tomaten"]);
  assertDeepEqual(names("50 g getrocknete Tomaten 🛒", "3 Tomaten 🛒"), ["getrocknete Tomaten", "Tomaten"]);
});

test("#244: a second ingredient in the line is never swallowed", () => {
  assertDeepEqual(names("50 g Puderzucker 🛒", "2 EL Puderzucker + Zitronensaft 🛒"), ["Puderzucker", "Zitronensaft"]); // #265: je Zutat eine Zeile
  assertDeepEqual(names("50 g Puderzucker 🛒", "2 EL Puderzucker oder Honig 🛒"), ["Puderzucker", "Puderzucker oder Honig"]);
});

test("#244: size, ripeness, cut and purpose still give one row", () => {
  assertEqual(names("2 reife Bananen 🛒", "1 große Banane 🛒", "3 Bananen 🛒").length, 1);
  assertEqual(names("1 Bund frische Petersilie 🛒", "2 EL gehackte Petersilie 🛒", "1 Bund Petersilie 🛒").length, 1);
  assertEqual(names("4 Scheiben Brot zum Servieren 🛒", "1 Brot 🛒").length, 1);
});

const orders = (rows) => [rows, [...rows].reverse(), [rows[1], rows[2], rows[0]].filter(Boolean)];

test("#245: same name with different ingredient ids folds into one row", () => {
  const rows = onList([{ id: "a", name: "Brot", ing: "bread", qty: 1 }, { id: "b", name: "Brot", ing: "bread-v2", qty: 1 }]);
  for (const o of [rows, [...rows].reverse()]) {
    const out = foldSameItems(o, at(1));
    assertDeepEqual(liveRows(out).map((x) => [x.id, x.ing, x.qty]), [["a", "bread", 2]]);
  }
});

test("#247: two ids and a row without id give the same result in every order", () => {
  const rows = onList([{ id: "a", name: "Tomaten", ing: "i1", qty: 1 }, { id: "b", name: "Tomaten", ing: "i2", qty: 1 }, { id: "c", name: "Tomaten", qty: 1 }]);
  for (const o of orders(rows)) {
    const out = foldSameItems(o, at(1));
    assertDeepEqual(liveRows(out).map((x) => [x.id, x.ing, x.qty]), [["a", "i1", 3]]);
  }
});

test("#247: a row can link two others; checked-off rows stay apart", () => {
  const rows = onList([{ id: "a", name: "Knoblauch", qty: 1 }, { id: "b", name: "Knoblauchzehen", ing: "garlic", qty: 1 }, { id: "c", name: "Knoblauch", ing: "garlic", qty: 1 }]);
  for (const o of orders(rows)) assertDeepEqual(liveRows(foldSameItems(o, at(1))).map((x) => [x.id, x.qty]), [["a", 3]]);
  const done = onList([{ id: "a", name: "Brot", ing: "bread", qty: 1 }, { id: "b", name: "Brot", ing: "bread", qty: 1, done: true }]);
  assertEqual(liveRows(foldSameItems(done, at(1))).length, 2);
});

test("#244: rows saved by an older version lose their wrong id, so Tomaten gets its own row", () => {
  const add = (list, line, t) => mergeItems(dropStaleIng(list, MASTER_IDX, t), aggregateIngredients([recipe("q", [line])], { index: MASTER_IDX }).items, t);
  for (const deleted of [false, true]) {
    let list = onList([{ name: "passierte Tomaten", nameDe: "passierte Tomaten", ing: "tomato", amount: 400, unit: "g", qty: 1, deleted }]);
    list = add(add(list, "100 g passierte Tomaten 🛒", at(1)), "4 Tomaten 🛒", at(2));
    assertDeepEqual(liveRows(list).map((x) => [x.nameDe, x.ing]), [["passierte Tomaten", "passata"], ["Tomaten", "tomato"]]); // #259: eigener Eintrag im Stamm
    assertEqual(liveRows(foldSameItems(list, at(3))).length, 2);
  }
});

test("#244: dropStaleIng leaves correct rows untouched and never restamps a deleted one", () => {
  const rows = onList([{ name: "Knoblauchzehen", ing: "garlic", qty: 1 }, { name: "passierte Tomaten", ing: "tomato", qty: 1, deleted: true }, { name: "passierte Tomaten", ing: "tomato", qty: 1 }]);
  const out = dropStaleIng(rows, MASTER_IDX, at(5));
  assertEqual(out[0], rows[0]);
  assertDeepEqual([out[1].ing, out[1].updated], [undefined, at(0)]);
  assertDeepEqual([out[2].ing, out[2].updated], [undefined, at(5)]);
  assertEqual(dropStaleIng(rows, null), rows);
});

test("#244: a note inside brackets keeps the id; peeled tomatoes are not fresh ones", () => {
  assertEqual(names("400 g Kichererbsen (Dose, abgetropft) 🛒", "1 Dose Kichererbsen 🛒").length, 1);
  assertEqual(names("800 g geschälte Tomaten 🛒", "4 Tomaten 🛒").length, 2);
});

test("#243: typed „Paprika“ is the vegetable, not the English row for paprika powder", () => {
  const items = onList([{ name: "paprika", nameDe: "Paprikapulver", amount: 1, unit: "TL", qty: 1 }]);
  addOne(items, { name: "Paprika" }, { id: "x" });
  assertEqual(items.length, 2);
});

test("#259: a similar product (near) has nutrition but never shares a row on the list", () => {
  assertDeepEqual(names("2 EL Rum 🛒", "2 EL Brandy 🛒"), ["Rum", "Brandy"]);
  assertEqual(names("2 Schalotten 🛒", "1 Schalotte 🛒").length, 1);
  for (const [line, near] of [["2 EL Rum", true], ["2 EL Brandy", false], ["3 Lammschultern", true], ["2 Dinge", false]]) assertEqual(isNear(line, MASTER_IDX), near, line);
  assertEqual(matchLine("2 EL Rum", MASTER_IDX)[0].ing, "brandy");
});

// Aus dem Review zu #259: Paare, die nicht in EINE Zeile gehören (sonst fehlt eines beim Einkauf).
const APART = `500 g weißer Spargel|500 g grüner Spargel
500 g frische Steinpilze|20 g getrocknete Steinpilze
100 ml Kondensmilch|1 Dose gezuckerte Kondensmilch
1 rote Chili|2 grüne Chilis
2 Peperoni|1 rote Chilischote
1 TL getrockneter Thymian|4 Thymianzweige
1 TL Rosmarin|2 Rosmarinzweige
200 g frische Cranberries|50 g getrocknete Cranberrys
100 g Hartweizengrieß|50 g Weichweizengrieß
1 Truthahn|300 g Putenbrust
1 Hokkaido-Kürbis|1 Muskatkürbis
500 g frische Sardinen|1 Dose Ölsardinen
100 g gebratene Schalotten|50 g Röstzwiebeln
1 Ente|2 Entenbrust
200 g Sellerie|2 Stangen Sellerie
20 g frische Kurkuma|1 TL Kurkumapulver
500 g Sauerkirschen|500 g frische Sauerkirschen
500 g Hähnchen|1 ganzes Hähnchen
100 g Fontina|100 g Taleggio
500 g Lammschulter|500 g Lammkeule`.split("\n").map((l) => l.split("|"));

test("#259: different products never share a row", () => {
  const off = APART.filter(([a, b]) => names(a + " 🛒", b + " 🛒").length !== 2);
  assertDeepEqual(off, []);
  assertEqual(names("2 Schalotten 🛒", "1 Bananenschalotte 🛒").length, 1);
  assertEqual(names("1 Bund frische Minze 🛒", "1 Bund Minze 🛒").length, 1);
});

test("#259: an id this ingredient list does not know yet is from a newer device: row unchanged, no new stamp", () => {
  const rows = onList([{ name: "Neuheit", ing: "future-id", qty: 1, done: true }]);
  assertEqual(dropStaleIng(rows, MASTER_IDX, at(5))[0], rows[0]);
});

// #272: je Paar zwei Produkte, auf Englisch und auf Deutsch.
const APART_272 = `200 g cod|200 g white fish
200 g Kabeljau|200 g Fischfilet
200 g Kabeljau|200 g Seelachs
200 g Kabeljau|200 g weißes Fischfilet
20 g dried porcini|20 g dried mushrooms
1 papaya|1 green papaya
1 Papaya|1 grüne Papaya
300 g risotto rice|250 g pudding rice
300 g arborio rice|250 g pudding rice
300 g carnaroli rice|250 g pudding rice
300 g Risottoreis|250 g Milchreis
200 g sour cream|200 g crème fraîche
200 g saure Sahne|200 g Schmand
200 g saure Sahne|200 g Crème fraîche
200 g Schmand|200 g Crème fraîche
50 g dried cranberries|200 g cranberries`.split("\n").map((l) => l.split("|"));

test("#272: cod and white fish keep their own rows, and so do the other similar pairs", () => {
  const master = JSON.parse(readFileSync(join(__dirname, "..", "data", "ingredients.json"), "utf8"));
  const index = bilingualIndex(buildIndex(master), buildIndex(master, "en"));
  const rows = (a, b) => aggregateIngredients([recipe("a", [a + " 🛒"]), recipe("b", [b + " 🛒"])], { index }).items.length;
  assertDeepEqual(APART_272.filter(([a, b]) => rows(a, b) !== 2), []);
  assertEqual(rows("200 g cod", "200 g Kabeljau"), 1, "derselbe Fisch bleibt eine Zeile");
  for (const [a, b] of [["200 g sour cream", "100 g soured cream"], ["200 g crème fraîche", "100 g creme fraiche"], ["300 g risotto rice", "200 g Risottoreis"], ["300 g risotto rice", "200 g arborio rice"],
    ["200 g white fish", "200 g Fischfilet"], ["1 green papaya", "1 grüne Papaya"]]) assertEqual(rows(a, b), 1, a + " = " + b);
  for (const [q, id] of [["white fish", "white-fish"], ["creme fr", "creme-fraiche"], ["risotto", "risotto-rice"]]) assertEqual(searchIngredients(master, q, "en")[0]?.id, id, "Vorschlag für " + q);
  for (const [, b] of APART_272) assert(matchLine(b, index)[0].ing, b + " hat weiter Nährwerte");
});
