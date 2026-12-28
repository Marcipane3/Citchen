// Flow 11 (niedrigere Priorität) — Wochenplan → Einkaufsliste: Woche erzeugen, Tag festhalten,
// Rezept selbst wählen, Plan überlebt Neustart, Zutaten der Woche landen auf der Liste.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, sheet, shoppingNames, addedSheet, goToList, answerDialog, saveKey, tab, idb, openRecipe } from "../support/app.js";

const days = (page) => page.locator("#plan-days .plan-day");
const dayName = (page, d) => page.locator(`.plan-day[data-day="${d}"] .pd-name`);

test("Wochenplan: erzeugen, festhalten, selbst wählen, Neustart, Einkaufsliste erstellen", async ({ device }) => {
  const dev = await device();
  const { page } = dev;
  const r01 = snapshot("en").recipes.find((r) => r.id === "r01");
  await openApp(page, "planner");
  await expect(page.locator("#plan-days")).toContainText("No meal plan yet");

  // Ohne Plan keine Einkaufsliste.
  await page.locator("#shopBtn").click();
  await answerDialog(page, "Generate a meal plan first.");

  await page.locator("#genBtn").click();
  await expect(days(page)).toHaveCount(7);
  await expect(page.locator("#plan-days .pd-name")).toHaveCount(7);

  // Montag festhalten → bleibt bei „Neue Woche“ gleich.
  const monday = await dayName(page, "Mo").textContent();
  await page.locator('.plan-day[data-day="Mo"] .pd-lock').click();
  await expect(page.locator('.plan-day[data-day="Mo"]')).toHaveClass(/locked/);
  await page.locator("#genBtn").click();
  await expect(page.locator("#genBtn")).toBeEnabled();
  await expect(dayName(page, "Mo")).toHaveText(monday);

  // Dienstag selbst wählen (Picker mit Suche) → gewählt + festgehalten.
  await page.locator('.plan-day[data-day="Di"] .pd-pick').click();
  const picker = await sheet(page);
  await picker.locator("#pick-search").fill("sweet potato");
  await picker.locator(`[data-pick="${r01.id}"]`).click();
  await expect(dayName(page, "Di")).toHaveText(r01.name);
  await expect(page.locator('.plan-day[data-day="Di"]')).toHaveClass(/locked/);

  // Plan überlebt den Neustart.
  const week = await page.locator("#plan-days .pd-name").allTextContents();
  await page.reload();
  await expect(page.locator("#plan-days .pd-name")).toHaveText(week);

  // Einkaufsliste aus dem Plan → Ergebnis-Blatt (T9) → „Zur Liste“ mit den Artikeln.
  await page.locator("#shopBtn").click();
  const added = await (await addedSheet(page)).locator(".as-line").count();
  expect(added).toBeGreaterThan(0);
  await goToList(page);
  await expect.poll(async () => (await shoppingNames(page)).length).toBe(added);
  // Herkunft „Wochenplan“ steht an jeder Zeile (T9, UX-10).
  await expect(page.locator("#shop-list .sl-origin", { hasText: "Meal plan" })).toHaveCount(added);
});

