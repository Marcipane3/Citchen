// Flow 28 — Ernährungsziel wirkt (Rezept, Wochenplan-KI), Koch-Profil mit einer beliebigen KI verbessern, Anleitung.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, menu, aiSettings, saveKey, tab, card, sheet } from "../support/app.js";

const KEY = "sk-ant-e2e-not-a-real-key";
const curry = snapshot("en").recipes.find((r) => r.id === "r01");

async function setGoal(page) {
  await page.locator("#goal-kcal").fill("2000");
  await page.locator("#goal-protein").fill("100");
  await page.locator("#goal-save").click();
  await expect(page.locator("#goal-status")).toHaveText(/saved/i);
}

test("goal: a recipe shows the share of the day; without a goal it does not", async ({ page }) => {
  await openApp(page);
  await card(page, curry.name).click();
  let d = await sheet(page);
  await expect(d.locator(".nutrition")).toBeVisible();
  await expect(d.locator(".nut-goal")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await aiSettings(page);
  await setGoal(page);
  await tab(page, "cookbook");
  await card(page, curry.name).click();
  d = await sheet(page);
  const kcal = Number((await d.locator(".nut-cell b").first().textContent()).replace(/[^\d]/g, ""));
  await expect(d.locator(".nut-goal")).toContainText(/(\d+)% of your calories and .*\d+% of your protein/);
  const pct = Number((await d.locator(".nut-goal").textContent()).match(/(\d+)% of your calories/)[1]);
  expect(Math.abs(pct - kcal / 20)).toBeLessThanOrEqual(1);
});

test("goal and cook profile reach the weekly-plan AI, with the numbers of the recipes", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await setGoal(page);
  await page.locator("#prof-diet").fill("Vegan");
  await page.locator("#prof-save").click();
  await expect(page.locator("#prof-status")).toHaveText(/saved/i);

  await tab(page, "planner");
  await page.locator("#genBtn").click();
  await expect(page.locator("#plan-days .plan-day")).toHaveCount(7);
  ai.reply(JSON.stringify({ type: "plan", days: {}, note: "" }));
  await page.locator("#aiBtn").click();
  const wish = await sheet(page);
  await wish.locator(".dlg-input").fill("More protein");
  await wish.locator(".dlg-ok").click();
  await expect.poll(() => ai.requests.length).toBe(1);
  const sys = JSON.stringify(ai.requests[0].body.system);
  expect(sys).toContain("Vegan.");
  expect(sys).toContain("Daily calories: 2000 kcal");
  expect(sys).toMatch(/r01\|[^\n]*?\d+kcal P\d+ C\d+ F\d+/);
});

test("profile: copy it, paste the improved one, check and save", async ({ page }) => {
  await openApp(page);
  await aiSettings(page);
  await page.locator("#prof-notes").fill("Loves lentils"); // noch nicht gespeichert, geht trotzdem mit
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (s) => { window.__copied = s; } } }));
  await page.locator("#prof-copy").click();
  await expect(page.locator("#prof-ai-status")).toHaveText(/Copied/);
  const copied = await page.evaluate(() => window.__copied);
  expect(copied).toContain("Notes: Loves lentils");

  await page.locator("#prof-paste").fill("Sorry, I can’t help.");
  await page.locator("#prof-apply").click();
  await expect(page.locator("#prof-ai-status")).toContainText("No profile found");

  await page.locator("#prof-paste").fill(copied);
  await page.locator("#prof-apply").click();
  await expect(page.locator("#prof-ai-status")).toContainText("Nothing changed");

  await page.locator("#prof-paste").fill("Here you go:\n```\nDiet: Vegetarian, no mushrooms <b>x</b>\nServings: 2\nNotes: Loves lentils\n```");
  await page.locator("#prof-apply").click();
  await expect(page.locator("#prof-ai-status")).toContainText("Filled in: Diet, Servings.");
  await expect(page.locator("#prof-diet")).toHaveValue("Vegetarian, no mushrooms <b>x</b>");
  await expect(page.locator("#prof-equipment")).toHaveValue("Stove, oven"); // nicht genannt: bleibt

  await page.reload(); // erst Speichern übernimmt
  await aiSettings(page);
  await expect(page.locator("#prof-servings")).toHaveValue("~4");
  await page.locator("#prof-paste").fill("Servings: 2");
  await page.locator("#prof-apply").click();
  await page.locator("#prof-save").click();
  await expect(page.locator("#prof-status")).toHaveText(/saved/i);
  await page.reload();
  await aiSettings(page);
  await expect(page.locator("#prof-servings")).toHaveValue("2");
});

