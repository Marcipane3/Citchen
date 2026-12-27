// cookbook.js — Hauptansicht: Suche, Mehrfach-Filter (F2), Sortierung (F4, v2.17), Rezeptkarten.
// v1-Parität: P3.1–P3.6 (siehe V1_FEATURE_INVENTORY.md).
// F2: Chips sind mehrfach wählbar (ODER innerhalb einer Facette), Facetten werden
// per UND/ODER-Schalter verknüpft; Küche/Saison im ausklappbaren „Mehr Filter“-Panel.
// #251: Suche, Filter und + liegen unten in Daumenreichweite; oben steht „Was kann ich jetzt kochen?“.

import { state, getItemIndex } from "../../store.js";
import { showNotice } from "../../ui/dialog.js";
import { estimateNutrition, formatKcal } from "../../data/nutrition.js";
import * as sync from "../../data/sync.js";
import * as drive from "../../data/drive.js";
import { updateRecipe } from "../../store.js";
import { formatTime } from "../../data/derive.js";
import { esc, starsMini, metaBadges, hydrateHeroes, appHeader, wireHeader, buildLine, keepFocus } from "../../ui/helpers.js";
import { availableChips, chipLabel, filterRecipes, distinctValues, activeFilterCount, sortRecipes, SORTS } from "./filter.js";
import { openDetail } from "./detail.js";
import { openForm } from "./form.js";
import { openIdeas } from "../planner/planner.js";
import { cookNow, keyboardInset } from "./cooknow.js";
import { getPantry, getFridge } from "../../data/lager.js";
import { dailyCardHtml, wireDailyCard, dailyIsOld } from "../longevity/daily.js";
import { navigate } from "../../router.js";
import { t, tn, tCat, tCuisine, tSeason, tLastCooked } from "../../i18n.js";

// Filterzustand überlebt Re-Renders (Modul-Scope)
let query = "";
let activeChips = [];     // Kategorien + Spezial-Chips (mehrfach)
let activeCuisines = [];
let activeSeasons = [];
let filterMode = "and";   // "and" | "or" — wie die Facetten verknüpft werden
let moreOpen = false;
let panelOpen = false;    // Filter-Fläche über der Leiste; zu, sobald man die Ansicht verlässt
let nowHTML = "";         // letzte Karte: steht beim Neuzeichnen sofort da, nichts springt

// F4: Sortierung pro Gerät merken (Marcel 2026-10-27: „letzte Wahl merken“, beim ersten Mal neueste zuerst).
const SORT_KEY = "kochv2_sort";
function loadSort() {
  try { const v = localStorage.getItem(SORT_KEY); return SORTS.includes(v) ? v : SORTS[0]; } catch (e) { return SORTS[0]; }
}
let sortKey = loadSort();
function saveSort(v) {
  sortKey = v;
  try { localStorage.setItem(SORT_KEY, v); } catch (e) { /* privater Modus: gilt nur für diese Sitzung */ }
}

// M2: Nährwert-Chips aus der Schätzung (nur im Speicher, nie gespeichert).
const estOf = (r) => estimateNutrition(r, getItemIndex());

function filterOpts() {
  return { estOf, query, chips: activeChips, cuisines: activeCuisines, seasons: activeSeasons, mode: filterMode };
}

function toggleIn(arr, val) {
  const i = arr.indexOf(val);
  if (i >= 0) arr.splice(i, 1); else arr.push(val);
}

function kcalSpan(r) {
  const k = formatKcal(estimateNutrition(r, getItemIndex()));
  return k ? `<span class="kcal">${esc(k)}</span>` : "";
}

function cardHTML(r) {
  const hasImg = (r.photos && r.photos.length) || r.image;
  return `
    <div class="rcard" data-id="${esc(r.id)}" role="button" tabindex="0" aria-label="${esc(r.name)}">
      <button class="card-heart" data-fav="${esc(r.id)}" aria-pressed="${!!r.favorite}" aria-label="${esc(t("a11y.favorite", { name: r.name }))}">${r.favorite ? "♥" : "♡"}</button>
      ${hasImg ? `<div class="card-thumb" data-hero="${esc(r.id)}"></div>` : ""}
      <div class="cat-label">${esc(tCat(r.category))}</div>
      <div class="rname">${esc(r.name)}</div>
      <div class="rmeta">${r.time ? `⏱ ${esc(formatTime(r.time))}` : ""} ${r.lastCooked ? `· ${esc(tLastCooked(r.lastCooked))}` : ""} ${starsMini(r.rating)} ${kcalSpan(r)}</div>
      ${metaBadges(r, true) ? `<div class="card-badges">${metaBadges(r, true)}</div>` : ""}
    </div>`;
}

