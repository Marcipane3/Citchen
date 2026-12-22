// Tests: #194 — Einkaufsgänge, Katalog und Vorrat auf Englisch (D8). Rein, kein DOM.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { CATALOG, SECTION_ORDER, ingMatchCat, itemIcon, catName, sectionLabel, catTiles, setMasterLookup } from "../src/data/catalog.js";
import { aisleLookup, buildIndex } from "../src/data/ingredientMatch.js";
import { readFileSync } from "node:fs";
import { sameKey, findSame, addOne, needsBuying, formatListAsText } from "../src/features/shopping/logic.js";
import { DEFAULT_PANTRY, PANTRY_CATEGORIES, pantryLabel, pantryCatLabel, getInStockNames } from "../src/features/lager/logic.js";

test("every catalog section and item has an en name", () => {
  for (const sec of CATALOG) {
    assert(sec.en && sec.en.trim(), "Gang ohne en: " + sec.name);
    for (const it of sec.items) assert(it.en && it.en.trim(), "Artikel ohne en: " + it.name);
  }
  assertEqual(sectionLabel("Aus Rezepten", "en"), "From recipes");
  assertEqual(sectionLabel("Sonstiges", "en"), "Other");
  assertEqual(sectionLabel("Gemüse", "de"), "Gemüse");
});

test("matching accepts both languages: onions = Zwiebeln, garlic icon", () => {
  assertEqual(ingMatchCat("2 onions").cat, ingMatchCat("2 Zwiebeln").cat);
  assertEqual(ingMatchCat("2 onions").cat, "Gemüse");
  assertEqual(itemIcon("garlic"), "🧄");
  assertEqual(ingMatchCat("coconut milk").cat, "Konserven & Vorrat", "längster Treffer: Kokosmilch statt Milch");
  assertEqual(ingMatchCat("1 steak"), null, "„tea“ trifft nicht „steak“");
});

test("catalog tiles are shown in English once per name", () => {
  const dairy = CATALOG.find((s) => s.name === "Milch & Eier");
  const names = catTiles(dairy, "en").map((it) => catName(it, "en"));
  assert(names.includes("Milk") && names.includes("Eggs"));
  assertEqual(new Set(names.map((n) => n.toLowerCase())).size, names.length);
  const fruit = CATALOG.find((s) => s.name === "Obst");
  assertEqual(catTiles(fruit, "en").filter((it) => /^apples?$/i.test(catName(it, "en"))).length, 1);
  assertEqual(catName(dairy.items[0], "de"), "Milch");
});

test("adding onions while Zwiebeln is open does not create a second row", () => {
  assertEqual(sameKey("onions"), sameKey("Zwiebeln"));
  assertEqual(sameKey("Onion"), sameKey("Zwiebeln"));
  const items = [{ id: "a", name: "Zwiebeln", cat: "Gemüse", qty: 1, done: false }];
  assert(findSame(items, "onions"));
  const out = addOne(items, { name: "Onions", cat: "Gemüse", icon: "🧅" }, { id: "b" });
  assert(out === items || items.filter((x) => !x.deleted).length === 1, "keine zweite Zeile");
});

test("aisle order is unchanged and section labels exist for all of it", () => {
  assertEqual(SECTION_ORDER.length, 16);
  assertEqual(SECTION_ORDER[0], "Gemüse");
  for (const s of SECTION_ORDER) assert(sectionLabel(s, "en"), s);
});

test("staples show in English but stored state and needsBuying stay German", () => {
  assertEqual(pantryLabel("Rote Bohnen", "en"), "Kidney beans");
  assertEqual(pantryLabel("Mehl (405)", "en"), "Flour (type 405)");
  assertEqual(pantryLabel("Rote Bohnen", "de"), "Rote Bohnen");
  assertEqual(pantryLabel("Meine Soße", "en"), "Meine Soße", "eigene Artikel bleiben");
  for (const p of DEFAULT_PANTRY) assert(pantryLabel(p.name, "en") !== undefined && /^[\x20-\x7e]+$/.test(pantryLabel(p.name, "en")), p.name);
  for (const c of PANTRY_CATEGORIES) assert(/^[A-Za-z ]+$/.test(pantryCatLabel(c, "en")), c);
  assert(getInStockNames(DEFAULT_PANTRY, []).includes("Rote Bohnen"), "gespeichert deutsch");
  assert(!needsBuying("200 g Rote Bohnen", { recipeUsesMarkers: false }), "deutsche Rezeptzeile weiter Vorrat");
});

test("share text uses English aisle headers on request", () => {
  const items = [{ name: "Milk", cat: "Milch & Eier", qty: 1, done: false }];
  assert(formatListAsText(items, "en").includes("Dairy & eggs"));
  assert(formatListAsText(items).includes("Milch & Eier"));
});

test("#259: aisle and icon come from the ingredient list where the catalogue has nothing or something shorter", () => {
  const of = (x) => { const m = ingMatchCat(x); return m && `${m.icon} ${m.cat}`; };
  assertEqual(of("Granatapfelsirup"), "🍎 Obst"); // nur Katalog: „Apfel“ steckt im Wort
  const before = ["Tomaten", "125g Butter (kalt), 2 EL kaltes Wasser", "2 onions"].map(of);
  const master = JSON.parse(readFileSync(new URL("../data/ingredients.json", import.meta.url), "utf8"));
  setMasterLookup(aisleLookup(buildIndex(master), buildIndex(master, "en")));
  try {
    assertDeepEqual(["Granatapfelsirup", "pomegranate molasses", "Chilipaste", "Sumach"].map(of),
      ["🫗 Konserven & Vorrat", "🫗 Konserven & Vorrat", "🌶️ Konserven & Vorrat", "🌶️ Gewürze & Öl"]);
    assertDeepEqual(["Tomaten", "125g Butter (kalt), 2 EL kaltes Wasser", "2 onions"].map(of), before);
    assertEqual(of("Zauberstab"), null);
  } finally { setMasterLookup(null); }
  assertEqual(of("Granatapfelsirup"), "🍎 Obst"); // nur Katalog: „Apfel“ steckt im Wort
});
