// Flow 5 — Kochmodus: Vollbild ohne Tab-Leiste, Portionen skalieren, Schritte abhaken
// (überlebt Neustart), Schritt-für-Schritt-Ansicht, Timer läuft ab.
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, openRecipe, idb, sheet, answerDialog } from "../support/app.js";

const R = snapshot("en").recipes.find((r) => r.id === "r01"); // Süßkartoffel-Curry, ~4 Portionen, 7 Schritte

test("Kochmodus: aus dem Rezept öffnen, skalieren, abhaken, Seitenansicht, schließen", async ({ page }) => {
  await openApp(page);
  const detail = await openRecipe(page, R.name);
  await detail.locator(".act-cook").click();

  await expect(page).toHaveURL(/#\/cook\/r01$/);
  await expect(page.locator(".overlay")).toHaveCount(0);
  await expect(page.locator(".cook h2")).toHaveText(R.name);
  await expect(page.locator("body")).toHaveClass(/no-tabbar/);
  await expect(page.locator(".cook-step")).toHaveCount(R.steps.length);
  await expect(page.locator(".cook-ing")).toHaveCount(R.ingredients.length);

  // Portionen 4 → 2: Mengen halbiert.
  await expect(page.locator(".scaler .val")).toHaveText("4 servings");
  await page.locator('[data-scale="-"]').click();
  await page.locator('[data-scale="-"]').click();
  await expect(page.locator(".scaler .val")).toHaveText("2 servings");
  await expect(page.locator(".scaler .note")).toHaveText("Amounts adjusted");
  await expect(page.locator(".cook-ing").nth(1)).toContainText("200g chickpeas");

  // Schritt 1 + erste Zutat abhaken → nach Neustart weiterhin abgehakt (IndexedDB).
  await page.locator('.cook-step[data-step="0"] .cook-text').click();
  await page.locator('.cook-ing[data-ing="0"]').click();
  await expect(page.locator('.cook-step[data-step="0"]')).toHaveClass(/done/);
  await expect(page.locator('.cook-ing[data-ing="0"]')).toHaveClass(/done/);
  // Erst neu laden, wenn beide Haken in IndexedDB stehen (das Speichern ist asynchron).
  await expect.poll(async () => {
    const p = (await idb(page, "kv", "progress:r01"))?.value;
    return !!(p && p.steps[0] && p.ings[0]);
  }).toBe(true);
  await page.reload();
  await expect(page.locator('.cook-step[data-step="0"]')).toHaveClass(/done/);
  await expect(page.locator('.cook-ing[data-ing="0"]')).toHaveClass(/done/);
  await expect(page.locator('.cook-step[data-step="1"]')).not.toHaveClass(/done/);

  // Schritt für Schritt
  await page.locator('.ms[data-mode="pager"]').click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 1 / ${R.steps.length}`);
  await expect(page.locator(".pg-prev")).toBeDisabled();
  await expect(page.locator(".pg-check")).toHaveText("✓ done");
  await page.locator(".pg-next").click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 2 / ${R.steps.length}`);
  await expect(page.locator(".pager-text")).toHaveText(R.steps[1]);
  await page.locator(".pg-check").click();
  await expect(page.locator(".pager-step")).toHaveClass(/done/);

  // Fortschritt zurücksetzen
  await page.locator(".reset-prog").click();
  await answerDialog(page, "Reset checked-off progress?");
  await expect(page.locator(".pager-step")).not.toHaveClass(/done/);

  // Schließen → Kochbuch, Tab-Leiste wieder da.
  await page.locator(".cook-top .close").click();
  await expect(page).toHaveURL(/#\/cookbook$/);
  await expect(page.locator(".overlay")).toHaveCount(0); // ✕ zählt nicht als gekocht
  await expect(page.locator("body")).not.toHaveClass(/no-tabbar/);
  await expect(page.locator("nav.tabbar")).toBeVisible();
});

test("Kochmodus merkt sich die Portionen pro Rezept (QW-2): ändern → schließen → wieder öffnen", async ({ page }) => {
  await openApp(page, "cook/r01");
  await expect(page.locator(".scaler .val")).toHaveText("4 servings");
  await expect(page.locator(".scaler .note")).toHaveCount(0);
  await page.locator('[data-scale="-"]').click();
  await page.locator('[data-scale="-"]').click();
  await expect(page.locator(".scaler .val")).toHaveText("2 servings");

  // Schließen und aus dem Rezept wieder öffnen → gleiche Portionen, Mengen skaliert, Hinweis da.
  await page.locator(".cook-top .close").click();
  await expect(page).toHaveURL(/#\/cookbook$/);
  const detail = await openRecipe(page, R.name);
  await detail.locator(".act-cook").click();
  await expect(page.locator(".scaler .val")).toHaveText("2 servings");
  await expect(page.locator(".scaler .note")).toHaveText("Amounts adjusted");
  await expect(page.locator(".cook-ing").nth(1)).toContainText("200g chickpeas");

  // Nur dieses Rezept, nur auf dem Gerät: ein anderes Rezept öffnet ohne „Mengen angepasst“.
  const other = snapshot().recipes.find((r) => r.id !== "r01" && (r.ingredients || []).length);
  await page.goto("/app/#/cook/" + other.id);
  await expect(page.locator(".cook h2")).toHaveText(other.name);
  await expect(page.locator(".scaler .note")).toHaveCount(0);

  // Zurück auf die eigene Portionsgröße → gespeicherter Wert weg, auch nach Neustart.
  await page.goto("/app/#/cook/r01");
  await expect(page.locator(".scaler .val")).toHaveText("2 servings");
  await page.locator('[data-scale="+"]').click();
  await page.locator('[data-scale="+"]').click();
  await expect(page.locator(".scaler .val")).toHaveText("4 servings");
  expect(await page.evaluate(() => localStorage.getItem("kochv2_cookPortions"))).toBeNull();
  await page.reload();
  await expect(page.locator(".scaler .val")).toHaveText("4 servings");
  await expect(page.locator(".scaler .note")).toHaveCount(0);
});

test("Kochmodus: Schritt-Timer zählt herunter und meldet „fertig“", async ({ page }) => {
  await page.clock.install();
  await openApp(page, "cook/r01");
  const timer = page.locator('.cook-step[data-step="2"] .step-timer'); // „Gewürze …, 1 Min anrösten.“
  await expect(timer).toHaveText("⏱ 1′");
  await timer.click();
  await expect(timer).toHaveClass(/running/);
  await expect(timer).toHaveText("⏱ 1:00");
  await page.clock.runFor(30_000);
  await expect(timer).toHaveText("⏱ 0:30");
  await page.clock.runFor(31_000);
  await expect(timer).toHaveClass(/fired/);
  await expect(timer).not.toHaveText(/⏱ \d/);
  // Timer-Klick hakt den Schritt nicht ab.
  await expect(page.locator('.cook-step[data-step="2"]')).not.toHaveClass(/done/);
});

// UX-01 (#177): Timer-Tippfläche ≥ 44 px, ≥ 8 px Abstand zum Schritttext.
test("step timer button is at least 44 px", async ({ page }) => {
  await openApp(page, "cook/r01");
  const timer = page.locator('.cook-step[data-step="2"] .step-timer');
  const box = await timer.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  const text = await page.locator('.cook-step[data-step="2"] .cook-text').boundingBox();
  expect(box.x - (text.x + text.width)).toBeGreaterThanOrEqual(8);
});

test("tapping a timer does not strike the step", async ({ page }) => {
  await page.clock.install();
  await openApp(page, "cook/r01");
  const step = page.locator('.cook-step[data-step="2"]');
  const timer = step.locator(".step-timer");
  await timer.scrollIntoViewIfNeeded();
  const box = await timer.boundingBox();
  // Tipp auf die Mitte des Knopfs: startet den Timer, hakt den Schritt nicht ab.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(timer).toHaveClass(/running/);
  await expect(step).not.toHaveClass(/done/);
  // Tipp in die Lücke neben dem Knopf (Knopf ist laufend breiter): stoppt den Timer nicht.
  const run = await timer.boundingBox();
  const text2 = await step.locator(".cook-text").boundingBox();
  expect(run.x - 4).toBeGreaterThan(text2.x + text2.width);
  await page.mouse.click(run.x - 4, run.y + run.height / 2);
  await page.clock.runFor(1_000); // Neuzeichnen nach dem Antippen der Lücke
  await expect(timer).toHaveClass(/running/);
});

// QW-8 (#64): Timer-Zustand lebt außerhalb des DOM — Neuzeichnen stoppt keinen Timer mehr.
// Zählt Vibrationen statt echter Töne: der Alarm (Piepton + Vibration) ist ein Aufruf.
async function countAlarms(page) {
  await page.addInitScript(() => {
    window.__alarms = 0;
    Object.defineProperty(Navigator.prototype, "vibrate", { configurable: true, value: () => { window.__alarms++; return true; } });
  });
}
const alarms = (page) => page.evaluate(() => window.__alarms);

test("Kochmodus: Schritt-Timer läuft weiter über Schrittwechsel, Portionen und Ansichtswechsel (QW-8)", async ({ page }) => {
  await page.clock.install();
  await openApp(page, "cook/r01");
  await page.locator('.ms[data-mode="pager"]').click();
  await page.locator(".pg-next").click();
  await page.locator(".pg-next").click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 3 / ${R.steps.length}`); // „… 1 Min anrösten.“
  const timer = page.locator(".pager-timer");
  await timer.click();
  await expect(timer).toHaveClass(/running/);
  await expect(timer).toHaveText("⏱ 1:00");
  await page.clock.runFor(10_000);
  await expect(timer).toHaveText("⏱ 0:50");

  // Nächster Schritt: dessen Timer läuft nicht; der von Schritt 3 zählt im Hintergrund weiter.
  await page.locator(".pg-next").click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 4 / ${R.steps.length}`);
  await expect(timer).not.toHaveClass(/running/);
  await page.clock.runFor(10_000);
  await page.locator(".pg-prev").click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 3 / ${R.steps.length}`);
  await expect(timer).toHaveClass(/running/);
  await expect(timer).toHaveText("⏱ 0:40");

  // Portionen ändern stoppt den Timer nicht und setzt ihn nicht zurück.
  await page.locator('[data-scale="-"]').click();
  await expect(page.locator(".scaler .val")).toHaveText("3 servings");
  await expect(timer).toHaveClass(/running/);
  await expect(timer).toHaveText("⏱ 0:40");
  await page.clock.runFor(5_000);
  await expect(timer).toHaveText("⏱ 0:35");

  // Wechsel in die Übersicht: derselbe Timer, am richtigen Schritt.
  await page.locator('.ms[data-mode="list"]').click();
  const listTimer = page.locator('.cook-step[data-step="2"] .step-timer');
  await expect(listTimer).toHaveClass(/running/);
  await expect(listTimer).toHaveText("⏱ 0:35");
  await expect(page.locator(".step-timer.running")).toHaveCount(1);

  // Klick auf den laufenden Timer stoppt ihn (wie bisher).
  await listTimer.click();
  await expect(listTimer).not.toHaveClass(/running/);
  await expect(listTimer).toHaveText("⏱ 1′");
});

test("Kochmodus: Timer läuft ab, während ein anderer Schritt gezeigt wird → Alarm + „fertig“ bei Rückkehr (QW-8)", async ({ page }) => {
  await countAlarms(page);
  await page.clock.install();
  await openApp(page, "cook/r01");
  await page.locator('.ms[data-mode="pager"]').click();
  await page.locator(".pg-next").click();
  await page.locator(".pg-next").click();
  const timer = page.locator(".pager-timer");
  await timer.click();
  await expect(timer).toHaveText("⏱ 1:00");
  await page.locator(".pg-next").click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 4 / ${R.steps.length}`);
  expect(await alarms(page)).toBe(0);
  await page.clock.runFor(61_000);
  expect(await alarms(page)).toBe(1); // signalisiert, obwohl Schritt 3 nicht gezeigt wird
  await expect(timer).not.toHaveClass(/fired/); // Schritt 4 hat keinen abgelaufenen Timer
  await page.locator(".pg-prev").click();
  await expect(timer).toHaveClass(/fired/);
  await expect(timer).not.toHaveText(/⏱ \d/);
  await page.clock.runFor(30_000);
  expect(await alarms(page)).toBe(1); // genau ein Alarm pro Ablauf
});

