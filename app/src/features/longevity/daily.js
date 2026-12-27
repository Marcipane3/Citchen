// daily.js — „Topic of the day“: Karte auf der Startseite, ganzer Text im Sheet, Liste in der Longevity Kitchen.
// data/longevity-daily.json (Titel und ein Satz je Thema) lädt mit der Startseite, die Texte erst beim Öffnen.

import { state } from "../../store.js";
import { esc } from "../../ui/helpers.js";
import { openSheet } from "../../ui/sheet.js";
import { navigate } from "../../router.js";
import { t, shortDate } from "../../i18n.js";
import { topicOfDay, dayKey } from "./logic.js";
import { evidenceHtml, recipeChips, loadJson } from "./parts.js";

// "off" = abgeschaltet, "YYYY-MM-DD" = an diesem Tag ausgeblendet
const KEY = "kochv2_daily";
let stored = null;
try { stored = localStorage.getItem(KEY); } catch (e) { /* privater Modus: gilt nur für diese Sitzung */ }
function store(v) {
  stored = v;
  try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch (e) { /* s. o. */ }
}

export const dailyOn = () => stored !== "off";
export const setDailyOn = (on) => store(on ? null : "off");

let topics = null;  // einmal geladen, steht die Karte beim Neuzeichnen sofort da
let failed = false;
let drawnFor = "";  // Tag, für den die Karte zuletzt gezeichnet wurde

export async function loadDailyTopics() {
  topics ||= await loadJson("longevity-daily.json");
  failed = false;
  return topics;
}

const rowHtml = (topic) => `
  <button class="now-row" data-daily="${esc(topic.id)}">
    <span class="now-name"><span aria-hidden="true">${esc(topic.icon)}</span> ${esc(topic.title)}</span>
    <span class="now-sub">${esc(topic.fact)}</span>
  </button>`;

const cardBody = () => {
  const id = topicOfDay(topics.map((x) => x.id), new Date());
  return `
    <div class="now-head">
      <h2>${t("longevity.daily.title")}</h2>
      <button class="now-stock daily-hide" aria-label="${t("longevity.daily.hide")}" title="${t("longevity.daily.hide")}">✕</button>
    </div>${rowHtml(topics.find((x) => x.id === id))}`;
};

/** Karte für die Startseite; leer, wenn sie abgeschaltet, für heute ausgeblendet oder nicht ladbar ist. */
export function dailyCardHtml() {
  drawnFor = dayKey(new Date());
  if (!dailyOn() || stored === drawnFor || failed) return "";
  return `<section class="card now-card daily-card${topics ? "" : " wait"}" id="dailyTopic">${topics ? cardBody() : ""}</section>`;
}

/** Blieb die App über Mitternacht offen, gehört die Karte noch zu gestern. */
export const dailyIsOld = () => drawnFor !== dayKey(new Date());

export async function wireDailyCard(container) {
  const el = container.querySelector("#dailyTopic");
  if (!el) return;
  if (!topics) {
    try { await loadDailyTopics(); } catch (err) {
      console.warn("Thema des Tages nicht ladbar:", err);
      failed = true;
      el.remove();
      return;
    }
    el.innerHTML = cardBody();
    el.classList.remove("wait");
  }
  wireDailyRows(el);
  el.querySelector(".daily-hide").onclick = () => {
    store(drawnFor);
    el.remove();
    container.querySelector("#nowStock")?.focus({ preventScroll: true });
  };
}

/** Alle Themen zum Nachschlagen (Longevity Kitchen). */
export const dailyListHtml = (list) => `
  <details class="card set-card lk-topic" id="lk-daily">
    <summary><span class="lk-icon" aria-hidden="true">🗓️</span><span><span class="lk-title">${t("longevity.daily.all")}</span><span class="lk-teaser">${t("longevity.daily.allNote", { n: list.length })}</span></span></summary>
    ${list.map(rowHtml).join("")}
  </details>`;

export function wireDailyRows(root) {
  root.querySelectorAll("[data-daily]").forEach((b) => { b.onclick = () => openDaily(b.dataset.daily); });
}

async function openDaily(id) {
  const topic = topics.find((x) => x.id === id);
  const { el } = openSheet(`
    <div class="sheet-head"><span class="cat-label">${t("longevity.daily.title")}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    <h2 class="detail-name">${esc(topic.title)}</h2>
    <p class="daily-fact">${esc(topic.fact)}</p>
    <div class="lk-text" id="dailyText"><p class="set-note" role="status">${t("longevity.loading")}</p></div>`);
  const box = el.querySelector("#dailyText");
  try {
    const [texts, overview] = await Promise.all([loadJson("longevity-daily-texts.json"), loadJson("longevity.json")]);
    const text = texts[id];
    box.innerHTML = `
      ${text.body.map((p) => `<p>${esc(p)}</p>`).join("")}
      <ul class="daily-tips">${text.tips.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      ${recipeChips(text, state.recipes)}
      ${evidenceHtml(text.claims)}
      <div class="btn-row">${text.overview.map((o) => `<button class="chip lk-chip" data-overview="${esc(o)}">🌱 ${esc(overview.topics.find((x) => x.id === o).title)}</button>`).join("")}</div>
      <p class="set-note">${esc(t("longevity.checked", { d: shortDate(text.checked) }))} ${t("longevity.noAdvice")}</p>`;
  } catch (err) {
    console.warn("Thema nicht ladbar:", err);
    box.innerHTML = `<p class="set-note" role="alert">${t("longevity.loadError")}</p>`;
    return;
  }
  box.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    // Der Ansichtswechsel schließt das Sheet.
    if (b.dataset.recipe) navigate("cook/" + encodeURIComponent(b.dataset.recipe));
    else navigate("longevity/" + encodeURIComponent(b.dataset.overview));
  };
}
