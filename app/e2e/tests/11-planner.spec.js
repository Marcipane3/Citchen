// Flow 11 (niedrigere Priorität) — Wochenplan → Einkaufsliste: Woche erzeugen, Tag festhalten,
// Rezept selbst wählen, Plan überlebt Neustart, Zutaten der Woche landen auf der Liste.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, sheet, shoppingNames, addedSheet, goToList, answerDialog, saveKey, tab } from "../support/app.js";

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
