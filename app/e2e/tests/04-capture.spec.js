// Flow 4 — Erfassung mit Review: URL → (Fake-)KI → Entwurf im Formular prüfen → speichern.
// Nie wird etwas ungeprüft gespeichert; ohne Key bleibt die KI ehrlich gesperrt.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, tab, sheet, fillForm, idb, saveKey, aiSettings, answerDialog } from "../support/app.js";

// Wire-Werte aus app/src/ai/models.js (Playwright lädt src/ nicht als ES-Modul; test-ai-usage.js
// bindet dieselben Werte an die Konfiguration).
const CAPTURE_MODEL = "claude-sonnet-5-6";
const CHAT_DEFAULT = "claude-haiku-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

const KEY = "sk-ant-e2e-not-a-real-key";
const DRAFT = {
  name: "Shakshuka mit Feta",
  category: "frühstück", // KI-Antworten sind nicht immer exakt → tolerant gematcht
  time: "25 Min", servings: "~2",
  ingredients: ["4 Eier", "400g Dosentomaten", "1 Paprika", "100g Feta"],
  steps: ["Paprika anbraten.", "Tomaten 10 Min köcheln.", "Eier hineinsetzen, 6 Min stocken lassen."],
  tips: "Topping: Feta",
};

test("Ohne Schlüssel: Erfassung erklärt die Sperre und ruft keine KI auf", async ({ page, ai }) => {
  await openApp(page, "capture");
  await expect(page.locator("main")).toContainText("needs your API key");
  await page.locator("#cap-url").fill("https://example.com/rezept/shakshuka");
  await page.locator("#cap-url-analyze").click();
  await expect(page.locator("#card-url .cap-slot")).toContainText("needs your API key");
  expect(ai.requests).toHaveLength(0);

  // Der manuelle Weg geht immer.
  await page.locator("#cap-manual").click();
  const form = await sheet(page);
  await expect(form.locator(".cat-label")).toHaveText("Review recipe draft");
});

test("URL-Import: KI-Entwurf wird geprüft, korrigiert und als neues Rezept gespeichert", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await expect(page.locator("main")).toContainText("API key present");

  ai.reply(JSON.stringify(DRAFT));
  await page.locator("#cap-url").fill("https://example.com/rezept/shakshuka");
  await page.locator("#cap-url").press("Enter"); // C2: Enter reicht

  // Review-Formular ist mit dem Entwurf vorbefüllt — gespeichert ist noch nichts.
  const form = await sheet(page);
  await expect(form.locator(".cat-label")).toHaveText("Review recipe draft");
  await expect(form.locator("#f-name")).toHaveValue(DRAFT.name);
  await expect(form.locator("#f-cat")).toHaveValue("Frühstück & Brunch");
  await expect(form.locator("#f-ing .ing-row")).toHaveCount(4);
  await expect(form.locator("#f-totry")).toBeChecked();
  await expect(page.locator("#card-url .cap-slot")).toContainText("Recipe detected");
  await expect(page.locator("#cap-url")).toHaveValue(""); // A1: sauberes Blatt
  expect((await idb(page, "recipes")).some((r) => r.name === DRAFT.name)).toBe(false);

  // Was ging an die API? Nur Anthropic, mit Key-Header, Vision-Modell + web_fetch, URL im Prompt.
  expect(ai.requests).toHaveLength(1);
  const req = ai.requests[0];
  expect(req.url).toBe("https://api.anthropic.com/v1/messages");
  expect(req.headers["x-api-key"]).toBe(KEY);
  expect(req.headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
  expect(req.body.tools.map((t) => t.name)).toEqual(["web_fetch"]);
  expect(JSON.stringify(req.body.messages)).toContain("https://example.com/rezept/shakshuka");
  // v2.16 (Q1): Erfassung = feste Aufgabe aus ai/models.js (Sonnet 5.6, wenig Denkaufwand, Fallback).
  expect(req.body.model).toBe(CAPTURE_MODEL);
  expect(req.body.output_config).toEqual({ effort: "low" });
  expect(req.body.fallbacks).toBe("default");
  expect(req.headers["anthropic-beta"]).toBe(FALLBACK_BETA);

  // Prüfen + korrigieren, dann speichern → Detail des neuen Rezepts.
  await fillForm(form, { name: "Shakshuka (E2E)" });
  await form.locator(".save-btn").click();
  const detail = await sheet(page);
  await expect(detail.locator(".detail-name")).toHaveText("Shakshuka (E2E)");
  const saved = (await idb(page, "recipes")).find((r) => r.name === "Shakshuka (E2E)");
  expect(saved).toMatchObject({ category: "Frühstück & Brunch", ingredients: DRAFT.ingredients, steps: DRAFT.steps, toTry: true });
});

