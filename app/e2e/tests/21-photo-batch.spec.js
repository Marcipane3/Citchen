// Flow 21 — Kochbuchseiten stapelweise erfassen: mehrere Fotos, Doppelseiten, Quelle, Abbruch, Entwürfe überleben.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, tab, card, sheet, saveKey, idb, signIn, answerDialog } from "../support/app.js";

const KEY = "sk-ant-e2e-not-a-real-key";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const photo = (n) => ({ name: `page-${n}.png`, mimeType: "image/png", buffer: PNG });
const recipe = (name, more = {}) => ({ name, category: "Vegetarische Hauptgerichte", time: "25 Min", servings: "4", ingredients: ["1 Zwiebel"], steps: ["Anbraten."], tips: "", ...more });
const answer = (...recipes) => JSON.stringify({ recipes });
const images = (req) => req.body.messages[0].content.filter((c) => c.type === "image").length;
const prompt = (req) => req.body.messages[0].content.at(-1).text;

async function pick(page, n) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#cap-photo").click();
  await (await chooser).setFiles(Array.from({ length: n }, (_, i) => photo(i + 1)));
  await expect(page.locator("#cap-photo-analyze")).toBeVisible();
}

test("one photo with one recipe opens the review form directly; until saved it survives a reload", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 1);
  ai.reply(answer(recipe("Einzelfoto")));
  await page.locator("#cap-photo-analyze").click();
  await expect((await sheet(page)).locator("#f-name")).toHaveValue("Einzelfoto");
  expect(prompt(ai.requests[0])).not.toContain("your own words");

  await page.reload(); // Formular offen, noch nicht gespeichert
  await expect(page.locator("#photo-list .bulk-name")).toHaveText("Einzelfoto");
  await page.locator("#photo-discard").click();
  await answerDialog(page, "Discard the drafts");
  await pick(page, 1);
  ai.reply(answer(recipe("Zweites Foto")));
  await page.locator("#cap-photo-analyze").click();
  await (await sheet(page)).locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "kv", "captureDrafts")).value).toEqual([]);
  expect((await idb(page, "recipes")).filter((r) => r.name === "Zweites Foto")).toHaveLength(1);
});

const names = async (page) => (await idb(page, "recipes")).map((r) => r.name).filter((n) => n.startsWith("Stapel "));

async function manyDrafts(page, ai, n) {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 1);
  ai.reply(answer(...Array.from({ length: n }, (_, i) => recipe(`Stapel ${i + 1}`))));
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#photo-list .bulk-row")).toHaveCount(n);
}

test("closing the app in the middle of saving: the rest comes back, nothing is saved twice", async ({ page, ai }) => {
  await manyDrafts(page, ai, 25);
  await page.locator("#photo-save").click();
  await expect.poll(async () => (await names(page)).length).toBeGreaterThan(1);
  await page.reload();
  await expect(page.locator("#photo-list")).toBeVisible();
  expect(await page.locator("#photo-list .bulk-row").count()).toBeLessThan(25);
  await page.locator("#photo-save").click();
  await expect(page.locator("#photo-list")).toHaveCount(0);
  const all = await names(page);
  expect(new Set(all).size).toBe(25);
  expect(all.length).toBeLessThanOrEqual(26); // höchstens das eine, das beim Schließen gerade geschrieben wurde
});

test("leaving Capture while saving and coming back: Save is locked, nothing is saved twice", async ({ page, ai }) => {
  await manyDrafts(page, ai, 25);
  await page.locator("#photo-save").click();
  await page.evaluate(() => { location.hash = "#/cookbook"; });
  await page.evaluate(() => { location.hash = "#/capture"; });
  const again = page.locator("#photo-save");
  if (await again.count()) await again.click({ force: true, timeout: 1000 }).catch(() => {});
  await expect(page.locator("#photo-list")).toHaveCount(0);
  await expect.poll(async () => (await names(page)).length).toBe(25);
  expect(new Set(await names(page)).size).toBe(25);
});

const drafts = async (page) => (await idb(page, "kv", "captureDrafts")).value.map((r) => r.name);

