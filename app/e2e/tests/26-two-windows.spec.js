// Flow 26 — zwei offene App-Fenster auf einem Gerät (#282): Foto-Entwürfe, gewählte Fotos und offene Formulare.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, sheet, saveKey, idb, answerDialog } from "../support/app.js";

const KEY = "sk-ant-e2e-not-a-real-key";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const answer = (...names) => JSON.stringify({ recipes: names.map((name) => ({ name, category: "Vegetarische Hauptgerichte", time: "25 Min", servings: "4", ingredients: ["1 Zwiebel"], steps: ["Anbraten."], tips: "" })) });
const rows = (page) => page.locator("#photo-list .bulk-name");

async function pick(page, n) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#cap-photo").click();
  await (await chooser).setFiles(Array.from({ length: n }, (_, i) => ({ name: `p${i}.png`, mimeType: "image/png", buffer: PNG })));
  await expect(page.locator("#cap-photo-analyze")).toBeVisible();
}
async function read(page, ai, ...names) {
  await pick(page, 1);
  ai.reply(answer(...names));
  await page.locator("#cap-photo-analyze").click();
}
async function twoWindows(device) {
  const { context, page: a } = await device();
  await openApp(a);
  await saveKey(a, KEY);
  await menu(a, "capture");
  const b = await context.newPage();
  await openApp(b, "capture");
  return [a, b];
}

test("#282: drafts of both windows are kept; saved in one, they leave the other", async ({ device, ai }) => {
  const [a, b] = await twoWindows(device);
  await read(a, ai, "Eins", "Zwei");
  await expect(rows(b)).toHaveText(["Eins", "Zwei"]);
  await read(b, ai, "Drei", "Vier");
  await expect(rows(a)).toHaveText(["Eins", "Zwei", "Drei", "Vier"]);
  await a.locator("#photo-save").click();
  await expect(rows(b)).toHaveCount(0);
  const mine = (await idb(a, "recipes")).map((r) => r.name).filter((n) => /^(Eins|Zwei|Drei|Vier)$/.test(n));
  expect(mine.sort()).toEqual(["Drei", "Eins", "Vier", "Zwei"]);
  expect(JSON.stringify(await idb(a, "recipes"))).not.toContain("_draft");
});

test("#282: Save in both windows at nearly the same time gives each recipe once", async ({ device, ai }) => {
  const [a, b] = await twoWindows(device);
  await read(a, ai, "Eins", "Zwei", "Drei");
  await expect(rows(b)).toHaveCount(3);
  await a.locator("#photo-save").click();
  await b.locator("#photo-save").click({ timeout: 2000 }).catch(() => {}); // vielleicht schon leer
  await expect(rows(a)).toHaveCount(0);
  await expect(rows(b)).toHaveCount(0);
  const saved = (await idb(a, "recipes")).map((r) => r.name).filter((n) => /^(Eins|Zwei|Drei)$/.test(n));
  expect(saved.sort()).toEqual(["Drei", "Eins", "Zwei"]);
});

test("#282: selected photos and an open form stay with their window until it is closed", async ({ device }) => {
  const [a, b] = await twoWindows(device);
  await pick(a, 2);
  await a.locator("#cap-manual").click();
  await (await sheet(a)).locator("#f-name").fill("Offen in A");
  await a.evaluate(() => window.dispatchEvent(new Event("pagehide"))); // A geht in den Hintergrund
  await b.reload();
  await expect(b.locator("#cap-photo")).toBeEnabled();
  await expect(b.locator(".cap-page")).toHaveCount(0);
  await expect(b.locator("#cap-unfinished")).toBeHidden();
  await pick(b, 1);
  await b.locator("#cap-photo-clear").click();
  // Erst neu laden, wenn B seine Auswahl auch im Speicher gelöscht hat: übrig sind die Liste und die zwei Fotos von A.
  await expect.poll(() => b.evaluate(async () => (await (await caches.open("citchen-picked-photos")).keys()).length)).toBe(3);
  await a.close();
  await b.reload();
  await expect(b.locator(".cap-page")).toHaveCount(2);
  await expect(b.locator("#cap-unfinished")).toContainText("Offen in A");
});

