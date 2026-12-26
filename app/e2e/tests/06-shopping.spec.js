// Flow 6 — Einkaufsliste: eigene + Katalog-Artikel, Mengen, abhaken, aufräumen mit Rückgängig,
// Tab-Badge, Neustart; Rezept-Zutaten auf die Liste (Vorrat wird übersprungen).
import { test, expect, snapshot } from "../support/fixtures.js";
import { openApp, openRecipe, shoppingNames, idb, tab, addedSheet, goToList } from "../support/app.js";

const badge = (page) => page.locator('nav.tabbar .tab[data-go="shopping"] .tab-badge');
const row = (page, name) => page.locator("#shop-list .sl-item").filter({ has: page.locator(".sl-name", { hasText: name }) });

test("Einkaufsliste: hinzufügen, Menge, abhaken, aufräumen, Rückgängig, Neustart", async ({ page }) => {
  await openApp(page, "shopping");
  await expect(page.locator("#shop-sub")).toHaveText("empty");
  await expect(badge(page)).toHaveCount(0);

  // Eigener Artikel per Enter
  await page.locator("#shop-custom").fill("Hafermilch");
  await page.locator("#shop-custom").press("Enter");
  await expect(row(page, "Hafermilch")).toHaveCount(1);
  await expect(page.locator("#shop-sub")).toHaveText("1 open");
  await expect(badge(page)).toHaveText("1");

  // Katalog: Sektion aufklappen, Artikel zweimal antippen → Menge 2
  await page.locator('#shop-catalog .cat-head[data-sec="Gemüse"]').click();
  const karotten = page.locator('#shop-catalog .cat-item[data-name="Carrots"]');
  await karotten.click();
  await karotten.click();
  await expect(karotten.locator(".ci-badge")).toHaveText("2");
  await expect(row(page, "Carrots").locator(".sl-qty")).toHaveText("2");
  await row(page, "Carrots").locator(".sl-inc").click();
  await expect(row(page, "Carrots").locator(".sl-qty")).toHaveText("3");
  await row(page, "Carrots").locator(".sl-dec").click();
  await expect(row(page, "Carrots").locator(".sl-qty")).toHaveText("2");
  await expect(badge(page)).toHaveText("2");

  // Abhaken → zählt als erledigt, Badge zählt nur Offene
  await row(page, "Hafermilch").locator(".sl-name").click();
  await expect(row(page, "Hafermilch")).toHaveClass(/done/);
  await expect(page.locator("#shop-sub")).toHaveText("1 open · 1 done");
  await expect(badge(page)).toHaveText("1");

  // Erledigte entfernen → Tombstone (damit die Löschung den Partner erreicht)
  await page.locator(".sl-clear").click();
  await expect(row(page, "Hafermilch")).toHaveCount(0);
  await expect.poll(async () => (await idb(page, "lists", "current")).items.find((x) => x.name === "Hafermilch")?.deleted).toBe(true);

  // Alles löschen → Rückgängig (Snackbar, T9) bringt die Artikel zurück
  await page.locator(".sl-clear-all").click();
  await expect(page.locator("#shop-snack")).toContainText("List cleared.");
  await expect(badge(page)).toHaveCount(0);
  await page.locator("#shop-snack .sl-undo-btn").click();
  await expect(row(page, "Carrots").locator(".sl-qty")).toHaveText("2");

  // Sortierung A–Z bleibt nach Neustart, Liste auch
  await page.locator('.sl-sortbtn[data-sort="alpha"]').click();
  // erst neu starten, wenn die Wahl gespeichert ist (kvSet läuft im Hintergrund; unter Last sonst verloren)
  await expect.poll(async () => (await idb(page, "kv", "shopSort"))?.value).toBe("alpha");
  await page.reload();
  await expect(row(page, "Carrots").locator(".sl-qty")).toHaveText("2");
  await expect(page.locator('.sl-sortbtn[data-sort="alpha"]')).toHaveClass(/\bon\b/);
  await expect(badge(page)).toHaveText("1");

  // Katalogsuche
  await page.locator("#shop-search").fill("lemo");
  await expect(page.locator('#shop-catalog .cat-item[data-name="Lemons"]')).toBeVisible();
});