test("#275: closing the app during the Drive sync leaves no draft of a saved recipe (form)", async ({ page, ai, drive }) => {
  await openApp(page);
  await signIn(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 1);
  ai.reply(answer(recipe("Stapel Form")));
  await page.locator("#cap-photo-analyze").click();
  const form = await sheet(page);
  expect(await drafts(page)).toEqual(["Stapel Form"]);
  drive.latency = 5000; // der Abgleich hängt; lokal ist gleich gespeichert
  await form.locator(".save-btn").click();
  await expect.poll(() => drafts(page), { timeout: 3000 }).toEqual([]);
  expect(await names(page)).toEqual(["Stapel Form"]);
  drive.latency = 0;
  await page.reload();
  await expect(page.locator("#cap-photo")).toBeVisible();
  await expect(page.locator("#photo-list")).toHaveCount(0);
  expect(await names(page)).toEqual(["Stapel Form"]);
});

test("#275: the same for the list of drafts: each one leaves as soon as it is stored on the phone", async ({ page, ai, drive }) => {
  await openApp(page);
  await signIn(page);
  await manyDrafts(page, ai, 2);
  drive.latency = 5000;
  await page.locator("#photo-save").click();
  await expect.poll(() => drafts(page), { timeout: 3000 }).toEqual(["Stapel 2"]);
  expect(await names(page)).toEqual(["Stapel 1"]);
  drive.latency = 0;
});

test("saving a draft in the form and again in the list during a slow sync: one recipe, the other draft stays", async ({ page, ai, drive }) => {
  await openApp(page);
  await signIn(page);
  await manyDrafts(page, ai, 1); // „Stapel 1“ liegt schon als Entwurf da …
  await page.locator(".overlay .icon-btn.close").click().catch(() => {});
  await pick(page, 1);
  ai.reply(answer(recipe("Stapel Doppelt")));
  await page.locator("#cap-photo-analyze").click();
  const form = await sheet(page);
  drive.latency = 1500;
  await page.evaluate(async () => { (await import("/app/src/data/sync.js")).syncWithDrive(); }); // … und ein Abgleich läuft
  await form.locator(".save-btn").click();
  await form.locator(".icon-btn.close").click();
  await page.locator("#photo-list .bulk-row", { hasText: "Stapel 1" }).locator(".bulk-cb").uncheck();
  await page.locator("#photo-save").click();
  await expect.poll(() => drafts(page), { timeout: 15_000 }).toEqual(["Stapel 1"]);
  drive.latency = 0;
  await drive.idle();
  expect(await names(page)).toEqual(["Stapel Doppelt"]);
  await expect(page.locator("#photo-list .bulk-row")).toHaveCount(1);
});

test("a stored recipe is marked as unsynced before its draft goes", async ({ page }) => {
  await openApp(page);
  const seen = await page.evaluate(async () => {
    const { addRecipe } = await import("/app/src/store.js");
    const db = await import("/app/src/data/db.js");
    let at = null;
    await addRecipe({ name: "Stapel X", category: "Pasta & Nudeln", ingredients: ["1 Zwiebel"], steps: ["Kochen."] }, {
      onStored: async () => { at = { dirty: (await db.kvGet("collection")).dirty, stored: (await db.getAll("recipes")).some((r) => r.name === "Stapel X") }; },
    });
    return at;
  });
  expect(seen).toEqual({ dirty: true, stored: true });
});