test("#282: a draft open in the form here and saved over there: the app asks before saving it twice", async ({ device, ai }) => {
  const [a, b] = await twoWindows(device);
  await read(a, ai, "Eins");
  const form = await sheet(a);
  await b.locator("#photo-save").click();
  await expect(rows(b)).toHaveCount(0);
  await form.locator(".save-btn").click();
  await answerDialog(a, "another Citchen window", { ok: false });
  await expect(form.locator(".save-btn")).toBeEnabled(); // das Getippte bleibt
  expect((await idb(a, "recipes")).filter((r) => r.name === "Eins")).toHaveLength(1);
});

test("#282: a draft edited over there keeps its tick here, and the form here still clears it", async ({ device, ai }) => {
  const [a, b] = await twoWindows(device);
  const editIn = async (page, i, name) => {
    await page.locator("#photo-list .bulk-edit").nth(i).click();
    const f = await sheet(page);
    await f.locator("#f-name").fill(name);
    await f.locator(".save-btn").click();
  };
  await read(a, ai, "Eins", "Zwei");
  await a.locator("#photo-list .bulk-cb").first().uncheck();
  await editIn(b, 0, "Eins B");
  await expect(rows(a)).toHaveText(["Eins B", "Zwei"]);
  await expect(a.locator("#photo-list .bulk-cb").first()).not.toBeChecked();
  await a.locator("#photo-discard").click();
  await answerDialog(a, "Discard the drafts");
  await expect(rows(b)).toHaveCount(0);

  await read(a, ai, "Drei");
  const form = await sheet(a);
  await editIn(b, 0, "Drei B");
  await expect(rows(a)).toHaveText(["Drei B"]);
  await form.locator(".save-btn").click();
  await expect(rows(b)).toHaveCount(0);
  expect((await idb(a, "recipes")).filter((r) => r.name.startsWith("Drei")).map((r) => r.name)).toEqual(["Drei"]);
});

test("#282: an edit is not lost when the draft was saved over there meanwhile", async ({ device, ai }) => {
  const [a, b] = await twoWindows(device);
  await read(a, ai, "Eins", "Zwei");
  await a.locator("#photo-list .bulk-edit").first().click();
  const f = await sheet(a);
  await f.locator("#f-name").fill("Eins verbessert");
  await b.locator("#photo-save").click();
  await expect(rows(b)).toHaveCount(0);
  await f.locator(".save-btn").click();
  await expect(rows(a)).toHaveText(["Eins verbessert"]);
  await expect(rows(b)).toHaveText(["Eins verbessert"]);
});

test("the app starts in a browser without randomUUID, Web Locks and BroadcastChannel", async ({ page }) => {
  await page.addInitScript(() => {
    delete Crypto.prototype.randomUUID;
    delete Navigator.prototype.locks;
    delete window.BroadcastChannel;
  });
  await openApp(page, "capture");
  await pick(page, 1);
  await page.reload();
  await expect(page.locator("#cap-preview img")).toHaveCount(1);
});

test("a draft that arrives while the app asks about discarding is kept", async ({ device, ai }) => {
  const [a, b] = await twoWindows(device);
  await read(a, ai, "Eins", "Zwei");
  await a.locator("#photo-discard").click();
  const ask = a.locator(".overlay.dlg .dlg-ok");
  await expect(ask).toBeVisible();
  await read(b, ai, "Drei");
  await expect(rows(a)).toHaveCount(3);
  await answerDialog(a, "Discard the drafts");
  await expect(rows(a)).toHaveText(["Drei"]);
  await expect(rows(b)).toHaveText(["Drei"]);
});

test("a review form that opens behind a question leaves the question the keys", async ({ device, ai }) => {
  const [a] = await twoWindows(device);
  await read(a, ai, "Eins", "Zwei");
  await expect(rows(a)).toHaveCount(2);
  await a.locator("#photo-discard").click();
  await expect(a.locator(".overlay.dlg .dlg-cancel")).toBeFocused();
  await a.evaluate(async () => { (await import("/app/src/features/cookbook/form.js")).openForm(null); });
  await expect(a.locator(".overlay")).toHaveCount(2);
  await expect(a.locator(".overlay.dlg .dlg-cancel")).toBeFocused();
  await a.keyboard.press("Escape");
  await expect(a.locator(".overlay.dlg")).toHaveCount(0);
  await expect(a.locator("#f-name")).toBeVisible();
  await expect(rows(a)).toHaveCount(2);
});
