// Tests: #251 „Was kann ich jetzt kochen?“ — nur was im Lager steht zählt, höchstens 3 Rezepte, höchstens 2 fehlen.
import { test, assert, assertEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { cookNow, missingFor, isStockUntouched, keyboardInset, MAX_ROWS, MAX_MISSING } from "../src/features/cookbook/cooknow.js";
import { seedPantry, togglePantry, addPantryItem, getInStockNames } from "../src/features/lager/logic.js";
import { buildIndex, bilingualIndex } from "../src/data/ingredientMatch.js";

const json = (p) => JSON.parse(readFileSync(new URL("../data/" + p, import.meta.url), "utf8"));
const master = json("ingredients.json");
const index = bilingualIndex(buildIndex(master), buildIndex(master, "en"));
const starters = json("rezepte.snapshot.en.json").recipes;
const pantry = seedPantry();
const stock = (...fridge) => getInStockNames(pantry, fridge.map((name) => ({ name })));
const rec = (id, ingredients, rest = {}) => ({ id, name: id, category: "Pasta & Nudeln", ingredients, ...rest });
const fridge = (...names) => names.map((name) => ({ name }));

test("#251: missing names what is not in stock, not what the shopping list assumes", () => {
  assertEqual(missingFor(rec("a", ["200g spaghetti", "2 eggs", "1 onion 🛒", "Salt, pepper, oil"]), stock(), index).join(), "eggs,onion");
  assertEqual(missingFor(rec("a", ["200g spaghetti", "2 eggs", "1 onion 🛒"]), stock("Eier", "Zwiebel"), index).length, 0);
});

test("#251: German own recipes work the same", () => {
  assertEqual(missingFor(rec("a", ["200g Spaghetti", "2 Eier", "1 Zwiebel 🛒"]), stock("Eier"), index).join(), "Zwiebel");
});

test("#251: optional lines, water and olive oil (with oil at home) are never missing", () => {
  assertEqual(missingFor(rec("a", ["Parmesan (optional)", "500ml water", "2 tbsp olive oil", "200g rice"]), stock(), index).length, 0);
  const noOil = getInStockNames(togglePantry(pantry, "Öl"), []);
  assertEqual(missingFor(rec("a", ["2 tbsp olive oil"]), noOil, index).join(), "olive oil");
});

test("#251: something switched off in the pantry is missing", () => {
  const off = getInStockNames(togglePantry(pantry, "Reis"), []);
  assertEqual(missingFor(rec("a", ["200g rice"]), off, index).join(), "rice");
});

test("#251: at most 3 recipes, at most 2 missing, fewest missing first", () => {
  const list = [
    rec("three", ["1 leek", "1 celeriac", "1 fennel"]), rec("two", ["1 leek", "1 fennel"]),
    rec("none", ["200g rice"]), rec("one", ["200g rice", "1 leek"]), rec("two-b", ["1 leek", "1 celeriac"]),
  ];
  const { rows } = cookNow(list, { pantry, fridge: fridge("Butter"), index });
  assertEqual(rows.map((r) => r.id).join(), "none,one,two");
  assertEqual(rows[1].missing.join(), "leek");
  assertEqual([MAX_ROWS, MAX_MISSING].join(), "3,2");
});

test("#251: on a tie, what uses up the fridge wins, then favourites, then stars", () => {
  const list = [
    rec("plain", ["200g rice"]), rec("stars", ["200g rice"], { rating: 5 }), rec("fav", ["200g rice"], { favorite: true }),
    rec("fresh", ["200g rice", "2 eggs"]),
  ];
  assertEqual(cookNow(list, { pantry, fridge: fridge("Eier"), index }).rows.map((r) => r.id).join(), "fresh,fav,stars");
});

test("#251: doughs, sauces and sourdough starters are no answer; a recipe without ingredients neither", () => {
  const list = [rec("dough", ["500g flour"], { category: "Grundrezepte & Basissoßen" }), rec("starter", ["500g flour"], { category: "Sourdough & Sauerteig" }), rec("empty", [])];
  assertEqual(cookNow(list, { pantry, fridge: fridge("Eier"), index }).rows.length, 0);
});

test("#251: untouched stock (new install) or an empty one shows no recipes, only the link", () => {
  assert(isStockUntouched(pantry, []), "ab Werk");
  assert(isStockUntouched(pantry.map((p) => ({ ...p, on: false })), []), "alles aus");
  assert(!isStockUntouched(pantry, fridge("Eier")), "Kühlschrank gefüllt");
  assert(!isStockUntouched(togglePantry(pantry, "Reis"), []), "etwas abgewählt");
  assert(!isStockUntouched(addPantryItem(pantry, "Tahini", "Sonstiges"), []), "eigener Artikel");
  const now = cookNow(starters, { pantry, fridge: [], index });
  assert(now.untouched && !now.rows.length);
});

test("#251: starter recipes with a normal fridge fill the card, with or without the ingredient master", () => {
  const f = fridge("Eier", "Butter", "Milch", "Zwiebel", "Knoblauch", "Paprika", "Tomaten", "Karotten");
  assertEqual(cookNow(starters, { pantry, fridge: f, index }).rows.length, 3);
  assertEqual(cookNow(starters, { pantry, fridge: f, index: null }).rows.length, 3);
});

test("#251: a changed fridge, recipe or favourite is never answered from the cache", () => {
  const r = rec("a", ["2 eggs", "1 leek"]);
  const missing = (x, ...f) => cookNow([x], { pantry, fridge: fridge(...f), index }).rows[0].missing.join();
  assertEqual(missing(r, "Eier"), "leek");
  assertEqual(missing(r, "Lauch"), "eggs");
  assertEqual(missing({ ...r, ingredients: ["2 eggs", "1 fennel"] }, "Eier"), "fennel");
});

test("#251: keyboard height, also when the page is shifted; zooming in is not a keyboard", () => {
  assertEqual(keyboardInset(844, { height: 844, offsetTop: 0, scale: 1 }), 0);
  assertEqual(keyboardInset(844, { height: 508, offsetTop: 0, scale: 1 }), 336);
  assertEqual(keyboardInset(844, { height: 508, offsetTop: 336, scale: 1 }), 0);
  assertEqual(keyboardInset(844, { height: 422, offsetTop: 0, scale: 2 }), 0);
  assertEqual(keyboardInset(844, undefined), 0);
});
