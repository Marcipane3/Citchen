// Flow 3 — Rezept anlegen, bearbeiten, löschen (ohne Anmeldung: rein lokal, überlebt Neustart).
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, card, sheet, fillForm, openRecipe, idb, ui, answerDialog } from "../support/app.js";

const NEW = {
  name: "E2E Rote Linsensuppe",
  category: "Suppen & Eintöpfe",
  time: "30 Min",
  ingredients: ["200g rote Linsen", "1 Zwiebel", "2 Karotten"],
  steps: ["Zwiebel anschwitzen.", "Linsen und Karotten 20 Min köcheln."],
  tips: "Topping: Zitrone",
};

test("Rezept anlegen → bearbeiten → nach Neustart noch da → löschen", async ({ device }) => {
  const dev = await device();
  const { page } = dev;
  const base = snapshot().recipes.length;
  const count = (n) => ui(page, n === 1 ? "cookbook.count_one" : "cookbook.count_other", { n });
  await openApp(page);

  // Ohne Name wird nicht gespeichert.
  await page.locator("#addBtn").click();
  let form = await sheet(page);
  await expect(form.locator(".cat-label")).toHaveText(await ui(page, "form.newRecipe"));
  await form.locator(".save-btn").click();
  await answerDialog(page, await ui(page, "form.nameMissing"));

  // Anlegen
  await fillForm(form, NEW);
  await form.locator(".save-btn").click();
  await expect(page.locator(".overlay")).toHaveCount(0);
  await expect(page.locator(".app-header .sub")).toHaveText(await count(base + 1));
  await expect(page.locator("#cards .rcard").first().locator(".rname")).toHaveText(NEW.name); // neu = vorn
  await expect(page.locator(".sync-line")).toHaveText("Saved on this device");

  const saved = (await idb(page, "recipes")).find((r) => r.name === NEW.name);
  expect(saved).toMatchObject({ category: NEW.category, time: NEW.time, ingredients: NEW.ingredients, steps: NEW.steps, tips: NEW.tips });
  expect(saved.id).toMatch(/^r\d+$/);
  expect((await idb(page, "kv", "collection")).value.dirty).toBe(true);

  // Suche nach Zutat findet es; Detail zeigt Zutaten + Schritte.
  await page.locator("#search").fill("linsen");
  await expect(card(page, NEW.name)).toBeVisible();
  let detail = await openRecipe(page, NEW.name);
  await expect(detail.locator(".ing-list li")).toHaveCount(3);
  await expect(detail.locator("ol li")).toHaveText(NEW.steps);

  // Bearbeiten: Formular ist vorbefüllt; nach dem Speichern zurück im Detail.
  await detail.locator(".edit").click();
  form = await sheet(page);
  await expect(form.locator(".cat-label")).toHaveText(await ui(page, "form.editRecipe"));
  await expect(form.locator("#f-name")).toHaveValue(NEW.name);
  await expect(form.locator("#f-cat")).toHaveValue(NEW.category);
  await fillForm(form, { name: NEW.name + " mit Kokos", ingredients: [...NEW.ingredients, "200ml Kokosmilch"] });
  await form.locator(".save-btn").click();
  detail = await sheet(page);
  await expect(detail.locator(".detail-name")).toHaveText(NEW.name + " mit Kokos");
  await expect(detail.locator(".ing-list li")).toHaveCount(4);
  const edited = await idb(page, "recipes", saved.id);
  expect(edited.name).toBe(NEW.name + " mit Kokos");

  // Neustart: Änderung ist da, alte Fassung nicht (gleiche id, kein Duplikat).
  await page.reload();
  await expect(card(page, NEW.name + " mit Kokos")).toBeVisible();
  await expect(card(page, NEW.name)).toHaveCount(0);
  await expect(page.locator(".app-header .sub")).toHaveText(await count(base + 1));

  // Löschen fragt erst; Abbrechen löscht nichts
  detail = await openRecipe(page, NEW.name + " mit Kokos");
  await detail.locator(".del").click();
  await answerDialog(page, await ui(page, "detail.confirmDelete"), { ok: false });
  expect(await idb(page, "recipes", saved.id)).toBeDefined();
  await detail.locator(".del").click();
  // Wie nach einem Foto-Upload: das Rezept geht hinter der Frage noch einmal auf.
  await page.evaluate(async (id) => { (await import("/app/src/features/cookbook/detail.js")).openDetail(id); }, saved.id);
  await expect(page.locator(".overlay")).toHaveCount(3);
  await answerDialog(page, await ui(page, "detail.confirmDelete"));
  expect(dev.dialogs).toEqual([]);
  await expect(page.locator(".overlay")).toHaveCount(0);
  await page.locator("#search").fill("");
  await expect(page.locator(".app-header .sub")).toHaveText(await count(base));
  expect(await idb(page, "recipes", saved.id)).toBeUndefined();
});

