// Flow 25 — Foto erfassen (US-09, US-13): Kamera oder Galerie, in zwei Tipps von der Startseite, oder über das
// Teilen-Menü direkt in die App. Gelesen (und bezahlt) wird immer erst auf Knopfdruck, gespeichert nach der Prüfung.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, sheet, saveKey, idb, waitForServiceWorker } from "../support/app.js";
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
  await expect(page.locator(".cap-page")).toHaveCount(2);
  expect(dialogs.map((d) => d.type)).toEqual(["confirm"]);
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
    await expect(page.locator("#cap-photo")).toBeVisible();
    await expect(page.locator("#cap-preview img")).toHaveCount(0);

    await page.context().setOffline(true);
    await share(1);
    await expect(page.locator("#cap-preview img")).toHaveCount(1);
  });
});
