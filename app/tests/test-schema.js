// Tests: schema.js — Kategorien, Validierung, ID-Vergabe, Defaults.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { changedFields, repairedFields, contentEdited, withOwnership, CATEGORIES, validateRecipe, validateCollection, makeIdFactory, withDefaults, isUserRecipe, RECIPE_FIELDS, PERSONAL_FIELDS } from "../src/data/schema.js";
import { readFileSync } from "node:fs";

test("CATEGORIES: exakt 16, exakte Strings (SCHEMA.md)", () => {
  assertEqual(CATEGORIES.length, 16);
  assertEqual(CATEGORIES[0], "Frühstück & Brunch");
  assertEqual(CATEGORIES[9], "Middle Eastern & Mediterran");
  assertEqual(CATEGORIES[15], "Grundrezepte & Basissoßen");
});

test("validateRecipe: gültiges Minimal-Rezept", () => {
  const r = { id: "r1", name: "Test", category: "Pasta & Nudeln" };
  const res = validateRecipe(r);
  assert(res.valid, res.errors.join("; "));
});

test("validateRecipe: volles v3-Rezept gültig", () => {
  const r = {
    id: "r2", name: "Voll", category: "Wochenend-Gerichte",
    time: "40 Min", servings: "~4", lastCooked: "Mai 2026",
    rating: 3, favorite: true, cookedCount: 2, image: "", photos: [{ id: "x", added: "2026-01-01" }],
    feedback: "", ingredients: ["1 Ei"], steps: ["Kochen."], tips: "Topping: Feta.",
    effort: "besonders", difficulty: "mittel", cuisine: "Italienisch",
    prepTime: 10, cookTime: 30, totalTime: 40, mealPrep: true, toTry: false,
    season: "Sommer", tags: ["bowl"],
  };
  const res = validateRecipe(r);
  assert(res.valid, res.errors.join("; "));
});

test("validateRecipe: falsche Kategorie abgelehnt", () => {
  const res = validateRecipe({ id: "r3", name: "X", category: "Desserts" });
  assert(!res.valid);
  assert(res.errors.some((e) => e.includes("category")));
});

test("validateRecipe: fehlender Name abgelehnt", () => {
  const res = validateRecipe({ id: "r4", category: "Pasta & Nudeln" });
  assert(!res.valid);
});

test("validateRecipe: rating > 5 abgelehnt, Typfehler erkannt", () => {
  assert(!validateRecipe({ id: "a", name: "A", category: "Pasta & Nudeln", rating: 6 }).valid);
  assert(!validateRecipe({ id: "a", name: "A", category: "Pasta & Nudeln", ingredients: "kein Array" }).valid);
  assert(!validateRecipe({ id: "a", name: "A", category: "Pasta & Nudeln", effort: "extrem" }).valid);
});

test("validateCollection: doppelte IDs erkannt", () => {
  const res = validateCollection({
    version: 3, updated: "x",
    recipes: [
      { id: "r1", name: "A", category: "Pasta & Nudeln" },
      { id: "r1", name: "B", category: "Pasta & Nudeln" },
    ],
  });
  assert(!res.valid);
  assert(res.errors.some((e) => e.includes("Doppelte ID")));
});

test("makeIdFactory: 'r'+Timestamp, Batch eindeutig", () => {
  let t = 1750000000000;
  const next = makeIdFactory([], () => t);
  const ids = [next(), next(), next()];
  assertDeepEqual(ids, ["r1750000000000", "r1750000000001", "r1750000000002"]);
});

test("makeIdFactory: weicht bestehenden IDs aus", () => {
  let t = 1750000000000;
  const next = makeIdFactory(["r1750000000000", "r1750000000001"], () => t);
  assertEqual(next(), "r1750000000002");
});

