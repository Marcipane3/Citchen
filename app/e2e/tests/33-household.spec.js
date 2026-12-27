// „Who eats with you“ (#322): Einkaufsliste und Kochmodus rechnen auf den Haushalt um; Namen bleiben auf dem Gerät.
import { test, expect } from "../support/fixtures.js";
import { openApp, openRecipe, sheet, tab, menu, idb, waitForCookbook } from "../support/app.js";

const PASTA = { name: "Test pasta", servings: "4", category: "Pasta & Nudeln", ingredients: ["400g salmon 🛒", "3 zucchini 🛒"], steps: ["Cook."] };
const LOAF = { name: "Test loaf", servings: "1 loaf", category: "Pasta & Nudeln", ingredients: ["500g spinach 🛒"], steps: ["Bake."] };
const list = async (page) => Object.fromEntries(((await idb(page, "lists", "current"))?.items || []).filter((x) => !x.deleted).map((x) => [x.name, x.amount]));

const addRecipe = (page, r) => page.evaluate(async (r) => (await (await import("/app/src/store.js")).addRecipe(r)).id, r);

async function addPerson(page, name, appetite) {
  await page.locator("#household-add").click();
  const row = page.locator(".hh-row").last();
  await row.locator("input").fill(name);
  if (appetite) await row.locator("select").selectOption(appetite);
}

async function toList(page, name) {
  await tab(page, "cookbook");
  const s = await openRecipe(page, name);
  await s.locator(".add-ing-shop").click();
  await expect(page.locator(".as-sum")).toBeVisible();
}

test("two people and a recipe for 4: half on the list and in cooking mode, and the sheet says so", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  const id = await addRecipe(page, PASTA);
  await menu(page, "settings");
  await addPerson(page, "Zebulon");
  await addPerson(page, "Quirina");
  await expect(page.locator("#household-sum")).toHaveText("Together: 2 servings a meal.");
  await toList(page, PASTA.name);
  await expect(page.locator(".as-household")).toHaveText("👥 For your household: 2 servings a meal.");
  await expect.poll(() => list(page)).toEqual({ salmon: 200, zucchini: 2 });

  await page.goto(`/app/#/cook/${id}`);
  await page.reload();
  await expect(page.locator(".scaler .val")).toHaveText("2 servings");
  await expect(page.locator(".scaler .note")).toContainText("for your household");
  await expect(page.locator(".cook-ing").first()).toContainText("200g salmon");
  // „2¼“ bleibt genau so wie auf der Liste; erst ein Tipp macht ganze Portionen daraus.
  await page.evaluate(() => localStorage.setItem("kochv2_household", JSON.stringify([{ name: "", appetite: "small" }, { name: "", appetite: "large" }])));
  await page.reload();
  await expect(page.locator(".scaler .val")).toHaveText("2¼ servings");
  await expect(page.locator(".cook-ing").first()).toContainText("225g salmon");
  await page.locator('[data-scale="-"]').click();
  await expect(page.locator(".scaler .val")).toHaveText("2 servings");
  // Selbst gewählt gilt, auch wenn es die Portionen des Rezepts sind.
  await page.locator('[data-scale="+"]').click();
  await page.locator('[data-scale="+"]').click();
  await page.reload();
  await expect(page.locator(".scaler .val")).toHaveText("4 servings");
});

test("nobody added: list and cooking mode as before; a recipe without servings stays as written and says so", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  await addRecipe(page, PASTA);
  await addRecipe(page, LOAF);
  await toList(page, PASTA.name);
  await expect(page.locator(".as-household")).toHaveCount(0);
  await expect.poll(() => list(page)).toEqual({ salmon: 400, zucchini: 3 });
  await page.locator(".as-undo").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  await menu(page, "settings");
  await addPerson(page, "", "small");
  await toList(page, LOAF.name);
  await expect(page.locator(".as-household")).toHaveText("As written, because they aren’t counted in servings: Test loaf.");
  await expect.poll(() => list(page)).toEqual({ spinach: 500 });
});

test("a leftover day: the meal plan buys for both days, and cooking mode cooks for both", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-30T18:00:00"));
  await openApp(page);
  await waitForCookbook(page);
  const id = await addRecipe(page, PASTA);
  await menu(page, "settings");
  await addPerson(page, "Zebulon");
  await page.evaluate(async (id) => {
    const days = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((day) => ({ day, recipeId: null, slot: "alltag" }));
    Object.assign(days[2], { recipeId: id });
    Object.assign(days[3], { recipeId: id, leftoverOf: "Mi" });
    await (await import("/app/src/data/db.js")).put("plans", { id: "current", weekOf: "2026-12-28", days });
  }, id);
  await tab(page, "planner");
  await expect(page.locator(".pd-name")).toHaveCount(2);
  await page.locator("#shopBtn").click();
  await expect(page.locator(".as-household")).toHaveText("👥 For your household: 1 serving a meal. Leftover days and repeated dishes are included.");
  await expect.poll(() => list(page)).toEqual({ salmon: 200, zucchini: 2 });
  await page.keyboard.press("Escape");
  await page.goto(`/app/#/cook/${id}`);
  await expect(page.locator(".scaler .val")).toHaveText("2 servings");
});

test("people can be changed and removed, survive a restart, and fit a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page);
  await menu(page, "settings");
  await addPerson(page, "<b>Zebulon</b>", "large");
  await addPerson(page, "Quirina", "small");
  await page.reload();
  await expect(page.locator(".hh-row input").first()).toHaveValue("<b>Zebulon</b>");
  await expect(page.locator("#household-sum")).toHaveText("Together: 2¼ servings a meal.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.locator(".hh-row button").first().click();
  await expect(page.locator(".hh-row input")).toHaveValue("Quirina");
  await page.locator(".hh-row button").first().click();
  await expect(page.locator("#household-sum")).toContainText("Nobody added");
  await expect(page.locator("#household-add")).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem("kochv2_household"))).toBeNull();
});
