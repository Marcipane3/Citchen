// Tests: E2.3 (#197) — mitgelieferte Starter-Rezepte einmal auf Englisch umstellen (data/englishStarters.js),
// im Abgleich gegen eine In-Memory-Drive, mit Sicherung der deutschen Datei vor dem ersten Schreiben.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildStarterMap, toEnglish, toEnglishAll, alignBase } from "../src/data/englishStarters.js";
import { mergeRecipes } from "../src/data/recipeMerge.js";
import { recipeSync, RECIPE_STATUS } from "../src/data/syncRules.js";
import { createSyncEngine } from "../src/data/syncCore.js";
import { validateRecipe, withDefaults } from "../src/data/schema.js";
import { withItems } from "../src/data/items.js";
import { buildIndex, bilingualIndex } from "../src/data/ingredientMatch.js";

import { estimateNutrition } from "../src/data/nutrition.js";
import { parseTipps, parseMinutes, getTotalMinutes, scaleIngredient } from "../src/data/derive.js";
import { getProfile, setProfile } from "../src/data/settings.js";
import { DEFAULT_PROFILE, OLD_DEFAULT_PROFILE } from "../src/ai/prompts.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const load = (f) => read(f).recipes.map((r) => withDefaults(r));
const DE = load("rezepte.snapshot.json"), EN = load("rezepte.snapshot.en.json");
const map = buildStarterMap(DE, EN);
const clone = (x) => structuredClone(x);
const de = (id) => clone(DE.find((r) => r.id === id));
const en = (id) => clone(EN.find((r) => r.id === id));
const TEXT = ["name", "ingredients", "steps", "tips"];
const PERSONAL = { favorite: true, rating: 5, feedback: "Mehr Knoblauch!", cookedCount: 7, lastCooked: "Oktober 2026", photos: [{ id: "f1", added: "2026-01-01" }], image: "https://example.org/b.jpg", toTry: false };

/* ---------- toEnglish ---------- */

test("#197: every starter exists in both languages and turns English as a whole", () => {
  assertEqual(map.size, DE.length);
  for (const r of DE) {
    const out = toEnglish(clone(r), map);
    for (const f of [...TEXT, "time", "servings"]) assertDeepEqual(out[f], EN.find((x) => x.id === r.id)[f], r.id + "." + f);
    assertEqual(out.category, r.category, "category bleibt der deutsche Enum-Wert");
    assert(validateRecipe(out).valid, r.id);
  }
});

test("#197: an untouched starter keeps notes, rating, heart, cook data, photos and image", () => {
  const out = toEnglish({ ...de("r01"), ...clone(PERSONAL), extraFuture: "bleibt" }, map);
  assertEqual(out.name, en("r01").name);
  for (const [k, v] of Object.entries(PERSONAL)) assertDeepEqual(out[k], v, k);
  assertEqual(out.extraFuture, "bleibt");
  assert(!("origin" in out) && !("forkedFrom" in out), "keine eigene Version daraus machen");
});

test("#197: edited in any of the four text fields → the whole recipe stays as written", () => {
  const r = de("r01");
  const edits = { name: "Omas Curry", ingredients: [...r.ingredients, "1 Prise Zimt"], steps: r.steps.slice(1), tips: r.tips + " Mein Tipp." };
  for (const [f, v] of Object.entries(edits)) {
    const mine = { ...de("r01"), [f]: v };
    assert(toEnglish(mine, map) === mine, f + ": dasselbe Objekt, nichts angefasst");
  }
});

test("#197: own recipes and unknown ids are never touched", () => {
  const own = { ...de("r01"), id: "r1799999999999", origin: "user" };
  assert(toEnglish(own, map) === own);
  assertEqual(toEnglish(null, map), null);
  const r = de("r01");
  assert(toEnglish(r, null) === r && toEnglish(r, new Map()) === r, "ohne Starter-Daten keine Umstellung");
});

test("#197: a changed time or number of servings stays, the text still follows", () => {
  const out = toEnglish({ ...de("r01"), servings: "~6", time: "99 Min" }, map);
  assertEqual(out.name, en("r01").name);
  assertEqual(out.servings, "~6");
  assertEqual(out.time, "99 Min");
});

test("#197: spaces the edit form trims do not count as an edit", () => {
  const r = de("r01");
  r.tips = " " + r.tips + " "; r.steps = [...r.steps, ""];
  assertEqual(toEnglish(r, map).name, en("r01").name);
});

test("#197: a second run changes nothing and returns the same list", () => {
  const once = toEnglishAll(clone(DE), map);
  assert(once !== DE && once.length === DE.length);
  assert(toEnglishAll(once, map) === once);
});