test("withDefaults: füllt genau die v1-Felder, ändert Vorhandenes nicht", () => {
  const r = { id: "r1", name: "A", category: "Pasta & Nudeln", rating: 4 };
  const out = withDefaults(r);
  assertEqual(out.rating, 4);
  assertEqual(out.favorite, false);
  assertEqual(out.cookedCount, 0);
  assertDeepEqual(out.photos, []);
  assertEqual(out.image, "");
  assertEqual(out.feedback, "");
  assertEqual(r.favorite, undefined, "Original darf nicht mutiert werden");
});

// ---- origin (#72, G3-Q1): "user" = in der App angelegt; fehlt = Grundrezept ----
const base72 = () => ({ id: "r72", name: "Test", category: "Pasta & Nudeln" });

test("origin: validateRecipe akzeptiert ohne origin, mit \"user\" und mit späteren Werten wie \"shared\"", () => {
  assert(validateRecipe(base72()).valid, "ohne origin");
  assert(validateRecipe({ ...base72(), origin: "user" }).valid, "origin user");
  assert(validateRecipe({ ...base72(), origin: "shared" }).valid, "anderer String macht die Datei nie ungültig");
});

test("origin: validateRecipe lehnt Nicht-Strings ab (Zahl, Boolean, Objekt)", () => {
  for (const bad of [1, true, {}, null, ["user"]]) {
    const res = validateRecipe({ ...base72(), origin: bad });
    assert(!res.valid, "abgelehnt: " + JSON.stringify(bad));
    assert(res.errors.some((e) => e.includes("origin")), "Fehler nennt origin");
  }
});

test("origin: isUserRecipe ist nur bei origin === \"user\" wahr", () => {
  assertEqual(isUserRecipe({ ...base72(), origin: "user" }), true);
  for (const o of [undefined, "", "shared", "base", "User", " user", 1, true]) {
    assertEqual(isUserRecipe({ ...base72(), origin: o }), false, JSON.stringify(o));
  }
  assertEqual(isUserRecipe(base72()), false, "ohne Feld = Grundrezept");
  assertEqual(isUserRecipe(null), false);
  assertEqual(isUserRecipe(undefined), false);
});

test("origin: steht in RECIPE_FIELDS und ist kein persönliches Feld", () => {
  assert(RECIPE_FIELDS.includes("origin"), "origin fehlt in RECIPE_FIELDS");
  assert(!PERSONAL_FIELDS.includes("origin"), "origin darf kein persönliches Feld sein");
});

test("origin: withDefaults ergänzt das Feld nie (bestehende Rezepte bleiben unberührt)", () => {
  assert(!("origin" in withDefaults(base72())));
});

/* ---------- items (R3.2, #107) ---------- */
const withItemsField = (items) => ({ ...base72(), items });

test("items: steht in RECIPE_FIELDS, ist kein persönliches Feld", () => {
  assert(RECIPE_FIELDS.includes("items"), "items fehlt in RECIPE_FIELDS");
  assert(!PERSONAL_FIELDS.includes("items"), "items darf kein persönliches Feld sein");
});

test("items: validateRecipe akzeptiert fehlend und wohlgeformtes Array, lehnt Nicht-Arrays und Items ohne text ab", () => {
  assert(validateRecipe(base72()).valid, "ohne items");
  assert(validateRecipe(withItemsField([])).valid, "leeres Array");
  assert(validateRecipe(withItemsField([{ text: "Salz", buy: false, optional: false }])).valid, "mit Item");
  for (const bad of ["x", {}, 3, null, [{}], [{ text: 5 }], [null], ["Salz"], [[]]]) {
    assert(!validateRecipe(withItemsField(bad)).valid, "muss ungültig sein: " + JSON.stringify(bad));
  }
});

test("items: withDefaults ergänzt items nie, ingredients bleibt unverändert", () => {
  const r = { ...base72(), ingredients: ["Salz"] };
  const out = withDefaults(r);
  assert(!("items" in out));
  assertDeepEqual(out.ingredients, ["Salz"]);
});

