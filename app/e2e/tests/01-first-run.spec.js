// Flow 1 — Erststart: frisches Gerät, keine Sprache gewählt, kein Konto, kein Key.
import { test, expect, CURRENT_BUILD, snapshot } from "../support/fixtures.js";
import { idb, ui } from "../support/app.js";

test.use({ lang: "en" });

test("Erststart: Sprachauswahl, Basis-Rezepte aus dem Snapshot, Tab-Leiste, Build-Stempel", async ({ device }) => {
  const { page } = await device({ lang: null });
  await page.goto("/app/");

  // Sprachauswahl erscheint vor allem anderen und bietet alle vier Sprachen.
  const modal = page.locator(".lang-overlay");
  await expect(modal).toBeVisible();
  await expect(modal.locator(".lang-btn")).toHaveCount(4);
  // P8.2: Neue Installation → Standard ist Englisch (noch vor der Wahl).
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await modal.locator('[data-lang="en"]').click();
  await expect(modal).toHaveCount(0);

  // Kochbuch in der gewählten Sprache, gefüllt aus dem gebündelten Snapshot.
  const base = snapshot().recipes;
  await expect(page.locator(".app-header h1")).toHaveText("My Cookbook");
  await expect(page.locator(".app-header .sub")).toHaveText(`${base.length} recipes`);
  await expect(page.locator("#cards .rcard")).toHaveCount(base.length);
  await expect(page.locator("nav.tabbar .tab-lbl")).toHaveText(["Recipes", "Stock", "Shopping", "Plan", "AI"]);
  await expect(page.locator(".build-line")).toHaveText(`Build ${CURRENT_BUILD}`);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  // Lokal gespeichert: IndexedDB enthält die Sammlung, Herkunft = Snapshot, nichts „dirty“.
  expect((await idb(page, "recipes")).length).toBe(base.length);
  const meta = await idb(page, "kv", "collection");
  expect(meta.value).toMatchObject({ source: "snapshot", dirty: false, fileId: null });

  // Zweiter Start: keine Sprachauswahl mehr.
  await page.reload();
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
  await expect(page.locator(".lang-overlay")).toHaveCount(0);
});

test("P8.2: Bestehende Installation ohne gespeicherte Sprache bleibt Deutsch", async ({ device }) => {
  const { page, context } = await device({ lang: null });
  await context.addInitScript(() => { try { localStorage.setItem("kochv2_theme", "dark"); } catch (e) { /* egal */ } });
  await page.goto("/app/");
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
  await expect(page.locator(".lang-overlay")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  expect(await page.evaluate(() => localStorage.getItem("kochv2_lang"))).toBe("de");
});

test("Ohne Anmeldung: Einkaufsliste bleibt lokal, Anmelden wird angeboten", async ({ page }) => {
  await page.goto("/app/#/shopping");
  await expect(page.locator("#shop-sync .sl-login")).toBeVisible();
  await expect(page.locator("#shop-sync")).toContainText(await ui(page, "shopping.syncLocalTitle"));
});
