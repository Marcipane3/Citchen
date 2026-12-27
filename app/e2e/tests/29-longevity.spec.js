// 29-longevity — „Longevity Kitchen“ (US-20): aus dem ☰-Menü, Quellen je Aussage, Rezept-Link, offline.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, ui } from "../support/app.js";

test("from the ☰ menu: a topic shows ratings and source links and leads to a recipe", async ({ page }) => {
  await openApp(page);
  await menu(page, "longevity");
  await expect(page.locator("h1")).toHaveText(await ui(page, "longevity.title"));
  const topic = page.locator('.lk-topic[data-topic="legumes"]');
  await topic.locator("summary").click();
  const claims = topic.locator(".lk-claims li");
  await expect(claims.first()).toBeVisible();
  for (const li of await claims.all()) {
    await expect(li.locator(".badge")).toHaveCount(1);
    await expect(li.locator('a[href^="https://"][target="_blank"]')).toHaveCount(1);
  }
  await topic.locator(".lk-recipe").first().click();
  await expect(page).toHaveURL(/#\/cook\/r1749400026000$/);
});

test("the topics fit a small phone: nothing sticks out of its card, no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, "longevity");
  await expect(page.locator(".lk-topic").first()).toBeVisible();
  await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
  expect(await page.locator(".lk-topic").evaluateAll((cards) => cards.flatMap((c) => [...c.querySelectorAll("*")]
    .filter((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right).map((e) => e.textContent)))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test("a failed load says so", async ({ page }) => {
  await page.route("**/data/longevity.json", (r) => r.abort());
  await openApp(page, "longevity");
  await expect(page.locator("#lk-topics [role=alert]")).toHaveText(await ui(page, "longevity.loadError"));
});
