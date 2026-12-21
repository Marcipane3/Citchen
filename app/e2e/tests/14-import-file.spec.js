// Flow 14 — G2.3: Einstellungen → „Rezepte aus Datei importieren“ (Dateiwahl, Ergebnis-Blatt, Persistenz, Fehler, offline).
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, waitForCookbook, menu, sheet, tab } from "../support/app.js";

const base = snapshot("en").recipes;
const recipe = (id, name) => ({ id, name, category: "Vegetarische Hauptgerichte", ingredients: ["1 Zwiebel"], steps: ["Kochen"], time: "10 Min" });
const jsonFile = (recipes) => ({ name: "import.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ version: 3, updated: "2026-10-27T00:00:00Z", recipes })) });

async function pick(page, file) {
  await menu(page, "settings");
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#data-import").click();
  await (await chooser).setFiles(file);
  return sheet(page);
}

test("Import: Knopf in den Einstellungen öffnet Dateiwahl für .json", async ({ page }) => {
  await openApp(page);
  await menu(page, "settings");
  await expect(page.locator("#data-import")).toContainText("Import recipes from file");
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#data-import").click();
  expect(await chooser).toBeTruthy();
});

test("Import: Ergebnis-Blatt, neue Rezepte im Kochbuch und nach Reload, neue ID bei Kollision, offline", async ({ page, context }) => {
  await openApp(page);
  await waitForCookbook(page);
  await context.setOffline(true);
  const s = await pick(page, jsonFile([recipe("imp-1", "Importtopf Alpha"), { id: "kaputt" }, { ...recipe(base[0].id, "Kollisionsrezept") }]));
  await expect(s.locator(".import-summary")).toHaveText("2 imported · 1 skipped · 1 got a new id");
  await expect(s.locator(".import-reasons li")).toHaveCount(1);
  await s.locator(".import-done").click();
  await tab(page, "cookbook");
  await page.locator("#search").fill("Importtopf Alpha");
  await expect(page.locator("#cards .rcard")).toHaveCount(1);
  await page.locator("#search").fill("Kollisionsrezept");
  await expect(page.locator("#cards .rcard")).toHaveCount(1);
  await page.reload();
  await waitForCookbook(page);
  await page.locator("#search").fill("Importtopf Alpha");
  await expect(page.locator("#cards .rcard")).toHaveCount(1);
  // Das Original mit der kollidierenden ID blieb unverändert.
  await page.locator("#search").fill(base[0].name);
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
});

test("Import: Round-Trip Export → Import überspringt alle identischen Rezepte (#48)", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  await page.evaluate(() => { delete navigator.canShare; });
  await menu(page, "settings");
  const dl = page.waitForEvent("download");
  await page.locator("#data-export").click();
  const path = await (await dl).path();
  const s = await pick(page, path);
  await expect(s.locator(".import-summary")).toContainText(`0 imported · ${base.length} skipped · 0 got a new id`);
  await expect(s.locator(".import-summary")).not.toHaveClass(/err/);
});

test("Import: ungültige Datei zeigt Fehler und ändert nichts", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  const before = await page.locator("#cards .rcard").count();
  const s = await pick(page, { name: "x.json", mimeType: "application/json", buffer: Buffer.from("{kein json") });
  await expect(s.locator(".import-summary")).toContainText("Nothing imported");
  await s.locator(".import-done").click();
  await tab(page, "cookbook");
  await expect(page.locator("#cards .rcard")).toHaveCount(before);
});

test("Import (EN): ungültiges JSON zeigt den englischen Grund, kein Deutsch (#84)", async ({ device }) => {
  const { page } = await device();
  await openApp(page);
  await waitForCookbook(page);
  const s = await pick(page, { name: "x.json", mimeType: "application/json", buffer: Buffer.from("{kein json") });
  await expect(s.locator(".import-reasons li")).toHaveText("The file is not valid JSON.");
  await expect(s).not.toContainText("Datei");
});

test("Import (EN): übersprungenes Rezept = eine Zeile mit Nummer, Name, Feldnamen (#84)", async ({ device }) => {
  const { page } = await device();
  await openApp(page);
  await waitForCookbook(page);
  const bad = { id: "p3", name: "Pasta al limone", category: "Pasta", ingredients: ["1 Zitrone"], steps: "x" };
  const s = await pick(page, jsonFile([recipe("ok-1", "Gut"), recipe("ok-2", "Auch gut"), bad]));
  await expect(s.locator(".import-reasons li")).toHaveText("Recipe 3 “Pasta al limone”: invalid fields: category, steps");
});

test("Import (EN): gültige Datei ohne Rezepte → neutrale Meldung, kein Fehler, keine Liste (#84)", async ({ device }) => {
  const { page } = await device();
  await openApp(page);
  await waitForCookbook(page);
  const s = await pick(page, jsonFile([]));
  await expect(s.locator(".import-summary")).toHaveText("The file contains no recipes.");
  await expect(s.locator(".import-summary")).not.toHaveClass(/err/);
  await expect(s.locator(".import-reasons")).toHaveCount(0);
  await expect(s).not.toContainText("skipped");
  await expect(s).not.toContainText("–");
});