test("Rezept → Einkaufsliste: Zutaten zusammengefasst, Vorrat übersprungen, Wechsel zur Liste", async ({ device }) => {
  const dev = await device();
  const { page } = dev;
  const r = snapshot("en").recipes.find((x) => x.id === "r01");
  await openApp(page);
  const detail = await openRecipe(page, r.name);
  await detail.locator(".add-ing-shop").click();

  // T9 (UX-14): Ergebnis-Blatt statt confirm(): was kam dazu, was wurde übersprungen → „Zur Liste“
  const sheet = await addedSheet(page);
  const added = String(await sheet.locator(".as-line").count());
  expect(Number(added)).toBeGreaterThan(0);
  await expect(sheet.locator(".as-sum")).toContainText(/\(\d+ already in stock skipped\)/); // Lager + Salz/Pfeffer/Öl
  await expect(sheet.locator(".as-tag", { hasText: "added up" })).toHaveCount(0);
  expect(dev.dialogs).toEqual([]);
  await goToList(page);

  await expect.poll(() => shoppingNames(page)).toHaveLength(Number(added));
  expect((await shoppingNames(page)).join(" | ")).not.toMatch(/Salz|Pfeffer/);
  await expect(badge(page)).toHaveText(added);
  const before = (await idb(page, "lists", "current")).items;

  // Zweimal hinzufügen = Mengen addiert, keine Duplikate
  await tab(page, "cookbook");
  const again = await openRecipe(page, r.name);
  await again.locator(".add-ing-shop").click();
  await expect((await addedSheet(page)).locator(".as-tag", { hasText: "added up" })).toHaveCount(Number(added));
  await goToList(page);
  await expect.poll(async () => (await idb(page, "lists", "current")).items.map((x) => x.amount ?? x.qty))
    .toEqual(before.map((x) => (x.amount ?? x.qty) * 2));
  expect(await shoppingNames(page)).toHaveLength(Number(added));
});

/* ---------- v2.15.3: ein Artikel = eine Zeile (T5), Lager schlägt 🛒 (T6) ---------- */

const THAI_EN = "Thai-Style Vegetable Curry";      // Thai-Style Gemüsecurry, „1 Stück Ingwer 🛒“
const RAMEN_EN = "Asian Noodle Soup (Ramen-Style)"; // Asiatische Nudelsuppe (Ramen-Art), „1 Stück Ingwer 🛒“
const ingwerRows = (page) => page.locator("#shop-list .sl-item", { hasText: "Ginger" });

test("T5 / FR-01: Rezept + Kachel-Tipps + zweites Rezept → immer EINE Ingwer-Zeile; Badge zeigt genau sie; Doppel-Tipp verdoppelt nicht", async ({ device }) => {
  const { page } = await device();
  await openApp(page);
  // BH-10: Doppel-Tipp auf „Zutaten auf die Liste“ fügt nur einmal hinzu.
  const detail = await openRecipe(page, THAI_EN);
  await detail.locator(".add-ing-shop").dblclick();
  await goToList(page);
  await expect(ingwerRows(page)).toHaveCount(1);
  await expect(ingwerRows(page).locator(".sl-name")).toHaveText(/^1 piece ginger/);
  await expect(ingwerRows(page).locator(".sl-origin")).toHaveText("from " + THAI_EN); // T9: Herkunft

  // Kachel „Ingwer“ (Gemüse) → zählt in DIESE Zeile; das Badge zeigt ihre Stückzahl (UX-11).
  await page.locator('#shop-catalog .cat-head[data-sec="Gemüse"]').click();
  const tile = page.locator('#shop-catalog .cat-item[data-name="Ginger"]');
  await expect(tile.locator(".ci-badge")).toHaveText("1");
  await tile.click();
  await expect(ingwerRows(page)).toHaveCount(1);
  await expect(ingwerRows(page).locator(".sl-name")).toHaveText(/^2 pieces ginger/);
  await expect(page.locator("#shop-snack")).toContainText("+1 → 2 pieces ginger"); // T9: was der Tipp getan hat
  await expect(tile.locator(".ci-badge")).toHaveText("2");
  await tile.click();
  await expect(tile.locator(".ci-badge")).toHaveText("3");

  // Zweites Ingwer-Rezept → weiter eine Zeile.
  await tab(page, "cookbook");
  await (await openRecipe(page, RAMEN_EN)).locator(".add-ing-shop").click();
  await goToList(page);
  await expect(ingwerRows(page)).toHaveCount(1);
  await expect(ingwerRows(page).locator(".sl-name")).toHaveText(/^4 pieces ginger/);
  // T9: „aus 2 Rezepten“ — antippen zeigt die Namen (und hakt NICHT ab).
  const origin = ingwerRows(page).locator(".sl-origin");
  await expect(origin).toHaveText("from 2 recipes");
  await origin.click();
  await expect(origin).toHaveText(`from ${THAI_EN}, ${RAMEN_EN}`);
  await expect(ingwerRows(page)).not.toHaveClass(/done/);
  const stored = (await idb(page, "lists", "current")).items.filter((x) => !x.deleted && /ginger/i.test(x.name));
  expect(stored).toHaveLength(1);
});

