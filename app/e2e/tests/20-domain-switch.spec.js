// Flow 20 — v3.0-a1 Domainwechsel (ADR C-20): Landing-Seite auf /, App auf /app/, alte Links auf
// /v2/… werden weitergeleitet (Lesezeichen, Homescreen-Symbole, Freunde-Links mit Schlüssel im #).
// Die CSP prüft jede Spec mit (fixtures.js); hier zusätzlich: die App startet ohne Verletzung.
import { test, expect } from "../support/fixtures.js";
import { openApp } from "../support/app.js";

test.use({ lang: "en" });

test("Landing-Seite: App und Datenschutz verlinkt, kein Service Worker, kein Speicher", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Citchen");
  await page.locator('a.button[href="app/"]').click();
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.locator("nav.tabbar .tab")).toHaveCount(5);

  await page.goto("/privacy/");
  await expect(page.locator("h1")).toHaveText("Privacy policy");
  await expect(page.locator("#contact")).toBeVisible();
  await page.goto("/");
  expect(await page.evaluate(async () => ({
    workers: (await navigator.serviceWorker?.getRegistrations?.() || []).length,
    keys: localStorage.length,
  }))).toEqual({ workers: 0, keys: 1 }); // 1 = kochv2_lang aus dem Test-Fixture, sonst nichts
});

test("Alter Link /v2/#/shopping landet in der App auf derselben Route", async ({ page }) => {
  await page.goto("/v2/#/shopping");
  await expect(page).toHaveURL(/\/app\/#\/shopping$/);
  await expect(page.locator('nav.tabbar .tab[data-go="shopping"]')).toHaveAttribute("aria-current", "page");
});

test("Alter Freunde-Link /v2/add.html#k=… behält den Schlüssel", async ({ page }) => {
  const token = "29039ea7d02793687df74994b15c652b";
  await page.goto(`/v2/add.html#k=${token}`);
  await expect(page).toHaveURL(new RegExp(`/app/add\\.html#k=${token}$`));
});

test("App startet unter /app/ ohne CSP-Verletzung, und die Policy greift", async ({ device }) => {
  const dev = await device();
  await openApp(dev.page);
  expect(dev.errors).toEqual([]);
  // Gegenprobe: ein fremder Host wird von der CSP abgelehnt, nicht erst vom (blockierten) Netz.
  const verdict = await dev.page.evaluate(() => new Promise((ok) => {
    document.addEventListener("securitypolicyviolation", (e) => ok(e.effectiveDirective), { once: true });
    fetch("https://example.org/x").catch(() => {});
    setTimeout(() => ok("none"), 2000);
  }));
  expect(verdict).toBe("connect-src");
  // Die absichtliche Verletzung ist kein Fehler der App.
  await expect.poll(() => dev.errors.some((e) => e.includes("example.org"))).toBe(true);
  dev.errors.splice(0, dev.errors.length, ...dev.errors.filter((e) => !e.includes("example.org")));
});
