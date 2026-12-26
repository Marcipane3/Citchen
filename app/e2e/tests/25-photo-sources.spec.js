// Flow 25 — Foto erfassen (US-09, US-13): Kamera oder Galerie, in zwei Tipps von der Startseite, oder über das
// Teilen-Menü direkt in die App. Gelesen (und bezahlt) wird immer erst auf Knopfdruck, gespeichert nach der Prüfung.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, sheet, saveKey, idb, waitForServiceWorker, fillForm, openRecipe, signIn, answerDialog } from "../support/app.js";
import { cacheOf } from "../support/previous-build.js";
import { REPO_ROOT } from "../support/server.js";

const KEY = "sk-ant-e2e-not-a-real-key";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const photo = (n) => ({ name: `page-${n}.png`, mimeType: "image/png", buffer: PNG });
const answer = (name) => JSON.stringify({ recipes: [{ name, category: "Vegetarische Hauptgerichte", time: "25 Min", servings: "4", ingredients: ["1 Zwiebel"], steps: ["Anbraten."], tips: "" }] });

/** Knopf antippen, der die Fotoauswahl öffnet; prüft Kamera/Galerie und wählt n Fotos. */
async function choose(page, button, n, { camera }) {
  const opened = page.waitForEvent("filechooser");
  await button.click();
  const chooser = await opened;
  expect(chooser.isMultiple()).toBe(!camera);
  expect(await chooser.element().getAttribute("capture")).toBe(camera ? "environment" : null);
  await chooser.setFiles(Array.from({ length: n }, (_, i) => photo(i + 1)));
}

test("start page: + and Take photo (two taps) → photo waits in Capture → review → saved", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await page.goto("/app/#/cookbook");
  await page.locator("#addBtn").click();
  await choose(page, (await sheet(page)).locator("#f-camera"), 1, { camera: true });
  await expect(page).toHaveURL(/#\/capture$/);
  await expect(page.locator(".overlay")).toHaveCount(0);
  await expect(page.locator("#cap-preview img")).toHaveCount(1);
  expect(ai.requests, "ohne Tippen wird nichts gesendet").toHaveLength(0);

  ai.reply(answer("Von der Startseite"));
  await page.locator("#cap-photo-analyze").click();
  const form = await sheet(page);
  await expect(form.locator("#f-name")).toHaveValue("Von der Startseite");
  await expect(form.locator("#f-camera")).toHaveCount(0); // Fotoknöpfe nur im leeren Formular
  await form.locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "recipes")).filter((r) => r.name === "Von der Startseite").length).toBe(1);
});

test("start page: something already typed → the app asks before it leaves the form", async ({ device }) => {
  const { page, dialogs } = await device();
  await openApp(page);
  await page.locator("#addBtn").click();
  const form = await sheet(page);
  await form.locator("#f-name").fill("Angefangen");
  await choose(page, form.locator("#f-gallery"), 2, { camera: false });
  await answerDialog(page, "Continue with the photo?", { ok: false });
  await expect(form.locator("#f-name")).toHaveValue("Angefangen");
  await choose(page, form.locator("#f-gallery"), 2, { camera: false });
  await answerDialog(page, "Continue with the photo?");
  await expect(page.locator(".cap-page")).toHaveCount(2);
  expect(dialogs).toEqual([]);
});

test("Capture: photos from camera and gallery add up, and can be removed", async ({ page }) => {
  await openApp(page);
  await menu(page, "capture");
  await expect(page.locator("#cap-photo-clear")).toBeHidden();
  await choose(page, page.locator("#cap-camera"), 1, { camera: true });
  await expect(page.locator("#cap-preview img")).toHaveCount(1);
  await choose(page, page.locator("#cap-camera"), 1, { camera: true });
  await expect(page.locator(".cap-page")).toHaveCount(2);
  await choose(page, page.locator("#cap-photo"), 2, { camera: false });
  await expect(page.locator(".cap-page")).toHaveCount(4);
  await page.locator("#cap-photo-clear").click();
  await expect(page.locator("#cap-preview img")).toHaveCount(0);
  await expect(page.locator("#cap-photo-analyze")).toBeHidden();
});

