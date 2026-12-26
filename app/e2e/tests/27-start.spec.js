// Flow 27 — schneller Start: der Browser lädt alle Module und die Starter-Rezepte in einem Zug (index.html,
// tools/gen-shell.mjs), statt sie Import für Import zu entdecken. Zeiten misst der Test nicht (schwanken in CI).
import { test, expect } from "../support/fixtures.js";

test("Start: jedes Modul ist vorgeladen, nichts wird doppelt geholt", async ({ device }) => {
  const { page } = await device({ fresh: true });
  const requested = [];
  page.on("request", (r) => { const p = new URL(r.url()).pathname; if (p.startsWith("/app/")) requested.push(p.slice(5)); });
  await page.goto("/app/");
  await expect(page.locator("#cards .rcard").first()).toBeVisible();

  const preloaded = await page.locator('link[rel="modulepreload"]').evaluateAll((l) => l.map((e) => e.getAttribute("href")));
  const modules = requested.filter((p) => p.startsWith("src/"));
  expect(preloaded.length).toBeGreaterThan(50);
  expect([...modules].sort()).toEqual([...preloaded].sort()); // gleiche Menge, jedes genau einmal
  expect(requested.filter((p) => p === "data/rezepte.snapshot.en.json")).toHaveLength(1);
});
