// lager.js — 📦 Lager (#/lager): Section A Dauer-Vorrat (Chips an/aus),
// Section B Kühlschrank/Frischware (Liste + KI-Foto-Scan). Persistenz via data/lager.js.
// Vorhandene Artikel werden von der Einkaufsliste automatisch abgezogen.

import * as gate from "../../ai/gate.js";
import { aiErrorHtml } from "../../ai/errorText.js";
import { complete, visionMessage, blobToBase64 } from "../../ai/client.js";
import { extractJson } from "../../ai/parse.js";
import { compressImage, esc, appHeader, wireHeader, buildLine, keepInPlace, keepFocus, clickOnKey } from "../../ui/helpers.js";
import { t, tn } from "../../i18n.js";
import * as store from "../../data/lager.js";
import { CATALOG, ingMatchCat, itemIcon, catName, catTiles, sectionLabel } from "../../data/catalog.js";
import {
  togglePantry, addPantryItem, removePantryItem, groupPantry,
  addFridgeItem, removeFridgeItem, mergeFridge, PANTRY_CATEGORIES, pantryLabel, pantryCatLabel, fridgeLabel, sameFridgeName,
} from "./logic.js";
import { daysIn, isDue } from "./fresh.js";
import { dayString } from "../../data/mealLog.js";
import { getItemIndex, onState } from "../../store.js";

let pantry = [];
let fridge = [];
let openCatSection = null; // D1: aufgeklappter Katalog-Gang im Kühlschrank

/** Kühlschrank ändern: sofort hier, gespeichert wird auf dem aktuellen Stand (ein zweites Fenster kann inzwischen eingeräumt haben). */
function changeFridge(fn) {
  const today = dayString(new Date()); // Tag des Einräumens (#323), für beide Durchläufe derselbe
  fridge = fn(fridge, today);
  store.updateFridge((f) => fn(f, today));
}

/** Icon für einen Frischware-Namen: gespeichert → Katalog-Treffer → Default. */
function fridgeIcon(f) {
  return f.icon || itemIcon(f.name, "🧊");
}

export function renderLager(container) {
  container.innerHTML = `
    ${appHeader({ icon: "📦", title: t("lager.title"), sub: t("lager.subtitle"), source: "lager" })}
    <main class="app-main">
      <div class="card lager-sec">
        <h3>${t("lager.stockHeading")} <span class="sub" id="stock-count" style="font-weight:400"></span></h3>
        <p class="set-note">${t("lager.stockSub")}</p>
        <div id="pantry-groups"></div>
        <div class="fridge-add" style="margin-top:14px">
          <input class="fa-name" id="pantry-new" aria-label="${t("lager.addCustom")}" placeholder="${t("lager.addCustom")}" />
          <select class="f fa-qty" id="pantry-cat" aria-label="${t("form.category")}" style="flex:1">
            ${PANTRY_CATEGORIES.map((c) => `<option value="${esc(c)}">${esc(pantryCatLabel(c))}</option>`).join("")}
          </select>
          <button class="btn-primary" id="pantry-add" aria-label="${t("a11y.addStock")}">+</button>
        </div>
      </div>

      <div class="card lager-sec">
        <h3>${t("lager.fridgeHeading")}</h3>
        <p class="set-note">${t("lager.fridgeSub")}</p>
        <div id="fridge-list"></div>
        <div class="fridge-add">
          <input class="fa-name" id="fridge-name" aria-label="${t("a11y.fridgeItem")}" placeholder="${t("lager.fridgeItemPlaceholder")}" />
          <input class="fa-qty" id="fridge-qty" aria-label="${t("a11y.fridgeQty")}" placeholder="${t("lager.fridgeQtyPlaceholder")}" />
          <button class="btn-primary" id="fridge-add" aria-label="${t("a11y.addFridge")}">+</button>
        </div>
        <button class="photo-add" id="fridge-scan" style="margin-top:14px">${t("lager.scan")}</button>
        <p class="set-note">${t("lager.scanHint")}</p>
        <div id="scan-area"></div>

        <h3 style="margin-top:18px">${t("lager.catalogHeading")}</h3>
        <p class="set-note">${t("lager.catalogHint")}</p>
        <div id="fridge-catalog"></div>
      </div>
    </main>
    ${buildLine()}`;

  wireHeader(container, "lager");

  Promise.all([store.getPantry(), store.getFridge()]).then(([p, f]) => {
    pantry = p; fridge = f;
    paintPantry(container);
    paintFridge(container);
    paintCatalog(container);
  });

  // Vorrat: eigenen Artikel hinzufügen
  container.querySelector("#pantry-add").onclick = () => {
    const name = container.querySelector("#pantry-new").value.trim();
    const cat = container.querySelector("#pantry-cat").value;
    if (!name) return;
    pantry = addPantryItem(pantry, name, cat);
    store.setPantry(pantry);
    container.querySelector("#pantry-new").value = "";
    paintPantry(container);
  };

  // Kühlschrank: manuell hinzufügen
  const addFridge = () => {
    const name = container.querySelector("#fridge-name").value.trim();
    const qty = container.querySelector("#fridge-qty").value.trim();
    if (!name) return;
    const m = ingMatchCat(name); // D1: passendes Symbol aus dem Katalog raten
    changeFridge((f, today) => addFridgeItem(f, name, qty, (m && m.icon) || "", today));
    container.querySelector("#fridge-name").value = "";
    container.querySelector("#fridge-qty").value = "";
    paintFridge(container);
    paintCatalog(container);
  };
  container.querySelector("#fridge-add").onclick = addFridge;
  container.querySelector("#fridge-name").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addFridge(); } });

  // KI-Scan
  container.querySelector("#fridge-scan").onclick = () => startScan(container);

  // Der Zutaten-Stamm kommt kurz nach dem Start; erst mit ihm stimmen die Tage je Zutat („Use soon“).
  let index = getItemIndex();
  return onState(() => {
    if (getItemIndex() === index) return;
    index = getItemIndex();
    if (container.querySelector("#fridge-list")?.innerHTML) paintFridge(container);
  });
}

