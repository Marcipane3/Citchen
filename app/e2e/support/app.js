// app.js — Bedien-Helfer für die Koch-App (Selektoren an EINER Stelle, damit UI-Änderungen
// nur hier nachgezogen werden müssen).

import { expect } from "@playwright/test";

/** UI-Text (Englisch), aus app/src/i18n.js (dem Modul der App selbst); `{param}` wird ersetzt. */
export async function ui(page, key, params = {}) {
  const text = await page.evaluate(async (key) => {
    const { DICT } = await import("/app/src/i18n.js");
    return key.split(".").reduce((o, k) => (o == null ? o : o[k]), DICT);
  }, key);
  if (typeof text !== "string") throw new Error(`i18n-Schlüssel fehlt: ${key}`);
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
}

/** App öffnen (optional direkt auf einer Route) und warten, bis sie gerendert hat. */
export async function openApp(page, route = "") {
  await page.goto("/app/" + (route ? "#/" + route : ""));
  await expect(page.locator("nav.tabbar .tab")).toHaveCount(5); // gemountet (im Kochmodus versteckt)
  await expect(page.locator("#app > *").first()).toBeAttached();
}

/** Kochbuch offen und Karten gerendert. */
export async function waitForCookbook(page) {
  await expect(page.locator("#cards .rcard").first()).toBeVisible();
}

/** Filter-Fläche über der Leiste unten öffnen (Sortierung und Chips, #251). */
export async function openFilters(page) {
  await page.locator("#filterBtn").click();
  await expect(page.locator("#filterControls")).toBeVisible();
}

/** Tab der unteren Leiste antippen: cookbook | lager | shopping | planner | assistant. */
export async function tab(page, go) {
  await page.locator(`nav.tabbar .tab[data-go="${go}"]`).click();
}

/** Eintrag im ☰-Menü: capture | settings | __login. */
export async function menu(page, go) {
  await page.locator("#menuBtn").click();
  await page.locator(`.sheet .menu-item[data-go="${go}"]`).click();
}

/** ☰ → Einstellungen → KI-Einstellungen; alle eingeklappten Bereiche offen. */
export async function aiSettings(page) {
  await menu(page, "settings");
  await page.locator("#open-ai").click();
  await expect(page.locator("#ai-conn")).toBeVisible();
  await page.evaluate(() => document.querySelectorAll("main details:not(#instr-fixed)").forEach((d) => { d.open = true; }));
}

/** Einen KI-Schlüssel verbinden (die Fake-API nimmt jeden an). */
export async function saveKey(page, key) {
  await aiSettings(page);
  await page.locator("#set-key").fill(key);
  await page.locator("#key-save").click();
  await expect(page.locator("#key-status")).toHaveText(/saved/i);
}

/** Karte im Kochbuch per exaktem Namen. */
export function card(page, name) {
  return page.locator("#cards .rcard").filter({ has: page.locator(".rname", { hasText: new RegExp(`^${escapeRe(name)}$`) }) });
}

/** Oberstes offenes Sheet (Detail, Formular, Menü …). Sheets sind 450 ms gegen Geister-Klicks gesperrt. */
export async function sheet(page) {
  const s = page.locator(".overlay .sheet").last();
  await expect(s).toBeVisible();
  await expect(s).not.toHaveAttribute("style", /pointer-events:\s*none/);
  return s;
}

/** Rückfrage oder Hinweis der App (ui/dialog.js): Text prüfen, dann bestätigen bzw. mit ok: false abbrechen. */
export async function answerDialog(page, message, { ok = true } = {}) {
  const d = page.locator(".overlay.dlg .sheet");
  await expect(d.locator(".dlg-msg")).toContainText(message);
  await d.locator(ok ? ".dlg-ok" : ".dlg-cancel").click();
  await expect(d).toHaveCount(0);
}

/** Rezept-Detail per Suche öffnen. */
export async function openRecipe(page, name) {
  await page.locator("#search").fill(name);
  await card(page, name).click();
  const s = await sheet(page);
  await expect(s.locator(".detail-name")).toHaveText(name);
  return s;
}

/** Formular (neu/bearbeiten/Entwurf) ausfüllen. Nur übergebene Felder werden gesetzt. */
export async function fillForm(form, { name, category, time, ingredients, steps, tips } = {}) {
  if (name !== undefined) await form.locator("#f-name").fill(name);
  if (category !== undefined) await form.locator("#f-cat").selectOption(category);
  if (time !== undefined) await form.locator("#f-time").fill(time);
  if (ingredients) await fillRows(form.locator("#f-ing"), ingredients);
  if (steps) await fillRows(form.locator("#f-steps"), steps);
  if (tips !== undefined) await form.locator("#f-tips").fill(tips);
}

async function fillRows(editor, values) {
  // Vorhandene Zeilen leeren, dann der Reihe nach füllen (fehlende Zeilen per „+ Zeile“).
  // Zutaten-Zeilen (.ing-row) haben Felder + Freitext: hier immer als Freitext füllen.
  const rows = editor.locator(".frow");
  for (let i = (await rows.count()) - 1; i >= values.length; i--) await editor.locator(".frow .rm").nth(i).click();
  for (let i = 0; i < values.length; i++) {
    if ((await rows.count()) <= i) await editor.locator(".addrow").click();
    const row = rows.nth(i);
    const free = row.locator(".ing-free");
    if ((await free.count()) && !(await free.isVisible())) await row.locator(".ing-toggle").click();
    await (await free.count() ? free : row.locator("input")).fill(values[i]);
  }
}

