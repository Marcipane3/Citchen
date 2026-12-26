// Flow 29 — Monatliche KI-Ausgaben (US-12): Warnbetrag einstellen, Hinweis beim Erreichen, nichts wird gesperrt.
import { test, expect } from "../support/fixtures.js";
import { openApp, tab, saveKey, aiSettings } from "../support/app.js";

const KEY = "sk-ant-e2e-not-a-real-key";

const ask = async (page, ai, n) => {
  ai.reply(JSON.stringify({ type: "text", text: `Antwort ${n}` }));
  await page.locator("#ai-input").fill("Was koche ich?");
  await page.locator("#ai-send").click();
  await expect(page.locator(".ai-msg.ai").last()).toContainText(`Antwort ${n}`);
};

test("the request that reaches the warning amount shows a notice once; the AI keeps working", async ({ page, ai }) => {
  await openApp(page);
  await saveKey(page, KEY);
  await expect(page.locator("#usage-limit")).toHaveValue("5");
  await expect(page.locator("#usage-over")).toBeHidden();
  // Bis kurz vor den Warnbetrag: 2.499.999 Tokens zu $2 pro Mio. ≈ $4.999998
  await page.evaluate(() => localStorage.setItem("kochv2_usage", JSON.stringify([
    { t: new Date().toISOString(), a: "assistant", m: "claude-sonnet-5-6", in: 2499999, out: 0, cr: 0, cw: 0, wf: 0 }])));

  await tab(page, "assistant");
  await ask(page, ai, 1);
  const notice = page.locator(".spend-notice");
  await expect(notice).toContainText("past your warning amount of US$5.00");
  await notice.locator(".spend-close").click();
  await ask(page, ai, 2);
  await expect(notice).toHaveCount(0);

  await aiSettings(page);
  await expect(page.locator("#usage-over")).toContainText("US$5.00");
  await page.locator("#backBtn").click();
  await expect(page.locator("#ai-card .spend-over")).toBeVisible();
});

test("the amount can be changed and switched off, survives a reload, and nonsense is not saved", async ({ page }) => {
  await openApp(page);
  await saveKey(page, KEY);
  const limit = page.locator("#usage-limit"), status = page.locator("#usage-limit-status");
  await limit.fill("0.5");
  await limit.press("Enter");
  await expect(status).toContainText("notice at US$0.50");
  await page.reload();
  await expect(limit).toHaveValue("0.5");
  await limit.fill("-3");
  await limit.press("Enter");
  await expect(status).toContainText("Not saved");
  await page.reload();
  await expect(limit).toHaveValue("0.5");

  await page.evaluate(() => localStorage.setItem("kochv2_usage", JSON.stringify([
    { t: new Date().toISOString(), a: "assistant", m: "claude-sonnet-5-6", in: 1000000, out: 0, cr: 0, cw: 0, wf: 0 }])));
  await page.reload();
  await expect(page.locator("#usage-month")).toContainText("US$2.00");
  await expect(page.locator("#usage-over")).toBeVisible();
  await limit.fill("");
  await limit.press("Enter");
  await expect(status).toContainText("No warning");
  await expect(page.locator("#usage-over")).toBeHidden();
  await page.reload();
  await expect(limit).toHaveValue("");
});
