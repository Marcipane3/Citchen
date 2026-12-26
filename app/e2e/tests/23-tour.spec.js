// Flow 23 — Tour (#199 Technik, #200 Schritte, #201 KI-Schritt).
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, tab, sheet } from "../support/app.js";

const bubble = (page) => page.locator(".tour-bubble");
const title = (page) => page.locator("#tour-title");
const next = (page) => page.locator(".tour-next");

/** Tour aus dem ☰-Menü starten und bis zu einem Schritt weitertippen. */
async function tourTo(page, name) {
  await menu(page, "__tour");
  await expect(title(page)).toHaveText("Your cookbook");
  for (let i = 0; i < 10 && (await title(page).textContent()) !== name; i++) {
    const before = await title(page).textContent();
    await next(page).click();
    await expect(title(page)).not.toHaveText(before);
  }
  await expect(title(page)).toHaveText(name);
}

test("#199: engine: spotlight, next, back, missing step skipped, tap outside and Escape", async ({ page }) => {
  await openApp(page);
  const start = () => page.evaluate(async () => {
    const { startTour } = await import("/app/src/ui/tour.js");
    startTour([
      { title: "One", text: "First", route: "cookbook", target: "#search" },
      { title: "Gone", text: "Never shown", target: "#does-not-exist" },
      { title: "Two", text: "<b>Second</b>", route: "shopping", target: '.tabbar .tab[data-go="shopping"]' },
    ]);
  });
  await start();
  await expect(title(page)).toHaveText("One");
  await expect(page.locator(".tour-pos")).toHaveText("1 / 3");
  await expect(page.locator(".tour-back")).toBeHidden();

  // Der Rahmen liegt um das echte Element.
  const near = async (sel) => {
    const [a, b] = [await page.locator(".tour-spot").boundingBox(), await page.locator(sel).boundingBox()];
    return a && Math.abs(a.x + 6 - b.x) < 2 && Math.abs(a.y + 6 - b.y) < 2 && Math.abs(a.width - 12 - b.width) < 2;
  };
  await expect.poll(() => near("#search")).toBe(true);

  await page.mouse.click(195, 300); // daneben tippen bewirkt nichts
  await expect(title(page)).toHaveText("One");
  await next(page).click();
  await expect(title(page)).toHaveText("Two");
  await expect(page.locator(".tour-pos")).toHaveText("2 / 2");
  await expect(page.locator("#tour-text")).toHaveText("<b>Second</b>");
  await expect(page).toHaveURL(/#\/shopping$/);
  await expect(next(page)).toHaveText("Got it");
  // Die Blase verdeckt das Element unten nicht.
  await expect.poll(() => near('.tabbar .tab[data-go="shopping"]')).toBe(true);
  const [b, tb] = [await bubble(page).boundingBox(), await page.locator("nav.tabbar").boundingBox()];
  expect(b.y + b.height).toBeLessThan(tb.y);

  await page.locator(".tour-back").click();
  await expect(title(page)).toHaveText("One");
  // Der Fokus bleibt in der Blase; Escape beendet.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement.closest(".tour-bubble"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator(".tour")).toHaveCount(0);

  // Wer selbst woanders hingeht, beendet die Tour und bleibt dort.
  await start();
  await expect(title(page)).toHaveText("One");
  await page.evaluate(() => { location.hash = "#/lager"; });
  await expect(page.locator(".tour")).toHaveCount(0);
  await expect(page).toHaveURL(/#\/lager$/);
});

test("#200: first run shows the tour once, skip ends it, the menu and the features page reopen it", async ({ device }) => {
  const { page } = await device({ fresh: true });
  await page.goto("/app/");
  await expect(title(page)).toHaveText("Your cookbook");
  await expect(page.locator(".tour-pos")).toHaveText("1 / 10");
  await page.locator(".tour-skip").click();
  await expect(page.locator(".tour")).toHaveCount(0);

  await page.reload();
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator(".tour")).toHaveCount(0);

  await menu(page, "__tour");
  await expect(title(page)).toHaveText("Your cookbook");
  await page.locator(".tour-skip").click();
  await page.goto("/app/#/guide");
  await page.locator("#guide-tour").click();
  await expect(title(page)).toHaveText("Your cookbook");
});

test("#200: an existing install does not get the tour by itself; a direct link keeps its page", async ({ device }) => {
  // Ältere Version: Sprache gespeichert, von der Tour weiß das Gerät noch nichts.
  const { page, context } = await device({ fresh: true });
  await context.addInitScript(() => { if (!sessionStorage.getItem("once")) { sessionStorage.setItem("once", "1"); localStorage.setItem("kochv2_lang", "de"); } });
  await openApp(page);
  await page.waitForTimeout(600);
  await expect(page.locator(".tour")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.locator(".tour")).toHaveCount(0);

  const fresh = (await device({ fresh: true })).page;
  await fresh.goto("/app/#/shopping");
  await fresh.waitForTimeout(600);
  await expect(fresh.locator(".tour")).toHaveCount(0);
  await expect(fresh).toHaveURL(/#\/shopping$/);
  await fresh.goto("/app/");
  await expect(title(fresh)).toHaveText("Your cookbook");
});

test("#200: all ten steps without Google and AI, on the real screens, nothing is changed", async ({ page }) => {
  await openApp(page);
  const depth = await page.evaluate(() => history.length);
  await menu(page, "__tour");
  const steps = ["Your cookbook", "A recipe", "Cooking mode", "Your stock", "Shopping list", "Meal plan", "Add recipes", "AI assistant", "Set up AI (optional)", "Back up and share"];
  for (const [i, name] of steps.entries()) {
    await expect(title(page)).toHaveText(name);
    await expect(page.locator(".tour-pos")).toHaveText(`${i + 1} / 10`);
    if (name === "Set up AI (optional)") await expect(page.locator(".tour-spot")).toBeHidden();
    else await expect(page.locator(".tour-spot")).toBeVisible();
    // Blase ganz auf dem Bildschirm, Weiter in der unteren Hälfte oder direkt über dem Element.
    const b = await bubble(page).boundingBox();
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height).toBeLessThanOrEqual(844);
    await expect(next(page)).toBeInViewport();
    await next(page).click();
  }
  await expect(page.locator(".tour")).toHaveCount(0);
  await expect(page.locator(".app-header h1")).toHaveText("My Cookbook");
  await expect(page.locator(".overlay")).toHaveCount(0);
  expect(await page.evaluate(() => history.length)).toBe(depth); // Zurück-Taste führt nicht durch die Tour-Ansichten
  await tab(page, "shopping");
  await expect(page.locator("#shop-list .sl-item")).toHaveCount(0);
});

test("#200: back from cooking mode opens the recipe again", async ({ page }) => {
  await openApp(page);
  await tourTo(page, "Cooking mode");
  await page.locator(".tour-back").click();
  await expect(title(page)).toHaveText("A recipe");
  await expect((await sheet(page)).locator(".add-ing-shop")).toBeInViewport();
  await page.keyboard.press("Escape"); // beendet die Tour, schließt auch das Rezept
  await expect(page.locator(".overlay")).toHaveCount(0);
});

test("#201: on a small phone the buttons stay visible in the AI step", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openApp(page);
  await tourTo(page, "Set up AI (optional)");
  const b = await next(page).boundingBox();
  expect(b.y + b.height).toBeLessThanOrEqual(640);
  await expect(page.locator(".tour-skip")).toBeInViewport();
  await page.locator("#key-save").scrollIntoViewIfNeeded();
  await expect(page.locator("#key-save")).toBeInViewport();
});

