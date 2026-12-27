// Screenreader und Tastatur (UX-03, UX-16): Jedes Bedienelement hat einen Namen aus Worten, sagt seinen Zustand,
// ist ohne Tippen erreichbar und behält den Fokus, wenn die Ansicht neu gezeichnet wird.
import { test, expect } from "../support/fixtures.js";
import { openApp, openRecipe, openFilters, sheet, tab, waitForCookbook, menu, saveKey } from "../support/app.js";

const ROLES = new Set(["button", "link", "checkbox", "radio", "textbox", "searchbox", "combobox", "spinbutton", "switch", "dialog", "DisclosureTriangle"]);

/** Bedienelemente, deren vom Browser berechneter Name leer ist oder nur aus Symbolen besteht. */
async function unnamed(page) {
  const cdp = await page.context().newCDPSession(page);
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  await cdp.detach();
  return nodes.filter((n) => !n.ignored && ROLES.has(n.role?.value) && !/\p{L}.*\p{L}/u.test(n.name?.value || ""))
    .map((n) => `${n.role.value}: “${n.name?.value || ""}”`);
}

/** Antippbares, das weder selbst noch über ein Element darin mit der Tastatur erreichbar ist. */
const tapOnly = (page) => page.evaluate(() => [...document.querySelectorAll("#app *, .sheet *")]
  .filter((el) => el.onclick && el.textContent.trim() && el.offsetParent && el.tabIndex < 0 && !el.querySelector("[tabindex='0'], button, a[href]"))
  .map((el) => el.outerHTML.slice(0, 90)));

async function check(page, where) {
  expect(await unnamed(page), `${where}: ohne Namen`).toEqual([]);
  expect(await tapOnly(page), `${where}: nur antippbar`).toEqual([]);
}

async function addItems(page, ...names) {
  for (const n of names) {
    await page.locator("#shop-custom").fill(n);
    await page.locator(".add-custom").click();
  }
}

test("UX-03: Kochbuch, Rezept und Formular haben überall Namen", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  await openFilters(page);
  await page.locator("[data-chip]").nth(1).click();
  await page.locator("[data-chip]").nth(2).click();
  await page.locator("#moreToggle").click();
  await check(page, "Filter");
  await page.locator("#clearFilters").click();
  await page.locator("#filterBtn").click();
  const name = await page.locator(".rcard .rname").first().textContent();
  const detail = await openRecipe(page, name);
  await expect(detail).toHaveAccessibleName(name);
  await check(page, "Rezept");
  await detail.locator(".edit").click();
  await expect((await sheet(page)).getByLabel("Name", { exact: true })).toHaveValue(name);
  await expect((await sheet(page)).getByLabel("Step 1", { exact: true })).not.toHaveValue("");
  await check(page, "Formular");
});

test("UX-03: Einkauf, Lager, Wochenplan und Kochmodus haben überall Namen", async ({ page }) => {
  await openApp(page, "shopping");
  await addItems(page, "Milk", "2 onions");
  await page.locator(".cat-head").first().click();
  await check(page, "Einkauf");
  await tab(page, "lager");
  await page.locator("#fridge-name").fill("Feta");
  await page.locator("#fridge-add").click();
  await page.locator("#fridge-catalog .cat-head").first().click();
  await check(page, "Lager");
  await tab(page, "planner");
  await page.locator("#genBtn").click();
  await expect(page.locator(".plan-day")).not.toHaveCount(0);
  await check(page, "Wochenplan");
  await page.locator(".pd-pick").first().click();
  await sheet(page);
  await check(page, "Rezept wählen");
  await page.goto("/app/#/cook/r01");
  await expect(page.locator(".cook-step").first()).toBeVisible();
  await check(page, "Kochmodus");
  await page.locator('.ms[data-mode="pager"]').click();
  await check(page, "Schritt für Schritt");
});

test("UX-03: Einstellungen, Assistent, Erfassen und die übrigen Seiten haben überall Namen", async ({ page }) => {
  await openApp(page);
  await saveKey(page, "sk-ant-test-1234567890");
  await check(page, "KI-Einstellungen");
  await tab(page, "assistant");
  await page.locator("#ai-opt-toggle").click();
  await check(page, "Assistent");
  await page.locator("#menuBtn").click();
  await sheet(page);
  await check(page, "Menü");
  await page.keyboard.press("Escape");
  for (const route of ["settings", "guide", "capture", "feedback", "longevity"]) {
    await page.goto(`/app/#/${route}`);
    await expect(page.locator("#app h1")).toBeVisible();
    await check(page, route);
  }
});

