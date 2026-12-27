// helpers.js — kleine geteilte UI-Bausteine (Escaping, Badges, Sterne, Bilder).

import * as drive from "../data/drive.js";
import { t, tCuisine, tSeason, tDifficulty } from "../i18n.js";
import { navigate } from "../router.js";
import { openMenu } from "../features/menu.js";
import { BUILD } from "../version.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Fußzeile jeder Ansicht mit dem Build-Stand. */
export const buildLine = () => `<div class="build-line">Build ${esc(BUILD)}</div>`;

/**
 * Geteilter App-Header (K1 / A5+J1). Das Symbol links ist ein Home-Button → Startseite (cookbook).
 * Ersetzt die zuvor 10× kopierte `<header class="app-header">`-Markup.
 * opts:
 *  - icon:  Emoji-String, wird zum Home-Button (Default 🍳). Ignoriert, wenn `left` gesetzt ist.
 *  - title: H1-Text (Pflicht).
 *  - sub:   Untertitel-Text/HTML. Leer = kein Untertitel (außer `subId` ist gesetzt).
 *  - subId: optionale id für das Untertitel-Element (Views füllen es später, z.B. "shop-sub").
 *  - source: aktive Route fürs Menü-Highlight, z.B. "cookbook".
 *  - right: zusätzliches HTML vor dem Menü-Button.
 *  - extra: HTML unter der Brand-Zeile (Suche, Filter, Controls).
 *  - left:  Ersatz-Element für die linke Seite statt des Home-Buttons (z.B. Zurück-Button in guide).
 */
export function appHeader({ icon = "🍳", title = "", sub = "", subId = "", source = "", right = "", extra = "", left = "" } = {}) {
  const leftEl = left
    || `<button class="brand-home" data-home title="${t("common.home")}" aria-label="${t("common.home")}">${icon}</button>`;
  const subEl = (sub || subId) ? `<div class="sub"${subId ? ` id="${subId}"` : ""}>${sub}</div>` : "";
  const menuBtn = `<button class="icon-btn" id="menuBtn" data-source="${esc(source)}" title="${t("common.menu")}" aria-label="${t("common.menu")}">☰</button>`;
  const rightEl = right ? `<div style="display:flex;gap:8px;align-items:center">${right}${menuBtn}</div>` : menuBtn;
  return `
    <header class="app-header">
      <div class="brand">
        <div class="brand-l">
          ${leftEl}
          <div><h1>${title}</h1>${subEl}</div>
        </div>
        ${rightEl}
      </div>
      ${extra}
    </header>`;
}

/** Verdrahtet Home-Button (→ Startseite) und Menü-Button eines mit appHeader() erzeugten Headers. */
export function wireHeader(container, source) {
  const home = container.querySelector("[data-home]");
  if (home) home.onclick = () => navigate("cookbook");
  const menu = container.querySelector("#menuBtn");
  if (menu) menu.onclick = () => openMenu(source != null ? source : (menu.dataset.source || ""));
}

export function starsMini(n) {
  if (!n) return "";
  return `<span class="rate-mini">${"★".repeat(n)}${"☆".repeat(5 - n)}</span>`;
}

/** Badges aus den v3-Metadaten. compact=true für Karten (weniger Badges). */
export function metaBadges(r, compact = false) {
  const b = [];
  if (r.effort === "alltag") b.push(`<span class="badge alltag">${t("badge.alltag")}</span>`);
  else if (r.effort === "besonders") b.push(`<span class="badge besonders">${t("badge.besonders")}</span>`);
  if (r.difficulty) b.push(`<span class="badge">${esc(tDifficulty(r.difficulty))}</span>`);
  if (!compact && r.cuisine) b.push(`<span class="badge">${esc(tCuisine(r.cuisine))}</span>`);
  if (r.mealPrep) b.push(`<span class="badge prep">${t("badge.mealprep")}</span>`);
  if (r.toTry) b.push(`<span class="badge totry">${t("badge.totry")}</span>`);
  if (!compact && r.season) b.push(`<span class="badge">${esc(tSeason(r.season))}</span>`);
  return b.join("");
}

/** Titelbild (neuestes eigenes Foto > Bild-URL) asynchron in ein Element laden. */
export async function loadHeroInto(el, r) {
  let url = null;
  if (r.photos && r.photos.length && drive.isSignedIn()) {
    try { url = await drive.imageUrl(r.photos[0].id); } catch (e) { /* offline o.ä. */ }
  }
  if (!url && r.image) url = r.image;
  if (url) { el.style.backgroundImage = `url("${url}")`; el.classList.add("has-img"); }
}

export function hydrateHeroes(scope, recipes) {
  (scope || document).querySelectorAll("[data-hero]").forEach((el) => {
    const r = recipes.find((x) => x.id === el.dataset.hero);
    if (r) loadHeroInto(el, r);
  });
}

/** Bild clientseitig verkleinern + als JPEG komprimieren, bevor es zu Drive geht (v1-Parität). */
export function compressImage(file, maxDim = 1280, quality = 0.72) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const img = new Image();
      img.onerror = rej;
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > h && w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; }
        else if (h >= w && h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; }
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        c.toBlob((b) => b ? res(b) : rej(new Error("Komprimierung fehlgeschlagen")), "image/jpeg", quality);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

/**
 * Fotos aufnehmen (camera) oder aus der Galerie wählen; onFiles(File[]) nur bei einer Auswahl. Muss aus einem Klick kommen.
 * Zwei Wege statt einem: Android ab 14 zeigt bei `accept="image/*"` nur noch die Galerie, ohne Kamera.
 */