test("a photo waits while the AI key is entered", async ({ page }) => {
  await openApp(page);
  await menu(page, "capture");
  await choose(page, page.locator("#cap-camera"), 1, { camera: true });
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#card-photo .cap-slot")).toContainText("needs your API key");
  await saveKey(page, KEY);
  await menu(page, "capture");
  await expect(page.locator("#cap-preview img")).toHaveCount(1);
  await expect(page.locator("#cap-photo-analyze")).toBeVisible();
});

test("a photo the AI could not read is replaced by the retake, not paid for again", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await choose(page, page.locator("#cap-camera"), 1, { camera: true });
  ai.reply('{"recipes":[]}');
  await page.locator("#cap-photo-analyze").click();
  await expect(page.locator("#card-photo .cap-slot")).toContainText("No recipe found");
  await choose(page, page.locator("#cap-camera"), 1, { camera: true });
  await expect(page.locator("#cap-photo-analyze")).toHaveText("Analyze"); // ein Foto, nicht zwei
  ai.reply(answer("Zweiter Versuch"));
  await page.locator("#cap-photo-analyze").click();
  await expect((await sheet(page)).locator("#f-name")).toHaveValue("Zweiter Versuch");
  expect(ai.requests).toHaveLength(2);
});

test("a shared photo that was never opened is deleted at the next start", async ({ page }) => {
  await openApp(page);
  const has = () => page.evaluate(() => caches.has("citchen-shared-photos"));
  await page.evaluate(async () => { await (await caches.open("citchen-shared-photos")).put("/app/shared-photo/0", new Response("x")); });
  expect(await has()).toBe(true);
  await page.reload();
  await expect.poll(has).toBe(false);
});

const stash = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("kochv2_forms") || "[]").length);

test("#281: a half-typed recipe survives a reload: continue, save, and it is offered no more", async ({ page }) => {
  await openApp(page);
  await page.locator("#addBtn").click();
  await fillForm(await sheet(page), { name: "Angefangen <b>", ingredients: ["2 Eier"], steps: ["Rühren."], tips: "T" });
  await page.reload();
  await menu(page, "capture");
  await expect(page.locator("#cap-unfinished")).toContainText("Angefangen <b>");
  await page.locator("#cap-unfinished .resume").click();
  const form = await sheet(page);
  await expect(form.locator("#f-name")).toHaveValue("Angefangen <b>");
  await expect(form.locator("#f-tips")).toHaveValue("T");
  await page.reload(); // auch das fortgesetzte Formular bleibt, einmal
  await expect(page.locator("#cap-unfinished .resume")).toHaveCount(1);
  await page.locator("#cap-unfinished .resume").click();
  await (await sheet(page)).locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "recipes")).filter((r) => r.name === "Angefangen <b>").map((r) => [r.ingredients.length, r.steps])).toEqual([[1, ["Rühren."]]]);
  await expect.poll(() => stash(page)).toBe(0);
  await page.reload();
  await expect(page.locator("#cap-unfinished")).toBeHidden();
});

test("#281: closing a form on purpose or changing nothing keeps nothing; Discard removes it", async ({ page }) => {
  await openApp(page, "capture");
  await page.locator("#cap-manual").click();
  await sheet(page);
  await page.reload();
  await expect(page.locator("#cap-photo")).toBeVisible();
  expect(await stash(page)).toBe(0);
  await page.locator("#cap-manual").click();
  await (await sheet(page)).locator("#f-name").fill("Weg damit");
  await page.reload();
  await page.locator("#cap-unfinished .resume-x").click();
  await expect(page.locator("#cap-unfinished")).toBeHidden();
  expect(await stash(page)).toBe(0);
});

