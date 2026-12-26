// Flow 26 — zwei offene App-Fenster auf einem Gerät (#282): Foto-Entwürfe, gewählte Fotos und offene Formulare.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, sheet, saveKey, idb } from "../support/app.js";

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
  await a.close();
  await b.reload();
  await expect(b.locator(".cap-page")).toHaveCount(2);
  await expect(b.locator("#cap-unfinished")).toContainText("Offen in A");
});
