// „How was it?“ nach dem Kochen: fragt im Rezept, im Wochenplan und am Ende des Kochmodus; 👎 kommt nicht mehr als Vorschlag.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, openRecipe, idb, tab, saveKey } from "../support/app.js";

const R = snapshot("en").recipes.find((r) => r.id === "r01");
const OTHER = snapshot("en").recipes.find((r) => r.category === R.category && r.id !== R.id);
const ask = (page) => page.locator(".overlay", { has: page.locator(".rate-btns") });
const rate = (page, v) => ask(page).locator(`[data-verdict="${v}"]`).click();
const stored = (page, id = R.id) => idb(page, "recipes", id);
const plan = (page) => idb(page, "plans", "current");
const savePlan = (page, over) => page.evaluate(async (over) => {
  const db = await import("/app/src/data/db.js");
  const { mondayOf, DAYS } = await import("/app/src/features/planner/logic.js");
  await db.put("plans", { id: "current", weekOf: mondayOf(new Date()), days: DAYS.map((day) => ({ day, recipeId: null, slot: "alltag", ...over[day] })) });
}, over);

test("rating: asked after “Cooked today”, shows in the stars and can be changed there", async ({ page }) => {
  await openApp(page);
  const detail = await openRecipe(page, R.name);
  await detail.locator(".cooked").click();
  await expect(ask(page)).toContainText(R.name);
  await expect(ask(page).locator('[aria-pressed="true"]')).toHaveCount(0);
  await rate(page, "down");
  await expect(ask(page)).toHaveCount(0);
  await expect(detail.locator(".star.on")).toHaveCount(1);
  await expect.poll(async () => (await stored(page)).rating).toBe(1);

  await detail.locator('.star[data-v="4"]').click();
  await expect(detail.locator(".star.on")).toHaveCount(4);
  await expect(detail.locator("[data-rate]")).toHaveAttribute("aria-label", "Rating: 4 of 5 stars");
  await expect.poll(async () => (await stored(page)).rating).toBe(4);

  // Beim nächsten Kochen ist die Antwort schon markiert; ✕ ändert nichts.
  await expect(detail.locator(".cooked")).toBeEnabled();
  await detail.locator(".cooked").click();
  await expect(ask(page).locator('[aria-pressed="true"]')).toContainText("Loved it");
  await ask(page).locator(".close").click();
  await expect.poll(async () => (await stored(page)).cookedCount).toBe((R.cookedCount || 0) + 2);
  expect((await stored(page)).rating).toBe(4);
});