test("a stack of cookbook pages: joined pages are one request, source noted, saved recipes found by book title", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 4);
  await expect(page.locator(".cap-page")).toHaveCount(4);
  await page.locator(".cap-page").nth(1).click(); // Seite 2 gehört zu Seite 1
  await expect(page.locator(".cap-page").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#cap-photo-analyze")).toContainText("Read 4 photos");
  await page.locator("#cap-book").fill("Ottolenghi – Simple");

  ai.reply(answer(recipe("Blumenkohl", { page: 45 })));
  ai.reply(answer(recipe("Linsen"), recipe("Joghurtsauce"))); // eine Seite, zwei Rezepte
  ai.reply('{"recipes":[]}');                                  // z. B. ein Foto ohne Rezept
  await page.locator("#cap-photo-analyze").click();
  const rows = page.locator("#photo-list .bulk-row");
  await expect(rows).toHaveCount(3);
  await expect(page.locator("#card-photo .cap-slot")).toContainText("Read 3 recipe(s)");
  await expect(page.locator("#card-photo .cap-slot")).toContainText("1 photo(s) not read");
  await expect(page.locator("#cap-preview img")).toHaveCount(1); // nur das gescheiterte bleibt gewählt

  expect(ai.requests.map(images)).toEqual([2, 1, 1]);
  expect(prompt(ai.requests[0])).toContain("Ottolenghi – Simple");
  expect(prompt(ai.requests[0])).toContain("in your own words");

  await rows.nth(1).locator(".bulk-cb").uncheck();
  await page.locator("#photo-save").click();
  await expect(rows).toHaveCount(1); // nicht Angehaktes bleibt
  await expect(rows.first().locator(".bulk-cb")).not.toBeChecked();
  const saved = (await idb(page, "recipes")).find((r) => r.name === "Blumenkohl");
  expect(saved.tips).toBe("Source: Ottolenghi – Simple, p. 45.");
  expect(saved.photos || []).toEqual([]); // die Buchseite selbst wird nicht gespeichert
  await tab(page, "cookbook");
  await page.locator("#search").fill("ottolenghi");
  await expect(card(page, "Blumenkohl")).toBeVisible();
  await expect(page.locator("#cards .rcard")).toHaveCount(2);
});

test("an invalid key stops the stack: nothing more is sent, finished drafts survive a reload", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 3);
  ai.reply(answer(recipe("Schon gelesen")));
  ai.reply({ status: 401, error: "invalid x-api-key" });
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#card-photo .cap-slot")).toContainText("The API key is invalid");
  await expect(page.locator(".cap-page")).toHaveCount(2); // Foto 2 und 3 bleiben gewählt
  expect(ai.requests).toHaveLength(2);
  expect((await idb(page, "recipes")).some((r) => r.name === "Schon gelesen")).toBe(false);

  await page.reload();
  await expect(page.locator("#photo-list .bulk-name")).toHaveText("Schon gelesen");
  await page.locator("#photo-discard").click();
  await answerDialog(page, "Discard the drafts");
  await expect(page.locator("#photo-list")).toHaveCount(0);
  await expect.poll(async () => (await idb(page, "kv", "captureDrafts")).value).toEqual([]);
});

test("a damaged stored draft is left out, the good ones are still offered", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async (good) => {
    const db = await import("/app/src/data/db.js");
    await db.kvSet("captureDrafts", [null, { name: "Ohne Zutaten" }, { ...good, name: "" }, { ...good, name: "Ohne Schritte", steps: "Anbraten." }, good]);
  }, recipe("Heiler Entwurf"));
  await menu(page, "capture");
  await expect(page.locator("#photo-list .bulk-name")).toHaveText(["Heiler Entwurf"]);
});

// #291: Handy voll — ein gelesener Entwurf lässt sich nicht speichern. window.full = false schafft wieder Platz.
const fillPhone = (page) => page.evaluate(() => {
  window.full = true;
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, ...rest) {
    const req = put.call(this, value, ...rest);
    if (window.full && value && value.key === "captureDrafts") this.transaction.abort(); // so endet ein Schreiben ohne Platz
    return req;
  };
});
const keptPhotos = (page) => page.evaluate(async () => {
  if (!await caches.has("citchen-picked-photos")) return 0;
  return (await (await caches.open("citchen-picked-photos")).keys()).filter((r) => !/\/list(-|$)/.test(r.url)).length;
});

