// Tests: #323 — „Use soon“ und „What’s used up?“ nach dem Kochen.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { keepDays, daysIn, isDue, likelyGone } from "../src/features/lager/fresh.js";
import { addFridgeItem, mergeFridge, stockFridge, unstockFridge, takeOut, putBack, seedPantry } from "../src/features/lager/logic.js";
import { cookNow, fridgeUsedBy, stockCheck } from "../src/features/cookbook/cooknow.js";
import { rankIdeas } from "../src/features/planner/ideas.js";
import { buildIndex, bilingualIndex } from "../src/data/ingredientMatch.js";
import { parseMoveFile } from "../src/data/moveFile.js";

const master = JSON.parse(readFileSync(new URL("../data/ingredients.json", import.meta.url), "utf8"));
const index = bilingualIndex(buildIndex(master), buildIndex(master, "en"));
const TODAY = new Date(2026, 11, 30, 18);
const rec = (id, ingredients, rest = {}) => ({ id, name: id, category: "Pasta & Nudeln", ingredients, ...rest });
const names = (list) => list.map((f) => f.name).join();
const used = (lines, ...fridge) => fridgeUsedBy(rec("a", lines), fridge.map((name) => ({ name })), index).map((x) => x.item.name + (x.sure ? "" : "?")).join();
const starters = JSON.parse(readFileSync(new URL("../data/rezepte.snapshot.en.json", import.meta.url), "utf8")).recipes;

test("#323: an item without a date is never called old, a broken or future date neither", () => {
  for (const added of [undefined, "", "gestern", "2026-99-99", "2026-02-31", "0000-00-00", "2027-01-05"]) assert(!isDue({ name: "Lachs", added }, TODAY, index), String(added));
  assertEqual(daysIn({ name: "Lachs" }, TODAY), null);
});

test("#323: fish after a day, leaves after three, vegetables after five, onions after two weeks", () => {
  const due = (name, added) => isDue({ name, added }, TODAY, index);
  assert(due("Lachs", "2026-12-29") && !due("Lachs", "2026-12-30"));
  assert(due("Spinat", "2026-12-27") && !due("Spinat", "2026-12-28"));
  assert(due("Zucchini", "2026-12-25") && !due("Zucchini", "2026-12-26"));
  assert(due("Zwiebeln", "2026-12-16") && !due("Zwiebeln", "2026-12-17"));
});

test("#323: English and German names count the same; canned, frozen and unknown things never come up", () => {
  assertEqual(keepDays("spinach", index), keepDays("Spinat", index));
  for (const name of ["Thunfisch (Dose)", "TK-Spinat", "frozen peas", "Reis", "birthday candles"]) assertEqual(keepDays(name, index), Infinity, name);
  assertEqual(keepDays("Zucchini"), 5, "ohne Zutaten-Stamm zählt der Gang");
});

