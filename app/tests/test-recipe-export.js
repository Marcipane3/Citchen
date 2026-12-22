// Tests: data/recipeExport.js + features/cookbook/export.js (G2.2) — Export-Datei.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { buildExportFile, exportFileName } from "../src/data/recipeExport.js";
import { RECIPE_FIELDS, PERSONAL_FIELDS } from "../src/data/schema.js";
import { deliverExportFile, exportFile, exportMarkdown } from "../src/features/cookbook/export.js";

const full = () => ({
  id: "r1", name: "Süßkartoffel-Curry", category: "Vegetarische Hauptgerichte", time: "30 Min", servings: "2",
  ingredients: ["1 Süßkartoffel"], steps: ["Kochen"], tips: "Scharf", tags: ["curry"], effort: "alltag",
  difficulty: "einfach", cuisine: "Indisch", season: "Herbst", image: "https://x/y.jpg",
  photos: [{ id: "d1", added: "x" }], feedback: "toll", favorite: true, rating: 5, cookedCount: 3, lastCooked: "2026-10-01",
});

test("export: Dateiform {version:3, updated, recipes}, Inhaltsfelder bleiben inkl. image", () => {
  const f = buildExportFile([full()], new Date("2026-10-31T10:00:00Z"));
  assertEqual(f.version, 3);
  assertEqual(f.updated, "2026-10-31T10:00:00.000Z");
  assertEqual(f.recipes.length, 1);
  const r = f.recipes[0];
  for (const k of ["name", "category", "time", "servings", "ingredients", "steps", "tips", "tags", "effort", "difficulty", "cuisine", "season", "image"]) {
    assertDeepEqual(r[k], full()[k], k);
  }
});

test("export: photos, feedback, favorite, rating, cookedCount, lastCooked fehlen (G2-Q1)", () => {
  const r = buildExportFile([full()]).recipes[0];
  for (const k of ["photos", "feedback", "favorite", "rating", "cookedCount", "lastCooked"]) {
    assert(!(k in r), k + " darf nicht in der Datei stehen");
  }
});

test("export: Eingabe bleibt unverändert, Werte bleiben kanonisch deutsch", () => {
  const input = [full()];
  const before = JSON.stringify(input);
  const out = buildExportFile(input);
  assertEqual(JSON.stringify(input), before);
  assertEqual(out.recipes[0].category, "Vegetarische Hauptgerichte");
  out.recipes[0].ingredients.push("x");
  assertEqual(input[0].ingredients.length, 1);
});

test("export: Dateiname — ein Rezept bereinigt, Fallback, mehrere mit Datum", () => {
  assertEqual(exportFileName([{ name: 'Mac / "Cheese": a*b?<c>|d\\e' }]), "Mac-Cheese-abcde.citchen.json");
  assertEqual(exportFileName([{ name: "Süßkartoffel Curry" }]), "Süßkartoffel-Curry.citchen.json");
  assertEqual(exportFileName([{ name: "///" }]), "rezept.citchen.json");
  const long = exportFileName([{ name: "a".repeat(100) }]);
  assertEqual(long, "a".repeat(60) + ".citchen.json");
  assertEqual(exportFileName([{ name: "A" }, { name: "B" }], new Date("2026-10-31T12:00:00Z")), "citchen-rezepte-2026-10-31.json");
});

async function withNavigator(stub, fn) {
  const had = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: stub, configurable: true, writable: true });
  try { await fn(); } finally {
    if (had) Object.defineProperty(globalThis, "navigator", had); else delete globalThis.navigator;
  }
}

test("deliver: canShare({files}) true → navigator.share mit der Datei", async () => {
  let shared = null;
  await withNavigator({ canShare: () => true, share: async (d) => { shared = d; } }, async () => {
    await deliverExportFile({ version: 3, recipes: [] }, "x.citchen.json");
  });
  assertEqual(shared.files.length, 1);
  assertEqual(shared.files[0].name, "x.citchen.json");
});

function withDownloadStub() {
  const clicks = [];
  const realDoc = globalThis.document, realURL = URL.createObjectURL, realRevoke = URL.revokeObjectURL;
  globalThis.document = { body: { appendChild() {} }, createElement: () => ({ click() { clicks.push(this.download); }, remove() {} }) };
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  return { clicks, restore() { globalThis.document = realDoc; URL.createObjectURL = realURL; URL.revokeObjectURL = realRevoke; } };
}

test("deliver: AbortError ist still (kein Download, kein Fehler)", async () => {
  const dl = withDownloadStub();
  try {
    await withNavigator({ canShare: () => true, share: async () => { const e = new Error("x"); e.name = "AbortError"; throw e; } },
      async () => { await deliverExportFile({ version: 3, recipes: [] }, "a.json"); });
  } finally { dl.restore(); }
  assertDeepEqual(dl.clicks, []);
});