test("#281: an edit of an existing recipe continues as an edit, only the changed field is written", async ({ page }) => {
  await openApp(page);
  const before = (await idb(page, "recipes")).find((r) => r.id === "r01");
  const count = (await idb(page, "recipes")).length;
  await (await openRecipe(page, before.name)).locator(".edit").click();
  await (await sheet(page)).locator("#f-tips").fill("Neuer Tipp");
  await page.reload();
  await menu(page, "capture");
  await page.locator("#cap-unfinished .resume").click();
  await (await sheet(page)).locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "recipes")).find((r) => r.id === "r01").tips).toBe("Neuer Tipp");
  const after = (await idb(page, "recipes")).find((r) => r.id === "r01");
  expect({ ...after, tips: before.tips, origin: before.origin, forkedFrom: before.forkedFrom }).toEqual({ ...before, origin: before.origin, forkedFrom: before.forkedFrom });
  expect(await idb(page, "recipes")).toHaveLength(count);
});

test("#281: a photo draft being corrected continues, and saving it clears the draft", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await choose(page, page.locator("#cap-camera"), 1, { camera: true });
  ai.reply(answer("Vom Foto"));
  await page.locator("#cap-photo-analyze").click();
  await (await sheet(page)).locator("#f-name").fill("Korrigiert");
  await page.reload();
  await expect(page.locator("#cap-preview img")).toHaveCount(0); // gelesen, also nicht wieder gewählt
  await page.locator("#cap-unfinished .resume").click();
  await sheet(page);
  await page.reload(); // auch beim zweiten Mal gehört das Formular noch zum Entwurf
  await page.locator("#cap-unfinished .resume").click();
  await (await sheet(page)).locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "kv", "captureDrafts")).value).toEqual([]);
  expect((await idb(page, "recipes")).filter((r) => /Korrigiert|Vom Foto/.test(r.name)).map((r) => r.name)).toEqual(["Korrigiert"]);
});

test("#281: reload while a stack is being read: read pages are not paid for again, the rest stays selected", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await choose(page, page.locator("#cap-photo"), 3, { camera: false });
  ai.reply(answer("Seite eins"));
  let second;
  const reached = new Promise((ok) => { second = ok; });
  const handle = ai.handle.bind(ai);
  ai.handle = (route) => (ai.requests.length === 1 && route.request().method() === "POST" ? (second(), new Promise(() => {})) : handle(route)); // Seite 2 hängt
  await page.locator("#cap-photo-analyze").click();
  await reached;
  await page.reload();
  await expect(page.locator("#photo-list .bulk-name")).toHaveText("Seite eins");
  await expect(page.locator(".cap-page")).toHaveCount(2);
});

test("#281: leaving Capture while a page is read: what is left comes back", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await choose(page, page.locator("#cap-photo"), 3, { camera: false });
  let go;
  const wait = new Promise((ok) => { go = ok; });
  const handle = ai.handle.bind(ai);
  ai.reply(answer("Seite eins"));
  let asked;
  const reached = new Promise((ok) => { asked = ok; });
  ai.handle = async (route) => { asked(); await wait; return handle(route); };
  await page.locator("#cap-photo-analyze").click();
  await reached;
  await page.evaluate(() => { location.hash = "#/shopping"; });
  await page.evaluate(() => { location.hash = "#/capture"; });
  await expect(page.locator("#cap-photo")).toBeEnabled();
  go();
  await expect(page.locator(".cap-page")).toHaveCount(2);
  await expect(page.locator("#photo-list .bulk-name")).toHaveText("Seite eins");
});

