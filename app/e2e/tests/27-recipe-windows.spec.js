// #290 — zwei Fenster derselben App (ein Browser, ein Speicher) speichern gleichzeitig ein Rezept.
import { test, expect } from "../support/fixtures.js";
import { openApp, tab, card, sheet, fillForm, signIn, syncRecipes, idb } from "../support/app.js";

const FILE = "rezepte.json";
const NAMES = ["E2E Fenster 1", "E2E Fenster 2"];

async function fillRecipe(page, name) {
  await tab(page, "cookbook");
  await page.locator("#addBtn").click();
  const form = await sheet(page);
  await fillForm(form, { name, ingredients: ["1 Zutat"], steps: ["Kochen."] });
  return form.locator(".save-btn");
}
/** Beide Knöpfe zur selben Uhrzeit drücken, nicht einen nach dem anderen. */
const clickTogether = (buttons) => {
  const at = Date.now() + 500;
  return Promise.all(buttons.map((b) => b.evaluate((el, at) => new Promise((done) => setTimeout(() => { el.click(); done(); }, at - Date.now())), at)));
};

test("#290: two windows save a recipe at the same moment, without Drive → both are stored", async ({ page }) => {
  await openApp(page);
  const other = await page.context().newPage();
  await openApp(other);
  const buttons = [await fillRecipe(page, NAMES[0]), await fillRecipe(other, NAMES[1])];
  await clickTogether(buttons);
  for (const p of [page, other]) await expect(p.locator(".overlay")).toHaveCount(0);
  await page.reload();
  for (const name of NAMES) await expect(card(page, name)).toBeVisible();
});

test("#290: two windows save a recipe at the same moment with a slow Drive → both on the device and in rezepte.json", async ({ page, drive }) => {
  await openApp(page);
  await signIn(page);
  const other = await page.context().newPage();
  await openApp(other);
  await drive.idle();
  const buttons = [await fillRecipe(page, NAMES[0]), await fillRecipe(other, NAMES[1])];
  drive.latency = 400;
  await clickTogether(buttons);
  for (const p of [page, other]) await expect(p.locator(".sync-line")).toHaveText("Synced ✓", { timeout: 15_000 });
  drive.latency = 0;
  await drive.idle();
  const [file, ...more] = drive.find(FILE);
  expect(more).toHaveLength(0);
  expect(drive.read(file.id).recipes.map((r) => r.name)).toEqual(expect.arrayContaining(NAMES));
  expect((await idb(page, "kv", "collection")).value.dirty).toBe(false);
  await page.reload();
  for (const name of NAMES) await expect(card(page, name)).toBeVisible();
});

test("#293: both windows sync at the same moment → both show the recipe Drive brought", async ({ page, drive }) => {
  await openApp(page);
  await signIn(page);
  const other = await page.context().newPage();
  await openApp(other);
  await drive.idle();
  const name = "E2E vom Partner";
  drive.write(drive.find(FILE)[0].id, (json) => ({ ...json, updated: new Date().toISOString(), recipes: [{ ...json.recipes[0], id: "r1799999999999", name }, ...json.recipes] }));
  drive.latency = 200;
  await Promise.all([page, other].map(syncRecipes));
  for (const p of [page, other]) {
    await tab(p, "cookbook");
    await expect(card(p, name)).toBeVisible();
  }
});
