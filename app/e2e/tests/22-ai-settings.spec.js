// Flow 22 — KI-Einstellungen: einrichten, abgelehnter Schlüssel, wechseln, entfernen; Einstellungen + Menü aufgeräumt.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, saveKey, answerDialog } from "../support/app.js";

const KEY = "sk-ant-e2e-not-a-real-key-GOOD";
const storedKey = (page) => page.evaluate(() => localStorage.getItem("kochv2_apikey"));

test("setup: steps without a key, one tap saves and tests, afterwards only a masked key", async ({ page, ai }) => {
  await openApp(page);
  await menu(page, "settings");
  await expect(page.locator("#ai-card")).toContainText("works fully without AI");
  await page.locator("#open-ai").click();
  await expect(page.locator(".set-steps li")).toHaveCount(3);
  await expect(page.locator("#ai-active")).toBeHidden(); // Modell + Kosten erst mit Schlüssel

  await page.locator("#set-key").fill(KEY);
  await page.locator("#key-save").click();
  await expect(page.locator("#key-status")).toHaveText("✓ Saved and connected.");
  expect(ai.keyTests).toBe(1);
  await expect(page.locator("#key-stored")).toContainText("sk-ant-…GOOD");
  await expect(page.locator("main")).not.toContainText(KEY);
  await expect(page.locator("#ai-active")).toBeVisible();
  await expect(page.locator("#ai-model")).toContainText("Sonnet 5.6");

  await page.locator("#backBtn").click();
  await expect(page.locator("#ai-card")).toContainText("Connected · Haiku 5.5");
});

test("a rejected key is not saved and never replaces a working one; offline saves it untested", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await page.locator("#key-change").click();
  ai.keyStatus = 401;
  await page.locator("#set-key").fill("sk-ant-wrong-wrong-wrong");
  await page.locator("#key-save").click();
  await expect(page.locator("#key-status")).toContainText("Not saved: The API key is invalid");
  expect(await storedKey(page)).toBe(KEY);
  await page.locator("#key-cancel").click();
  await expect(page.locator("#key-stored")).toBeVisible();

  await page.locator("#key-del").click();
  await answerDialog(page, "Remove the key from this device?");
  await expect(page.locator("#key-status")).toContainText("Key removed");
  expect(await storedKey(page)).toBeNull();

  await page.context().setOffline(true);
  await page.locator("#set-key").fill(KEY);
  await page.locator("#key-save").click();
  await expect(page.locator("#key-status")).toContainText("Saved, but not tested");
  expect(await storedKey(page)).toBe(KEY);
});

test("a working key is only replaced by one that passed the test; Cancel really cancels", async ({ device, ai }) => {
  const dev = await device();
  const { page } = dev;
  await openApp(page);
  await saveKey(page, KEY);
  const tryKey = async (key) => { await page.locator("#set-key").fill(key); await page.locator("#key-save").click(); };
  await page.locator("#key-change").click();

  await tryKey("sk-ant-…GOOD"); // gekürzt kopiert
  await expect(page.locator("#key-status")).toContainText("incomplete");
  for (const status of [403, 500]) {
    ai.keyStatus = status;
    await tryKey("sk-ant-other-other-other");
    await expect(page.locator("#key-status")).toContainText("Not saved");
    await expect(page.locator("#key-save")).toBeEnabled();
    expect(await storedKey(page)).toBe(KEY);
  }

  ai.keyStatus = 200;
  await tryKey("no-anthropic-prefix-at-all");
  await answerDialog(page, "sk-ant-", { ok: false });
  await page.locator("#set-key").press("Enter");
  await page.keyboard.press("Enter"); // zweites Enter beantwortet die Frage nicht gleich mit
  await answerDialog(page, "sk-ant-");
  await expect(page.locator("#key-status")).toHaveText("✓ Saved and connected.");

  await page.locator("#key-change").click();
  ai.keyDelay = 400;
  await tryKey(KEY);
  await page.locator("#key-cancel").click();
  await page.waitForTimeout(700);
  expect(await storedKey(page)).toBe("no-anthropic-prefix-at-all");
});

test("model choice survives a reload; a stored Sonnet 5.5 choice becomes Sonnet 5.6", async ({ page }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await page.evaluate(() => localStorage.setItem("kochv2_model", "claude-sonnet-5-5"));
  await page.reload();
  await expect(page.locator('input[name="set-model"][value="claude-sonnet-5-6"]')).toBeChecked();
  await page.locator('input[name="set-model"][value="claude-haiku-5-5"]').check();
  await page.reload();
  await expect(page.locator('input[name="set-model"][value="claude-haiku-5-5"]')).toBeChecked();
});

test("menu is short; import, export, Markdown and Features & versions live in Settings; Cook-Match is gone", async ({ page }) => {
  await openApp(page);
  await page.locator("#menuBtn").click();
  await expect(page.locator(".sheet .menu-item")).toHaveCount(6); // Erfassen, Longevity Kitchen, Einstellungen, Feedback, Drive, Tour
  await page.keyboard.press("Escape");
  await menu(page, "settings");
  for (const id of ["#data-import", "#data-export", "#data-md"]) await expect(page.locator("#data-card " + id)).toBeVisible();
  await page.locator("#open-guide").click();
  await expect(page.locator(".guide-changelog li").first()).toBeVisible();
  await page.goto("/app/#/match"); // alter Link → Kochbuch statt leerer Seite
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
});