test("Kochmodus verlassen stoppt alle Timer — kein Alarm mehr danach (QW-8)", async ({ page }) => {
  await countAlarms(page);
  await page.clock.install();
  await openApp(page, "cook/r01");
  const timer = page.locator('.cook-step[data-step="2"] .step-timer');
  await timer.click();
  await expect(timer).toHaveClass(/running/);
  await page.clock.runFor(10_000);
  await page.locator(".cook-top .close").click();
  await expect(page).toHaveURL(/#\/cookbook$/);
  await page.clock.runFor(120_000);
  expect(await alarms(page)).toBe(0);
  // Wieder öffnen: frischer Zustand, nichts läuft, nichts ist „fertig“.
  await page.goto("/app/#/cook/r01");
  await expect(timer).toHaveText("⏱ 1′");
  await expect(page.locator(".step-timer.running, .step-timer.fired")).toHaveCount(0);
});

test("Kochmodus mit unbekannter id → zurück zum Kochbuch", async ({ page }) => {
  await openApp(page, "cook/gibt-es-nicht");
  await expect(page).toHaveURL(/#\/cookbook$/);
});

// UX-02 (#178)
test("Kochmodus: running timer on another step shows a chip that jumps there", async ({ page }) => {
  await page.clock.install();
  await openApp(page, "cook/r01");
  await page.locator('.ms[data-mode="pager"]').click();
  await page.locator(".pg-next").click();
  await page.locator(".pg-next").click();
  await page.locator(".pager-timer").click();
  await expect(page.locator(".timer-chip")).toHaveCount(0); // aktueller Schritt: kein Chip
  await page.locator(".pg-next").click();
  const chip = page.locator(".timer-chip");
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveText(/3 · 0:\d\d|3 · 1:00/);
  await expect(page.locator(".timer-chips")).not.toHaveAttribute("aria-live", /.+/); // timer chips container is not a live region
  await chip.click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 3 / ${R.steps.length}`);
});

test("Kochmodus: a chip stays the same element across a countdown tick", async ({ page }) => {
  await page.clock.install();
  await openApp(page, "cook/r01");
  await page.locator('.ms[data-mode="pager"]').click();
  await page.locator(".pg-next").click();
  await page.locator(".pg-next").click();
  await page.locator(".pager-timer").click();
  await page.locator(".pg-next").click();
  const chip = page.locator(".timer-chip");
  await expect(chip).toHaveCount(1);
  const before = await chip.textContent();
  await chip.evaluate((el) => { el.dataset.tag = "same"; });
  await page.clock.runFor(2_500);
  await expect(chip).toHaveAttribute("data-tag", "same");
  expect(await chip.textContent()).not.toBe(before);
  await chip.click();
  await expect(page.locator(".pager-count")).toHaveText(`Step 3 / ${R.steps.length}`);
});

test("Kochmodus: fired timer stays done until tapped, tap clears without restart", async ({ page }) => {
  await page.clock.install();
  await openApp(page, "cook/r01");
  const timer = page.locator('.cook-step[data-step="2"] .step-timer');
  await timer.click();
  await page.clock.runFor(61_000);
  await expect(timer).toHaveClass(/fired/);
  await expect(page.locator(".timer-chip.fired")).toHaveCount(1);
  await timer.click();
  await expect(timer).not.toHaveClass(/fired/);
  await expect(timer).not.toHaveClass(/running/);
  await expect(page.locator(".timer-chip")).toHaveCount(0);
});

// Bildschirm bleibt an: Fake-Sperre, die sich wie der Browser verhält (weg, sobald die App verdeckt ist).
async function fakeWakeLock(page) {
  await page.addInitScript(() => {
    window.wake = { held: 0, requests: 0, refuse: false, hidden: false, current: null };
    Object.defineProperty(document, "visibilityState", { get: () => (window.wake.hidden ? "hidden" : "visible") });
    Object.defineProperty(navigator, "wakeLock", { value: { request: async () => {
      window.wake.requests++;
      if (window.wake.refuse) throw new DOMException("refused", "NotAllowedError");
      const lock = new EventTarget();
      lock.released = false;
      lock.release = async () => {
        if (lock.released) return;
        lock.released = true; window.wake.held--;
        lock.dispatchEvent(new Event("release"));
      };
      window.wake.held++; window.wake.current = lock;
      return lock;
    } } });
    window.setHidden = (hidden) => {
      window.wake.hidden = hidden;
      if (hidden && window.wake.current) window.wake.current.release();
      document.dispatchEvent(new Event("visibilitychange"));
    };
  });
}
const held = (page) => page.evaluate(() => window.wake.held);

test("cooking mode keeps the screen on in both views, and again after leaving the app and coming back", async ({ page }) => {
  await fakeWakeLock(page);
  await openApp(page, "cook/r01");
  await expect.poll(() => held(page)).toBe(1);
  for (const mode of ["pager", "list"]) {
    await page.locator(`.ms[data-mode="${mode}"]`).click();
    expect(await held(page)).toBe(1);
    await page.evaluate(() => window.setHidden(true));
    expect(await held(page)).toBe(0);
    await page.evaluate(() => window.setHidden(false));
    await expect.poll(() => held(page)).toBe(1);
  }
  await expect(page.locator(".waketext")).toContainText("Screen stays on");

  // Verlassen: frei, und auch nach einer Rückkehr in die App nicht wieder angefordert.
  await page.locator(".cook-top .close").click();
  await expect.poll(() => held(page)).toBe(0);
  const before = await page.evaluate(() => window.wake.requests);
  await page.evaluate(() => { window.setHidden(true); window.setHidden(false); });
  await page.locator("#menuBtn").click();
  expect(await page.evaluate(() => window.wake.requests)).toBe(before);
});

test("cooking mode takes the screen lock back when the phone drops it while the app is open", async ({ page }) => {
  await fakeWakeLock(page);
  await openApp(page, "cook/r01");
  await expect.poll(() => held(page)).toBe(1);
  await page.evaluate(() => window.wake.current.release());
  expect(await held(page)).toBe(0);
  await expect.poll(() => held(page)).toBe(1); // ohne Antippen
});

test("cooking mode says so when the phone refuses to keep the screen on, and tries again on the next tap", async ({ page }) => {
  await fakeWakeLock(page);
  await page.addInitScript(() => { window.wake.refuse = true; });
  await openApp(page, "cook/r01");
  await expect(page.locator(".waketext")).toContainText("isn’t letting the screen stay on");
  await page.evaluate(() => { window.wake.refuse = false; });
  await page.locator('.ms[data-mode="pager"]').click();
  await expect.poll(() => held(page)).toBe(1);
  await expect(page.locator(".waketext")).toContainText("Screen stays on");
});

test("cooking mode: leaving and returning while the first request is still open ends with the screen kept on", async ({ page }) => {
  await fakeWakeLock(page);
  await page.addInitScript(() => {
    const real = navigator.wakeLock.request;
    let first = true;
    navigator.wakeLock.request = () => {
      if (!first) return real();
      first = false;
      return new Promise((_, no) => { window.refuseFirst = () => no(new DOMException("hidden", "NotAllowedError")); });
    };
  });
  await openApp(page, "cook/r01");
  await page.evaluate(() => { window.setHidden(true); window.setHidden(false); window.refuseFirst(); });
  await expect.poll(() => held(page)).toBe(1);
});

test("a step without a time asks for the minutes in the app", async ({ device }) => {
  const dev = await device();
  const { page } = dev;
  await openApp(page, "cook/r01");
  const timer = page.locator('.cook-step .step-timer[data-mins=""]').first();
  await timer.click();
  const d = await sheet(page);
  const minutes = d.locator(".dlg-input");
  await expect(minutes).toHaveValue("5");
  await minutes.fill("0");
  await expect(d.locator(".dlg-ok")).toBeDisabled();
  await d.locator(".dlg-cancel").click();
  await expect(timer).not.toHaveClass(/running/);

  await timer.click();
  await (await sheet(page)).locator(".dlg-input").fill("12");
  await page.locator(".overlay.dlg .dlg-ok").click();
  await expect(timer).toHaveClass(/running/);
  await expect(timer).toHaveText(/⏱ 1[12]:\d\d/);
  expect(dev.dialogs).toEqual([]);
});
