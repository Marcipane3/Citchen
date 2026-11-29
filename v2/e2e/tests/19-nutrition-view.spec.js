// Flow 19 — Nährwerte anzeigen (L2.2, #126): kcal auf der Karte, kcal + Makros im Detail; ohne Schätzung keine Zahl.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, card, sheet, idb } from "../support/app.js";

const base = snapshot().recipes;
const curry = base.find((r) => r.id === "r01");               // „~4“, alle Zutaten im Stamm → exakt
const starter = base.find((r) => r.id === "r1749400089000");  // „1 Glas Starter“ → keine Schätzung

test("L2.2: Karte zeigt kcal, Detail kcal + Eiweiß/Kohlenhydrate/Fett; nichts wird gespeichert", async ({ page }) => {
  await openApp(page);
  await expect(card(page, curry.name).locator(".kcal")).toHaveText(/^\d[\d.]* kcal$/);
  const before = await idb(page, "recipes", curry.id);
  await card(page, curry.name).click();
  const d = await sheet(page);
  await expect(d.locator(".nutrition")).toContainText(/kcal.*Eiweiß.*Kohlenhydrate.*Fett.*pro Portion/s);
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
