// „Your week“ (#321): Gekochtes und Geplantes je Lebensmittelgruppe, „etwas anderes gegessen“, Ziele. Nur auf dem Gerät.
import { test, expect } from "../support/fixtures.js";
import { openApp, openRecipe, sheet, tab, menu, idb, waitForCookbook } from "../support/app.js";

const DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const row = (page, g) => page.locator(`.bal-rows [data-group="${g}"]`);
const counts = async (page, g) => [await row(page, g).locator(".eaten").count(), await row(page, g).locator(".planned").count()];
const log = async (page) => (await idb(page, "kv", "mealLog"))?.value || [];

/** Mittwoch, 30. Dezember 2026, mit einem Hülsenfrucht- und einem Fischgericht aus dem Startkochbuch. */
async function start(page) {
  await page.clock.setFixedTime(new Date("2026-12-30T18:00:00"));
  await openApp(page);
  await waitForCookbook(page);
  await page.waitForFunction(async () => !!(await import("/app/src/store.js")).getItemIndex());
  return page.evaluate(async () => {
    const [{ state, getItemIndex }, { foodGroup }, { MEAL_CATEGORIES }] = await Promise.all(
      ["store.js", "data/foodGroup.js", "features/planner/logic.js"].map((p) => import("/app/src/" + p)));
    const pick = (g) => state.recipes.find((r) => MEAL_CATEGORIES.includes(r.category) && foodGroup(r, getItemIndex()) === g);
    return Object.fromEntries(["legumes", "fish"].map((g) => [g, { id: pick(g).id, name: pick(g).name }]));
  });
}

const savePlan = (page, over) => page.evaluate(async ([days, over]) => {
  const db = await import("/app/src/data/db.js");
  await db.put("plans", { id: "current", weekOf: "2026-12-28", days: days.map((day) => ({ day, recipeId: null, slot: "alltag", ...over[day] })) });
}, [DAYS, over]);

test("weekly balance: planned is pale, cooked is filled, and the same dish counts once", async ({ page }) => {
  const { legumes, fish } = await start(page);
  await savePlan(page, { Mi: { recipeId: legumes.id }, Do: { recipeId: legumes.id, leftoverOf: "Mi" }, Fr: { recipeId: fish.id } });
  await tab(page, "planner");
  await expect(page.locator("#plan-balance")).toHaveText("🌱 Weekly balance: 🫘 2 · 🐟 1 ›");
  await page.locator('.plan-day[data-day="Mi"] .pd-cooked').click();
  await expect.poll(async () => (await log(page)).map((m) => m.date)).toEqual(["2026-12-30", "2026-12-31"]);
  await page.keyboard.press("Escape"); // „How was it?“

  // Dasselbe noch einmal im Kochbuch angetippt: bleibt ein Essen.
  await tab(page, "cookbook");
  const s = await openRecipe(page, legumes.name);
  await s.locator(".cooked").click();
  await expect.poll(async () => (await idb(page, "recipes", legumes.id)).cookedCount).toBe(2);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await tab(page, "planner");
  await page.locator("#plan-balance").click();
  await expect(page).toHaveURL(/#\/longevity$/);
  await expect.poll(() => counts(page, "legumes")).toEqual([1, 1]);
  await expect.poll(() => counts(page, "fish")).toEqual([0, 1]);
  await expect(row(page, "legumes")).toHaveAttribute("aria-label", "🫘 Legumes: 1 eaten, 1 planned, target 1–3 a week");
  await expect(page.locator("#lk-balance")).toContainText("1 of 3 days so far known");
  expect(await idb(page, "recipes", legumes.id)).not.toHaveProperty("mealLog");
});

test("I ate something else: one tap for the chosen day, can be taken back, survives a restart", async ({ page }) => {
  await start(page);
  await menu(page, "longevity");
  await page.locator("#balAdd").click();
  const s = await sheet(page);
  await expect(s.locator("[data-date]")).toHaveText(["Mon", "Tue", "Today"]);
  await expect(s.locator('[aria-pressed="true"]')).toHaveText("Today");
  await s.locator("[data-date]").first().click();
  await s.locator('[data-group="fish"]').evaluate((b) => { b.click(); b.click(); }); // Doppeltipp zählt einmal
  await expect(page.locator(".overlay")).toHaveCount(0);
  await expect.poll(() => counts(page, "fish")).toEqual([1, 0]);
  expect((await log(page)).map((m) => [m.date, m.group])).toEqual([["2026-12-28", "fish"]]);

  await page.reload();
  await expect.poll(() => counts(page, "fish")).toEqual([1, 0]);
  await page.locator(".bal-meals summary").click();
  await expect(page.locator(".bal-meals li")).toHaveCount(1);
  await page.locator(".bal-meals [data-remove]").click();
  await expect.poll(() => counts(page, "fish")).toEqual([0, 0]);
  await expect(page.locator("#balAdd")).toBeFocused();
  expect(await log(page)).toEqual([]);
});

test("targets can be changed and reset, and are not called official", async ({ page }) => {
  await start(page);
  await menu(page, "longevity");
  await page.locator("#balTargets").click();
  let s = await sheet(page);
  await expect(s).toContainText("not an official guideline");
  await s.locator('select[data-group="fish"]').first().selectOption("2");
  await s.locator('select[data-group="fish"]').last().selectOption("4");
  await s.locator("#balSave").click();
  await expect(row(page, "fish").locator(".bal-goal")).toHaveText("2–4");
  await expect(row(page, "fish").locator(".open")).toHaveCount(4);
  await page.locator("#balTargets").click();
  s = await sheet(page);
  await s.locator("#balReset").click();
  await expect(row(page, "fish").locator(".bal-goal")).toHaveText("1–2");
});

test("the card fits a small phone, also with more meals than the target", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await start(page);
  await page.evaluate(async () => {
    const { logMeals } = await import("/app/src/data/mealStore.js");
    await logMeals(Array.from({ length: 9 }, (_, i) => ({ id: "x" + i, date: "2026-12-29", group: "vegetables" })));
  });
  await menu(page, "longevity");
  await expect.poll(() => counts(page, "vegetables")).toEqual([9, 0]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