test("Favorit, Bewertung und „Heute gekocht“ werden gespeichert", async ({ page }) => {
  const r = snapshot().recipes[1];
  await openApp(page);
  const detail = await openRecipe(page, r.name);
  await detail.locator(".heart").click();
  await detail.locator('[data-rate] .star[data-v="4"]').click();
  await detail.locator(".cooked").click();
  await expect(page.locator(".overlay .cooked")).toHaveText(await ui(page, "detail.cookedDone"));

  await expect.poll(async () => {
    const x = await idb(page, "recipes", r.id);
    return [x.favorite, x.rating, x.cookedCount];
  }).toEqual([true, 4, (r.cookedCount || 0) + 1]);
  const month = new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric" });
  expect((await idb(page, "recipes", r.id)).lastCooked).toBe(month);
});

test("editing a recipe with a free-text line keeps the line unchanged", async ({ page }) => {
  const lines = ["Salz, Pfeffer nach Geschmack", "2 EL Olivenöl"];
  const name = "E2E Freitext-Zeile";
  await openApp(page);
  await page.locator("#addBtn").click();
  let form = await sheet(page);
  await fillForm(form, { name, ingredients: lines });
  await form.locator(".save-btn").click();
  let saved;
  await expect.poll(async () => (saved = (await idb(page, "recipes")).find((r) => r.name === name))).toBeTruthy(); // Speichern läuft noch

  const detail = await openRecipe(page, name);
  await detail.locator(".edit").click();
  form = await sheet(page);
  const rows = form.locator("#f-ing .ing-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator(".ing-free")).toHaveValue(lines[0]); // lässt sich nicht zerlegen → Freitext
  await expect(rows.nth(1).locator(".ing-name")).toHaveValue("Olivenöl");
  await form.locator("#f-time").fill("5 Min");
  await form.locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "recipes", saved.id)).time).toBe("5 Min");
  expect((await idb(page, "recipes", saved.id)).ingredients).toEqual(lines);
});

test("type-ahead suggests from the master and fills the name", async ({ page }) => {
  await openApp(page);
  await page.locator("#addBtn").click();
  const form = await sheet(page);
  const row = form.locator("#f-ing .ing-row").first();
  const name = row.locator(".ing-name");
  await name.fill("onio");
  const items = row.locator(".ing-sugg li");
  await expect(items.first()).toBeVisible();
  expect(await items.count()).toBeLessThanOrEqual(6);
  await items.first().click();
  await expect(name).toHaveValue("onion");
  await expect(row.locator(".ing-sugg")).toBeHidden();
  // Tastatur: Pfeil + Enter wählt, Esc schließt
  await name.fill("flou");
  await expect(items.first()).toBeVisible();
  await name.press("Escape");
  await expect(row.locator(".ing-sugg")).toBeHidden();
  await name.fill("onio");
  await name.press("ArrowDown");
  await name.press("ArrowDown");
  await name.press("Enter");
  await expect(name).not.toHaveValue("onio");
});

test("saved line is English for a picked ingredient", async ({ device }) => {
  const { page } = await device();
  await openApp(page);
  await page.locator("#addBtn").click();
  const form = await sheet(page);
  await form.locator("#f-name").fill("E2E English pick");
  const row = form.locator("#f-ing .ing-row").first();
  await row.locator(".ing-amount").fill("2");
  await row.locator(".ing-name").fill("onion");
  await row.locator(".ing-sugg li").first().click();
  await expect(row.locator(".ing-name")).toHaveValue("onion");
  await form.locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "recipes")).find((r) => r.name === "E2E English pick")?.ingredients).toEqual(["2 onion"]);
});

test("picked ingredient shows its kcal in the detail view", async ({ device }) => {
  const { page } = await device();
  await openApp(page);
  await page.locator("#addBtn").click();
  let form = await sheet(page);
  await form.locator("#f-name").fill("E2E Picked Onion");
  await form.locator("#f-serv").fill("2");
  const row = form.locator("#f-ing .ing-row").first();
  await row.locator(".ing-amount").fill("200");
  await row.locator(".ing-unit").selectOption("g");
  await row.locator(".ing-name").fill("onio");
  await row.locator(".ing-sugg li").first().click();
  await form.locator(".save-btn").click();
  const stored = () => idb(page, "recipes").then((l) => l.find((r) => r.name === "E2E Picked Onion"));
  await expect.poll(async () => (await stored())?.items?.[0]?.ing).toBe("onion");
  expect((await stored()).ingredients).toEqual(["200g onion"]);
  const d = await openRecipe(page, "E2E Picked Onion");
  await expect(d.locator(".nutrition")).toContainText(/kcal/);
  // Neu speichern ohne Änderung: die Wahl bleibt
  await d.locator(".edit").click();
  form = await sheet(page);
  await form.locator(".save-btn").click();
  await expect(page.locator(".detail-name")).toHaveText("E2E Picked Onion");
  expect((await stored()).items[0].ing).toBe("onion");
});
