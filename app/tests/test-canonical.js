// Tests: Persistenz (K4b, seit E2 #196 ohne Übersetzungs-Sicht). Invariante: gespeichert, geteilt und exportiert
// wird das Rezept, wie es ist — die Anzeige (Labels, Icons, `items`) fließt nie in die gespeicherten Daten zurück.
// Reiner Node-Test (Logik + Quelltext-Wächter), kein DOM, keine IndexedDB.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { buildExportFile } from "../src/data/recipeExport.js";
import { exportMarkdown } from "../src/features/cookbook/export.js";
import { toFileString } from "../src/data/migrate.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DE = [{
  id: "r01", name: "Süßkartoffel-Curry", category: "Vegetarische Hauptgerichte",
  time: "35 Min", servings: "~4", lastCooked: "Mai 2026",
  ingredients: ["2 Süßkartoffeln", "Reis als Beilage 🛒"],
  steps: ["Reis aufsetzen.", "Alles köcheln."],
  tips: "Topping: Joghurt.", favorite: true, rating: 4, cookedCount: 3,
}];

test("Kanonik: store.js persistiert nur Änderungen am kanonischen Stand, nie die Anzeige-Sicht (Verdrahtungs-Wächter)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "..", "src", "store.js"), "utf8");
  // v2.15.1: Persistenz = sync.saveChange(change) — die Änderung läuft auf dem IndexedDB-Stand.
  assert(/sync\.saveChange\(change\b/.test(src), "persist() ruft nicht sync.saveChange(change) — store.js refaktoriert?");
  assert(!/saveCollection\(/.test(src), "alter Voll-Speicherpfad (saveCollection) wieder da");
  // Die Anzeige-Sicht darf NIE an die Persistenz gehen.
  assert(!/save\w*\([^)]*state\.recipes/.test(src), "state.recipes (Anzeige-Sicht) wird persistiert — Kanonik verletzt!");
  // Jede Mutation schreibt in `stored`, nie in state.recipes.
  assert(!/state\.recipes\s*=(?!=)/.test(src.replace(/function recomputeView\(\)[^}]*}/, "")), "state.recipes wird außerhalb von recomputeView geschrieben");
});

test("Kanonik / T3 (DG-02): „Bearbeiten“ öffnet das gespeicherte Rezept, nie die Anzeige-Sicht", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "..", "src", "features", "cookbook", "detail.js"), "utf8");
  const calls = [...src.matchAll(/openForm\(([^)]*)\)/g)].map((m) => m[1].trim());
  assert(calls.length > 0, "kein openForm-Aufruf in detail.js gefunden");
  for (const c of calls) assert(/getStoredRecipe\(/.test(c), `openForm(${c}) — bearbeitet die Anzeige-Sicht statt getStoredRecipe(id)`);
});

test("AR-13: Export gibt ein deutsches (eigenes) Rezept aus, wie es gespeichert ist (Datei + Markdown)", () => {
  const file = buildExportFile(DE);
  assertEqual(file.recipes[0].name, "Süßkartoffel-Curry");
  assertEqual(file.recipes[0].steps[0], "Reis aufsetzen.");
  assertEqual(file.recipes[0].tips, "Topping: Joghurt.");
  assert(exportMarkdown(DE).includes("Süßkartoffel-Curry"), "Markdown verändert den Text");
});

test("AR-13: settings.js exportiert getStoredRecipes(), nie state.recipes (Verdrahtungs-Wächter)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "..", "src", "features", "settings", "settings.js"), "utf8");
  assert(/copyExport\(getStoredRecipes\(\)\)/.test(src), "Markdown-Export nicht kanonisch");
  assert(/exportFile\(getStoredRecipes\(\)\)/.test(src), "Datei-Export nicht kanonisch");
  assert(!/(copyExport|exportFile)\(state\.recipes\)/.test(src), "settings.js exportiert die Anzeige-Sicht");
});

// ---- origin (#72): der Store ist die einzige Stelle, die das Feld setzt ----
import { addRecipe, updateRecipe, setRecipes, setSaveChangeForTest } from "../src/store.js";

