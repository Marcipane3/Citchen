// 26-feedback — Feedback-Formular (US-24): senden, Fehler (Text bleibt, E-Mail als Ausweg), erneut senden.
// Supabase ist gefälscht; der Server-Teil wird in supabase/tests geprüft.
import { test, expect } from "../support/fixtures.js";
import { openApp, menu, tab, ui } from "../support/app.js";

/** fb_send fälschen: `reply(n)` liefert Status und Code für den n-ten Aufruf; gibt die Aufrufe zurück. */
async function fakeFeedback(page, reply = () => ({ status: 204 })) {
  const calls = [];
  await page.context().route(/\.supabase\.co\/rest\/v1\/rpc\/fb_send$/, (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    calls.push(route.request().postDataJSON());
    const { status, message } = reply(calls.length);
    return route.fulfill({ status, headers: cors, ...(message ? { contentType: "application/json", body: JSON.stringify({ message }) } : {}) });
  });
  return calls;
}

test("feedback from the ☰ menu is sent with version and device", async ({ page }) => {
  const calls = await fakeFeedback(page);
  await openApp(page);
  await menu(page, "feedback");
  await page.locator('input[name="fb-kind"][value="idea"]').check();
  await page.locator("#fb-message").fill("  A dark theme for <b>plates</b>  ");
  await page.locator("#fb-contact").fill("anna@example.com");
  await page.locator("#fb-send").click();
  await expect(page.locator("#fb-done")).toHaveText(await ui(page, "feedback.thanks"));

  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ p_kind: "idea", p_message: "A dark theme for <b>plates</b>", p_contact: "anna@example.com" });
  expect(calls[0].p_id).toMatch(/^[0-9a-f-]{36}$/);
  expect(calls[0].p_app).toContain("127.0.0.1");
  expect(calls[0].p_device).toContain("Chrome");

  await page.locator("#fb-again").click();
  await expect(page.locator("#fb-message")).toHaveValue("");
});

test("an empty message is not sent", async ({ page }) => {
  const calls = await fakeFeedback(page);
  await openApp(page, "feedback");
  await page.locator("#fb-message").fill("   ");
  await page.locator("#fb-send").click();
  await expect(page.locator("#fb-status")).toHaveText(await ui(page, "feedback.empty"));
  expect(calls).toHaveLength(0);
});

test("a failed send keeps the text, offers e-mail and retries with the same id", async ({ page }) => {
  const calls = await fakeFeedback(page, (n) => (n === 1 ? { status: 404, message: "Could not find the function public.fb_send" } : { status: 204 }));
  await openApp(page, "feedback");
  await page.locator("#fb-message").fill("Timer <stops> & beeps");
  await page.locator("#fb-send").click();
  await expect(page.locator("#fb-status")).toHaveText(await ui(page, "feedback.err.failed"));
  await expect(page.locator("#fb-mail")).toBeVisible();
  expect(new URL(await page.locator("#fb-mail").getAttribute("href")).searchParams.get("body")).toContain("Timer <stops> & beeps");

  // Zwischendurch nachsehen: der Text ist noch da.
  await tab(page, "shopping");
  await page.goBack();
  await expect(page.locator("#fb-message")).toHaveValue("Timer <stops> & beeps");
  await page.locator("#fb-send").click();
  await expect(page.locator("#fb-done")).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(calls[1].p_id).toBe(calls[0].p_id);
});

test("offline is named as such, and Settings leads to the form", async ({ page }) => {
  await openApp(page, "settings");
  await page.locator("#open-feedback").click();
  await page.locator("#fb-message").fill("Hello");
  await page.context().setOffline(true);
  await page.locator("#fb-send").click();
  await expect(page.locator("#fb-status")).toHaveText(await ui(page, "feedback.err.offline"));
  await expect(page.locator("#fb-send")).toBeEnabled();
});