const nowHead = () => `
  <div class="now-head">
    <h2>${t("cookbook.now.title")}</h2>
    <button class="now-stock" id="nowStock">${t("nav.lager")} →</button>
  </div>`;

const ideasBtn = () => `<button class="now-ideas" id="nowIdeas">${t("ideas.open")} →</button>`;

function nowBody({ untouched, rows }) {
  if (untouched) return "";
  if (!rows.length) return `<p class="now-none">${t("cookbook.now.none")}</p>`;
  return rows.map((r) => `
    <button class="now-row" data-now="${esc(r.id)}">
      <span class="now-name">${esc(r.name)}</span>
      <span class="now-sub${r.missing.length ? "" : " all"}">${r.missing.length ? esc(t("cookbook.now.missing", { items: r.missing.join(", ") })) : t("cookbook.now.all")}</span>
    </button>`).join("");
}

/** Beim Suchen und Filtern weg, damit die Treffer oben stehen. */
function showNow(container) {
  const hidden = !!query.trim() || activeFilterCount(filterOpts()) > 0;
  container.querySelectorAll("#cookNow, #dailyTopic").forEach((el) => { el.hidden = hidden; });
}

function wireNow(container) {
  container.querySelector("#nowStock").onclick = () => navigate("lager");
  const ideas = container.querySelector("#nowIdeas");
  ideas.onclick = async () => {
    if (ideas.disabled) return;
    ideas.disabled = true;
    try { await openIdeas(); } finally { ideas.disabled = false; }
  };
  container.querySelectorAll("[data-now]").forEach((b) => { b.onclick = () => openDetail(b.dataset.now); });
}

async function paintNow(container) {
  const el = container.querySelector("#cookNow");
  const index = getItemIndex();
  // Der Zutaten-Stamm kommt kurz nach dem Start und zeichnet neu; fehlt er ganz, geht es ohne ihn.
  const [pantry, fridge] = await Promise.all([getPantry(), getFridge(), index || new Promise((ok) => setTimeout(ok, 2000))]);
  if (!el.isConnected) return;
  nowHTML = nowBody(cookNow(state.recipes, { pantry, fridge, index }));
  el.classList.remove("wait");
  keepFocus(el, () => { el.innerHTML = nowHead() + nowHTML + ideasBtn(); });
  wireNow(container);
}

function paintCards(container) {
  const el = container.querySelector("#cards");
  if (!el) return;
  const filtered = sortRecipes(filterRecipes(state.recipes, filterOpts()), sortKey);
  el.innerHTML = filtered.length === 0
    ? `<p class="empty">${activeChips.includes("__fav") ? t("cookbook.emptyFav") : t("cookbook.emptyNone")}</p>`
    : filtered.map(cardHTML).join("");

  el.querySelectorAll(".rcard").forEach((c) => {
    const open = () => openDetail(c.dataset.id);
    c.onclick = open;
    c.onkeydown = (e) => {
      if (e.target !== c) return; // Enter/Leertaste auf dem Herz-Button nicht abfangen
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    };
  });
  el.querySelectorAll(".card-heart").forEach((b) => {
    b.onclick = async (e) => {
      e.stopPropagation();
      const r = state.recipes.find((x) => x.id === b.dataset.fav);
      if (!r) return;
      const newVal = !r.favorite;
      b.textContent = newVal ? "♥" : "♡";
      b.setAttribute("aria-pressed", String(newVal));
      try { await updateRecipe(r.id, (x) => { x.favorite = newVal; }); } catch (err) { showNotice(err.message); }
    };
  });
  hydrateHeroes(el, state.recipes);
}