/** Mit (Fake-)Google anmelden über Einstellungen und auf den ersten Rezept-Sync warten. */
export async function signIn(page) {
  await menu(page, "settings");
  await page.locator("#drive-connect").click();
  const [head] = (await ui(page, "settings.driveConnected", { s: "\0" })).split("\0");
  await expect(page.locator("#drive-status")).toHaveText(new RegExp("^" + head.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ".* ✓$"));
}

/** Rezept-Sync von Hand anstoßen (Einstellungen → „Jetzt synchronisieren“); gibt den Status zurück. */
export async function syncRecipes(page) {
  if (!(await page.locator("#drive-sync").isVisible().catch(() => false))) await menu(page, "settings");
  await page.locator("#drive-sync").click();
  await expect(page.locator("#drive-sync")).toBeEnabled();
  return page.locator("#drive-status").textContent();
}

/* ---------- Einkaufsliste ---------- */

/** Auf der Einkaufsliste mit Google verbinden und warten, bis die Liste in Drive liegt. */
export async function connectList(page) {
  await page.locator("#shop-sync .sl-login").click();
  await expect(page.locator("#shop-sync")).toContainText(await ui(page, "shopping.syncDriveTitle"));
  await expect(page.locator("#shop-sync")).toContainText((await ui(page, "shopping.syncDone", { time: "\0" })).split("\0")[0]);
}

/** Eigenen Artikel hinzufügen. */
export async function addItem(page, name) {
  await page.locator("#shop-custom").fill(name);
  await page.locator("#shop-custom").press("Enter");
  await expect(page.locator("#shop-list .sl-name", { hasText: name })).toHaveCount(1);
}

/** v2.16b (T9): Ergebnis-Blatt nach „Zutaten auf die Liste“ / „Einkaufsliste erstellen“. */
export async function addedSheet(page) {
  const s = page.locator(".overlay .sheet").filter({ has: page.locator(".as-tolist") });
  await expect(s).toBeVisible();
  return s;
}

/** … und darin „Zur Liste“ → Einkaufsliste. */
export async function goToList(page) {
  await (await addedSheet(page)).locator(".as-tolist").click();
  await expect(page).toHaveURL(/#\/shopping$/);
}

/** 🔄 antippen und warten, bis der Abgleich durch ist. */
export async function refreshList(page) {
  const btn = page.locator("#shop-sync .sl-refresh");
  const syncing = (await ui(page, "shopping.syncState.syncing")).replace(/[\s…]+$/, "");
  await expect(btn).toBeEnabled();
  // Erst warten, bis der Abgleich wirklich bei Drive anfragt: sonst ist „nicht mehr Synchronisiere“
  // schon VOR dem Start erfüllt, und auf langsamen CI-Runnern prüft der Test die alte Liste.
  const started = page.waitForRequest((r) => r.url().startsWith("https://www.googleapis.com/"));
  await btn.click();
  await started;
  await expect(page.locator("#shop-sync")).not.toContainText(syncing);
  await expect(page.locator("#shop-sync .sl-refresh")).toBeEnabled();
}

/** Namen der nicht gelöschten Artikel einer einkaufsliste.json (Drive-Inhalt). */
export function liveNames(file) {
  return (file.items || []).filter((x) => !x.deleted).map((x) => x.name).sort();
}

/** Einen Wert aus IndexedDB (DB "koch-v2") lesen — kanonische, gespeicherte Daten. */
export function idb(page, store, key) {
  return page.evaluate(([store, key]) => new Promise((ok, fail) => {
    const open = indexedDB.open("koch-v2");
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(store, "readonly").objectStore(store);
      const req = key === undefined ? tx.getAll() : tx.get(key);
      req.onsuccess = () => { open.result.close(); ok(req.result); };
      req.onerror = () => fail(req.error);
    };
  }), [store, key]);
}

/** Sichtbare (nicht gelöschte) Einkaufsartikel-Namen auf dem Bildschirm. */
export async function shoppingNames(page) {
  return page.locator("#shop-list .sl-item .sl-name").evaluateAll((els) =>
    els.map((e) => (e.firstChild ? e.firstChild.textContent : e.textContent).trim()));
}

/** Warten, bis der Service Worker aktiv ist, die Seite steuert und `cache` (die Shell) angelegt hat. */
export async function waitForServiceWorker(page, cache) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await expect.poll(() => page.evaluate((c) => caches.keys().then((k) => k.includes(c)), cache)).toBe(true);
}

/** Warten, bis der Browser ein Update im Hintergrund fertig eingespielt hat: kein Worker mehr in
 *  install/wartend, der aktive ist aktiviert und `cache` (die Shell des neuen Builds) existiert.
 *  Das ist die Zeit, die zwischen zwei echten App-Starts vergeht. */
export async function waitForUpdateApplied(page, cache, timeout = 30_000) {
  await expect.poll(() => page.evaluate(async (c) => {
    const r = await navigator.serviceWorker.getRegistration();
    return !!r && !r.installing && !r.waiting && r.active?.state === "activated" && (await caches.keys()).includes(c);
  }, cache), { timeout }).toBe(true);
}

export function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