test("#281: a photo taken while an old page is still being read is kept when that read ends", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await menu(page, "capture");
  await page.locator("#cap-book").fill("Simple");
  await choose(page, page.locator("#cap-photo"), 2, { camera: false });
  let go, asked;
  const wait = new Promise((ok) => { go = ok; }), reached = new Promise((ok) => { asked = ok; });
  const handle = ai.handle.bind(ai);
  ai.reply(answer("Alte Seite"));
  ai.handle = async (route) => { asked(); await wait; return handle(route); };
  await page.locator("#cap-photo-analyze").click();
  await reached;
  const route = (r) => page.evaluate((h) => { location.hash = h; }, "#/" + r);
  await route("shopping");
  await route("capture");
  await choose(page, page.locator("#cap-camera"), 1, { camera: true });
  await expect(page.locator("#cap-preview img")).toHaveCount(1);
  await route("shopping");
  go();
  await expect.poll(async () => ((await idb(page, "kv", "captureDrafts")) || { value: [] }).value.length).toBe(1);
  await route("capture");
  await expect(page.locator(".cap-page")).toHaveCount(2); // die ungelesene alte und die neue
  await expect(page.locator("#cap-book")).toHaveValue("Simple");
  await page.reload();
  await expect(page.locator(".cap-page")).toHaveCount(2);
});

test("#281: a saved edit is not offered again when the app closes during the Drive sync", async ({ page, drive }) => {
  await openApp(page);
  await signIn(page);
  await page.goto("/app/#/cookbook");
  const name = (await idb(page, "recipes")).find((r) => r.id === "r01").name;
  await (await openRecipe(page, name)).locator(".edit").click();
  const form = await sheet(page);
  await form.locator("#f-tips").fill("Neuer Tipp");
  drive.latency = 5000;
  await form.locator(".save-btn").click();
  await expect.poll(async () => (await idb(page, "recipes")).find((r) => r.id === "r01").tips, { timeout: 3000 }).toBe("Neuer Tipp");
  await expect(form.locator(".save-btn")).toBeVisible(); // Abgleich läuft noch
  drive.latency = 0;
  await page.reload();
  expect(await stash(page)).toBe(0);
});

test("share menu without a photo that arrived: the app says so instead of showing nothing", async ({ page }) => {
  await openApp(page, "capture/shared");
  await expect(page.locator("#card-photo .cap-slot")).toContainText("didn’t arrive");
  await expect(page).toHaveURL(/#\/capture$/);
});

test.describe("share menu", () => {
  test.use({ serviceWorkers: "allow" });

  test("photos shared to the app land selected in Capture, once, also offline", async ({ device, server }) => {
    const { page } = await device({ server });
    await openApp(page);
    await waitForServiceWorker(page, cacheOf(REPO_ROOT));
    /** Wie das Handy es tut: POST laut Manifest. Der Server kann kein POST beantworten (404), nur der Service Worker. */
    const share = async (n) => {
      await page.evaluate(async () => {
        const { share_target: s } = await (await fetch("manifest.webmanifest")).json();
        const form = document.createElement("form");
        Object.assign(form, { id: "share", action: s.action, method: s.method, enctype: s.enctype });
        form.innerHTML = `<input type="file" multiple name="${s.params.files[0].name}">`;
        document.body.appendChild(form);
      });
      await page.locator("#share input").setInputFiles(Array.from({ length: n }, (_, i) => photo(i + 1)));
      await page.evaluate(() => document.getElementById("share").submit());
    };
    await share(2);
    await expect(page.locator(".cap-page")).toHaveCount(2);
    await expect(page).toHaveURL(/\/app\/#\/capture$/);
    await page.reload();
    await expect(page.locator(".cap-page")).toHaveCount(2); // bleiben gewählt, kommen aber nicht doppelt

    // #281: Teilen lädt die App neu. Was gewählt und verbunden war, der Buchtitel und Getipptes bleiben.
    await page.locator(".cap-page").nth(1).click();
    await page.locator("#cap-book").fill("Simple");
    await page.locator("#cap-manual").click();
    const form = await sheet(page);
    await fillForm(form, { name: "Halb getippt", ingredients: ["2 Eier"] });
    await page.context().setOffline(true);
    await share(1);
    await expect(page.locator(".cap-page")).toHaveCount(3);
    await expect(page.locator(".cap-page.joined")).toHaveCount(1);
    await expect(page.locator("#cap-book")).toHaveValue("Simple");
    await expect(page.locator("#cap-unfinished")).toContainText("Halb getippt");
  });
});