test("#197: stored items move to the English line and keep ingredient and amount", () => {
  const master = read("ingredients.json");
  const index = bilingualIndex(buildIndex(master), buildIndex(master, "en"));
  let checked = 0;
  for (const r of DE) {
    const stored = withItems(clone(r), index);
    if (!stored.items?.length) continue;
    const out = toEnglish(stored, map);
    assert(validateRecipe(out).valid, r.id);
    const lines = new Set(out.ingredients.map((l) => l.trim()));
    for (const it of out.items) assert(lines.has(it.text.trim()), `${r.id}: verwaistes Item „${it.text}“`);
    assertEqual(out.items.filter((i) => i.ing).length, stored.items.filter((i) => i.ing).length, r.id);
    checked++;
  }
  assert(checked > 90, "genug Rezepte mit items: " + checked);
});

/* ---------- alignBase: die Umstellung sieht nie wie eine Bearbeitung aus ---------- */

const merge = (base, local, remote) => {
  const L = toEnglishAll(local, map), R = toEnglishAll(remote, map);
  return mergeRecipes({ base: alignBase(base, L, R, map), local: L, remote: R });
};
const names = (out) => out.merged.map((r) => r.name);

test("#197: German base, one side already English → no conflict, English result", () => {
  const out = merge([de("r01")], [de("r01")], [en("r01")]);
  assertDeepEqual(names(out), [en("r01").name]);
  assertDeepEqual(out.conflicts, []);
});

test("#197: deleted on the other device stays deleted, although the text changed", () => {
  assertDeepEqual(names(merge([de("r01"), de("r1749400093000")], [de("r01"), de("r1749400093000")], [de("r1749400093000")])), [en("r1749400093000").name], "auf Drive gelöscht");
  assertDeepEqual(names(merge([de("r01"), de("r1749400093000")], [de("r1749400093000")], [de("r01"), de("r1749400093000")])), [en("r1749400093000").name], "lokal gelöscht");
});

test("#197: rating here, note there → both survive the switch", () => {
  const out = merge([de("r01")], [{ ...de("r01"), rating: 5 }], [{ ...de("r01"), feedback: "Weniger Salz" }]);
  assertEqual(out.merged[0].rating, 5);
  assertEqual(out.merged[0].feedback, "Weniger Salz");
  assertEqual(out.merged[0].name, en("r01").name);
});

test("#197: edited on one device, untouched on the other → the edit wins and stays German as a whole", () => {
  const mine = { ...de("r01"), steps: ["Alles anders."], origin: "user", forkedFrom: "r01" };
  for (const out of [merge([de("r01")], [mine], [de("r01")]), merge([de("r01")], [de("r01")], [mine])]) {
    assertEqual(out.merged.length, 1);
    assertDeepEqual(out.merged[0].steps, ["Alles anders."]);
    assertEqual(out.merged[0].name, de("r01").name);
    assertDeepEqual(out.merged[0].ingredients, de("r01").ingredients);
  }
});

test("#197: the German starter edited on both devices → merged field by field, nothing lost", () => {
  const out = merge([de("r01")], [{ ...de("r01"), name: "Omas Curry" }], [{ ...de("r01"), tips: "Mein Tipp." }]);
  assertEqual(out.merged[0].name, "Omas Curry");
  assertEqual(out.merged[0].tips, "Mein Tipp.");
  assertDeepEqual(out.merged[0].steps, de("r01").steps);
});

test("#197 (DG-A): text edited here, time or servings changed there → both edits survive, in both directions", () => {
  const id = "r1749400093000";
  for (const [f, own] of [["time", "45 Min (doppelte Menge)"], ["servings", "2 Bleche"]]) {
    const text = { ...de(id), steps: [...de(id).steps, "Mein Schritt"] }, other = { ...de(id), [f]: own };
    for (const [l, r] of [[text, other], [other, text]]) {
      const got = merge([de(id)], [l], [r]).merged[0];
      assertEqual(got[f], own, f);
      assertDeepEqual(got.steps, text.steps, f);
    }
  }
});

test("#197 (DG-H): Drive refuses the safety copy → its own status, not „offline“", async () => {
  const rule = (err) => recipeSync({ store: { getBase: async () => [de("r01")] }, starters: async () => map, backupGerman: async () => { throw err; } });
  for (const [err, code] of [[Object.assign(new Error("full"), { status: 507 }), "noBackup"], [Object.assign(new Error("auth"), { status: 401 }), "auth"], [new Error("net"), "offline"]]) {
    const r = rule(err);
    const plan = await r.merge({ local: [de("r01")], remote: { version: 3, recipes: [de("r01")] }, meta: { source: "drive" }, now: "2026-12-22T10:00:00Z", currentMeta: async () => ({}) });
    const e = await plan.beforeWrite("f1").then(() => null, (x) => x);
    assertEqual(r.errorStatus(e), RECIPE_STATUS[code], code);
  }
});

