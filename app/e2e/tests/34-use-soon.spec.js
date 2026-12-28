// #323: „Use soon“ im Lager und auf den Karten; nach „Cooked“ kommt aus dem Lager, was aufgebraucht ist.
import { test, expect } from "../support/fixtures.js";
import { openApp, openRecipe, sheet, tab, idb, ui, waitForCookbook } from "../support/app.js";

const at = (page, day) => page.clock.setFixedTime(new Date(`${day}T18:00:00`));
const ready = (page) => page.waitForFunction(async () => !!(await import("/app/src/store.js")).getItemIndex());
const fridge = async (page) => ((await idb(page, "kv", "lagerFridge"))?.value || []).map((f) => f.name);
const DISH = "Weeknight spinach pasta";

async function stock(page, ...names) {
  for (const name of names) {
    await page.locator("#fridge-name").fill(name);
    await page.locator("#fridge-add").click();
  }
  await expect(page.locator("#fridge-list .fridge-item")).toHaveCount(names.length);
  await expect.poll(async () => (await fridge(page)).length).toBe(names.length);
}

/** Ein eigenes Gericht, dessen Zutaten feststehen. */
async function addDish(page) {
  await page.evaluate(async (name) => {
    const { addRecipe } = await import("/app/src/store.js");
    await addRecipe({ name, category: "Pasta & Nudeln", ingredients: ["200g spaghetti", "300g spinach 🛒", "1 onion 🛒"], steps: ["Cook."], servings: "2", time: "20 min" });
  }, DISH);
}

test("use soon: fresh food moves up once it has been in the fridge for a while, and dish cards say so", async ({ page }) => {
  await at(page, "2026-12-26");
  await openApp(page, "lager");
  await ready(page);
  await stock(page, "Onions", "Spinach");
  await expect(page.locator("#fridge-list")).not.toContainText("Use soon");

  await at(page, "2026-12-30");
  await page.reload();
  await expect(page.locator("#fridge-list .lager-cat")).toHaveText(["⏳ Use soon", "Everything else"]);
  await expect(page.locator("#fridge-list .fi-name")).toHaveText(["Spinach for 4 days", "Onions"]);
  await page.locator('.fi-used[data-key="Spinat"]').click(); // der richtige Eintrag, obwohl anders sortiert
  await expect.poll(() => fridge(page)).toEqual(["Zwiebeln"]);
});

test("use soon: a dish that uses it is on the start page and on a card", async ({ page }) => {
  await at(page, "2026-12-26");
  await openApp(page, "lager");
  await ready(page);
  await stock(page, "Spinach", "Onions");
  await addDish(page);
  await at(page, "2026-12-30");
  await openApp(page);
  await waitForCookbook(page);
  await ready(page);
  await expect(page.locator(".now-row", { hasText: DISH })).toContainText("Use soon: spinach");
  await page.locator("#nowIdeas").click();
  await sheet(page);
  await page.locator(".idea-filters .chip", { hasText: "All at home" }).click();
  await expect(page.locator(".idea", { hasText: DISH }).locator(".idea-why")).toContainText("⏳ Use soon: spinach");
});

test("used up: after “Cooked today” one tap takes it out of the stock; closing changes nothing; undo brings it back", async ({ page }) => {
  await openApp(page, "lager");
  await ready(page);
  await stock(page, "Milk", "Spinach", "Onions");
  await addDish(page);
  await tab(page, "cookbook");
  await waitForCookbook(page);

  const cook = async () => {
    await (await openRecipe(page, DISH)).locator(".actions .cooked").click();
    await expect(page.locator(".used-up")).toBeVisible();
    return sheet(page);
  };
  let s = await cook();
  await expect(s.locator(".used-up .stock-chip")).toHaveText([/Spinach/, /Onions/]); // Milch steckt nicht im Gericht
  await expect(s.locator('.stock-chip[aria-pressed="true"]')).toHaveText([/Spinach/]); // Zwiebeln sind selten ganz weg
  await s.locator(".cooked-done").click();
  await expect(page.locator(".used-up")).toHaveCount(0);
  expect(await fridge(page)).toEqual(["Milch", "Spinat", "Zwiebeln"]);
  await (await sheet(page)).locator(".icon-btn.close").click();

  s = await cook();
  await s.locator('[data-verdict="up"]').click(); // bewerten schließt nicht, solange die Lager-Frage dasteht
  await expect(s.locator('[data-verdict="up"]')).toHaveAttribute("aria-pressed", "true");
  await s.locator(".stock-chip", { hasText: "Onions" }).click();
  await expect(s.locator(".uu-take")).toHaveText("Take 2 items out of stock");
  await s.locator(".uu-take").click();
  await expect(s.locator(".uu-said")).toHaveText("✓ 2 items taken out of your stock.");
  expect(await fridge(page)).toEqual(["Milch"]);
  await s.locator(".uu-undo").click();
  await expect(s.locator(".uu-take")).toBeFocused();
  expect(await fridge(page)).toEqual(["Milch", "Spinat", "Zwiebeln"]);

  await s.locator(".stock-chip", { hasText: "Spinach" }).click();
  await s.locator(".stock-chip", { hasText: "Onions" }).click();
  await expect(s.locator(".uu-take")).toBeDisabled();
  await expect(s.locator(".uu-take")).toHaveText(await ui(page, "lager.takeOutNone"));
});

test("used up: finishing cooking mode asks too", async ({ page }) => {
  await openApp(page, "lager");
  await ready(page);
  await stock(page, "Spinach");
  await addDish(page);
  const id = await page.evaluate(async (name) => (await import("/app/src/store.js")).state.recipes.find((r) => r.name === name).id, DISH);
  await page.evaluate((id) => { location.hash = `#/cook/${id}`; }, id);
  await page.locator(".cook-done-btn").click();
  const s = await sheet(page);
  await s.locator(".uu-take").click();
  await expect.poll(() => fridge(page)).toEqual([]);
});
