// Flow 19 — Nährwerte anzeigen (L2.2, #126): kcal auf der Karte, kcal + Makros im Detail; ohne Schätzung keine Zahl.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, card, sheet, idb, waitForCookbook, openFilters } from "../support/app.js";

const base = snapshot("en").recipes;                         
const curry = base.find((r) => r.id === "r01");               // „~4“, alle Zutaten im Stamm → exakt
const starter = base.find((r) => r.id === "r1749400089000");  // „1 Glas Starter“ → keine Schätzung

test("L2.2: Karte zeigt kcal, Detail kcal + Eiweiß/Kohlenhydrate/Fett; nichts wird gespeichert", async ({ page }) => {
  await openApp(page);
  await expect(card(page, curry.name).locator(".kcal")).toHaveText(/^\d[\d.]* kcal$/);
  const before = await idb(page, "recipes", curry.id);
  await card(page, curry.name).click();
  const d = await sheet(page);
  await expect(d.locator(".nutrition")).toContainText(/kcal.*protein.*carbs.*fat.*per serving/s);
  await expect(d.locator(".nutrition")).not.toContainText("kcal kcal");
  await page.keyboard.press("Escape");
  expect(await idb(page, "recipes", curry.id)).toEqual(before);
  expect(JSON.stringify(before)).not.toMatch(/kcal/);
});

test("L2.2: Rezept ohne Schätzung zeigt keine Zahl", async ({ page }) => {
  await openApp(page);
  await expect(card(page, starter.name)).toBeVisible();
  await expect(card(page, starter.name).locator(".kcal")).toHaveCount(0);
  await card(page, starter.name).click();
  const d = await sheet(page);
  await expect(d.locator(".nutrition")).toHaveCount(0);
});

test("M2: Nährwert-Chip schränkt die Liste ein; nichts wird gespeichert", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  const all = await page.locator("#cards .rcard").count();
  await openFilters(page);
  const chip = page.locator('[data-chip="__light"]');
  await expect(chip).toBeVisible();
  await expect(chip).toContainText("500 kcal");
  await chip.click();
  const n = await page.locator("#cards .rcard").count();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(all);
  for (const k of await page.locator("#cards .rcard .kcal").allTextContents()) {
    expect(parseFloat(k.replace(/[^\d.,]/g, "").replace(".", "").replace(",", "."))).toBeLessThan(500);
  }
  expect(JSON.stringify(await idb(page, "recipes", curry.id))).not.toMatch(/__light|protein/);
});