test("deliver: anderer Share-Fehler (z. B. NotAllowedError) → Download statt Fehler (BH-15)", async () => {
  const dl = withDownloadStub();
  let threw = false;
  try {
    await withNavigator({ canShare: () => true, share: async () => { const e = new Error("boom"); e.name = "NotAllowedError"; throw e; } },
      async () => { try { await deliverExportFile({ version: 3, recipes: [] }, "a.citchen.json"); } catch { threw = true; } });
  } finally { dl.restore(); }
  assert(!threw, "Share-Fehler darf nicht geworfen werden");
  assertDeepEqual(dl.clicks, ["a.citchen.json"]);
});

test("exportFile: Builder-Fehler wirft nie synchron, sondern als abgelehntes Promise (BH-15)", async () => {
  const broken = full();
  broken.self = broken; // nicht als JSON darstellbar → der Builder wirft
  let p;
  try { p = exportFile([broken]); } catch { assert(false, "exportFile wirft synchron"); }
  assert(p && typeof p.then === "function", "exportFile liefert kein Promise");
  let rejected = false;
  await p.catch(() => { rejected = true; });
  assert(rejected, "Promise wird nicht abgelehnt");
});

test("deliver: ohne canShare → Download-Link mit Dateiname", async () => {
  const clicks = [];
  const realDoc = globalThis.document, realURL = URL.createObjectURL, realRevoke = URL.revokeObjectURL;
  globalThis.document = { body: { appendChild() {} }, createElement: () => ({ click() { clicks.push(this.download); }, remove() {} }) };
  URL.createObjectURL = () => "blob:x";
  URL.revokeObjectURL = () => {};
  try {
    await withNavigator({}, async () => { await deliverExportFile({ version: 3, recipes: [] }, "d.citchen.json"); });
  } finally {
    globalThis.document = realDoc; URL.createObjectURL = realURL; URL.revokeObjectURL = realRevoke;
  }
  assertDeepEqual(clicks, ["d.citchen.json"]);
});

test("export: origin ist Vertragsfeld, nicht persönlich, und bleibt in der Datei (#72)", () => {
  assert(RECIPE_FIELDS.includes("origin"), "origin fehlt in RECIPE_FIELDS");
  assert(!PERSONAL_FIELDS.includes("origin"), "origin darf kein persönliches Feld sein");
  const [mine, baseRecipe] = buildExportFile([{ ...full(), origin: "user" }, { ...full(), id: "r2" }]).recipes;
  assertEqual(mine.origin, "user");
  assert(!("origin" in baseRecipe), "Grundrezept bekommt beim Export kein origin");
});

test("export/import: items überleben die Runde unverändert (#107)", async () => {
  const items = [{ text: "1 Süßkartoffel", ing: "sweet-potato", amount: 1, unit: "piece", buy: false, optional: false }];
  const file = buildExportFile([{ ...full(), items }]);
  assertDeepEqual(file.recipes[0].items, items);
  const { parseImportFile } = await import("../src/data/recipeImport.js");
  const back = parseImportFile(JSON.stringify(file));
  assertEqual(back.errors.length, 0, back.errors.join(";"));
  assertDeepEqual(back.recipes[0].items, items);
});

// ---- forkedFrom (R6.1, #142): Vertragsfeld, reist mit Export und Import ----
import { parseImportFile, planImport } from "../src/data/recipeImport.js";
test("export/import: forkedFrom bleibt in der Datei und kommt beim Import wieder an (#142)", () => {
  assert(!PERSONAL_FIELDS.includes("forkedFrom"), "forkedFrom darf kein persönliches Feld sein");
  const file = buildExportFile([{ ...full(), origin: "user", forkedFrom: "r1" }, { ...full(), id: "r2" }]);
  const [mine, baseRecipe] = file.recipes;
  assertEqual(mine.forkedFrom, "r1", "Export behält forkedFrom");
  assert(!("forkedFrom" in baseRecipe), "Grundrezept bekommt beim Export kein forkedFrom");
  const { recipes, errors } = parseImportFile(JSON.stringify(file));
  assertDeepEqual(errors, []);
  const plan = planImport(recipes, []);
  const back = plan.toAdd.find((x) => x.name === mine.name && x.forkedFrom);
  assertEqual(back && back.forkedFrom, "r1", "Import behält forkedFrom");
  assertEqual(back.origin, "user");
});

test("import: gleiche id, Unterschied nur in origin/forkedFrom → „bereits vorhanden“ (#142)", () => {
  const existing = [{ ...full(), origin: "user", forkedFrom: "r1" }];
  const plan = planImport([{ ...full() }], existing);
  assertEqual(plan.toAdd.length, 0, "nichts hinzugefügt");
  assertEqual(plan.skipped.length, 1, "als vorhanden übersprungen");
});
