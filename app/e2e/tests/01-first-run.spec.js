// Flow 1 — Erststart: frisches Gerät, kein Konto, kein Key.
import { test, expect, CURRENT_BUILD, snapshot } from "../support/fixtures.js";
import { idb, ui } from "../support/app.js";

test("Erststart: Englisch ohne Sprachauswahl, Starter-Rezepte aus dem Snapshot, Tab-Leiste, Build-Stempel", async ({ device }) => {
  const { page } = await device({ fresh: true });
  await page.goto("/app/");
  await expect(page.locator("#tour-title")).toHaveText("Your cookbook"); // das Erste, was man sieht, ist die Tour
  await page.locator(".tour-skip").click();

  const base = snapshot().recipes;
  await expect(page.locator(".app-header h1")).toHaveText("My Cookbook");
  await expect(page.locator(".app-header .sub")).toHaveText(`${base.length} recipes`);
  await expect(page.locator("#cards .rcard")).toHaveCount(base.length);
  await expect(page.locator("nav.tabbar .tab-lbl")).toHaveText(["Recipes", "Stock", "Shopping", "Plan", "AI"]);
  await expect(page.locator(".build-line")).toHaveText(`Build ${CURRENT_BUILD}`);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  // Lokal gespeichert: der englische Snapshot, Herkunft = Snapshot, nichts „dirty“.
  expect((await idb(page, "recipes")).length).toBe(base.length);
  const r01 = await idb(page, "recipes", "r01"), want = base.find((r) => r.id === "r01");
  for (const f of ["name", "ingredients", "steps", "tips", "time", "servings", "category"]) expect(r01[f]).toEqual(want[f]);
  const meta = await idb(page, "kv", "collection");
  expect(meta.value).toMatchObject({ source: "snapshot", dirty: false, fileId: null });
  expect(await idb(page, "kv", "recipesGermanBackup")).toBeUndefined(); // nichts umzustellen
  expect(await page.evaluate(() => localStorage.getItem("kochv2_lang"))).toBeNull();
});

test("Ohne Anmeldung: Einkaufsliste bleibt lokal, Anmelden wird angeboten", async ({ page }) => {
  await page.goto("/app/#/shopping");
  await expect(page.locator("#shop-sync .sl-login")).toBeVisible();
  await expect(page.locator("#shop-sync")).toContainText(await ui(page, "shopping.syncLocalTitle"));
});