test("#323: every ingredient named in the exceptions exists", () => {
  const src = readFileSync(new URL("../src/features/lager/fresh.js", import.meta.url), "utf8");
  const ids = [...src.matchAll(/^ {2}\[(?:\d+|LONG|Infinity), "([^"]+)"\]/gm)].flatMap((m) => m[1].split(" "));
  assert(ids.length > 50);
  assertDeepEqual(ids.filter((id) => !index.byId.has(id)), []);
  assertEqual(new Set(ids).size, ids.length);
});

test("#323: buying again starts anew; a new amount or a photo scan of what is still there does not", () => {
  const old = [{ name: "Milch", menge: "1l", icon: "", added: "2026-12-01" }];
  assertDeepEqual(addFridgeItem(old, "Milk", "half full", "", "2026-12-30"), [{ ...old[0], menge: "half full" }]);
  assertEqual(addFridgeItem([{ name: "Milch" }], "Milk", "1l", "", "2026-12-30")[0].added, "2026-12-30");
  assertDeepEqual(mergeFridge(old, [{ name: "milk" }, { name: "Feta" }], "2026-12-30").map((f) => f.added), ["2026-12-01", "2026-12-30"]);
  const { fridge, changes } = stockFridge(old, [{ name: "Milk", menge: "1l", icon: "" }], "2026-12-30");
  assertEqual(fridge[0].added, "2026-12-30");
  assertDeepEqual(unstockFridge(fridge, changes), old);
  const pair = [{ name: "Milk", menge: "1l" }, { name: "Milch", menge: "500ml" }]; // aus der Zeit vor #226
  const again = stockFridge(pair, [{ name: "Milch", menge: "2l", icon: "" }], "2026-12-30");
  assertDeepEqual(unstockFridge(again.fridge, again.changes), pair);
  assert(!("added" in addFridgeItem([], "Feta")[0]));
});

test("#323: the date moves along to a new address, rubbish does not", () => {
  const { data } = parseMoveFile(JSON.stringify({ kind: "citchen-move", version: 1, data: { fridge: [{ name: "Feta", added: "2026-12-30" }, { name: "Milch", added: "<b>" }] } }));
  assertDeepEqual(data.fridge.map((f) => f.added), ["2026-12-30", undefined]);
});

test("#323: after cooking only fridge items from this dish are offered, in either language", () => {
  const fridge = ["Spinat", "Feta", "Karotten", "Zwiebeln"];
  assertEqual(used(["200g spaghetti", "300g spinach 🛒", "1/2 onion, diced", "Salt"], ...fridge), "Spinat,Zwiebeln");
  assertEqual(used(["300g Spinat", "150g Feta 🛒"], ...fridge), "Spinat,Feta");
  assertEqual(used(["500g chicken breast", "400g Rinderhack", "200g cherry tomatoes"], "Hähnchen", "Hackfleisch", "Tomaten"), "Hähnchen,Hackfleisch,Tomaten");
  assertEqual(used(["1 onion"], "Zwiebeln", "Onions"), "Zwiebeln", "eine alte englische Zeile gibt keinen zweiten Chip");
});

test("#323: optional things and alternatives are offered as a maybe, never preselected", () => {
  assertEqual(used(["Feta (optional)", "Honey 🛒 or banana for serving", "chives/parsley 🛒"], "Feta", "Bananen", "Petersilie"), "Feta?,Bananen?,Petersilie?");
  assertEqual(used(["150g feta", "extra feta (optional)"], "Feta"), "Feta");
});

test("#323: with the exact piece at home, the general one stays", () => {
  assertEqual(used(["200g cherry tomatoes", "500g ground beef"], "Tomaten", "Kirschtomaten", "Hackfleisch", "ground beef"), "Kirschtomaten,ground beef");
});

test("#323: a can or frozen food in the recipe never preselects the fresh item", () => {
  for (const line of ["1 can tomatoes", "1 Dose Tomaten", "400g Tomaten (Dose)", "2 cans of tomatoes"]) assertEqual(used([line], "Tomaten"), "Tomaten?", line);
  assertEqual(used(["200g spinach (frozen)"], "Spinat"), "Spinat?");
});

test("#323: the spice paprika never takes fresh peppers out of the stock", () => {
  assertEqual(used(["1 bell pepper"], "Paprika"), "Paprika");
  for (const line of ["2 rote Paprika", "200g Paprika", "½ Paprika"]) assertEqual(used([line], "Paprika"), "Paprika", line);
  for (const line of ["1 TL Paprika", "Salz, Pfeffer, Paprika", "paprika, salt, pepper"]) assert(used([line], "Paprika") !== "Paprika", line);
  assertEqual(used(["salt, pepper, oil, paprika"], "Paprika"), "");
  for (const r of starters.filter((x) => !x.ingredients.some((l) => /bell pepper/i.test(l)))) assertEqual(fridgeUsedBy(r, [{ name: "Paprika" }], index).length, 0, r.name);
});

test("#323: what one dish usually finishes is preselected, onions, eggs, butter and milk are not", () => {
  for (const name of ["Spinat", "Lachs", "Zucchini", "Feta", "Tofu"]) assert(likelyGone(name, index), name);
  for (const name of ["Zwiebeln", "Eier", "Butter", "Milch", "Parmesan", "Brot", "etwas", "rote Zwiebeln", "Bio-Eier", "saure Gurken", "Eingelegte Paprika", "roasted red peppers"]) assert(!likelyGone(name, index), name);
});

test("#323: take out and undo: same place, same data, and what was bought in between stays", () => {
  const start = [{ name: "Feta", menge: "200g" }, { name: "Milch", menge: "1l", added: "2026-12-20" }, { name: "Spinat", menge: "" }];
  const { fridge, taken } = takeOut(start, ["Feta", "Spinat"]);
  assertEqual(names(fridge), "Milch");
  assertDeepEqual(putBack(fridge, taken), start);
  assertDeepEqual(putBack([...fridge, { name: "Feta", menge: "neu" }], taken).map((f) => f.name + f.menge), ["Milch1l", "Fetaneu", "Spinat"]);
  assertDeepEqual(takeOut(start, []).fridge, start);
  const twice = [{ name: "Milk", menge: "1l" }, { name: "Feta" }, { name: "Milch", menge: "500ml" }]; // aus der Zeit vor #226
  const res = takeOut(twice, ["Milk"]);
  assertDeepEqual(putBack(res.fridge, res.taken), twice);
});

test("#323: dish cards and “What can I cook now?” prefer what should be used soon", () => {
  const same = { effort: "alltag", totalTime: 25 };
  const list = [rec("fennel", ["200g rice", "1 fennel"], same), rec("spinach", ["200g rice", "300g spinach"], same)];
  const wins = (added) => {
    const stock = { pantry: seedPantry(), fridge: [{ name: "Fenchel" }, { name: "Spinat", added }], index, today: TODAY };
    const check = stockCheck(stock);
    return {
      cards: Array.from({ length: 100 }, (_, seed) => rankIdeas(list, { index, check, today: TODAY, seed })[0].recipe.id).filter((id) => id === "spinach").length,
      now: cookNow(list, stock).rows[0], soon: check(list[1]).soon,
    };
  };
  const old = wins("2026-12-20"), fresh = wins("2026-12-30");
  assertDeepEqual([old.soon, fresh.soon], [["spinach"], []]);
  assertDeepEqual([old.now.id, old.now.soon, fresh.now.id], ["spinach", ["spinach"], "fennel"]);
  assert(old.cards > 85 && fresh.cards < 70, `${old.cards} / ${fresh.cards}`);
});