test("T6: Ingwer im Kühlschrank (Lager) → Rezept mit „Ingwer 🛒“ setzt keinen Ingwer auf die Liste", async ({ device }) => {
  const dev = await device();
  const { page } = dev;
  await openApp(page);
  await tab(page, "lager");
  await page.locator("#fridge-name").fill("Ginger");
  await page.locator("#fridge-add").click();
  await expect(page.locator("#fridge-list .fi-name", { hasText: "Ginger" })).toHaveCount(1);

  await tab(page, "cookbook");
  await (await openRecipe(page, THAI_EN)).locator(".add-ing-shop").click();
  await expect((await addedSheet(page)).locator(".as-sum")).toContainText("already in stock skipped");
  await goToList(page);
  await expect.poll(() => shoppingNames(page)).toEqual(expect.arrayContaining([expect.stringMatching(/lime/)]));
  await expect(ingwerRows(page)).toHaveCount(0);
});

test("#259: the ingredient list gives an item its icon where the catalogue would guess wrong", async ({ page }) => {
  const loaded = page.waitForResponse(/data\/ingredients\.json/);
  await openApp(page);
  await loaded;
  await tab(page, "lager");
  await page.locator("#fridge-name").fill("Pomegranate molasses");
  await page.locator("#fridge-add").click();
  await expect(page.locator("#fridge-list")).toContainText("🫗");
});

/* ---------- v2.16b (T9): Rückgängig, Kachel bleibt unter dem Finger, Ergebnis-Blatt ---------- */

test("T9 / UX-13: ✕ und „Erledigte entfernen“ → Snackbar mit Rückgängig; ✕ steht weit weg vom +", async ({ page }) => {
  await openApp(page, "shopping");
  for (const n of ["Hafermilch", "Brot", "Äpfel"]) {
    await page.locator("#shop-custom").fill(n);
    await page.locator("#shop-custom").press("Enter");
  }
  await expect(page.locator("#shop-snack")).toContainText("“Äpfel” added");

  // ✕ ist deutlich vom + getrennt (vorher 6px).
  const plus = await row(page, "Brot").locator(".sl-inc").boundingBox();
  const x = await row(page, "Brot").locator(".sl-rm").boundingBox();
  expect(x.x - (plus.x + plus.width)).toBeGreaterThanOrEqual(16);

  await row(page, "Brot").locator(".sl-rm").click();
  await expect(row(page, "Brot")).toHaveCount(0);
  await expect(page.locator("#shop-snack")).toContainText("“Brot” removed");
  await page.locator("#shop-snack .sl-undo-btn").click();
  await expect(row(page, "Brot")).toHaveCount(1);
  await expect.poll(async () => (await idb(page, "lists", "current")).items.find((i) => i.name === "Brot").deleted).toBe(false);

  await row(page, "Hafermilch").locator(".sl-name").click();
  await row(page, "Äpfel").locator(".sl-name").click();
  await page.locator(".sl-clear").click();
  await expect(page.locator("#shop-snack")).toContainText("2 done items removed");
  await expect(page.locator("#shop-list .sl-item")).toHaveCount(1);
  await page.locator("#shop-snack .sl-undo-btn").click();
  await expect(page.locator("#shop-list .sl-item")).toHaveCount(3);
  await expect(row(page, "Hafermilch")).toHaveClass(/done/);
});