/** HTML der Filterleiste (Chips + Mehr-Panel + Zusammenfassung). */
function controlsHTML() {
  const chips = availableChips(state.recipes, estOf);
  const cuisines = distinctValues(state.recipes, "cuisine");
  const seasons = distinctValues(state.recipes, "season");
  const nActive = activeFilterCount(filterOpts());
  const matchN = filterRecipes(state.recipes, filterOpts()).length;

  const chipRow = chips.map((c) => {
    const active = c === "Alle" ? activeChips.length === 0 : activeChips.includes(c);
    return `<button class="chip ${active ? "active" : ""}" data-chip="${esc(c)}" aria-pressed="${active}">${esc(chipLabel(c))}</button>`;
  }).join("");

  const extraN = activeCuisines.length + activeSeasons.length;
  const hasExtra = cuisines.length || seasons.length;
  const moreBtn = hasExtra
    ? `<button class="chip more-toggle ${moreOpen || extraN ? "active" : ""}" id="moreToggle" aria-expanded="${moreOpen}">${t("cookbook.moreFilters")} <span aria-hidden="true">${moreOpen ? "▴" : "▾"}</span>${extraN ? ` · ${extraN}` : ""}</button>`
    : "";

  const groupHTML = (label, items, attr, selected, labelFn = (v) => v) => `
    <div class="filter-group" role="group" aria-label="${label}">
      <span class="fg-label">${label}</span>
      <div class="fg-chips">
        ${items.map((v) => `<button class="chip mini ${selected.includes(v) ? "active" : ""}" data-${attr}="${esc(v)}" aria-pressed="${selected.includes(v)}">${esc(labelFn(v))}</button>`).join("")}
      </div>
    </div>`;

  const morePanel = moreOpen ? `
    <div class="more-panel">
      ${cuisines.length ? groupHTML(t("cookbook.cuisineLabel"), cuisines, "cuisine", activeCuisines, tCuisine) : ""}
      ${seasons.length ? groupHTML(t("cookbook.seasonLabel"), seasons, "season", activeSeasons, tSeason) : ""}
    </div>` : "";

  const seg = nActive >= 2 ? `
    <div class="seg" id="modeSeg" role="group" aria-label="${esc(t("cookbook.filterModeHint"))}" title="${esc(t("cookbook.filterModeHint"))}">
      <button class="seg-btn ${filterMode === "and" ? "on" : ""}" data-mode="and" aria-pressed="${filterMode === "and"}">${t("cookbook.filterAnd")}</button>
      <button class="seg-btn ${filterMode === "or" ? "on" : ""}" data-mode="or" aria-pressed="${filterMode === "or"}">${t("cookbook.filterOr")}</button>
    </div>` : "";

  const summary = nActive > 0 ? `
    <div class="filter-summary">
      ${seg}
      <span class="match-count">${tn("cookbook.matchCount", matchN)}</span>
      <button class="link-btn" id="clearFilters">✕ ${t("cookbook.clearFilters")}</button>
    </div>` : "";

  const sort = `
    <label class="sort-row">${t("cookbook.sortLabel")}
      <select id="sortSel" class="sort-sel">
        ${SORTS.map((k) => `<option value="${k}" ${k === sortKey ? "selected" : ""}>${esc(t("cookbook.sort." + k))}</option>`).join("")}
      </select>
    </label>`;

  return `${sort}${summary}<div class="fg-chips" id="chips">${chipRow}${moreBtn}</div>${morePanel}`;
}

/** Filterleiste neu zeichnen + Handler binden + Karten neu malen. */
function refreshControls(container) {
  const host = container.querySelector("#filterControls");
  if (!host) return;
  keepFocus(host, () => { host.innerHTML = controlsHTML(); });
  wireControls(container);
  paintPanel(container);
  showNow(container);
  paintCards(container);
}

/** Filter-Fläche auf/zu; der Knopf zeigt, wie viele Filter gerade wirken. */
function paintPanel(container) {
  const n = activeFilterCount(filterOpts());
  const btn = container.querySelector("#filterBtn");
  container.querySelector("#filterControls").hidden = !panelOpen;
  btn.setAttribute("aria-expanded", String(panelOpen));
  btn.classList.toggle("active", panelOpen || n > 0);
  btn.textContent = t("cookbook.filter") + (n ? ` · ${n}` : "");
}

