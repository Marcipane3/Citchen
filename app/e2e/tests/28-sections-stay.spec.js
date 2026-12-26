// Flow 28 — Sektionen im Katalog (Einkaufsliste und Lager): Ist oben eine Sektion offen und du öffnest
// weiter unten eine andere, klappt die obere zu. Die angetippte Überschrift bleibt trotzdem stehen.
import { test, expect } from "../support/fixtures.js";
import { openApp } from "../support/app.js";

// iPhone-Safari gleicht Sprünge nicht selbst aus („scroll anchoring“) — so wie dort testen.
const noAnchoring = (page) => page.addStyleTag({ content: "*, html, body { overflow-anchor: none !important; }" });
const yOf = (loc) => loc.evaluate((e) => e.getBoundingClientRect().top);
/** So scrollen, dass das Element bei y Pixeln unter dem oberen Rand steht. */
const scrollToY = (loc, y) => loc.evaluate((e, y) => window.scrollBy(0, e.getBoundingClientRect().top - y), y);

for (const [route, root] of [["shopping", "#shop-catalog"], ["lager", "#fridge-catalog"]]) {
  test(`${route}: untere Sektion öffnen, während oben eine offen ist → die Überschrift springt nicht`, async ({ page }) => {
    await openApp(page, route);
    await noAnchoring(page);
    const head = (sec) => page.locator(`${root} .cat-head[data-sec="${sec}"]`);
    const grid = (sec) => page.locator(`${root} .cat-head[data-sec="${sec}"] + .cat-grid`);

    let open = "Obst";
    await head(open).click();
    await expect(grid(open)).toBeVisible();
    for (const next of ["Konserven & Vorrat", "Haushalt & Drogerie"]) {
      await scrollToY(head(next), 450);
      const before = await yOf(head(next));
      await head(next).click();
      await expect(grid(next)).toBeVisible();
      await expect(grid(open)).toHaveCount(0);
      expect(Math.abs((await yOf(head(next))) - before)).toBeLessThanOrEqual(2); // vorher: mehrere hundert px
      open = next;
    }
  });
}

test("lager: Kachel antippen → sie bleibt unter dem Finger, obwohl die Kühlschrank-Liste darüber wächst", async ({ page }) => {
  await openApp(page, "lager");
  await noAnchoring(page);
  await page.locator('#fridge-catalog .cat-head[data-sec="Obst"]').click();
  const tiles = page.locator("#fridge-catalog .cat-item");
  const items = page.locator("#fridge-list .fridge-item");
  const n = await items.count();
  for (const i of [0, 1, 2]) {
    await scrollToY(tiles.nth(i), 450);
    const before = await yOf(tiles.nth(i));
    await tiles.nth(i).click();
    await expect(items).toHaveCount(n + i + 1);
    await expect(tiles.nth(i)).not.toHaveClass(/just-added/);
    await expect(tiles.nth(i)).toHaveCSS("transform", "none");
    expect(Math.abs((await yOf(tiles.nth(i))) - before)).toBeLessThanOrEqual(2);
  }
});

test("shopping: zehnmal schnell auf dieselbe Kachel → sie wandert nicht", async ({ page }) => {
  await openApp(page, "shopping");
  await noAnchoring(page);
  await page.locator('#shop-catalog .cat-head[data-sec="Gemüse"]').click();
  const tile = page.locator('#shop-catalog .cat-item[data-name="Ginger"]');
  await scrollToY(tile, 450);
  const before = await yOf(tile);
  for (let i = 0; i < 10; i++) {
    await tile.evaluate((e) => e.click());
    await page.waitForTimeout(120); // mitten in der Tipp-Animation (220 ms)
  }
  await expect(tile.locator(".ci-badge")).toHaveText("10");
  await expect(tile).not.toHaveClass(/just-added/);
  await expect(tile).toHaveCSS("transform", "none");
  expect(Math.abs((await yOf(tile)) - before)).toBeLessThanOrEqual(2); // mit der Oberkante gemessen: ~20 px
});
