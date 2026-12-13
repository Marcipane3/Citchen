// Tests: lager/logic.js — Vorrat (toggle/add/remove/group) + Kühlschrank
// (add/dedup/merge) + getInStockNames (Einkaufslisten-Subtraktion).
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import {
  seedPantry, togglePantry, addPantryItem, removePantryItem, groupPantry,
  addFridgeItem, removeFridgeItem, mergeFridge, getInStockNames, PANTRY_CATEGORIES,
  germanFridgeName, fridgeLabel,
} from "../src/features/lager/logic.js";
import { ingMatchCat } from "../src/data/catalog.js";
import { needsBuying } from "../src/features/shopping/logic.js";

test("seedPantry: Projektwissen-Defaults, alle on", () => {
  const p = seedPantry();
  assert(p.length >= 25);
  assert(p.every((x) => x.on === true));
  assert(p.some((x) => x.name === "Kichererbsen" && x.cat === "Konserven"));
  assert(p.some((x) => x.name === "Zimt" && x.cat === "Gewürze"));
});

test("togglePantry: schaltet nur den Treffer um (immutabel)", () => {
  const p = seedPantry();
  const t1 = togglePantry(p, "Reis");
  assertEqual(t1.find((x) => x.name === "Reis").on, false);
  assertEqual(p.find((x) => x.name === "Reis").on, true, "Original unverändert");
  assertEqual(togglePantry(t1, "Reis").find((x) => x.name === "Reis").on, true);
});

test("addPantryItem: custom hinzufügen, Duplikat ignorieren", () => {
  let p = seedPantry();
  const n = p.length;
  p = addPantryItem(p, "Tahin", "Sonstiges");
  assertEqual(p.length, n + 1);
  assert(p.find((x) => x.name === "Tahin").custom);
  p = addPantryItem(p, "reis", "Trockenwaren"); // Duplikat (case-insensitive)
  assertEqual(p.length, n + 1);
});

test("removePantryItem", () => {
  let p = addPantryItem(seedPantry(), "Tahin", "Sonstiges");
  p = removePantryItem(p, "Tahin");
  assert(!p.some((x) => x.name === "Tahin"));
});

test("groupPantry: nach Kategorien, leere weg, Reihenfolge", () => {
  const groups = groupPantry(seedPantry());
  assert(groups.length >= 4);
  assertEqual(groups[0].cat, PANTRY_CATEGORIES[0]);
  assert(groups.every((g) => g.items.length > 0));
});

test("addFridgeItem: hinzufügen + Dedup (neue Menge gewinnt)", () => {
  let f = [];
  f = addFridgeItem(f, "Feta", "200g");
  f = addFridgeItem(f, "Zucchini", "1 Stück");
  assertEqual(f.length, 2);
  f = addFridgeItem(f, "feta", "100g"); // Dedup
  assertEqual(f.length, 2);
  assertEqual(f.find((x) => x.name === "Feta").menge, "100g");
});

test("addFridgeItem: Icon wird gespeichert + bei Dedup aktualisiert (D1)", () => {
  let f = addFridgeItem([], "Zucchini", "1 Stück", "🥒");
  assertEqual(f[0].icon, "🥒");
  f = addFridgeItem(f, "zucchini", "", "🍆"); // Dedup → neues Icon gewinnt
  assertEqual(f.length, 1);
  assertEqual(f[0].icon, "🍆");
  f = addFridgeItem(f, "zucchini", "2 Stück", ""); // kein neues Icon → altes bleibt
  assertEqual(f[0].icon, "🍆");
});

test("mergeFridge: reicht Icons aus dem Scan/Katalog durch (D1)", () => {
  const f = mergeFridge([], [{ name: "Feta", menge: "200g", icon: "🧀" }]);
  assertEqual(f[0].icon, "🧀");
});

test("ingMatchCat: Katalog liefert Symbol für Frischware-Namen (D1)", () => {
  const m = ingMatchCat("Tomaten");
  assert(m && m.icon, "kein Treffer für Tomaten");
  assertEqual(m.icon, "🍅");
});

test("mergeFridge: mehrere Scan-Items zusammenführen", () => {
  const f = mergeFridge([{ name: "Milch", menge: "1L" }], [{ name: "Eier", menge: "6" }, { name: "milch", menge: "halb" }]);
  assertEqual(f.length, 2);
  assertEqual(f.find((x) => x.name === "Milch").menge, "halb");
});

test("removeFridgeItem", () => {
  const f = removeFridgeItem([{ name: "Feta", menge: "" }, { name: "Eier", menge: "" }], "Feta");
  assertDeepEqual(f.map((x) => x.name), ["Eier"]);
});

test("getInStockNames: Vorrat-on + alle Kühlschrank-Artikel", () => {
  const pantry = [{ name: "Reis", on: true }, { name: "Bulgur", on: false }];
  const fridge = [{ name: "Feta", menge: "200g" }];
  assertDeepEqual(getInStockNames(pantry, fridge), ["Reis", "Feta"]);
});

test("#226 germanFridgeName: englischer Katalogname wird deutsch gespeichert", () => {
  assertEqual(germanFridgeName("Ginger"), "Ingwer");
  assertEqual(germanFridgeName("Ingwer"), "Ingwer");
  assertEqual(germanFridgeName("Selbstgemachtes"), "Selbstgemachtes");
});

test("#226 addFridgeItem: Kachel 'Ginger' speichert 'Ingwer', DE↔EN erzeugt keine zweite Zeile", () => {
  let f = addFridgeItem([], "Ginger");
  assertDeepEqual(f.map((x) => x.name), ["Ingwer"]);
  f = addFridgeItem(f, "Ingwer");
  assertEqual(f.length, 1);
});

test("#226 Lager schlägt 🛒: englische Kachel stoppt den Einkauf von Ingwer", () => {
  const f = addFridgeItem([], "Ginger");
  const inStock = getInStockNames([], f);
  assert(!needsBuying("1 Stück Ingwer 🛒", { inStock }), "Ingwer im Kühlschrank darf nicht auf die Liste");
  const legacy = getInStockNames([], [{ name: "Ginger", menge: "" }]);
  assert(!needsBuying("1 Stück Ingwer 🛒", { inStock: legacy }), "alte englische Einträge zählen auch");
});

test("#226 fridgeLabel: Anzeige in Anzeigesprache, gespeichert bleibt Deutsch", () => {
  assertEqual(fridgeLabel("Ingwer", "en"), "Ginger");
  assertEqual(fridgeLabel("Ingwer", "de"), "Ingwer");
  assertEqual(fridgeLabel("Selbstgemachtes", "en"), "Selbstgemachtes");
});

test("#226 addFridgeItem: alte 'Ginger'-Zeile + 'Ingwer' → eine Zeile 'Ingwer', Menge bleibt", () => {
  const f = addFridgeItem([{ name: "Ginger", menge: "1 Stück" }], "Ingwer");
  assertEqual(f.length, 1);
  assertEqual(f[0].name, "Ingwer");
  assertEqual(f[0].menge, "1 Stück");
});

test("#226 fridgeLabel: alte 'Ginger'-Zeile erscheint deutsch als 'Ingwer'", () => {
  assertEqual(fridgeLabel("Ginger", "de"), "Ingwer");
});

test("#226 removeFridgeItem: 'Ingwer' entfernt auch alte 'Ginger'-Zeile", () => {
  assertEqual(removeFridgeItem([{ name: "Ginger", menge: "" }], "Ingwer").length, 0);
});
