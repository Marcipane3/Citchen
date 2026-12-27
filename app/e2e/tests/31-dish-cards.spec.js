// „Swipe through dishes“: Karten durchwischen, filtern, gleich kochen oder in diese Woche legen — ohne einen Tag zu wählen.
import { test, expect } from "../support/fixtures.js";
import { openApp, sheet, tab, idb, answerDialog, waitForCookbook } from "../support/app.js";

const at = (page, day) => page.clock.setFixedTime(new Date(`${day}T18:00:00`));
const cards = (page) => page.locator(".idea");
const plan = (page) => idb(page, "plans", "current");
const ready = (page) => page.waitForFunction(async () => !!(await import("/app/src/store.js")).getItemIndex());

async function openIdeas(page) {
  await page.locator("#ideasBtn").click();
  await sheet(page);
  await expect(cards(page)).toHaveCount(5);
}

test("dish cards: swipe, filter and plan from the start page without choosing a day", async ({ page }) => {
  await at(page, "2026-12-30"); // Mittwoch
  await openApp(page);
  await waitForCookbook(page);
  await ready(page);
  await page.locator("#nowIdeas").click();
  await sheet(page);
  await expect(cards(page)).toHaveCount(5);

  // Wischen blättert nur: nichts wird geplant.
  await expect(cards(page).nth(0)).toBeInViewport({ ratio: 0.9 });
  await page.locator(".idea-deck").evaluate((el) => el.scrollBy({ left: 330, behavior: "instant" }));
  await expect(cards(page).nth(1)).toBeInViewport({ ratio: 0.9 });
  expect(await plan(page)).toBeUndefined();

  // Filter: nur Hülsenfrüchte, und davon mehr als fünf.
  await page.locator(".idea-filters .chip", { hasText: "Legumes" }).click();
  await expect(page.locator(".idea .badge")).toHaveText(Array(5).fill("🫘 Legumes"));
  const names = await page.locator(".idea-name").allTextContents();
  await page.locator(".idea-next").click();
  await expect(page.locator(".idea-pos").first()).toHaveText(/^6 of/);
  expect(await page.locator(".idea-name").allTextContents()).not.toContain(names[0]);

  // Zwei Gerichte in diese Woche; ein Doppeltipp plant einmal.
  const picked = [];
  for (const i of [0, 1]) {
    const card = cards(page).nth(i);
    picked.push(await card.getAttribute("data-id"));
    await card.locator(".idea-week").evaluate((b) => { b.click(); b.click(); });
    await expect(card.locator(".idea-week")).toHaveText(/^✓ (Wed|Thu|Fri|Sat|Sun)$/);
  }
  await expect(page.locator(".idea-said")).toContainText("is planned for");
  const saved = (await plan(page)).days.filter((d) => d.recipeId);
  expect(saved.map((d) => d.recipeId).sort()).toEqual([...picked].sort());
  expect(saved.every((d) => d.locked && !["Mo", "Di"].includes(d.day))).toBe(true);

  // Im Wochenplan: „New week“ füllt den Rest auf und lässt die Auswahl stehen.
  await page.keyboard.press("Escape");
  await tab(page, "planner");
  await expect(page.locator(".plan-day.locked")).toHaveCount(2);
  await page.locator("#genBtn").click();
  await expect(page.locator(".pd-name")).toHaveCount(7);
  const after = (await plan(page)).days.map((d) => d.recipeId);
  for (const id of picked) expect(after).toContain(id);
});

test("dish cards: “Cook now” opens cooking mode, “Full recipe” the recipe on top", async ({ page }) => {
  await openApp(page, "planner");
  await ready(page);
  await openIdeas(page);
  const card = cards(page).first();
  const name = await card.locator(".idea-name").textContent();
  await card.locator(".idea-full").click();
  await expect((await sheet(page)).locator(".detail-name")).toHaveText(name);
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();
  const id = await card.getAttribute("data-id");
  await card.locator(".idea-cook").click();
  await expect(page).toHaveURL(new RegExp(`#/cook/${id}$`));
  await expect(page.locator(".overlay")).toHaveCount(0);
});