function wireControls(container) {
  const host = container.querySelector("#filterControls");
  const sortSel = host.querySelector("#sortSel");
  sortSel.onchange = () => { saveSort(sortSel.value); paintCards(container); };

  host.querySelectorAll("[data-chip]").forEach((b) => {
    b.onclick = () => {
      const c = b.dataset.chip;
      if (c === "Alle") activeChips = []; else toggleIn(activeChips, c);
      refreshControls(container);
    };
  });
  const moreBtn = host.querySelector("#moreToggle");
  if (moreBtn) moreBtn.onclick = () => { moreOpen = !moreOpen; refreshControls(container); };

  host.querySelectorAll("[data-cuisine]").forEach((b) => {
    b.onclick = () => { toggleIn(activeCuisines, b.dataset.cuisine); refreshControls(container); };
  });
  host.querySelectorAll("[data-season]").forEach((b) => {
    b.onclick = () => { toggleIn(activeSeasons, b.dataset.season); refreshControls(container); };
  });
  host.querySelectorAll("[data-mode]").forEach((b) => {
    b.onclick = () => { filterMode = b.dataset.mode; refreshControls(container); };
  });
  const clearBtn = host.querySelector("#clearFilters");
  if (clearBtn) clearBtn.onclick = () => {
    activeChips = []; activeCuisines = []; activeSeasons = []; filterMode = "and";
    refreshControls(container);
  };
}

/** Solange getippt wird, sitzt die Leiste direkt über der Tastatur und die Treffer stehen oben. */
function followKeyboard(container) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const place = () => {
    const bar = container.querySelector("#cookBar");
    if (!bar) return;
    const typing = document.activeElement === bar.querySelector("#search");
    bar.style.setProperty("--kb", (typing ? keyboardInset(window.innerHeight, vv) : 0) + "px");
  };
  const events = [[vv, "resize"], [vv, "scroll"], [container, "focusin"], [container, "focusout"]];
  events.forEach(([el, ev]) => el.addEventListener(ev, place));
  return () => events.forEach(([el, ev]) => el.removeEventListener(ev, place));
}

export function renderCookbook(container) {
  draw(container);
  const stop = followKeyboard(container);
  const newDay = () => { if (!document.hidden && dailyIsOld()) refreshCookbook(container); };
  document.addEventListener("visibilitychange", newDay);
  return () => { panelOpen = false; stop(); document.removeEventListener("visibilitychange", newDay); };
}

/** Neuer Stand aus Sync oder Speicher: gleiche Ansicht, wer gerade sucht, tippt weiter. */
export function refreshCookbook(container) {
  const old = container.querySelector("#search");
  const sel = old && old === document.activeElement ? [old.selectionStart, old.selectionEnd] : null;
  keepFocus(container, () => draw(container));
  if (!sel) return;
  const search = container.querySelector("#search");
  search.focus({ preventScroll: true });
  search.setSelectionRange(...sel);
}

function draw(container) {
  container.innerHTML = `
    ${appHeader({ icon: "🍳", title: t("cookbook.title"), sub: tn("cookbook.count", state.recipes.length), source: "cookbook" })}
    <main class="app-main cook-main">
      <section class="card now-card${nowHTML || getItemIndex() ? "" : " wait"}" id="cookNow">${nowHead()}${nowHTML}${ideasBtn()}</section>
      ${dailyCardHtml()}
      <div id="cards"></div>
    </main>
    <div class="sync-line">${esc(sync.getStatus())}</div>
    ${buildLine()}
    <div class="cook-bar-space"></div>
    <div class="cook-bar" id="cookBar">
      <div class="filter-panel" id="filterControls">${controlsHTML()}</div>
      <div class="cook-bar-row">
        <div class="search-wrap">
          <span aria-hidden="true">🔍</span>
          <input id="search" type="search" enterkeyhint="search" autocomplete="off" aria-label="${esc(t("cookbook.searchPlaceholder"))}" placeholder="${esc(t("cookbook.searchPlaceholder"))}" value="${esc(query)}" />
        </div>
        <button class="chip" id="filterBtn" aria-controls="filterControls"></button>
        <button class="bar-add" id="addBtn" title="${t("cookbook.newRecipe")}" aria-label="${t("cookbook.newRecipe")}">+</button>
      </div>
    </div>
  `;

  const search = container.querySelector("#search");
  search.oninput = () => { query = search.value; refreshControls(container); window.scrollTo(0, 0); };
  search.onkeydown = (e) => { if (e.key === "Enter") search.blur(); }; // Tastatur zu, Treffer frei
  container.querySelector("#filterBtn").onclick = () => { panelOpen = !panelOpen; paintPanel(container); };
  container.querySelector("#addBtn").onclick = () => openForm();
  wireHeader(container, "cookbook");

  wireControls(container);
  paintPanel(container);
  wireNow(container);
  showNow(container);
  paintCards(container);
  paintNow(container);
  wireDailyCard(container);
}