test("KI-Fehler werden in der Karte erklärt (ungültiger Key, kein Rezept)", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  const slot = page.locator("#card-url .cap-slot");

  ai.reply({ status: 401, error: "invalid x-api-key" });
  await page.locator("#cap-url").fill("https://example.com/a");
  await page.locator("#cap-url-analyze").click();
  await expect(slot).toContainText("The API key is invalid");
  await expect(slot.locator('a[href="#/ai-settings"]')).toBeVisible();

  ai.reply('{"error":"kein Rezept erkennbar"}');
  await page.locator("#cap-url").fill("https://example.com/b");
  await page.locator("#cap-url-analyze").click();
  await expect(slot).toContainText("No recipe found");
  await expect(page.locator(".overlay")).toHaveCount(0);
});

test("Mehrere auf einmal: Auswahl prüfen, nur Angehakte werden gespeichert", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");

  const second = { ...DRAFT, name: "Linsen-Dal", category: "Asiatisch inspiriert" };
  ai.reply(JSON.stringify({ recipes: [DRAFT, second] }));
  await page.locator("#cap-bulk").fill("Shakshuka … Linsen-Dal …");
  await page.locator("#cap-bulk-text").click();

  const rows = page.locator("#bulk-list .bulk-row");
  await expect(rows).toHaveCount(2);
  await rows.nth(0).locator(".bulk-cb").uncheck();
  await page.locator("#bulk-save").click();
  await expect(page.locator("#card-bulk .cap-slot")).toContainText("Saved 1 recipe(s)");

  const names = (await idb(page, "recipes")).map((r) => r.name);
  expect(names).toContain("Linsen-Dal");
  expect(names).not.toContain(DRAFT.name);
});

test("#65: Entwurf mit Namen wie ein vorhandenes Rezept zeigt einen Hinweis — speichern bleibt möglich, nichts wird überschrieben", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  const before = await idb(page, "recipes");
  const existing = before.find((r) => r.name === "Pasta e Ceci");
  expect(existing).toBeTruthy();
  await menu(page, "capture");

  ai.reply(JSON.stringify({ ...DRAFT, name: "PASTA E CECI" }));
  await page.locator("#cap-url").fill("https://example.com/rezept/pasta-e-ceci");
  await page.locator("#cap-url").press("Enter");

  const form = await sheet(page);
  const note = form.locator("#f-similar");
  await expect(note).toBeVisible();
  await expect(note).toHaveText("Already in your cookbook: “Pasta e Ceci”");
  // Der Hinweis steht über dem Speichern-Knopf.
  const [noteBox, saveBox] = [await note.boundingBox(), await form.locator(".save-btn").boundingBox()];
  expect(noteBox.y).toBeLessThan(saveBox.y);

  await form.locator("#f-name").fill("Pasta e Ceci al Forno");
  await expect(note).toBeHidden();
  await form.locator("#f-name").fill("Ceci e Pasta");
  await expect(note).toBeVisible();

  // Kein Dialog: der normale Knopf speichert ein ZWEITES Rezept, das vorhandene bleibt unverändert.
  page.on("dialog", (d) => { throw new Error("unerwarteter Dialog: " + d.message()); });
  await form.locator(".save-btn").click();
  await expect((await sheet(page)).locator(".detail-name")).toHaveText("Ceci e Pasta");
  const after = await idb(page, "recipes");
  expect(after).toHaveLength(before.length + 1);
  expect(after.find((r) => r.id === existing.id)).toEqual(existing);
});