test("T9 / UX-12: Kachel-Tipp lässt die Kachel unter dem Finger — die wachsende Liste schiebt sie nicht weg", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 700 });
  await openApp(page, "shopping");
  // Chrome gleicht das teils per „scroll anchoring“ aus — iPhone-Safari kann das nicht. So wie dort testen:
  await page.addStyleTag({ content: "*, html, body { overflow-anchor: none !important; }" });
  await page.locator('#shop-catalog .cat-head[data-sec="Gemüse"]').click();
  const tile = page.locator('#shop-catalog .cat-item[data-name="Ginger"]');
  await tile.scrollIntoViewIfNeeded();
  for (const name of ["Ginger", "Leek", "Chili"]) {
    const t = page.locator(`#shop-catalog .cat-item[data-name="${name}"]`);
    const before = (await t.boundingBox()).y;
    await t.click();                                      // neue Zeile + evtl. neue Gang-Überschrift oben
    await expect(row(page, name)).toHaveCount(1);
    await expect(t).not.toHaveClass(/just-added/); // die 220-ms-Tipp-Animation (scale) ist vorbei …
    await expect(t).toHaveCSS("transform", "none"); // … und auch das Zurückskalieren (transition .12s) — sonst ~2,5 px
    expect(Math.abs((await t.boundingBox()).y - before)).toBeLessThanOrEqual(2); // ohne Ausgleich: ~60 px
  }
});

test("T9 / UX-14: Ergebnis-Blatt „Rückgängig“ → die Liste ist wie vorher", async ({ device }) => {
  const { page } = await device();
  await openApp(page, "shopping");
  await page.locator("#shop-custom").fill("Ginger");
  await page.locator("#shop-custom").press("Enter");
  await tab(page, "cookbook");
  await (await openRecipe(page, THAI_EN)).locator(".add-ing-shop").click();
  const sheet = await addedSheet(page);
  await expect(sheet.locator(".as-line", { hasText: "Ginger" }).locator(".as-tag")).toHaveText("added up");
  await sheet.locator(".as-undo").click();
  await expect(sheet.locator(".as-sum")).toContainText("Undone — the list is as before.");
  await sheet.locator(".close").click();
  await page.evaluate(() => { location.hash = "#/shopping"; }); // Rezept-Blatt ist noch offen (Tab-Leiste verdeckt)
  await expect.poll(() => shoppingNames(page)).toEqual(["Ginger"]);
  await expect(page.locator("#shop-list .sl-name")).toHaveText(/^Ginger$/);
});