test("#201: a valid key is tested and saved like in the settings", async ({ page }) => {
  await openApp(page);
  await tourTo(page, "Set up AI (optional)");
  await expect(next(page)).toHaveText("Continue without AI");
  await bubble(page).locator("#set-key").fill("sk-ant-tour-0123456789");
  await bubble(page).locator("#key-save").click();
  await expect(page.locator("#key-status")).toHaveText(/saved and connected/i);
  await expect(next(page)).toHaveText("Next");
  expect(await page.evaluate(() => localStorage.getItem("kochv2_apikey"))).toBe("sk-ant-tour-0123456789");
  await next(page).click();
  await next(page).click();
  await tab(page, "assistant");
  await expect(page.locator("#ai-input")).toBeVisible();
});

test("#201: skipping the AI step leaves the assistant in its no-key state", async ({ page }) => {
  await openApp(page);
  await tourTo(page, "Set up AI (optional)");
  await next(page).click();
  await expect(title(page)).toHaveText("Back up and share");
  await next(page).click();
  await tab(page, "assistant");
  await expect(page.locator("#goSettings")).toBeVisible();
  await expect(page.locator("#ai-input")).toHaveCount(0);
});

test("#199: a double tap moves one step and hits nothing under the last one", async ({ page }) => {
  await openApp(page);
  await menu(page, "__tour");
  await page.waitForTimeout(500);
  const doubleTap = async () => {
    const b = await next(page).boundingBox();
    const at = [b.x + b.width - 40, b.y + b.height / 2]; // dort liegt Weiter in jedem Schritt
    await page.mouse.click(...at);
    await page.waitForTimeout(150);
    await page.mouse.click(...at);
  };
  await doubleTap();
  await page.waitForTimeout(600);
  await expect(title(page)).toHaveText("A recipe");
  await page.keyboard.press("Escape");
  await tourTo(page, "Back up and share");
  await page.waitForTimeout(500);
  await doubleTap();
  await page.waitForTimeout(600);
  await expect(page.locator(".tour, .tour-end")).toHaveCount(0);
  await expect(page).toHaveURL(/#\/cookbook$/);
  await expect(page.locator("#menuBtn")).toBeFocused();
});

test("#200: slow recipe files: the tour waits; a reload in the middle shows it again next time", async ({ device }) => {
  const { page } = await device({ fresh: true });
  await page.context().route(/\/data\/.*en.*\.json/, async (r) => { await new Promise((d) => setTimeout(d, 1500)); await r.continue(); });
  await page.goto("/app/");
  await expect(title(page)).toHaveText("Your cookbook");
  await next(page).click();
  await expect(title(page)).toHaveText("A recipe");
  await page.waitForTimeout(2000);
  await expect(page.locator(".sheet .add-ing-shop")).toBeVisible();

  await page.reload();
  await expect(title(page)).toHaveText("Your cookbook");
});

test("#200: the tour does not mark shopping list news as seen", async ({ page }) => {
  await openApp(page);
  const news = () => page.evaluate(async () => (await import("/app/src/data/db.js")).kvGet("listNews"));
  await page.evaluate(async () => (await import("/app/src/data/db.js")).kvSet("listNews", [{ name: "Bananen", who: "other", at: 1 }]));
  await tourTo(page, "Meal plan");
  expect(await news()).toHaveLength(1);
  await page.keyboard.press("Escape");
  await tab(page, "shopping");
  await tab(page, "cookbook");
  await expect.poll(news).toHaveLength(0); // ein echter Besuch schon
});

test("#201: while the key is tested, Next waits and Skip still works", async ({ page, ai }) => {
  ai.keyDelay = 1500;
  await openApp(page);
  await tourTo(page, "Set up AI (optional)");
  await bubble(page).locator("#set-key").fill("sk-ant-tour-0123456789");
  await bubble(page).locator("#key-save").click();
  await expect(next(page)).toBeDisabled();
  await expect(page.locator(".tour-skip")).toBeEnabled();
  await expect(page.locator("#key-status")).toHaveText(/saved and connected/i);
  await expect(next(page)).toBeEnabled();
});

test("cooking mode left before the wake lock is granted: the lock is released", async ({ page }) => {
  await page.addInitScript(() => {
    window.locks = 0;
    Object.defineProperty(navigator, "wakeLock", { value: { request: async () => {
      await new Promise((d) => setTimeout(d, 400));
      window.locks++;
      return { released: false, addEventListener() {}, async release() { if (!this.released) { this.released = true; window.locks--; window.releasedOnce = true; } } };
    } } });
  });
  await openApp(page);
  await tourTo(page, "Cooking mode");
  await page.evaluate(() => { location.hash = "#/lager"; });
  await expect.poll(() => page.evaluate(() => window.releasedOnce)).toBe(true);
  expect(await page.evaluate(() => window.locks)).toBe(0);
});