test("#65: Sammel-Erfassung markiert nur die Zeile mit vorhandenem Namen; Haken bleibt, Hinweis folgt dem Bearbeiten", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  const before = await idb(page, "recipes");
  const existing = before.find((r) => r.name === "Pasta e Ceci");
  await menu(page, "capture");

  const fresh = { ...DRAFT, name: "Linsen-Dal" };
  ai.reply(JSON.stringify({ recipes: [{ ...DRAFT, name: "Pasta e Ceci (schnell)" }, fresh] }));
  await page.locator("#cap-bulk").fill("Pasta e Ceci … Linsen-Dal …");
  await page.locator("#cap-bulk-text").click();

  const rows = page.locator("#bulk-list .bulk-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator(".bulk-similar")).toHaveText("Already in your cookbook: “Pasta e Ceci”");
  await expect(rows.nth(1).locator(".bulk-similar")).toHaveCount(0);
  await expect(rows.nth(0).locator(".bulk-cb")).toBeChecked();

  // Bearbeiten: neuer Name → Hinweis weg; der Entwurf zeigt ihn vorher auch im Formular.
  await rows.nth(0).locator(".bulk-edit").click();
  let form = await sheet(page);
  await expect(form.locator("#f-similar")).toBeVisible();
  await form.locator("#f-name").fill("Pasta mit Kichererbsen");
  await expect(form.locator("#f-similar")).toBeHidden();
  await form.locator(".save-btn").click();
  await expect(rows.nth(0).locator(".bulk-name")).toHaveText("Pasta mit Kichererbsen");
  await expect(rows.nth(0).locator(".bulk-similar")).toHaveCount(0);

  // … und zurück auf einen vorhandenen Namen → Hinweis wieder da, Haken bleibt.
  await rows.nth(0).locator(".bulk-edit").click();
  form = await sheet(page);
  await form.locator("#f-name").fill("ceci, pasta e");
  await form.locator(".save-btn").click();
  await expect(rows.nth(0).locator(".bulk-similar")).toHaveText("Already in your cookbook: “Pasta e Ceci”");
  await expect(rows.nth(0).locator(".bulk-cb")).toBeChecked();

  await page.locator("#bulk-save").click();
  await expect(page.locator("#card-bulk .cap-slot")).toContainText("Saved 2 recipe(s)");
  const after = await idb(page, "recipes");
  expect(after).toHaveLength(before.length + 2);
  expect(after.find((r) => r.id === existing.id)).toEqual(existing);
});

test("v2.16: Assistent cached den System-Prompt; Einstellungen zeigen den echten Verbrauch pro Aktion", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await expect(page.locator("#usage-box")).toContainText("No AI calls on this device yet.");

  // Q2: zwei Chat-Runden — jedes Mal derselbe System-Prompt als Block mit cache_control.
  await tab(page, "assistant");
  for (const [i, q] of ["Was koche ich heute?", "Und morgen?"].entries()) {
    ai.reply(JSON.stringify({ type: "text", text: `Linsen-Dal ${i + 1}!` }));
    await page.locator("#ai-input").fill(q);
    await page.locator("#ai-send").click();
    await expect(page.locator(".ai-msg.ai")).toHaveCount(i + 1); // erst die Antwort, dann die nächste Frage
    await expect(page.locator(".ai-msg.ai").last()).toContainText(`Linsen-Dal ${i + 1}!`);
  }
  expect(ai.requests).toHaveLength(2);
  const [a, b] = ai.requests.map((r) => r.body);
  expect(a.model).toBe(CHAT_DEFAULT);
  expect(a.system).toHaveLength(1);
  expect(a.system[0].cache_control).toEqual({ type: "ephemeral" });
  expect(a.system[0].text).toContain("COOKBOOK");
  expect(b.system).toEqual(a.system); // Byte-gleich → Cache-Treffer möglich
  expect(a.output_config).toEqual({ effort: "medium" }); // #79: Haiku 5.5 mit explizitem effort
  expect(a.fallbacks).toBeUndefined(); // Haiku 5.5 kennt keinen serverseitigen Fallback
  expect(ai.requests[0].headers["anthropic-beta"]).toBeUndefined();

  // Q3: Fake-API meldet je 10/10 Tokens → 1 Zeile „Assistent“, 2 Aufrufe.
  await aiSettings(page);
  await expect(page.locator("#usage-month")).toContainText("2 requests");
  const rows = page.locator("#usage-box tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Assistant");
  await expect(rows.first().locator("td").nth(1)).toHaveText("2");
  await expect(rows.first().locator("td").nth(2)).toHaveText("10 / 10");
  await expect(page.locator("#usage-box tfoot")).toContainText("Total");

  // Zwischenablage gesperrt → der Text steht markiert zum Kopieren da.
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error("blocked"); }; });
  await page.locator("#usage-copy").click();
  await expect(page.locator("#usage-status + .copy-box")).toBeFocused();
  await expect(page.locator("#usage-status + .copy-box")).toHaveValue(/"summary"/);

  await page.locator("#usage-clear").click();
  await answerDialog(page, "Delete the usage log");
  await expect(page.locator("#usage-box")).toContainText("No AI calls on this device yet.");
});