export function pickPhotos(onFiles, { camera = false } = {}) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  if (camera) input.setAttribute("capture", "environment");
  else input.multiple = true;
  input.style.cssText = "position:fixed;left:-9999px;opacity:0";
  document.body.appendChild(input);
  input.addEventListener("change", () => {
    const files = [...(input.files || [])];
    input.remove();
    if (files.length) onFiles(files);
  });
  input.addEventListener("cancel", () => input.remove());
  input.click();
}

/** JSON-Datei wählen lassen (Klick muss aus der Nutzergeste kommen) und ihren Text an `onText` geben; Fehler → `onError`. */
export function pickJsonFile(onText, onError) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.style.display = "none";
  document.body.appendChild(input);
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    input.remove();
    if (!file) return;
    try { await onText(await file.text()); }
    catch (e) { onError(e); }
  });
  input.addEventListener("cancel", () => input.remove());
  input.click();
}

/** Wiederverwendbarer Zeilen-Editor (Zutaten/Schritte). Gibt einen Getter zurück (v1-Parität). */
export function makeListEditor(mount, initial, placeholder, numbered) {
  const wrap = document.createElement("div");
  function renum() {
    if (!numbered) return;
    Array.from(wrap.querySelectorAll(".frow")).forEach((row, i) => {
      row.querySelector(".num").textContent = (i + 1) + ".";
      row.querySelector("input").setAttribute("aria-label", t("a11y.step", { n: i + 1 }));
      row.querySelector(".rm").setAttribute("aria-label", t("a11y.removeStep", { n: i + 1 }));
    });
  }
  function addRow(val) {
    const row = document.createElement("div");
    row.className = "frow";
    row.innerHTML = `${numbered ? '<span class="num"></span>' : ""}<input class="f"><button class="rm" type="button" aria-label="${t("common.remove")}">✕</button>`;
    const input = row.querySelector("input");
    input.value = val || "";
    input.placeholder = placeholder;
    if (!numbered) input.setAttribute("aria-label", placeholder);
    row.querySelector(".rm").onclick = () => { row.remove(); renum(); };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); const nr = addRow(""); nr.querySelector("input").focus(); }
    });
    wrap.appendChild(row);
    renum();
    return row;
  }
  (initial && initial.length ? initial : [""]).forEach((v) => addRow(v));
  const add = document.createElement("button");
  add.className = "addrow";
  add.type = "button";
  add.textContent = t("form.addRow");
  add.onclick = () => { const r = addRow(""); r.querySelector("input").focus(); };
  mount.appendChild(wrap);
  mount.appendChild(add);
  return () => Array.from(wrap.querySelectorAll("input")).map((i) => i.value.trim()).filter(Boolean);
}

/**
 * Neu zeichnen, ohne dass das Angetippte wegspringt: find() liefert das Element vor und nach
 * change(); danach wird so gescrollt, dass es an derselben Stelle auf dem Bildschirm steht.
 * Nur am Seitenanfang/-ende reicht der Scrollweg evtl. nicht ganz. Gibt das neue Element zurück.
 */
export function keepInPlace(find, change) {
  // Mitte statt Oberkante: die Tipp-Animation (scale) verschiebt nur die Kanten.
  const midY = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
  const before = find();
  const y = before ? midY(before) : 0;
  change();
  const after = find();
  if (before && after) {
    const shift = midY(after) - y;
    if (shift) window.scrollBy(0, shift);
  }
  return after;
}

/**
 * Enter/Leertaste = Antippen für Elemente, die nur per role und tabindex Knöpfe sind. Als onkeydown an den Container.
 * Eine gehaltene Taste zählt nur einmal, auch bei echten Knöpfen: sonst löscht sie Zeile um Zeile.
 */
export function clickOnKey(e) {
  if (e.key !== "Enter" && e.key !== " ") return;
  if (e.repeat) { e.preventDefault(); return; }
  if (!e.target.matches("[role][tabindex]")) return;
  e.preventDefault();
  e.target.click();
}

const STATE_CLASSES = ["on", "in", "active", "done", "running", "fired", "just-added"];

/** Woran ein Element nach dem Neuzeichnen wiederzuerkennen ist. data-key geht vor: ein Index kann sich verschieben. */
function identity(el) {
  const classes = [...el.classList].filter((c) => !STATE_CLASSES.includes(c));
  return JSON.stringify([el.tagName, el.id, classes, el.dataset.key || el.dataset]);
}

/**
 * root neu zeichnen, ohne dass Tastatur und Screenreader ihre Stelle verlieren: Der Fokus geht auf dasselbe Element.
 * Ist es weg (z. B. die gelöschte Zeile), auf das nächste `fallback`-Element. Das darf nichts löschen.
 */
export function keepFocus(root, change, fallback = "") {
  const old = document.activeElement;
  if (!old || old === root || !root.contains(old)) { change(); return; }
  const key = identity(old);
  const spots = () => (fallback ? [...root.querySelectorAll(fallback)] : []);
  const before = spots().filter((el) => el === old || el.compareDocumentPosition(old) & Node.DOCUMENT_POSITION_FOLLOWING).length;
  change();
  if (old.isConnected) return;
  const now = spots();
  const next = [...root.querySelectorAll(old.tagName)].find((el) => identity(el) === key)
    || now[Math.min(Math.max(before - 1, 0), now.length - 1)];
  if (next) next.focus({ preventScroll: true });
}
