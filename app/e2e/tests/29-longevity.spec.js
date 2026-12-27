// 29-longevity — „Longevity Kitchen“ (US-20): aus dem ☰-Menü, Quellen je Aussage, Rezept-Link, offline.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, ui, sheet, tab, waitForCookbook } from "../support/app.js";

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

const daily = (page) => page.locator("#dailyTopic");
const at = (page, day) => page.clock.setFixedTime(new Date(`${day}T12:00:00`));

test("topic of the day: the start page shows one fact; a tap opens text, sources, recipes and the overview card", async ({ page }) => {
  await at(page, "2027-01-10");
  await openApp(page);
  await expect(daily(page).locator(".now-sub")).toHaveText(/\S/);
  const title = await daily(page).locator(".now-name").textContent();
  await daily(page).locator(".now-row").click();
  const sh = await sheet(page);
  expect(title).toContain(await sh.locator(".detail-name").textContent());
  await expect(sh.locator(".lk-claims li").first()).toBeVisible();
  for (const li of await sh.locator(".lk-claims li").all()) await expect(li.locator('a[href^="https://"][target="_blank"]')).toHaveCount(1);
  await expect(sh.locator(".lk-recipe").first()).toBeVisible();
  const card = sh.locator("[data-overview]").first(), id = await card.getAttribute("data-overview");
  await card.click();
  await expect(page.locator(".overlay")).toHaveCount(0);
  await expect(page.locator(`.lk-topic[data-topic="${id}"]`)).toHaveAttribute("open", "");
  const summary = page.locator(`.lk-topic[data-topic="${id}"] summary`), header = page.locator(".app-header");
  await expect.poll(async () => {
    const s = await summary.boundingBox(), h = await header.boundingBox();
    return s.y >= h.y + h.height && s.y < h.y + h.height + 60; // direkt unter der Kopfzeile, nicht dahinter
  }).toBe(true);
});

test("topic of the day: a new day brings another one; ✕ hides it until tomorrow; the switch in Settings turns it off", async ({ page }) => {
  await at(page, "2027-01-10");
  await openApp(page);
  const first = await daily(page).locator(".now-name").textContent();
  await daily(page).getByRole("button", { name: await ui(page, "longevity.daily.hide") }).click();
  await expect(daily(page)).toHaveCount(0);
  await page.reload();
  await waitForCookbook(page);
  await expect(daily(page)).toHaveCount(0);

  await at(page, "2027-01-11");
  await page.reload();
  await expect(daily(page).locator(".now-name")).toHaveText(/\S/);
  expect(await daily(page).locator(".now-name").textContent()).not.toBe(first);

  await menu(page, "settings");
  await page.locator("#set-daily").uncheck();
  await tab(page, "cookbook");
  await expect(daily(page)).toHaveCount(0);
  await page.reload();
  await waitForCookbook(page);
  await expect(daily(page)).toHaveCount(0);
  await menu(page, "settings");
  await page.locator("#set-daily").check();
  await tab(page, "cookbook");
  await expect(daily(page)).toBeVisible();
});

test("topic of the day: an app left open overnight shows the new day’s topic, also after ✕ the day before", async ({ page }) => {
  const wake = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await at(page, "2027-01-10");
  await openApp(page);
  const name = daily(page).locator(".now-name"), first = await name.textContent();
  await at(page, "2027-01-11");
  await wake();
  await expect(name).not.toHaveText(first);
  await daily(page).locator(".daily-hide").click();
  await wake();
  await expect(daily(page)).toHaveCount(0);
  await at(page, "2027-01-12");
  await wake();
  await expect(daily(page)).toBeVisible();
});

test("without the daily list the Longevity Kitchen still shows its cards; the start page card returns once it loads", async ({ page }) => {
  await page.route("**/data/longevity-daily.json", (r) => r.abort());
  await openApp(page, "longevity");
  await expect(page.locator(".lk-topic").first()).toBeVisible();
  await expect(page.locator("#lk-daily")).toHaveCount(0);
  await tab(page, "cookbook");
  await expect(daily(page)).toHaveCount(0);
  await page.unroute("**/data/longevity-daily.json");
  await menu(page, "longevity");
  await expect(page.locator("#lk-daily")).toBeVisible();
  await tab(page, "cookbook");
  await expect(daily(page)).toBeVisible();
});

test("topic of the day: gone while searching, and gone without an error when it can’t load", async ({ page }) => {
  await openApp(page);
  await expect(daily(page)).toBeVisible();
  await page.locator("#search").fill("lentil");
  await expect(daily(page)).toBeHidden();
  await page.locator("#search").fill("");
  await expect(daily(page)).toBeVisible();
  await page.route("**/data/longevity-daily.json", (r) => r.abort());
  await page.reload();
  await waitForCookbook(page);
  await expect(daily(page)).toHaveCount(0);
});

test("daily topics open from the Longevity Kitchen and fits a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page, "longevity");
  await page.locator("#lk-daily summary").click();
  for (const row of (await page.locator("#lk-daily [data-daily]").all()).slice(0, 3)) {
    await row.click();
    const sh = await sheet(page);
    await expect(sh.locator(".lk-claims li").first()).toBeVisible();
    expect(await sh.evaluate((s) => s.scrollWidth - s.clientWidth)).toBeLessThanOrEqual(0);
    await sh.locator(".close").click();
    await expect(page.locator(".overlay")).toHaveCount(0);
  }
});