test("#79: Assistent auf dem Standardmodell — Haiku 5.5 mit effort, ohne Fallback; leerer thinking-Block stört die Antwort nicht", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await tab(page, "assistant");

  ai.replyBlocks([{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify({ type: "text", text: "Heute: Linsen-Dal!" }) }]);
  await page.locator("#ai-input").fill("Was koche ich heute?");
  await page.locator("#ai-send").click();
  await expect(page.locator(".ai-msg.ai")).toHaveCount(1);
  await expect(page.locator(".ai-msg.ai").last()).toContainText("Heute: Linsen-Dal!");

  expect(ai.requests).toHaveLength(1);
  const { body, headers } = ai.requests[0];
  expect(body.model).toBe(CHAT_DEFAULT);
  expect(body.output_config).toEqual({ effort: "medium" });
  expect(body.max_tokens).toBeGreaterThanOrEqual(8000);
  expect(body.fallbacks).toBeUndefined();
  expect(headers["anthropic-beta"]).toBeUndefined();
});

const UNMATCHED = { ...DRAFT, name: "Drachen-Salat", ingredients: ["1 TL Salz", "1 Drachenfrucht", "<b>Sternfrucht</b>"] };
const MATCHED = { ...DRAFT, name: "Nur Salz", ingredients: ["1 TL Salz"] };

test("bulk review flags lines that match no ingredient", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  ai.reply(JSON.stringify({ recipes: [UNMATCHED, MATCHED] }));
  await page.locator("#cap-bulk").fill("Drachen … Salz …");
  await page.locator("#cap-bulk-text").click();

  const rows = page.locator("#bulk-list .bulk-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator(".bulk-unmatched-btn")).toHaveText("2 lines not matched");
  await expect(rows.nth(1).locator(".bulk-unmatched-btn")).toHaveCount(0);

  const list = rows.nth(0).locator(".bulk-unmatched-list");
  await expect(list).toBeHidden();
  await rows.nth(0).locator(".bulk-unmatched-btn").click();
  await expect(list.locator("li")).toHaveText(["1 Drachenfrucht", "<b>Sternfrucht</b>"]);
  await expect(list.locator("b")).toHaveCount(0);
  await expect(rows.nth(0).locator(".bulk-cb")).toBeChecked();
});

test("saving works with unmatched lines", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  ai.reply(JSON.stringify({ recipes: [UNMATCHED] }));
  await page.locator("#cap-bulk").fill("Drachen …");
  await page.locator("#cap-bulk-text").click();
  await expect(page.locator("#bulk-list .bulk-unmatched-btn")).toHaveCount(1);
  await page.locator("#bulk-save").click();
  await expect(page.locator("#card-bulk .cap-slot")).toContainText("Saved 1 recipe(s)");
  const saved = (await idb(page, "recipes")).find((r) => r.name === UNMATCHED.name);
  expect(saved.ingredients).toEqual(UNMATCHED.ingredients);
  expect(saved.items).toBeUndefined();
});
