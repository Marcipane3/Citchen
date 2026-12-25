// Flow 13 — v2.17 „Rezepte schneller finden“ (F4): Sortierung (pro Gerät gemerkt, seit #251 in der
// Filter-Fläche), Suche mit mehreren Wörtern ohne Umlaut-/ß-Stolperer, Zeit-Chips ≤ 15 / ≤ 60.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, card, sheet, idb, openFilters } from "../support/app.js";

const base = snapshot("en").recipes;
const firstCardName = (page) => page.locator("#cards .rcard .rname").first().textContent();

test("Sortieren: neueste zuerst beim ersten Öffnen, A–Z und „zuletzt gekocht“, Wahl übersteht den Neustart", async ({ page }) => {
  await openApp(page);
  await openFilters(page);
  const sel = page.locator("#sortSel");
  await expect(sel).toHaveValue("newest");
  expect(await firstCardName(page)).toBe(base[base.length - 1].name); // jüngste Basis-id oben

  await sel.selectOption("az");
  const az = [...base].map((r) => r.name).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  expect(await firstCardName(page)).toBe(az[0]);

  // „Heute gekocht“ bei einem Rezept → mit „zuletzt gekocht“ steht es oben.
  const pick = base[40];
  await page.locator("#search").fill(pick.name);
  await card(page, pick.name).click();
  const d = await sheet(page);
  await d.locator(".cooked").click();
  await expect.poll(async () => (await idb(page, "recipes", pick.id)).cookedCount).toBe((pick.cookedCount || 0) + 1);
  await page.keyboard.press("Escape");
  await page.locator("#search").fill("");
  await sel.selectOption("lastCooked");
  expect(await firstCardName(page)).toBe(pick.name);

  await page.reload();
  await expect(page.locator("#sortSel")).toHaveValue("lastCooked");
  expect(await firstCardName(page)).toBe(pick.name);
});

test("Suche: mehrere Wörter müssen alle passen; ß und Umlaute egal", async ({ page }) => {
  await openApp(page);
  const sauce = base.find((r) => r.id === "r1749400096000"); // Cheese Cream Sauce (Béchamel Base) — Akzent im Namen
  await page.locator("#search").fill("bechamel cheese");
  await expect(card(page, sauce.name)).toBeVisible();
  const n = await page.locator("#cards .rcard").count();
  expect(n).toBeGreaterThan(0);
  for (const name of await page.locator("#cards .rcard .rname").allTextContents()) {
    const r = base.find((x) => x.name === name);
    const hay = [r.name, ...(r.ingredients || []), r.tips, r.cuisine].join(" ").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
    expect(hay).toContain("bechamel");
    expect(hay).toContain("cheese");
  }
  await page.locator("#search").fill("bechamel xyzunknown");
  await expect(page.locator("#cards .rcard")).toHaveCount(0);
});

test("Zeit-Chips: ≤ 15 Min zeigt nur schnelle Rezepte", async ({ page }) => {
  await openApp(page);
  await openFilters(page);
  const chip = page.locator('[data-chip="__t15"]');
  await expect(chip).toBeVisible();
  await expect(page.locator('[data-chip="__t60"]')).toBeVisible();
  await chip.click();
  const shown = await page.locator("#cards .rcard").count();
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(base.length);
});

test("“≤ 15 min” + “Everyday”: AND shows the overlap, OR the union", async ({ page }) => {
  await openApp(page);
  await openFilters(page);
  const cards = page.locator("#cards .rcard");
  const tap = (sel) => page.locator(sel).click();
  await tap('[data-chip="__t15"]');
  const quick = await cards.count();
  await tap('[data-chip="__t15"]');
  await tap('[data-chip="__alltag"]');
  const everyday = await cards.count();
  await tap('[data-chip="__t15"]');
  const both = await cards.count();
  expect(both).toBeGreaterThan(0);
  expect(both).toBeLessThan(everyday);
  expect(both).toBeLessThanOrEqual(quick);
  await tap('[data-mode="or"]');
  await expect(cards).toHaveCount(quick + everyday - both);
});
