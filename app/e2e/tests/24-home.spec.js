// Flow 24 — Startseite (#251): „Was kann ich jetzt kochen?“ und Suche/Filter in Daumenreichweite.
import { test, expect } from "../support/fixtures.js";
import { openApp, waitForCookbook, card, sheet, tab, openFilters } from "../support/app.js";

const now = (page) => page.locator("#cookNow");
const rows = (page) => page.locator("#cookNow .now-row");
const MIDDLE = 844 / 2;

/** Artikel im Lager als vorhanden eintragen (über die Oberfläche). */
async function fillFridge(page, ...names) {
  await tab(page, "lager");
  for (const n of names) {
    await page.locator("#fridge-name").fill(n);
    await page.locator("#fridge-add").click();
  }
  await expect(page.locator("#fridge-list")).toContainText(/\S/);
}

test("#251: search, filters and + sit in the lower half; the filter area stays there too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  await waitForCookbook(page);
  for (const sel of ["#search", "#filterBtn", "#addBtn"]) expect((await page.locator(sel).boundingBox()).y, sel).toBeGreaterThan(MIDDLE);
  await expect(page.locator("#chips")).toBeHidden();
  await openFilters(page);
  expect((await page.locator("#filterControls").boundingBox()).y).toBeGreaterThan(MIDDLE);
  const bar = await page.locator("#cookBar").boundingBox();
  expect(bar.y + bar.height).toBeLessThanOrEqual((await page.locator("nav.tabbar").boundingBox()).y + 1);

  // Der Knopf zählt die Filter, auch wenn die Fläche zu ist; nach einem Tab-Wechsel ist sie zu, der Filter wirkt weiter.
  await page.locator('[data-chip="__t15"]').click();
  await expect(page.locator("#filterBtn")).toHaveText("Filter · 1");
  await tab(page, "shopping");
  await tab(page, "cookbook");
  await expect(page.locator("#filterControls")).toBeHidden();
  await expect(page.locator("#filterBtn")).toHaveText("Filter · 1");
});

test("#251: the last recipe scrolls clear of the bar", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const last = await page.locator("#cards .rcard").last().boundingBox();
  expect(last.y + last.height).toBeLessThan((await page.locator("#cookBar").boundingBox()).y);
});

test("#251: new install shows no recipes, only the links; with food at home up to 3 recipes, tap opens one", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  await expect(now(page)).not.toHaveClass(/wait/);
  await expect(rows(page)).toHaveCount(0);
  await expect(now(page)).toHaveText(/^\s*What can I cook now\?\s*Stock →\s*🃏 Swipe through dishes →\s*$/);
  await page.locator("#nowStock").click();
  await expect(page).toHaveURL(/#\/lager$/);

  await fillFridge(page, "Eggs", "Onions", "Garlic");
  await tab(page, "cookbook");
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first().locator(".now-sub")).toHaveText("✓ You have everything");
  const name = await rows(page).first().locator(".now-name").textContent();
  await rows(page).first().click();
  await expect((await sheet(page)).locator(".detail-name")).toHaveText(name);
});

test("#251: nothing fits: the card says so", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    const L = await import("/app/src/data/lager.js");
    await L.setPantry([]);
    await L.updateFridge(() => [{ name: "Limetten", menge: "" }]);
  });
  await page.reload();
  await expect(now(page)).toContainText("Nothing fits what you have at home yet.");
  await expect(page.locator("#nowStock")).toBeVisible();
});

test("#251: searching and filtering hide the card, clearing brings it back", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  await page.locator("#search").fill("lentil");
  await expect(now(page)).toBeHidden();
  await page.locator("#search").fill("");
  await expect(now(page)).toBeVisible();
  await openFilters(page);
  await page.locator('[data-chip="__fav"]').click();
  await expect(now(page)).toBeHidden();
  await page.locator("#clearFilters").click();
  await expect(now(page)).toBeVisible();
});

test("#251: a refresh in the background doesn’t interrupt typing", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  await page.locator("#search").click();
  await page.keyboard.type("len");
  await page.evaluate(async () => { (await import("/app/src/store.js")).emit(); });
  await page.keyboard.type("til");
  await expect(page.locator("#search")).toHaveValue("lentil");
  await expect(card(page, "Hearty Lentil Stew")).toBeVisible();
});
