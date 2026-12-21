// Flow 2 — Sprachwechsel: UI + Basis-Rezepte wechseln sofort (ohne Reload), gespeichert bleibt
// IMMER kanonisches Deutsch (Drive-Datei wird mit v1 und Projekt-Claude geteilt).
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, menu, tab, card, idb, sheet, fillForm } from "../support/app.js";

test.use({ lang: "de" }); // E1.2 (#192) schreibt diese Datei um

test("Sprachwechsel DE → ES → DE: Oberfläche und Basis-Rezepte übersetzt, Daten bleiben deutsch", async ({ device }) => {
  const dev = await device();
  const { page } = dev;
  const de = snapshot().recipes.find((r) => r.id === "r01");
  const es = snapshot("es").recipes.find((r) => r.id === "r01");
  expect(es.name).not.toBe(de.name);

  await openApp(page);
  await expect(card(page, de.name)).toBeVisible();

  await menu(page, "settings");
  await page.locator('[data-setlang="es"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator('[data-setlang="es"]')).toHaveClass(/\bon\b/);
  await expect(page.locator("nav.tabbar .tab-lbl").first()).toHaveText("Recetas");

  await tab(page, "cookbook");
  await expect(page.locator(".app-header h1")).toHaveText("Mi recetario");
  await expect(card(page, es.name)).toBeVisible();
  await expect(card(page, de.name)).toHaveCount(0);

  // Favorit in der ES-Ansicht setzen → landet auf dem deutschen Datensatz.
  await card(page, es.name).locator(".card-heart").click();
  await expect.poll(async () => (await idb(page, "recipes", "r01")).favorite).toBe(true);
  const stored = await idb(page, "recipes", "r01");
  expect(stored.name).toBe(de.name);
  expect(stored.ingredients).toEqual(de.ingredients);
  expect(stored.category).toBe(de.category);
  // Regression v2.14.1: nach einem Besuch der Einstellungen schlug jedes Speichern fehl
  // („Speichern fehlgeschlagen“), weil deren Listener nach dem Verlassen weiterliefen.
  expect(dev.dialogs).toEqual([]);

  // T3 (DG-02): „Bearbeiten“ in der spanischen Oberfläche öffnet das deutsche Original und
  // schreibt nie die Übersetzung in die Rezeptdatei.
  await page.locator("#search").fill(es.name);
  await card(page, es.name).click();
  const detail = await sheet(page);
  await detail.locator(".edit").click();
  const form = await sheet(page);
  await expect(form.locator(".form-original")).toBeVisible();
  await expect(form.locator("#f-name")).toHaveValue(de.name);
  await expect(form.locator("#f-ing .ing-row")).toHaveCount(de.ingredients.length);
  await form.locator("#f-time").fill("40 Min");
  await form.locator(".save-btn").click();
  expect((await idb(page, "recipes", "r01")).ingredients).toEqual(de.ingredients); // unberührte Zeilen bleiben Zeichen für Zeichen
  await expect.poll(async () => (await idb(page, "recipes", "r01")).time).toBe("40 Min");
  const afterEdit = await idb(page, "recipes", "r01");
  expect(afterEdit.name).toBe(de.name);
  expect(afterEdit.ingredients).toEqual(de.ingredients);
  expect(afterEdit.steps).toEqual(de.steps);
  await page.keyboard.press("Escape");
  await page.locator("#search").fill("");

  // Sprache überlebt den Neustart.
  await page.reload();
  await expect(page.locator(".app-header h1")).toHaveText("Mi recetario");

  await menu(page, "settings");
  await page.locator('[data-setlang="de"]').click();
  await tab(page, "cookbook");
  await expect(page.locator(".app-header h1")).toHaveText("Mein Kochbuch");
  await expect(card(page, de.name).locator(".card-heart")).toHaveText("♥");
});

test("v2.16.2: in der spanischen Oberfläche bearbeitete Schritte sind danach sichtbar, unveränderte Felder bleiben übersetzt", async ({ device }) => {
  const { page } = await device();
  const de = snapshot().recipes.find((r) => r.id === "r01");
  const es = snapshot("es").recipes.find((r) => r.id === "r01");
  const newSteps = [...de.steps.slice(0, -1), "E2E: alles 20 Min köcheln lassen."];

  await openApp(page);
  await menu(page, "settings");
  await page.locator('[data-setlang="es"]').click();
  await tab(page, "cookbook");
  await page.locator("#search").fill(es.name);
  await card(page, es.name).click();
  await (await sheet(page)).locator(".edit").click();
  const form = await sheet(page);
  await fillForm(form, { steps: newSteps });
  await form.locator(".save-btn").click();

  // Nach dem Speichern öffnet die Rezeptansicht wieder: Name weiter spanisch, Schritte = die Bearbeitung.
  const detail = await sheet(page);
  await expect(detail.locator(".detail-name")).toHaveText(es.name);
  await expect(detail).toContainText("E2E: alles 20 Min köcheln lassen.");
  expect((await idb(page, "recipes", "r01")).steps).toEqual(newSteps);
});