/** Fake-Warteschlange: wendet die Änderung auf `disk` an und merkt sich, was geschrieben würde. */
async function withFakeDisk(disk, fn) {
  const box = { stored: null };
  setRecipes(disk.map((x) => ({ ...x })), null);
  setSaveChangeForTest(async (change) => { box.stored = change(disk.map((x) => ({ ...x }))); return { meta: {}, recipes: box.stored }; });
  try { await fn(box); } finally { setSaveChangeForTest(null); }
}
const BASE72 = { id: "r01", name: "Grundrezept", category: "Vegetarische Hauptgerichte" };
const MINE72 = { id: "r02", name: "Eigenes", category: "Pasta & Nudeln", origin: "user" };

test("origin: addRecipe speichert immer origin \"user\", egal was die Felder sagen", async () => {
  for (const incoming of [undefined, "shared", "base", ""]) {
    await withFakeDisk([BASE72], async (box) => {
      const fields = { name: "Neu", category: "Pasta & Nudeln" };
      if (incoming !== undefined) fields.origin = incoming;
      const saved = await addRecipe(fields);
      assertEqual(saved.origin, "user", "Rückgabe bei " + JSON.stringify(incoming));
      assertEqual(box.stored.find((x) => x.id === saved.id).origin, "user", "gespeichert bei " + JSON.stringify(incoming));
      assert(!("origin" in box.stored.find((x) => x.id === "r01")), "Bestand unberührt");
    });
  }
});

// #142 (R6.1) ersetzt die #72-Regel „Bearbeiten ändert die Herkunft nie“: Inhalt bearbeiten macht ein
// Grundrezept zur eigenen Version. Was bleibt: die Bearbeiten-Funktion selbst setzt origin nie.
test("origin: updateRecipe — die Bearbeiten-Funktion selbst setzt bei einem Grundrezept kein origin", async () => {
  await withFakeDisk([BASE72, MINE72], async (box) => {
    await updateRecipe("r01", (x) => { x.favorite = true; x.origin = "user"; x.forkedFrom = "r09"; });
    const got = box.stored.find((x) => x.id === "r01");
    assertEqual(got.favorite, true);
    assert(!("origin" in got), "Grundrezept bleibt ohne origin");
    assert(!("forkedFrom" in got), "Grundrezept bleibt ohne forkedFrom");
  });
});

test("origin: updateRecipe ändert oder entfernt origin bei einem Nutzerrezept nie", async () => {
  await withFakeDisk([BASE72, MINE72], async (box) => {
    await updateRecipe("r02", (x) => { x.name = "Geändert"; x.origin = "shared"; });
    assertEqual(box.stored.find((x) => x.id === "r02").origin, "user", "nicht geändert");
    await updateRecipe("r02", (x) => { delete x.origin; x.favorite = true; });
    assertEqual(box.stored.find((x) => x.id === "r02").origin, "user", "nicht entfernt");
    // Formular-Pfad: Object.assign mit Feldern ohne origin
    await updateRecipe("r02", (x) => Object.assign(x, { name: "Formular", tips: "t" }));
    assertEqual(box.stored.find((x) => x.id === "r02").origin, "user", "Formular-Edit behält user");
  });
});

test("origin: updateRecipe stellt nur einen String-Wert wieder her; ein kaputtes origin blockiert das Bearbeiten nicht", async () => {
  for (const bad of [null, 42, true, { x: 1 }]) {
    await withFakeDisk([{ ...BASE72, origin: bad }], async (box) => {
      await updateRecipe("r01", (x) => { x.favorite = true; });
      const got = box.stored.find((x) => x.id === "r01");
      assertEqual(got.favorite, true, "Edit gespeichert bei " + JSON.stringify(bad));
      assert(!("origin" in got), "kaputtes origin entfernt bei " + JSON.stringify(bad));
    });
  }
});

test("origin: Sammlung ohne origin wird nach Laden + Speichern ohne origin zurückgeschrieben", async () => {
  await withFakeDisk(DE, async (box) => {
    await updateRecipe("r01", (x) => { x.favorite = false; });
    assert(box.stored.every((x) => !("origin" in x)), "kein Rezept bekommt origin");
    assert(!toFileString({ version: 3, updated: "x", recipes: box.stored }).includes("origin"), "Datei enthält kein origin");
  });
});

// ---- G3.2 (#73): Assistenten-Änderung an einem deutschen Rezept ----
import { coerceUpdate, recipeChanges, applyContentFields } from "../src/ai/parse.js";
import { attachedRecipeBlock } from "../src/ai/prompts.js";