test("items: SCHEMA.md dokumentiert items als optional und abgeleitet", () => {
  const md = readFileSync(new URL("../../SCHEMA.md", import.meta.url), "utf8");
  const row = md.split("\n").find((l) => l.startsWith("| `items` |"));
  assert(row, "Zeile für items fehlt in SCHEMA.md");
  assert(/optional/.test(row) && /abgeleitet/.test(row) && /ingredients/.test(row), "optional/abgeleitet/ingredients");
});

/* ---------- forkedFrom (R6.1, #142) ---------- */
test("forkedFrom: steht in RECIPE_FIELDS und ist kein persönliches Feld", () => {
  assert(RECIPE_FIELDS.includes("forkedFrom"), "forkedFrom fehlt in RECIPE_FIELDS");
  assert(!PERSONAL_FIELDS.includes("forkedFrom"), "forkedFrom darf kein persönliches Feld sein");
});

test("forkedFrom string ok", () => {
  assert(validateRecipe(base72()).valid, "ohne forkedFrom");
  assert(validateRecipe({ ...base72(), origin: "user", forkedFrom: "r01" }).valid, "mit String");
});

test("forkedFrom number invalid", () => {
  for (const bad of [42, null, true, ["r01"], { id: "r01" }]) {
    const v = validateRecipe({ ...base72(), forkedFrom: bad });
    assert(!v.valid, "abgelehnt: " + JSON.stringify(bad));
    assert(v.errors.some((e) => e.includes("forkedFrom")), "Fehler nennt forkedFrom");
  }
});

test("forkedFrom: withDefaults ergänzt das Feld nie", () => {
  assert(!("forkedFrom" in withDefaults(base72())));
});

/* ---------- #209 / #210 ---------- */

test("#209: changedFields returns only what differs", () => {
  const before = { name: "A", steps: ["x"], tips: "", mealPrep: false };
  assertDeepEqual(changedFields(before, { ...before, steps: ["x"] }), {});
  assertDeepEqual(changedFields(before, { name: "A", steps: ["x", "y"], tips: "", mealPrep: true }), { steps: ["x", "y"], mealPrep: true });
});

test("#210: contentEdited ignores empty vs missing, whitespace and personal fields", () => {
  const r = { id: "r1", name: "A", steps: ["x"] };
  assert(!contentEdited(r, { ...r, season: "", mealPrep: false, name: " A ", steps: ["x", ""] }));
  assert(!contentEdited(r, { ...r, favorite: true, rating: 5, items: [{ text: "x" }], origin: "user" }));
  assert(contentEdited(r, { ...r, steps: ["y"] }));
  assert(contentEdited(r, { id: "r1", name: "A" }), "ein entferntes Feld ist eine Bearbeitung");
});

test("#210: withOwnership forks an edited base recipe once and never takes origin from the edit", () => {
  const base = { id: "r1", name: "A" };
  assertDeepEqual(withOwnership(base, { ...base, name: "B" }), { id: "r1", name: "B", origin: "user", forkedFrom: "r1" });
  assertDeepEqual(withOwnership(base, { ...base, origin: "user", forkedFrom: "zzz" }), base);
  const own = { id: "r2", name: "A", origin: "user" };
  assertDeepEqual(withOwnership(own, { ...own, name: "B" }), { ...own, name: "B" });
});

test("#209: repairedFields names exactly the fields whose stored value is invalid", () => {
  const form = { name: "A", category: CATEGORIES[1], time: "30", servings: "4", difficulty: "", steps: ["x"] };
  assertDeepEqual(repairedFields({ id: "r1", name: "A", category: "Pasta", time: 30, servings: "4", steps: ["neu"] }, form), { category: CATEGORIES[1], time: "30" });
  assertDeepEqual(repairedFields({ id: "r1", name: "A", category: CATEGORIES[0] }, form), {});
});
