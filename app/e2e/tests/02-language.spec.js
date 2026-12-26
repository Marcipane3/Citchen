// Flow 2 — Nur noch Englisch (#192, #197): ein Gerät aus einer älteren, deutschen Version öffnet sich auf Englisch.
// Mitgelieferte Rezepte werden einmal umgestellt; Eigenes, Bearbeitetes und Notizen bleiben, wie sie sind.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, menu, card, idb, signIn, openRecipe } from "../support/app.js";

const DE = snapshot("de").recipes, EN = snapshot().recipes;
const de = (id) => structuredClone(DE.find((r) => r.id === id));
const en = (id) => EN.find((r) => r.id === id);
const EDITED = DE[1].id, NOTED = DE[2].id;
const OWN = { id: "r1799999999999", name: "Omas Knödel", category: "Deutsche Hausmannskost", time: "40 Min", servings: "~4", ingredients: ["500g Kartoffeln", "2 EL Mehl"], steps: ["Kneten.", "20 Min kochen."], tips: "", origin: "user" };

/** Sammlung, wie sie eine ältere Version hinterlassen hat. */
const oldCollection = () => [
  OWN,
  ...DE.map((r) => r.id === EDITED ? { ...de(r.id), steps: [...r.steps, "E2E: nachwürzen."], origin: "user", forkedFrom: r.id }
    : r.id === NOTED ? { ...de(r.id), feedback: "Weniger Salz", rating: 4, favorite: true } : de(r.id)),
];

/** Gerät mit deutscher Oberfläche und deutschen Rezepten im Speicher, so wie v3.0-a1 es verlässt. */
async function oldDevice(device) {
  const dev = await device();
  const { page } = dev;
  await openApp(page);
  await page.evaluate(async (recipes) => {
    const db = await import("/app/src/data/db.js");
    await db.updateAll("recipes", () => recipes);
    await db.kvSet("recipesBase", recipes);
    await db.kvSet("collection", { version: 3, updated: "2026-12-01T10:00:00Z", fileId: null, dirty: false, lastSync: null, source: "snapshot" });
    localStorage.setItem("kochv2_lang", "de");
  }, oldCollection());
  await page.reload();
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
  return dev;
}

test("#192: a device set to German opens in English, without a language choice anywhere", async ({ device }) => {
  const { page } = await oldDevice(device);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator(".app-header h1")).toHaveText("My Cookbook");
  await expect(page.locator(".tour")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("kochv2_lang"))).toBeNull();
  await menu(page, "settings");
  await expect(page.locator("#open-ai")).toBeVisible();
  await expect(page.locator("[data-setlang]")).toHaveCount(0);
});

test("#197: untouched starters turn English on the device; own, edited and noted recipes keep their words", async ({ device }) => {
  const { page } = await oldDevice(device);
  await expect(card(page, en("r01").name)).toBeVisible();
  const stored = new Map((await idb(page, "recipes")).map((r) => [r.id, r]));
  expect(stored.size).toBe(DE.length + 1);
  for (const f of ["name", "ingredients", "steps", "tips"]) expect(stored.get("r01")[f]).toEqual(en("r01")[f]);
  expect(stored.get(OWN.id)).toMatchObject(OWN);
  expect(stored.get(EDITED)).toMatchObject(oldCollection().find((r) => r.id === EDITED));
  expect(stored.get(NOTED)).toMatchObject({ name: en(NOTED).name, feedback: "Weniger Salz", rating: 4, favorite: true });

  // Vorher gesichert, und ein zweiter Start ändert nichts mehr.
  const backup = await idb(page, "kv", "recipesGermanBackup");
  expect(backup.value.recipes.find((r) => r.id === "r01").name).toBe(de("r01").name);
  await page.reload();
  await expect(card(page, en("r01").name)).toBeVisible();
  expect(new Map((await idb(page, "recipes")).map((r) => [r.id, r]))).toEqual(stored);
  expect((await idb(page, "kv", "recipesGermanBackup")).value.at).toBe(backup.value.at);

  // Eigenes Rezept: Text bleibt deutsch, die App drumherum ist englisch.
  const detail = await openRecipe(page, OWN.name);
  await expect(detail).toContainText("2 EL Mehl");
  await expect(detail).toContainText("40 min");
});

test("#197: Drive gets the English starters once, the German file is kept next to it", async ({ device, drive }) => {
  const id = drive.put("rezepte.json", { version: 3, updated: "2026-12-01T10:00:00Z", recipes: oldCollection() }, "marcel");
  const file = () => drive.read(id);
  const { page } = await oldDevice(device);
  await signIn(page);
  await expect.poll(() => file().recipes.find((r) => r.id === "r01").name).toBe(en("r01").name);
  expect(file().recipes.find((r) => r.id === OWN.id)).toMatchObject(OWN);
  expect(file().recipes.find((r) => r.id === EDITED).steps.at(-1)).toBe("E2E: nachwürzen.");
  expect(file().recipes.find((r) => r.id === NOTED)).toMatchObject({ name: en(NOTED).name, feedback: "Weniger Salz" });
  const backups = drive.find("rezepte.de-backup.json");
  expect(backups).toHaveLength(1);
  expect(drive.read(backups[0].id).recipes).toEqual(oldCollection());

  // Das zweite Gerät desselben Kontos kommt auf denselben Stand und legt keine zweite Sicherung an.
  const second = (await oldDevice(device)).page;
  await signIn(second);
  await expect.poll(async () => (await idb(second, "recipes", "r01")).name).toBe(en("r01").name);
  expect(drive.find("rezepte.de-backup.json")).toHaveLength(1);
  expect(file().recipes).toHaveLength(DE.length + 1);
});

test("#197: an older backup file with German starters adds only what is really new", async ({ page }) => {
  await openApp(page);
  const res = await page.evaluate(async (recipes) => {
    const { importRecipes } = await import("/app/src/store.js");
    const plan = await importRecipes(recipes);
    return plan.toAdd.map((r) => r.name);
  }, [OWN, ...DE.map(({ feedback, rating, favorite, cookedCount, lastCooked, photos, ...r }) => r)]);
  expect(res).toEqual([OWN.name]);
  expect(await idb(page, "recipes")).toHaveLength(EN.length + 1);
});

test("#197: a starter deleted in another tab during the update is not brought back", async ({ page }) => {
  await openApp(page);
  const before = (await idb(page, "recipes")).length;
  const res = await page.evaluate(async () => {
    const db = await import("/app/src/data/db.js");
    return (await db.update("recipes", "gone", (cur) => cur && { ...cur })) === undefined;
  });
  expect(res).toBe(true);
  expect(await idb(page, "recipes")).toHaveLength(before);
});