/* ---------- im Abgleich ---------- */

/** Geräte gegen EINE Drive-Datei; wie sync.js verdrahtet, aber mit Fakes. */
function setup(remote) {
  const file = { id: "f1", content: JSON.stringify({ version: 3, updated: "2026-12-01T10:00:00Z", recipes: remote }) };
  const drive = { file, writes: 0, backups: [], log: [] };
  const device = ({ local, base = local, starters = async () => map, failBackup = false }) => {
    const kv = new Map([["collection", { updated: "2026-12-01T10:00:00Z", source: "drive", fileId: "f1", dirty: false }]]);
    const st = { recipes: clone(local), base: clone(base), backup: null };
    const engine = createSyncEngine({
      name: "rezepte", metaKey: "collection", fileName: "rezepte.json", online: () => true,
      drive: {
        isSignedIn: () => true,
        readFile: async () => JSON.parse(file.content),
        updateFile: async (_id, content) => { file.content = content; drive.writes++; drive.log.push("write"); },
        createFile: async () => { throw new Error("nie eine neue Datei"); },
      },
      kv: {
        get: async (k, fb) => (kv.has(k) ? clone(kv.get(k)) : fb),
        update: async (k, fn, fb) => { kv.set(k, fn(kv.has(k) ? clone(kv.get(k)) : fb)); return clone(kv.get(k)); },
      },
      locate: async () => ({ fileId: "f1" }),
      rule: recipeSync({
        store: {
          readAll: async () => clone(st.recipes), update: async (fn) => { st.recipes = clone(fn(clone(st.recipes))); return clone(st.recipes); },
          getBase: async () => clone(st.base), setBase: async (r) => { st.base = clone(r); }, backup: async (r) => { st.backup = clone(r); },
        },
        starters,
        backupGerman: async (json, id) => { if (failBackup) throw new Error("Drive voll"); drive.backups.push(clone(json)); drive.log.push("backup"); assertEqual(id, "f1"); },
      }),
    });
    return { st, sync: () => engine.sync(), get: (id) => st.recipes.find((r) => r.id === id) };
  };
  return { drive, device, stored: () => JSON.parse(file.content).recipes };
}
const mineOf = (id) => ({ ...de(id), steps: ["Nur kochen."], origin: "user", forkedFrom: id });
const OWN = { ...withDefaults({ id: "r1799999999999", name: "Omas Knödel", category: "Deutsche Hausmannskost", ingredients: ["500g Mehl"], steps: ["Kneten."] }), origin: "user" };

test("#197: first sync writes the English starters once, after a backup of the German file", async () => {
  const before = [de("r01"), mineOf("r1749400093000"), { ...de("r1749400094000"), feedback: "Lecker" }, OWN];
  const { drive, device, stored } = setup(before);
  const a = device({ local: before });
  await a.sync();
  assertDeepEqual(drive.log, ["backup", "write"], "erst sichern, dann schreiben");
  assertDeepEqual(drive.backups[0].recipes, before, "Sicherung = die Datei, wie sie war");
  for (const list of [stored(), a.st.recipes]) {
    assertDeepEqual(list.map((r) => r.name), [en("r01").name, de("r1749400093000").name, en("r1749400094000").name, "Omas Knödel"]);
    assertDeepEqual(list[1], before[1], "bearbeitetes Rezept unverändert");
    assertEqual(list[2].feedback, "Lecker");
    assertDeepEqual(list[3], OWN, "eigenes Rezept unverändert");
  }
  await a.sync();
  assertEqual(drive.writes, 1, "zweiter Abgleich schreibt nichts");
  assertEqual(drive.backups.length, 1);
});

test("#197: two devices reach the same result, the second one only reads", async () => {
  const before = [de("r01"), de("r1749400093000"), OWN];
  const { drive, device, stored } = setup(before);
  const a = device({ local: before }), b = device({ local: before });
  await a.sync(); await b.sync(); await a.sync();
  assertDeepEqual(b.st.recipes, a.st.recipes);
  assertDeepEqual(b.st.recipes, stored());
  assertEqual(drive.writes, 1);
});

test("#197: when the backup fails, Drive stays exactly as it is and the local data too", async () => {
  const before = [de("r01"), OWN];
  const { drive, device } = setup(before);
  const text = drive.file.content;
  const a = device({ local: before, failBackup: true });
  const res = await a.sync();
  assert(res.error, "der Fehler wird gemeldet");
  assertEqual(drive.file.content, text);
  assertDeepEqual(a.st.recipes, before);
});