test("Listen-Aktionen: „Remove done“, „Clear all“ und „Share“ stehen als gleich hohe Knöpfe in einer Reihe, auch auf 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openApp(page, "shopping");
  for (const n of ["Hafermilch", "Brot"]) {
    await page.locator("#shop-custom").fill(n);
    await page.locator("#shop-custom").press("Enter");
  }
  await row(page, "Brot").locator(".sl-name").click();
  await expect(page.locator(".sl-actions button")).toHaveText(["Remove done", "Clear all", "📤 Share"]);
  const boxes = await page.locator(".sl-actions button").evaluateAll((bs) => bs.map((b) => {
    const r = b.getBoundingClientRect();
    return { top: r.top, height: r.height, right: r.right, line: getComputedStyle(b).textDecorationLine, border: getComputedStyle(b).borderTopStyle };
  }));
  for (const b of boxes) {
    expect(b.top).toBe(boxes[0].top);
    expect(b.height).toBe(boxes[0].height);
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.right).toBeLessThanOrEqual(320);
    expect(b.line).toBe("none");
    expect(b.border).toBe("solid");
  }
  // Lange Namen brechen um, statt die Seite seitlich rutschen zu lassen (vorher 6 px bei 320 px).
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("QW-5: ticked-off fresh food moves to the fridge list with one tap, and Undo brings both lists back", async ({ page }) => {
  await openApp(page, "lager");
  await page.locator("#fridge-name").fill("Carrots");
  await page.locator("#fridge-qty").fill("200g");
  await page.locator("#fridge-add").click();
  await tab(page, "shopping");
  for (const n of ["Carrots", "Milk", "Rice", "Feta"]) {
    await page.locator("#shop-custom").fill(n);
    await page.locator("#shop-custom").press("Enter");
  }
  await row(page, "Carrots").locator(".sl-inc").click();
  const toStock = page.locator(".sl-to-stock");
  await expect(toStock).toHaveCount(0);

  // Abhaken verschiebt keine Zeile: der Knopf erscheint unter der Liste.
  const firstRow = page.locator("#shop-list .sl-item").first();
  const before = (await firstRow.boundingBox()).y;
  await row(page, "Milk").locator(".sl-name").click();
  await expect(toStock).toHaveText("🧊 Move 1 fresh item to stock");
  expect((await firstRow.boundingBox()).y).toBe(before);
  expect((await toStock.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await row(page, "Carrots").locator(".sl-name").click();
  await row(page, "Rice").locator(".sl-name").click();
  await toStock.click();

  await expect(page.locator("#shop-snack")).toContainText("2 items moved to your fridge list");
  await expect.poll(() => shoppingNames(page)).toHaveLength(2); // Reis (Vorrat) und Feta (offen) bleiben
  await expect(toStock).toHaveCount(0);
  const fridge = async () => (await idb(page, "kv", "lagerFridge")).value.map((f) => `${f.name} ${f.menge}`.trim());
  expect(await fridge()).toEqual(["Karotten 200g + 2", "Milch"]);
  await expect.poll(async () => (await idb(page, "lists", "current")).items.find((x) => x.name === "Milk").deleted).toBe(true);

  await page.locator("#shop-snack .sl-undo-btn").click();
  await expect(row(page, "Milk")).toHaveClass(/done/);
  await expect.poll(fridge).toEqual(["Karotten 200g"]);

  await toStock.click();
  await expect(page.locator("#shop-snack")).toContainText("moved");
  await tab(page, "lager");
  await expect(page.locator("#fridge-list .fi-name")).toHaveText(["Carrots", "Milk"]);
});

test("QW-5: Stock open in a second window keeps what was just moved in; an icon from a shared list is only text", async ({ page }) => {
  await openApp(page, "lager");
  await page.locator("#fridge-name").fill("Feta");
  await page.locator("#fridge-add").click();
  const other = await page.context().newPage();
  await openApp(other, "shopping");
  await other.locator("#shop-custom").fill("Milk");
  await other.locator("#shop-custom").press("Enter");
  await expect.poll(async () => (await idb(other, "lists", "current"))?.items.length).toBe(1);
  await other.evaluate(async () => {
    const db = await import("/app/src/data/db.js");
    await db.update("lists", "current", (l) => ({ ...l, items: l.items.map((x) => ({ ...x, icon: "<textarea>" })) }));
  });
  await other.reload();
  await row(other, "Milk").locator(".sl-name").click();
  await other.locator(".sl-to-stock").click();
  await expect(other.locator("#shop-snack")).toContainText("1 item moved");

  await page.locator("#fridge-list .fi-used").click(); // dieses Fenster kennt nur Feta
  await expect.poll(async () => (await idb(page, "kv", "lagerFridge")).value.map((f) => f.name)).toEqual(["Milch"]);
  await tab(other, "lager");
  await expect(other.locator("#fridge-list .fi-ic")).toHaveText("<textarea>");
  await expect(other.locator("#fridge-list .fi-used")).toBeVisible();
});