test("dish cards: on Sunday evening the app asks before it starts next week", async ({ page }) => {
  await at(page, "2027-01-03"); // Sonntag
  await openApp(page, "planner");
  await ready(page);
  await openIdeas(page);
  const week = (i) => cards(page).nth(i).locator(".idea-week");
  await week(0).click();
  await expect(week(0)).toHaveText("✓ Sun");

  await week(1).click();
  await answerDialog(page, "Start next week’s plan", { ok: false });
  await expect(week(1)).toBeEnabled();
  expect((await plan(page)).weekOf).toBe("2026-12-28");

  await week(1).click();
  await answerDialog(page, "Start next week’s plan");
  await expect(week(1)).toHaveText(/^✓ (Mon|Sat)$/);
  const next = await plan(page);
  expect(next.weekOf).toBe("2027-01-04");
  expect(next.days.filter((d) => d.recipeId)).toHaveLength(1); // die Auswahl von Sonntag kommt nicht mit …
  await expect(week(0)).toHaveText("🗓 This week"); // … und lässt sich neu einplanen

  await page.keyboard.press("Escape");
  await page.locator("#genBtn").click();
  await expect(page.locator(".pd-name")).toHaveCount(7);
  expect((await plan(page)).weekOf).toBe("2027-01-04");
});

test("dish cards: with every day locked the app says so instead of asking about next week", async ({ page }) => {
  await openApp(page, "planner");
  await ready(page);
  await page.locator("#genBtn").click();
  await expect(page.locator(".pd-name")).toHaveCount(7);
  for (let i = 0; i < 7; i++) await page.locator(".pd-lock").nth(i).click();
  const before = await plan(page);
  await openIdeas(page);
  await cards(page).first().locator(".idea-week").click();
  await answerDialog(page, "Unlock a day there first");
  await expect(cards(page).first().locator(".idea-week")).toBeEnabled();
  expect(await plan(page)).toEqual(before);
});

test("dish cards: two cards tapped at once get two days, reroll fills only its own day, focus returns", async ({ page }) => {
  await at(page, "2026-12-30");
  await openApp(page, "planner");
  await ready(page);
  await page.locator("#ideasBtn").focus();
  await page.keyboard.press("Enter");
  await sheet(page);
  await page.evaluate(() => [...document.querySelectorAll(".idea-week")].slice(0, 2).forEach((b) => b.click()));
  await expect(page.locator(".idea-week", { hasText: "✓" })).toHaveCount(2);
  await expect.poll(async () => (await plan(page)).days.filter((d) => d.recipeId).length).toBe(2);
  await page.keyboard.press("Escape");
  await expect(page.locator("#ideasBtn")).toBeFocused();
  await page.locator(".pd-reroll").first().click();
  await expect(page.locator(".pd-name")).toHaveCount(3);
});

test("dish cards: a recipe that a sync removed meanwhile can’t be planned", async ({ page }) => {
  await openApp(page, "planner");
  await ready(page);
  await openIdeas(page);
  const id = await cards(page).first().getAttribute("data-id");
  await page.evaluate(async (id) => (await import("/app/src/store.js")).deleteRecipe(id), id);
  await cards(page).first().locator(".idea-week").click();
  await expect(page.locator(`.idea[data-id="${id}"]`)).toHaveCount(0);
  await expect(cards(page)).toHaveCount(5);
  expect(await plan(page)).toBeUndefined();
});

test("dish cards: a plan that can’t be stored says so and the dish can be tried again", async ({ page }) => {
  await openApp(page, "planner");
  await ready(page);
  await openIdeas(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) { if (this.name === "plans") throw new Error("disk full"); return put.apply(this, a); };
  });
  const btn = cards(page).first().locator(".idea-week");
  await btn.click();
  await answerDialog(page, "Couldn’t add it to the plan");
  await expect(btn).toBeEnabled();
  await expect(page.locator(".pd-name")).toHaveCount(0);
});