test("rating: finishing cooking mode counts as cooked once, marks the planned day and asks", async ({ page }) => {
  await openApp(page, "planner");
  await savePlan(page, { So: { recipeId: R.id } });
  await tab(page, "cookbook");
  for (const first of [true, false]) {
    await page.evaluate(() => { location.hash = "#/cook/r01"; });
    await page.locator(".cook-done-btn").click();
    await expect(page).toHaveURL(/#\/cookbook$/);
    if (first) await rate(page, "up");
  }
  await expect.poll(async () => (await plan(page)).days[6].cooked).toBe(true);
  await expect.poll(async () => (await stored(page)).rating).toBe(5);
  await page.reload(); // auch nach einem Neustart zählt derselbe Tag nicht doppelt
  await page.evaluate(() => { location.hash = "#/cook/r01"; });
  await page.locator(".cook-done-btn").click();
  await tab(page, "planner");
  await expect(page.locator('.plan-day[data-day="So"] .pd-cooked')).toBeDisabled();
  await expect(ask(page)).toHaveCount(0);
  expect((await stored(page)).cookedCount).toBe((R.cookedCount || 0) + 1);

  // Gewohnheit von früher: danach noch „Cooked today“ im Rezept. Fragt wieder, zählt aber nicht.
  await tab(page, "cookbook");
  await (await openRecipe(page, R.name)).locator(".cooked").click();
  await rate(page, "ok");
  await expect.poll(async () => (await stored(page)).rating).toBe(3);
  expect((await stored(page)).cookedCount).toBe((R.cookedCount || 0) + 1);
});

const finish = async (page, id) => {
  await page.evaluate((id) => { location.hash = `#/cook/${id}`; }, id);
  await page.locator(".cook-done-btn").click();
  await expect(page).toHaveURL(/#\/cookbook$/);
};

test("rating: cooked in the plan, then cooking mode finished → one meal, also while a sync holds the save", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-30T18:00:00")); // Mittwoch
  await openApp(page);
  await savePlan(page, { Mo: { recipeId: R.id } });
  await tab(page, "planner");
  await page.evaluate(async () => { // die echte Warteschlange anhalten, wie ein hängender Abgleich
    const { saveChange } = await import("/app/src/data/sync.js");
    await new Promise((started) => {
      saveChange((l) => l, { onStored: () => { started(); return new Promise((r) => { window.__release = r; }); } });
    });
  });
  await page.locator('.plan-day[data-day="Mo"] .pd-cooked').click();
  await page.keyboard.press("Escape");
  await expect(page.locator('.plan-day[data-day="Mo"] .pd-recipe')).toBeFocused();
  await finish(page, R.id);
  await page.evaluate(() => window.__release());
  await expect.poll(async () => (await stored(page)).cookedCount).toBe((R.cookedCount || 0) + 1);
  await finish(page, R.id);
  await tab(page, "planner");
  expect((await stored(page)).cookedCount).toBe((R.cookedCount || 0) + 1);
  expect((await idb(page, "kv", "mealLog")).value.map((m) => m.date)).toEqual(["2026-12-28"]);
});

test("rating: a cake counts once across a restart; a dish planned twice marks the day nearest to today", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-30T18:00:00"));
  const cake = snapshot("en").recipes.find((r) => /Kuchen/.test(r.category));
  await openApp(page);
  await finish(page, cake.id);
  await rate(page, "up");
  await expect.poll(async () => (await stored(page, cake.id)).rating).toBe(5);
  await page.reload();
  await finish(page, cake.id);
  await savePlan(page, { Mo: { recipeId: R.id }, Mi: { recipeId: R.id } });
  await finish(page, R.id);
  await rate(page, "up");
  await expect.poll(async () => (await plan(page)).days.map((d) => !!d.cooked)).toEqual([false, false, true, false, false, false, false]);
  expect((await stored(page, cake.id)).cookedCount).toBe((cake.cookedCount || 0) + 1);
});

test("rating: 👎 in the meal plan → no longer on the swipe cards, in a new week or offered to the AI", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, "sk-ant-e2e-not-a-real-key");
  await savePlan(page, { Mo: { recipeId: R.id } });
  await tab(page, "planner");
  await page.locator('.plan-day[data-day="Mo"] .pd-cooked').click();
  await rate(page, "down");
  await expect.poll(async () => (await stored(page)).rating).toBe(1);

  await page.locator("#genBtn").click();
  await expect(page.locator(".pd-name")).toHaveCount(7);
  expect((await plan(page)).days.map((d) => d.recipeId)).not.toContain(R.id);

  ai.reply(JSON.stringify({ days: { Mi: R.id, Do: OTHER.id }, note: "" }));
  await page.locator("#aiBtn").click();
  await page.locator(".overlay.dlg .dlg-input").fill("Lighter");
  await page.locator(".overlay.dlg .dlg-ok").click();
  await expect.poll(async () => (await plan(page)).days[3].recipeId).toBe(OTHER.id);
  expect((await plan(page)).days[2].recipeId).not.toBe(R.id);
  expect(JSON.stringify(ai.requests[0].body.system)).not.toContain(`${R.id}|${R.name}`);

  const ids = await page.evaluate(async () => {
    const { state } = await import("/app/src/store.js");
    const { rankIdeas } = await import("/app/src/features/planner/ideas.js");
    return rankIdeas(state.recipes).map((d) => d.recipe.id);
  });
  expect(ids).not.toContain(R.id);
  await tab(page, "cookbook"); // im Kochbuch bleibt es
  await page.locator("#search").fill(R.name);
  await expect(page.locator("#cards .rcard", { hasText: R.name })).toHaveCount(1);
});