function paintPantry(container) {
  const el = container.querySelector("#pantry-groups");
  if (el) keepFocus(el, () => drawPantry(container, el), ".stock-chip");
}

function drawPantry(container, el) {
  const onCount = pantry.filter((p) => p.on).length;
  const cnt = container.querySelector("#stock-count");
  if (cnt) cnt.textContent = t("lager.onStockCount", { n: onCount });

  el.innerHTML = groupPantry(pantry).map((g) => `
    <div class="lager-cat" role="heading" aria-level="4">${esc(pantryCatLabel(g.cat))}</div>
    <div class="stock-grid">
      ${g.items.map((it) => `<button class="stock-chip ${it.on ? "on" : ""}" data-toggle="${esc(it.name)}" aria-pressed="${!!it.on}" aria-label="${esc(pantryLabel(it.name))}">
        ${itemIcon(it.name) ? `<span class="sc-ic" aria-hidden="true">${itemIcon(it.name)}</span>` : ""}${esc(pantryLabel(it.name))}${it.custom ? `<span class="x" data-rm="${esc(it.name)}">✕</span>` : ""}</button>${it.custom ? `<button class="vh" data-drop="${esc(it.name)}" aria-label="${esc(t("a11y.remove", { name: pantryLabel(it.name) }))}"></button>` : ""}`).join("")}
    </div>`).join("");

  el.onkeydown = clickOnKey;
  // Das ✕ im Knopf erreichen nur Finger und Maus; Tastatur und Screenreader bekommen dafür einen eigenen Knopf.
  el.querySelectorAll("[data-drop]").forEach((b) => {
    b.onclick = () => { pantry = removePantryItem(pantry, b.dataset.drop); store.setPantry(pantry); paintPantry(container); };
  });
  el.querySelectorAll("[data-toggle]").forEach((b) => {
    b.onclick = (e) => {
      if (e.target.closest("[data-rm]")) {
        pantry = removePantryItem(pantry, e.target.closest("[data-rm]").dataset.rm);
      } else {
        pantry = togglePantry(pantry, b.dataset.toggle);
      }
      store.setPantry(pantry);
      paintPantry(container);
    };
  });
}

function paintFridge(container) {
  const el = container.querySelector("#fridge-list");
  if (el) keepFocus(el, () => drawFridge(container, el), ".fi-name");
}