test("AI tweak: the wish is typed in the app, not in a browser pop-up", async ({ device, ai }) => {
  const dev = await device();
  const { page } = dev;
  await openApp(page);
  await saveKey(page, "sk-ant-e2e-not-a-real-key");
  await tab(page, "planner");
  await page.locator("#genBtn").click();
  await expect(days(page)).toHaveCount(7);
  const before = await page.locator("#plan-days .pd-name").allTextContents();
  const wishBox = page.locator(".overlay.dlg .dlg-input");

  // Abbrechen (Knopf, Escape) fragt die KI nicht; Leeres lässt sich nicht abschicken.
  await page.locator("#aiBtn").click();
  let d = await sheet(page);
  await expect(wishBox).toBeFocused();
  await expect(d.locator(".dlg-ok")).toBeDisabled();
  await d.locator(".dlg-cancel").click();
  await page.locator("#aiBtn").click();
  await wishBox.press("Escape");
  await expect(page.locator(".overlay")).toHaveCount(0);
  await expect(page.locator("#aiBtn")).toBeEnabled();
  expect(ai.requests).toHaveLength(0);

  // Beispiel antippen und ergänzen; unbrauchbare Antwort → Hinweis, Plan bleibt, der Wunsch ist nicht verloren.
  await page.locator("#aiBtn").click();
  d = await sheet(page);
  await d.locator(".dlg-examples .chip", { hasText: "Lighter" }).click();
  await expect(wishBox).toHaveValue("Lighter");
  await wishBox.fill("Lighter, no fish");
  await page.mouse.click(200, 5); // daneben tippen wirft Getipptes nicht weg
  await expect(wishBox).toHaveValue("Lighter, no fish");
  ai.reply("no plan here");
  await d.locator(".dlg-ok").click();
  await answerDialog(page, "plan unchanged");
  expect(JSON.stringify(ai.requests[0].body.messages)).toContain("Lighter, no fish");
  expect(await page.locator("#plan-days .pd-name").allTextContents()).toEqual(before);

  // Nochmal, mit Enter: Plan geändert, Notiz der KI als Text im App-Hinweis.
  const r01 = snapshot("en").recipes.find((r) => r.id === "r01");
  ai.reply(JSON.stringify({ days: { Mo: "r01" }, note: "Lighter <b>Monday</b>" }));
  await page.locator("#aiBtn").click();
  await expect(wishBox).toHaveValue("Lighter, no fish");
  await wishBox.press("Enter");
  await answerDialog(page, "✨ Lighter <b>Monday</b>");
  await expect(dayName(page, "Mo")).toHaveText(r01.name);
  await page.locator("#aiBtn").click();
  await expect(wishBox).toHaveValue("");
  expect(dev.dialogs).toEqual([]);
});

test("cooked: one tap on a planned day counts like “Cooked today”, once, and survives a restart", async ({ device, ai }) => {
  const dev = await device();
  const { page } = dev;
  await openApp(page, "planner");
  await page.locator("#leftoverChk").check(); // Di und Do sind Reste: dort gibt es nichts zu kochen
  await page.locator("#genBtn").click();
  await expect(days(page)).toHaveCount(7);
  await expect(page.locator('.plan-day[data-day="Di"] .pd-cooked')).toHaveCount(0);
  const day = page.locator('.plan-day[data-day="Mo"]');
  const cooked = day.locator(".pd-cooked");
  const id = await day.locator(".pd-recipe").getAttribute("data-open");
  const name = await dayName(page, "Mo").textContent();
  const before = await idb(page, "recipes", id);

  await cooked.evaluate((b) => { b.click(); b.click(); }); // Doppeltipp zählt einmal
  await expect(cooked).toHaveText("✓ Cooked");
  await expect(cooked).toBeDisabled();
  await expect.poll(async () => (await idb(page, "plans", "current")).days[0].cooked).toBe(true);
  const after = await idb(page, "recipes", id);
  expect(after.cookedCount).toBe((before.cookedCount || 0) + 1);
  expect(after.lastCooked).toBe(await page.evaluate(() => new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric" })));

  await page.reload();
  await expect(cooked).toBeDisabled();
  await tab(page, "cookbook");
  await expect((await openRecipe(page, name)).locator(".rmeta")).toContainText(`${after.cookedCount}`);
  await page.keyboard.press("Escape");

  // Die KI ändert einen gekochten Tag nicht mehr; ein selbst gewähltes neues Gericht ist wieder ungekocht.
  await saveKey(page, "sk-ant-e2e-not-a-real-key");
  await tab(page, "planner");
  const other = snapshot("en").recipes.filter((r) => ["r01", "r02"].includes(r.id) && r.id !== id)[0];
  ai.reply(JSON.stringify({ days: { Mo: other.id, Mi: other.id }, note: "" }));
  await page.locator("#aiBtn").click();
  await page.locator(".overlay.dlg .dlg-input").fill("Lighter");
  await page.locator(".overlay.dlg .dlg-ok").click();
  await expect(dayName(page, "Mi")).toHaveText(other.name);
  await expect(dayName(page, "Mo")).toHaveText(name);
  expect(JSON.stringify(ai.requests[0].body.messages)).toContain("Locked (do NOT change): Mo");

  await day.locator(".pd-pick").click();
  await (await sheet(page)).locator(`[data-pick="${other.id}"]`).click();
  await expect(cooked).toHaveText("🍳 Cooked");
  await expect(cooked).toBeEnabled();
  expect((await idb(page, "recipes", id)).cookedCount).toBe(after.cookedCount);
  expect(dev.dialogs).toEqual([]);
});

test("cooked: when the phone can’t store it, the day goes back to not cooked and says so", async ({ page }) => {
  await openApp(page, "planner");
  await page.locator("#genBtn").click();
  await expect(days(page)).toHaveCount(7);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) { if (this.name === "recipes") throw new Error("disk full"); return put.apply(this, a); };
  });
  const cooked = page.locator('.plan-day[data-day="Mo"] .pd-cooked');
  await cooked.click();
  await answerDialog(page, "Couldn’t mark it as cooked");
  await expect(cooked).toBeEnabled();
  expect((await idb(page, "plans", "current")).days[0].cooked).toBeUndefined();
});