test("#291: storage full: the photo stays until its draft is stored, the app says so and pays for no more", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 3);
  await expect.poll(() => keptPhotos(page)).toBe(3);
  await fillPhone(page);
  ai.reply(answer(recipe("Nur auf dem Schirm")));
  await page.locator("#cap-photo-analyze").click();
  const warning = page.locator("#cap-unstored");
  await expect(warning).toContainText("could not be stored");
  await expect(page.locator("#photo-list .bulk-name")).toHaveText("Nur auf dem Schirm");
  await expect(page.locator(".cap-page")).toHaveCount(2); // das gelesene ist nicht noch einmal gewählt
  expect(await keptPhotos(page)).toBe(3);
  await page.locator("#cap-photo-analyze").click(); // immer noch voll: nichts Neues bezahlen
  await expect(page.locator("#cap-photo-analyze")).toBeEnabled();
  expect(ai.requests).toHaveLength(1);

  await page.evaluate(() => { location.hash = "#/shopping"; });
  await page.evaluate(() => { location.hash = "#/capture"; });
  await expect(warning).toContainText("could not be stored");

  await page.evaluate(() => { window.full = false; document.dispatchEvent(new Event("visibilitychange")); }); // Platz geschaffen, zurück in der App
  await expect(warning).toHaveText("");
  await expect.poll(() => keptPhotos(page)).toBe(2);
  expect(await drafts(page)).toEqual(["Nur auf dem Schirm"]);
  await page.reload();
  await expect(page.locator("#photo-list .bulk-name")).toHaveText("Nur auf dem Schirm");
  await expect(page.locator(".cap-page")).toHaveCount(2);
});

test("#291: storage full and the app closes: the photo is back, so nothing is lost", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 1);
  await expect.poll(() => keptPhotos(page)).toBe(1);
  await fillPhone(page);
  ai.reply(answer(recipe("Nur auf dem Schirm")));
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#cap-unstored")).toContainText("could not be stored"); // nicht vom Formular verdeckt
  await expect(page.locator(".overlay")).toHaveCount(0);
  await expect(page.locator("#cap-preview img")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#cap-preview img")).toHaveCount(1);
  await expect(page.locator("#photo-list")).toHaveCount(0);
});

test("#291: drafts saved to the cookbook or discarded on a full phone no longer hold their photo", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  for (const button of ["#photo-save", "#photo-discard"]) {
    await pick(page, 1);
    if (button === "#photo-save") await fillPhone(page); else await page.evaluate(() => { window.full = true; });
    ai.reply(answer(recipe("Stapel " + button)));
    await page.locator("#cap-photo-analyze").click();
    await expect(page.locator("#cap-unstored")).toContainText("could not be stored");
    await page.locator(button).click();
    if (button === "#photo-discard") await answerDialog(page, "Discard the drafts");
    await expect(page.locator("#photo-list")).toHaveCount(0);
    await expect(page.locator("#cap-unstored")).toHaveText("");
    await expect.poll(() => keptPhotos(page)).toBe(0);
    await page.evaluate(() => { window.full = false; });
  }
  expect(await names(page)).toEqual(["Stapel #photo-save"]);
});

test("#291: with older drafts left in the list, saving the unstored one still releases its photo", async ({ page, ai }) => {
  await manyDrafts(page, ai, 2);
  await pick(page, 1);
  await fillPhone(page);
  ai.reply(answer(recipe("Neu")));
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#cap-unstored")).toContainText("could not be stored");
  const row = page.locator("#photo-list .bulk-row", { hasText: "Neu" });
  await row.locator(".bulk-edit").click(); // bearbeitet ist es immer noch derselbe Entwurf
  const form = await sheet(page);
  await form.locator("#f-name").fill("Neu bearbeitet");
  await form.locator(".save-btn").click();
  await expect(page.locator("#photo-list")).toContainText("Neu bearbeitet");
  await expect(page.locator("#cap-unstored")).toContainText("could not be stored");
  expect(await keptPhotos(page)).toBe(1);
  for (const name of ["Stapel 1", "Stapel 2"]) await page.locator("#photo-list .bulk-row", { hasText: name }).locator(".bulk-cb").uncheck();
  await page.locator("#photo-save").click();
  await expect(page.locator("#photo-list .bulk-row")).toHaveCount(2);
  await expect(page.locator("#cap-unstored")).toHaveText("");
  await expect.poll(() => keptPhotos(page)).toBe(0);
});

test("#291: a photo that failed once and came back is not dropped by the next pick", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await pick(page, 1);
  ai.reply('{"recipes":[]}');
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#card-photo .cap-slot")).toContainText("No recipe found");
  await fillPhone(page);
  ai.reply(answer(recipe("Beim zweiten Mal")));
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#cap-unstored")).toContainText("could not be stored");
  await page.reload();
  await expect(page.locator("#cap-preview img")).toHaveCount(1);
  await pick(page, 1);
  await expect(page.locator(".cap-page")).toHaveCount(2);
});
