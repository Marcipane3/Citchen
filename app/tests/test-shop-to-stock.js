// Tests: QW-5 — abgehakte Frischware der Einkaufsliste kommt mit einem Tipp in die Kühlschrankliste.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { boughtFresh, aggregateIngredients, addOne } from "../src/features/shopping/logic.js";
import { stockFridge, unstockFridge, seedPantry, fridgeLabel } from "../src/features/lager/logic.js";
import { cookNow } from "../src/features/cookbook/cooknow.js";
import { buildIndex, bilingualIndex } from "../src/data/ingredientMatch.js";

const master = JSON.parse(readFileSync(new URL("../data/ingredients.json", import.meta.url), "utf8"));
const index = bilingualIndex(buildIndex(master), buildIndex(master, "en"));
let n = 0;
const row = (name, cat, extra = {}) => ({ id: "s" + ++n, name, cat, icon: "🛒", qty: 1, done: true, amount: null, unit: null, deleted: false, ...extra });
const names = (rows) => boughtFresh(rows).map((x) => x.name).join();

test("QW-5: only ticked-off fresh food is offered; pantry goods, household items, open and deleted rows are not", () => {
  assertEqual(names([
    row("Carrots", "Gemüse"), row("Milk", "Milch & Eier"), row("Bread", "Brot & Backwaren"),
    row("Rice", "Nudeln, Reis & Co."), row("Soap", "Haushalt & Drogerie"), row("Frozen peas", "Tiefkühl"),
    row("Apples", "Obst", { done: false }), row("Feta", "Käse", { deleted: true }),
  ]), "Carrots,Milk,Bread");
});

test("QW-5: canned, dried and powdered food in a fresh aisle stays out", () => {
  assertEqual(names([
    row("tuna", "Fleisch & Fisch", { amount: 2, unit: "can" }), row("Thunfisch (Dose)", "Fleisch & Fisch"),
    row("Ingwerpulver", "Gemüse"), row("frozen spinach", "Gemüse"), row("Orangensaft", "Obst"), row("salmon", "Fleisch & Fisch"),
  ]), "salmon");
});

test("QW-5: typed items are recognised by name, unknown ones stay on the list", () => {
  assertEqual(names([row("oat milk", "Sonstiges"), row("Karotten", "Sonstiges"), row("birthday candles", "Sonstiges"), row("spaghetti", "Sonstiges")]), "oat milk,Karotten");
});

test("QW-5: the amount goes along, a general symbol does not", () => {
  const [a, b, c, d] = boughtFresh([
    row("chicken", "Fleisch & Fisch", { amount: 500, unit: "g", icon: "🍗" }), row("Lemons", "Obst", { qty: 3 }), row("Milk", "Sonstiges", { icon: "📝" }),
    row("yogurt", "Milch & Eier", { amount: 200, unit: "g", more: [{ amount: 2, unit: "tbsp" }] }),
  ]);
  assertDeepEqual([a.menge, a.icon, b.menge, c.menge, c.icon, d.menge], ["500g", "🍗", "3", "", "", "200g + 2 tbsp"]);
});

test("QW-5: a leftover in the fridge is added to, not replaced, and no second row appears", () => {
  const { fridge } = stockFridge([{ name: "Karotten", menge: "200g", icon: "🥕" }, { name: "Milch", menge: "half full", icon: "" }],
    [{ name: "Carrots", menge: "500g", icon: "🥕" }, { name: "Milk", menge: "", icon: "🥛" }]);
  assertDeepEqual(fridge.map((f) => [f.name, f.menge]), [["Karotten", "200g + 500g"], ["Milch", "half full"]]);
});

test("QW-5: an amount never grows past what the move file carries (80 characters)", () => {
  const { fridge } = stockFridge([{ name: "Milch", menge: "x".repeat(78), icon: "" }], [{ name: "Milk", menge: "500ml", icon: "" }]);
  assertEqual(fridge[0].menge, "500ml");
});

test("QW-5: undo restores the fridge, but keeps what changed in stock since", () => {
  const start = [{ name: "Karotten", menge: "200g", icon: "🥕" }, { name: "Feta", menge: "", icon: "🧀" }];
  const { fridge, changes } = stockFridge(start, [{ name: "Carrots", menge: "500g", icon: "" }, { name: "Milk", menge: "", icon: "" }, { name: "Eggs", menge: "6", icon: "" }]);
  assertDeepEqual(unstockFridge(fridge, changes), start);
  const later = fridge.filter((f) => f.name !== "Karotten").map((f) => (f.name === "Eier" ? { ...f, menge: "4" } : f)); // Karotten verbraucht, Eier geändert
  assertDeepEqual(unstockFridge(later, changes).map((f) => f.name + f.menge), ["Feta", "Eier4"]);
});

test("QW-5: recipe → list → ticked off → stock makes the recipe cookable now", () => {
  const recipe = { id: "r", name: "Omelette", category: "Pasta & Nudeln", ingredients: ["3 eggs 🛒", "100 g feta 🛒", "2 tomatoes 🛒", "1 onion 🛒", "salt"] };
  const pantry = seedPantry();
  const list = aggregateIngredients([recipe], { index }).items.map((x, i) => ({ ...x, id: "i" + i, done: true }));
  assertEqual(cookNow([recipe], { pantry, fridge: [{ name: "Tofu" }], index }).rows.length, 0);
  const { fridge } = stockFridge([], boughtFresh(list));
  assertDeepEqual(cookNow([recipe], { pantry, fridge, index }).rows[0].missing, []);
});

test("QW-5: a catalogue tile is stored under its German name and shown in English", () => {
  const list = [];
  addOne(list, { name: "Bell pepper", nameDe: "Paprika", cat: "Gemüse", icon: "🫑" }, { id: "a" }).done = true;
  const { fridge } = stockFridge([], boughtFresh(list));
  assertEqual(fridge[0].name, "Paprika");
  assertEqual(fridgeLabel(fridge[0].name), "Bell pepper");
  assert(fridge[0].icon === "🫑");
});