test("cooked: tapped while a sync is running, then leaving and coming back counts once", async ({ page }) => {
  await openApp(page, "planner");
  await page.locator("#genBtn").click();
  await expect(days(page)).toHaveCount(7);
  const cooked = page.locator('.plan-day[data-day="Mo"] .pd-cooked');
  const id = await page.locator('.plan-day[data-day="Mo"] .pd-recipe').getAttribute("data-open");
  const before = (await idb(page, "recipes", id)).cookedCount || 0;
  await page.evaluate(async () => { // die echte Warteschlange anhalten, wie ein hängender Abgleich
    const { saveChange } = await import("/app/src/data/sync.js");
    await new Promise((started) => {
      saveChange((l) => l, { onStored: () => { started(); return new Promise((r) => { window.__release = r; }); } });
    });
  });
  await cooked.click();
  await page.keyboard.press("Escape"); // „How was it?“
  await tab(page, "cookbook");
  await tab(page, "planner");
  await expect(cooked).toBeDisabled();
  await page.locator('.plan-day[data-day="Fr"] .pd-lock').click(); // speichert den Plan: noch ohne „gekocht“
  await expect.poll(async () => (await idb(page, "plans", "current")).days[4].locked).toBe(true);
  expect((await idb(page, "plans", "current")).days[0].cooked).toBeUndefined();
  await page.evaluate(() => window.__release());
  await expect.poll(async () => (await idb(page, "plans", "current")).days[0].cooked).toBe(true);
  await page.reload();
  await expect(cooked).toBeDisabled();
  expect((await idb(page, "recipes", id)).cookedCount).toBe(before + 1);
});

test("cooked: “Cooked today” in a recipe opened from the plan also marks the day", async ({ page }) => {
  await openApp(page, "planner");
  await page.locator("#genBtn").click();
  await expect(days(page)).toHaveCount(7);
  const day = page.locator('.plan-day[data-day="Mo"]');
  await day.locator(".pd-recipe").click();
  await (await sheet(page)).locator(".cooked").click();
  await page.keyboard.press("Escape");
  await expect(day.locator(".pd-cooked")).toBeDisabled();
  await expect.poll(async () => (await idb(page, "plans", "current")).days[0].cooked).toBe(true);
});