function drawFridge(container, el) {
  if (!fridge.length) { el.innerHTML = `<p class="empty" style="margin:14px 0">${t("lager.fridgeEmpty")}</p>`; return; }
  const today = new Date(), rows = fridge.map((f, i) => ({ f, i, due: isDue(f, today, getItemIndex()) }));
  const soon = rows.filter((r) => r.due).sort((a, b) => daysIn(b.f, today) - daysIn(a.f, today)), rest = rows.filter((r) => !r.due);
  const heading = (key) => `<div class="lager-cat" role="heading" aria-level="4">${t(key)}</div>`;
  const rowHTML = ({ f, i, due }) => `
    <div class="fridge-item">
      <span class="fi-ic" aria-hidden="true">${esc(fridgeIcon(f))}</span>
      <span class="fi-name" tabindex="-1">${esc(fridgeLabel(f.name))}${due ? ` <span class="fi-days">${tn("lager.daysIn", daysIn(f, today))}</span>` : ""}</span>
      <span class="fi-qty">${esc(f.menge || "")}</span>
      <button class="fi-used" data-used="${i}" data-key="${esc(f.name)}" aria-label="${esc(t("a11y.usedUp", { name: fridgeLabel(f.name) }))}">${t("lager.usedUp")}</button>
      <button class="fi-del" data-del="${i}" data-key="${esc(f.name)}" aria-label="${esc(t("a11y.remove", { name: fridgeLabel(f.name) }))}">✕</button>
    </div>`;
  el.innerHTML = (soon.length ? heading("lager.soonHeading") + soon.map(rowHTML).join("") + (rest.length ? heading("lager.restHeading") : "") : "")
    + rest.map(rowHTML).join("");
  el.onkeydown = clickOnKey;
  const remove = (i) => { const { name } = fridge[i]; changeFridge((f) => removeFridgeItem(f, name)); paintFridge(container); paintCatalog(container); };
  el.querySelectorAll("[data-used]").forEach((b) => { b.onclick = () => remove(+b.dataset.used); });
  el.querySelectorAll("[data-del]").forEach((b) => { b.onclick = () => remove(+b.dataset.del); });
}

/* ---------- D1: Icon-Katalog (wie Einkaufsliste) → Frischware hinzufügen ---------- */
function inFridge(name) {
  return fridge.some((f) => sameFridgeName(f.name, name));
}

function paintCatalog(container) {
  const el = container.querySelector("#fridge-catalog");
  if (el) keepFocus(el, () => drawCatalog(container, el));
}

function drawCatalog(container, el) {
  el.innerHTML = CATALOG.map((sec) => {
    const open = openCatSection === sec.name;
    return `<div class="cat-sec">
      <button class="cat-head" data-sec="${esc(sec.name)}" aria-expanded="${open}" aria-label="${esc(sectionLabel(sec.name))}">${sec.icon} ${esc(sectionLabel(sec.name))} <span class="chev">${open ? "▾" : "▸"}</span></button>
      ${open ? `<div class="cat-grid">${catTiles(sec).map((it) => {
        const shown = catName(it);
        const has = inFridge(shown) || inFridge(it.name);
        return `<button class="cat-item ${has ? "in" : ""}" data-name="${esc(it.name)}" data-icon="${esc(it.icon || sec.icon)}" aria-label="${esc(has ? t("a11y.inFridge", { name: shown }) : shown)}">
          <span class="ci-ic">${it.icon || sec.icon}</span><span class="ci-nm">${esc(shown)}</span>${has ? `<span class="ci-badge">✓</span>` : ""}</button>`;
      }).join("")}</div>` : ""}
    </div>`;
  }).join("");

  el.querySelectorAll(".cat-head").forEach((b) => {
    b.onclick = () => {
      const s = b.dataset.sec;
      openCatSection = (openCatSection === s) ? null : s;
      // Wie in der Einkaufsliste: die angetippte Überschrift bleibt stehen, wenn darüber eine zuklappt.
      keepInPlace(() => el.querySelector(`.cat-head[data-sec="${CSS.escape(s)}"]`), () => paintCatalog(container));
    };
  });
  el.querySelectorAll(".cat-item").forEach((b) => {
    b.onclick = () => {
      changeFridge((f, today) => addFridgeItem(f, b.dataset.name, "", b.dataset.icon, today));
      // Die Kühlschrank-Liste darüber wächst — die Kachel bleibt unter dem Finger.
      const tile = keepInPlace(() => el.querySelector(`.cat-item[data-name="${CSS.escape(b.dataset.name)}"]`), () => {
        paintFridge(container);
        paintCatalog(container);
      });
      if (!tile) return;
      tile.classList.add("just-added");
      setTimeout(() => tile.classList.remove("just-added"), 220);
    };
  });
}