test("#73: Assistenten-Änderung an einem deutschen Rezept lässt alles Unveränderte, wie es gespeichert ist", async () => {
  assert(attachedRecipeBlock(DE[0]).includes("Reis aufsetzen."), "angehängt wird das Rezept im Wortlaut");
  const json = { type: "update", id: "r01", recipe: { ...DE[0], name: "Süßkartoffel-Curry mit Tofu", ingredients: [...DE[0].ingredients, "200g Tofu 🛒"], favorite: false, rating: 0 } };
  const { recipe } = coerceUpdate(json, DE[0]);
  const ch = recipeChanges(DE[0], recipe);
  assertEqual(ch[0].before, "Süßkartoffel-Curry", "Karte zeigt den gespeicherten Namen");
  await withFakeDisk(DE, async (box) => {
    await updateRecipe("r01", (x) => applyContentFields(x, recipe));
    const got = box.stored.find((x) => x.id === "r01");
    assertEqual(got.name, "Süßkartoffel-Curry mit Tofu");
    assertEqual(got.steps[0], "Reis aufsetzen.", "deutsche Schritte bleiben");
    assertEqual(got.favorite, true); assertEqual(got.rating, 4); assertEqual(got.cookedCount, 3); assertEqual(got.lastCooked, "Mai 2026");
    // #142: Inhalt geändert → eigene Version (vorher #72: „Grundrezept bleibt Grundrezept“)
    assertEqual(got.origin, "user", "bearbeitetes Grundrezept wird eigene Version");
    assertEqual(got.forkedFrom, "r01");
  });
});

test("#73: assistant.js baut Änderungen nur aus getStoredRecipe, nie aus der Anzeige-Sicht (Verdrahtungs-Wächter)", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "features", "assistant", "assistant.js"), "utf8");
  assert(/coerceUpdate\(json, before\)/.test(src) && /const before = getStoredRecipe\(/.test(src), "Update-Basis ist nicht getStoredRecipe");
  assert(/changeUserPrompt\(target, v\)/.test(src) && /const target = attachedId && getStoredRecipe\(attachedId\)/.test(src), "angehängt wird nicht das gespeicherte Rezept");
  assert(!/\bgetRecipe\(/.test(src), "assistant.js nutzt die Anzeige-Sicht getRecipe()");
});

test("#73 B4: der Recipe-Zweig von renderAnswer speichert das ganze Rezept, keinen Patch (Verdrahtungs-Wächter)", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", "features", "assistant", "assistant.js"), "utf8");
  const branch = src.slice(src.indexOf('json.type === "recipe"'), src.indexOf("function renderUpdate"));
  assert(branch.length > 50 && !/makeUpdatePatch/.test(branch), "recipe-Zweig nutzt makeUpdatePatch");
});

// ---- R6.1 (#142): Inhalt eines Grundrezepts bearbeiten = eigene Version (origin "user" + forkedFrom) ----
import { readFileSync as readSnap142 } from "node:fs";
import { tCuisine, tSeason, canonicalCuisine, canonicalSeason } from "../src/i18n.js";

test("editing base content marks the recipe as user version", async () => {
  await withFakeDisk([BASE72, MINE72], async (box) => {
    const ret = await updateRecipe("r01", (x) => { x.ingredients = ["2 Eier"]; });
    const got = box.stored.find((x) => x.id === "r01");
    assertEqual(got.origin, "user", "gespeichert: origin");
    assertEqual(got.forkedFrom, "r01", "gespeichert: forkedFrom = eigene id");
    assertEqual(ret.origin, "user", "Rückgabe: origin");
    assertEqual(ret.forkedFrom, "r01", "Rückgabe: forkedFrom");
  });
});

test("rating a base recipe never forks", async () => {
  const edits = [
    (x) => { x.rating = 4; }, (x) => { x.favorite = true; }, (x) => { x.cookedCount = 3; x.lastCooked = "Dezember 2026"; },
    (x) => { x.feedback = "weniger Salz"; }, (x) => { x.photos = [{ id: "f1", added: "2026-12-03" }]; },
    (x) => { x.items = [{ text: "Salz", buy: false, optional: false }]; }, // Neu-Zuordnung, kein Inhalt
  ];
  for (const fn of edits) {
    await withFakeDisk([BASE72], async (box) => {
      await updateRecipe("r01", fn);
      const got = box.stored.find((x) => x.id === "r01");
      assert(!("origin" in got), "kein origin nach " + fn);
      assert(!("forkedFrom" in got), "kein forkedFrom nach " + fn);
    });
  }
});