test("copying without clipboard access shows the text to copy by hand", async ({ page }) => {
  await openApp(page);
  await aiSettings(page);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.locator("#instr-copy").click();
  await expect(page.locator("#instr-status")).toContainText("copy it yourself");
  await expect(page.locator("#instr-card .copy-box")).toHaveValue(/\{profile\}/);
  await page.locator("#instr-copy").click();
  await expect(page.locator("#instr-card .copy-box")).toHaveCount(1);
});

test("guide: readable without a key, closed at first", async ({ page }) => {
  await openApp(page, "ai-settings");
  await expect(page.locator("#guide-card")).not.toHaveAttribute("open", /.*/);
  await page.locator("#guide-card > summary").click();
  await expect(page.locator("#guide-card")).toContainText("Haiku or Sonnet?");
  await expect(page.locator("#guide-card")).toContainText("always use Sonnet 5.6");
});

test("AI ideas in Capture follow the nutrition goal", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await setGoal(page);
  await menu(page, "capture");
  ai.reply(JSON.stringify({ recipes: [] }));
  await page.locator("#cap-bulk-gen").click();
  await expect.poll(() => ai.requests.length).toBe(1);
  expect(JSON.stringify(ai.requests[0].body.messages)).toContain("Daily protein: 100 g");
});

test("start profile: a new user starts neutral; a phone that had the app before keeps the earlier values", async ({ page }) => {
  await openApp(page);
  await aiSettings(page);
  await expect(page.locator("#prof-weekday")).toHaveValue("Quick, about 30 min");
  await expect(page.locator("#prof-diet")).toHaveValue("");
  await expect(page.locator("#prof-shopping")).toHaveValue("");

  // So sieht ein Gerät von davor aus: Rezepte da, kein Vermerk. Ein weiterer Start setzt ihn nicht.
  await page.evaluate(async () => { const db = await import("/app/src/data/db.js"); await db.kvDel("cookProfileStart"); });
  await page.reload();
  await aiSettings(page);
  await expect(page.locator("#prof-shopping")).toHaveValue("Danish supermarkets + Middle Eastern bazaars");
});

const num = (s) => Number(s.replace(/[^\d]/g, ""));

test("meal plan: calories per day and for the week; with a goal also the share of the day", async ({ page }) => {
  await openApp(page, "planner"); // direkter Start: der Zutaten-Stamm lädt erst danach
  const week = page.locator("#plan-week");
  await expect(week).toBeHidden();
  await page.locator("#genBtn").click();
  await expect(page.locator("#plan-days .plan-day")).toHaveCount(7);
  await expect(week).toContainText(/kcal this week · .*kcal per dinner/);
  await expect(week).not.toContainText("🎯");

  // Die Summe passt zu den Tagen und ändert sich mit dem Plan.
  const check = async () => {
    const perDay = (await page.locator(".pd-kcal").allTextContents()).filter(Boolean).map(num);
    expect(Math.abs(num(await week.locator("b").textContent()) - perDay.reduce((a, b) => a + b, 0))).toBeLessThanOrEqual(7);
  };
  await check();
  await page.locator('.plan-day[data-day="Mo"] .pd-pick').click();
  await (await sheet(page)).locator('[data-pick="r01"]').click();
  await check();
  await page.reload();
  await expect(week).toBeVisible();
  await check();

  await aiSettings(page);
  await setGoal(page);
  await tab(page, "planner");
  await expect(week).toContainText(/🎯 On average, a dinner covers .*\d+% of your calories and .*\d+% of your protein for the day/);
  const text = await week.textContent();
  const avg = num(text.match(/· (.*?) kcal per dinner/)[1]);
  expect(Math.abs(num(text.match(/(\d+)% of your calories/)[0]) - avg / 20)).toBeLessThanOrEqual(1);
});