/* ---------- KI-Kühlschrank-Scan ---------- */

function startScan(container) {
  const reason = gate.aiUnavailableReason();
  if (reason) {
    container.querySelector("#scan-area").innerHTML = reason === "offline"
      ? `<p class="set-note">📡 ${t("lager.scanOffline")}</p>`
      : `<p class="set-note">${t("lager.scanLocked")} <a href="#/ai-settings">${t("aiSet.title")}</a></p>`;
    return;
  }
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*"; inp.multiple = true;
  inp.style.cssText = "position:fixed;left:-9999px;opacity:0";
  document.body.appendChild(inp);
  inp.onchange = () => {
    const files = Array.from(inp.files || []).slice(0, 3);
    inp.remove();
    if (!files.length) return;
    const area = container.querySelector("#scan-area");
    area.innerHTML = `<div class="cap-thumbs">${files.map((f) => `<img src="${URL.createObjectURL(f)}" alt="">`).join("")}</div>
      <button class="btn-primary" id="scan-go" style="width:100%;margin-top:10px">${t("lager.scanAnalyze")}</button>
      <p class="set-note" id="scan-status" role="status"></p>`;
    area.querySelector("#scan-go").onclick = (e) => analyzeScan(container, files, e.currentTarget);
  };
  inp.click();
}

const FRIDGE_PROMPT = `Look at these photos of a fridge or pantry. List every food item that is clearly visible.
Return EXACTLY ONE JSON object (no markdown, no text around it): {"items":[{"name":string,"menge":string}]}.
"menge" is the amount and may be an estimate ("1 piece", "about 200g", "half full"). Answer in English. No duplicates.`;

async function analyzeScan(container, files, btn) {
  const status = container.querySelector("#scan-status");
  btn.disabled = true;
  status.textContent = t("capture.analyzing");
  try {
    const b64s = [];
    for (const f of files) b64s.push(await blobToBase64(await compressImage(f, 1568, 0.8)));
    const { text } = await complete({ messages: [visionMessage(b64s, FRIDGE_PROMPT)], task: "fridge", action: "fridge.scan" });
    const json = extractJson(text);
    const items = (json && Array.isArray(json.items) ? json.items : [])
      .map((it) => ({ name: String(it.name || "").trim(), menge: String(it.menge || "").trim() }))
      .filter((it) => it.name);
    if (!items.length) { status.textContent = t("lager.scanNone"); btn.disabled = false; return; }
    showStaging(container, items);
  } catch (e) {
    status.innerHTML = aiErrorHtml(e);
    btn.disabled = false;
  }
}

/** Erkannte Artikel editierbar zeigen, dann in die Kühlschrankliste mergen. */
function showStaging(container, items) {
  const area = container.querySelector("#scan-area");
  area.innerHTML = `<p class="set-note">${t("lager.scanStaging")}</p>
    <div id="stage-list">${items.map((it, i) => `
      <div class="stage-item">
        <input data-sn="${i}" aria-label="${t("a11y.fridgeItem")}" value="${esc(it.name)}" />
        <input data-sq="${i}" aria-label="${t("a11y.fridgeQty")}" value="${esc(it.menge)}" style="max-width:110px" />
        <button class="fi-del" data-sx="${i}" aria-label="${esc(t("a11y.remove", { name: it.name }))}">✕</button>
      </div>`).join("")}</div>
    <button class="btn-primary" id="stage-add" style="width:100%;margin-top:10px">${t("lager.scanAdd")}</button>`;

  const list = area.querySelector("#stage-list");
  list.querySelectorAll("[data-sx]").forEach((b) => {
    b.onclick = () => { b.closest(".stage-item").remove(); };
  });
  area.querySelector("#stage-add").onclick = () => {
    const picked = [];
    list.querySelectorAll(".stage-item").forEach((row) => {
      const name = row.querySelector("[data-sn]").value.trim();
      const menge = row.querySelector("[data-sq]").value.trim();
      if (name) picked.push({ name, menge });
    });
    changeFridge((f, today) => mergeFridge(f, picked, today));
    area.innerHTML = "";
    paintFridge(container);
  };
}