test("UX-16: Einkaufsliste abhaken, zählen und löschen nur mit der Tastatur; der Fokus bleibt in der Liste", async ({ page }) => {
  await openApp(page, "shopping");
  await addItems(page, "Milk", "Bread", "Soap");
  const list = page.locator("#shop-list");
  const milk = list.getByRole("checkbox", { name: "Milk", exact: true });
  await expect(milk).not.toBeChecked();
  await milk.focus();
  await page.keyboard.press("Space");
  await expect(milk).toBeChecked();
  await expect(milk).toBeFocused();
  await expect(list.locator(".sl-item.done")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(milk).not.toBeChecked();

  await list.getByRole("button", { name: "More Bread, now 1" }).focus();
  await page.keyboard.press("Enter");
  await expect(list.getByRole("button", { name: "More Bread, now 2" })).toBeFocused();
  await expect(list.getByRole("checkbox", { name: "2 × Bread" })).toBeVisible();

  await list.getByRole("button", { name: "Remove Bread" }).focus();
  await page.keyboard.press("Enter");
  await expect(list.locator(".sl-item")).toHaveCount(2);
  await expect(list.getByRole("checkbox", { name: "Soap" })).toBeFocused(); // die Nachbarzeile, aber nie ihr ✕
});

test("Neu zeichnen schiebt den Fokus nie auf einen Knopf, der löscht; gehaltenes Enter zählt einmal", async ({ page }) => {
  await openApp(page, "shopping");
  await addItems(page, "Milk", "Bread", "Soap", "Rice");
  const list = page.locator("#shop-list"), rows = list.locator(".sl-item");
  // Ein Abgleich im Hintergrund zeichnet die Liste neu.
  await list.locator(".sl-share").focus();
  const mark = await list.locator(".sl-share").elementHandle();
  await page.evaluate(async () => {
    const { saveList } = await import("/app/src/data/listSync.js");
    await saveList([{ id: "tea", name: "Tea", cat: "Sonstiges", icon: "🫖", qty: 1, done: false }]);
  });
  await expect(list.getByRole("checkbox", { name: "Tea" })).toBeVisible();
  expect(await mark.evaluate((el) => el.isConnected)).toBe(false);
  await expect(list.locator(".sl-share")).toBeFocused();

  await list.getByRole("checkbox", { name: "Milk" }).click();
  await list.locator(".sl-clear").focus();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(4);
  await expect(list.locator(".sl-tick:focus")).toHaveCount(1);

  await list.getByRole("button", { name: "Remove Bread" }).focus();
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter"); // Wiederholung der gehaltenen Taste
  await page.keyboard.up("Enter");
  await expect(rows).toHaveCount(3);
  await expect(list.locator(".sl-item.done")).toHaveCount(0);

  await tab(page, "lager");
  for (const n of ["Feta", "Tofu", "Dill"]) {
    await page.locator("#fridge-name").fill(n);
    await page.locator("#fridge-add").click();
  }
  await page.getByRole("button", { name: "Remove Feta" }).focus();
  await page.keyboard.down("Enter");
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(page.locator(".fridge-item")).toHaveCount(2);
  await expect(page.locator(".fi-name:focus")).toHaveCount(1);
});

test("UX-16: Lager — Zustand der Vorräte, eigener Vorrat mit der Tastatur löschbar", async ({ page }) => {
  await openApp(page, "lager");
  await page.locator("#pantry-new").fill("Fish sauce deluxe");
  await page.getByRole("button", { name: "Add to stock" }).click();
  const chip = page.getByRole("button", { name: "Fish sauce deluxe", exact: true });
  const was = await chip.getAttribute("aria-pressed");
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(chip).toHaveAttribute("aria-pressed", was === "true" ? "false" : "true");
  await expect(chip).toBeFocused();
  await page.getByRole("button", { name: "Remove Fish sauce deluxe" }).focus();
  await page.keyboard.press("Enter");
  await expect(chip).toHaveCount(0);
});

test("UX-03: Bewertung und Favorit sagen ihren Stand", async ({ page }) => {
  await openApp(page);
  await waitForCookbook(page);
  const detail = await openRecipe(page, await page.locator(".rcard .rname").first().textContent());
  const heart = detail.getByRole("button", { name: "Favorite" });
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await detail.getByRole("button", { name: "4 stars" }).focus();
  await page.keyboard.press("Enter");
  await expect(detail.getByRole("group", { name: "Rating: 4 of 5 stars" })).toBeVisible();
  await expect(detail.locator(".star.on")).toHaveCount(4);
});

test("UX-16: Kochmodus — abhaken, blättern und Timer ohne Hinsehen", async ({ page }) => {
  await page.clock.install();
  await openApp(page, "cook/r01");
  const step = page.locator('.cook-step[data-step="0"] .cook-text');
  await step.focus();
  await page.keyboard.press("Space");
  await expect(step).toBeChecked();
  await expect(page.locator('.cook-step[data-step="0"]')).toHaveClass(/done/);
  const ing = page.getByRole("checkbox").first();
  await ing.focus();
  await page.keyboard.press("Enter");
  await expect(ing).toBeChecked();

  const status = page.locator("#app > [role=status]");
  await page.getByRole("button", { name: "Start timer for step 3, 1 min" }).click();
  await expect(page.getByRole("button", { name: "Stop timer for step 3, about 1 min left" })).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(status).toHaveText("Timer for step 3 is done.");
  await expect(page.getByRole("button", { name: "Timer for step 3 is done. Turn off" })).toBeVisible();

  await page.locator('.ms[data-mode="pager"]').click();
  const next = page.getByRole("button", { name: "Next step" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(next).toBeFocused();
  await expect(status).toHaveText(/^Step 2 \/ \d+: .{5,}/);
  const done = page.locator(".pg-check");
  await done.focus();
  await page.keyboard.press("Enter");
  await expect(done).toHaveAttribute("aria-pressed", "true");
  await expect(done).toBeFocused();
});

test("Der Fokus auf dem neu gezeichneten Knopf zeigt nach einem Tipp keinen Rahmen", async ({ device }) => {
  const { page } = await device({ touch: true });
  await openApp(page, "shopping");
  await addItems(page, "Milk", "Bread");
  for (const sel of [".sl-tick", ".sl-inc", ".sl-rm", ".cat-head"]) {
    await page.locator(sel).first().tap();
    await expect(page.locator("#app :focus-visible")).toHaveCount(0);
  }
});

test("Assistent: eine gescheiterte Frage wird nicht als Antwort angesagt", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, "sk-ant-test-1234567890");
  await tab(page, "assistant");
  ai.reply({ status: 400, error: "broken" });
  await page.locator("#ai-input").fill("Hello");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.locator("#ai-news")).toHaveText("No answer. The reason is in the chat.");
});