test("user version keeps origin and forkedFrom on later edits", async () => {
  await withFakeDisk([{ ...BASE72, name: "Meine", origin: "user", forkedFrom: "r01" }], async (box) => {
    await updateRecipe("r01", (x) => { x.name = "Meine 2"; x.forkedFrom = "r77"; });
    await updateRecipe("r01", (x) => { delete x.forkedFrom; delete x.origin; x.tips = "mehr"; });
    const got = box.stored.find((x) => x.id === "r01");
    assertEqual(got.origin, "user");
    assertEqual(got.forkedFrom, "r01", "forkedFrom nie geändert oder entfernt");
  });
});

test("editing an own user recipe never adds forkedFrom", async () => {
  await withFakeDisk([MINE72], async (box) => {
    await updateRecipe("r02", (x) => { x.name = "Anders"; x.steps = ["Kochen"]; });
    const got = box.stored.find((x) => x.id === "r02");
    assertEqual(got.origin, "user");
    assert(!("forkedFrom" in got), "eigenes Rezept ist keine Version eines Grundrezepts");
  });
});

test("fresh user recipe gets no forkedFrom", async () => {
  await withFakeDisk([BASE72], async (box) => {
    const saved = await addRecipe({ name: "Kopie", category: "Pasta & Nudeln", forkedFrom: "r01" });
    assertEqual(saved.origin, "user");
    assert(!("forkedFrom" in saved), "Rückgabe ohne forkedFrom");
    assert(!("forkedFrom" in box.stored.find((x) => x.id === saved.id)), "gespeichert ohne forkedFrom");
  });
});

test("form save without changes never forks a base recipe (all snapshot recipes, English and German)", async () => {
  // Wie form.js: Felder aus dem Rezept vorbelegen, getrimmt zurücklesen, per Object.assign speichern.
  const formFields = (p) => ({
    name: (p.name || "").trim(), category: p.category, time: (p.time || "").trim(), servings: (p.servings || "").trim(),
    image: (p.image || "").trim(), ingredients: (p.ingredients || []).map((s) => s.trim()).filter(Boolean),
    steps: (p.steps || []).map((s) => s.trim()).filter(Boolean), tips: (p.tips || "").trim(),
    effort: p.effort || "", difficulty: p.difficulty || "", cuisine: canonicalCuisine(tCuisine(p.cuisine || "")), season: canonicalSeason(tSeason(p.season || "")),
    mealPrep: !!p.mealPrep, toTry: !!p.toTry,
  });
  // Deutsche Starter liegen noch auf Geräten, wo jemand sie bearbeitet hat (#197).
  for (const file of ["rezepte.snapshot.en.json", "rezepte.snapshot.json"]) {
    const snap = JSON.parse(readSnap142(new URL("../data/" + file, import.meta.url), "utf8")).recipes;
    await withFakeDisk(snap, async (box) => {
      for (const r of snap) await updateRecipe(r.id, (x) => Object.assign(x, formFields(r)));
      const forked = box.stored.filter((x) => x.origin === "user" || x.forkedFrom).map((x) => x.id);
      assertDeepEqual(forked, [], file + ": ohne Änderung gespeichert → bleibt Grundrezept");
    });
  }
});

test("form save with a real change forks the base recipe; whitespace alone does not", async () => {
  await withFakeDisk([{ ...BASE72, time: "30 Min", ingredients: ["1 Ei"] }], async (box) => {
    await updateRecipe("r01", (x) => Object.assign(x, { time: "30 Min ", ingredients: [" 1 Ei", ""], season: "", mealPrep: false }));
    assert(!("origin" in box.stored[0]), "nur Leerraum/leere Felder → kein Fork");
    await updateRecipe("r01", (x) => Object.assign(x, { time: "45 Min" }));
    assertEqual(box.stored[0].origin, "user");
    assertEqual(box.stored[0].forkedFrom, "r01");
  });
});