test("#197: when the bundled starters cannot be loaded, nothing is written", async () => {
  const before = [de("r01")];
  const { drive, device } = setup(before);
  const a = device({ local: before, starters: async () => { throw new Error("offline"); } });
  await a.sync();
  assertEqual(drive.writes, 0);
  assertDeepEqual(a.st.recipes, before);
});

test("#197: a device that is still on the old version takes the English text and does not turn it back", async () => {
  const before = [de("r01"), { ...de("r1749400093000"), rating: 4 }];
  const { drive, device, stored } = setup(before);
  const fresh = device({ local: before }), old = device({ local: before, starters: async () => null });
  await fresh.sync(); await old.sync(); await fresh.sync();
  assertDeepEqual(old.st.recipes.map((r) => r.name), [en("r01").name, en("r1749400093000").name]);
  assertEqual(stored()[1].rating, 4);
  assertEqual(drive.writes, 1);
});

/* ---------- die App versteht beide Sprachen gleich ---------- */

test("#196: every starter has the same calories in both languages", () => {
  const master = read("ingredients.json");
  const index = bilingualIndex(buildIndex(master), buildIndex(master, "en"));
  const DIFFERENT = new Set(["r1749400093000"]); // „Sonnenblumen-/Leinsamen“ erkennt nur die englische Zeile
  let known = 0;
  for (const d of DE) {
    const [a, b] = [d, EN.find((r) => r.id === d.id)].map((r) => estimateNutrition(withItems(clone(r), index), index));
    if (!DIFFERENT.has(d.id)) assertDeepEqual(b, a, d.id + " " + d.name);
    if (a && !a.none) known++;
  }
  assert(known > 60, "genug Rezepte mit Zahl: " + known);
});

test("#196: tip labels are read in both languages", () => {
  const enTips = parseTipps("Topping: Mint. Swap: Couscous. Everyday upgrade: Roast it. Technique: Low heat.");
  const deTips = parseTipps("Topping: Mint. Swap: Couscous. Alltags-Upgrade: Roast it. Technik: Low heat.");
  for (const k of ["toppings", "variationen", "alltagsUpgrade", "technik", "rest"]) assertDeepEqual(enTips[k], deTips[k], k);
  assertEqual(enTips.alltagsUpgrade, "Roast it.");
});

test("#196: a cooking profile saved with the old German defaults counts as not filled in; own words stay", async () => {
  const saved = { ...DEFAULT_PROFILE, ...OLD_DEFAULT_PROFILE, diet: "Vegan, keine Eier", notes: "" };
  await setProfile(saved);
  const p = await getProfile();
  assertEqual(p.diet, "Vegan, keine Eier");
  assertEqual(p.servings, DEFAULT_PROFILE.servings);
  assertEqual(p.equipment, DEFAULT_PROFILE.equipment);
  assertEqual(p.notes, "");
});

test("#196: timers in the steps and the total time are the same in both languages", () => {
  for (const d of DE) {
    const e = EN.find((r) => r.id === d.id);
    assertEqual(getTotalMinutes(e), getTotalMinutes(d), d.id);
    assertEqual(e.steps.length, d.steps.length, d.id);
    d.steps.forEach((x, i) => assertEqual(parseMinutes(e.steps[i]), parseMinutes(x), `${d.id}[${i}] „${x}“ | "${e.steps[i]}"`));
  }
});

test("#196: doubling a recipe scales the same lines in both languages", () => {
  const num = (l) => l.replace(/,(?=\d)/g, ".").match(/\d+(?:\.\d+)?|[½¼¾⅓⅔]/g)?.join(" ") || "";
  for (const d of DE) {
    const e = EN.find((r) => r.id === d.id);
    d.ingredients.forEach((l, i) => assertEqual(num(scaleIngredient(e.ingredients[i], 2)), num(scaleIngredient(l, 2)), `„${l}“ | "${e.ingredients[i]}"`));
  }
});

test("#198: the two starter files match line by line and carry nothing personal", () => {
  const carts = (r) => (r.ingredients.join(" ").match(/🛒/g) || []).length;
  assertEqual(EN.length, DE.length);
  DE.forEach((d, i) => {
    const e = EN[i];
    assertEqual(e.id, d.id);
    for (const f of ["ingredients", "steps"]) assertEqual(e[f].length, d[f].length, `${d.id}.${f}`);
    assertEqual(carts(e), carts(d), d.id + " 🛒");
    for (const r of [d, e]) assert(!r.feedback && !r.rating && !r.cookedCount && !r.lastCooked && !r.favorite && !(r.photos || []).length, `${r.id} trägt persönliche Angaben`);
  });
});
