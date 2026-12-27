// capture.js — 📸 Rezept erfassen (#/capture). Foto-Scan + URL-Import (beide
// KI/BYOK, key-gated) + manueller Pfad. Review-vor-Speichern über openForm(draft).
// C2: Fortschritt + Meldungen erscheinen IN der Karte, die man angetippt hat (vorher ganz
// unten, auf dem Handy außer Sicht); es läuft immer nur EINE KI-Analyse gleichzeitig.
// C3: Koch-Profil + Vorrat fließen in die Prompts (KI-Ideen nach Profil, 🛒-Marker).

import * as gate from "../../ai/gate.js";
import { AiError } from "../../ai/client.js";
import { aiErrorHtml } from "../../ai/errorText.js";
import { parseCapture, draftFromInput, parseBulk, CaptureParseError } from "./parse.js";
import { photoCardHtml, wirePhotos, draftHooks } from "./photos.js";
import { createReview } from "./review.js";
import { esc, appHeader, wireHeader, buildLine } from "../../ui/helpers.js";
import { getProfile, getStaples, getNutritionGoal, getAiLanguage } from "../../data/settings.js";
import { openForm } from "../cookbook/form.js";
import { listAbandoned, putUnfinished, dropUnfinished } from "../cookbook/unfinished.js";
import { getStoredRecipe } from "../../store.js";
import { t } from "../../i18n.js";

/** Fehler → übersetzte Meldung (HTML). Codes aus parse.js, AiError-Arten aus client.js. */
function errorHtml(e) {
  if (e instanceof AiError) return aiErrorHtml(e);
  if (e instanceof CaptureParseError) {
    const msg = t("capture.err." + e.code);
    return "⚠️ " + esc(e.code === "invalid" && e.detail ? `${msg} (${e.detail})` : msg);
  }
  return "⚠️ " + esc(t("capture.parseFailed", { e: e.message }));
}

/** #281: Formulare, die beim Neuladen der App offen waren: weitermachen oder verwerfen. */
async function paintUnfinished(box) {
  const list = await listAbandoned();
  const nameOf = (x) => x.fields.name || t("capture.photos.resumeUntitled");
  box.hidden = !list.length;
  box.innerHTML = list.length ? `
    <h3>${t("capture.photos.resumeHeading")}</h3>
    <p class="set-note">${t("capture.photos.resumeBody")}</p>
    ${list.map((x, i) => `<div class="resume-row"><span class="bulk-name">${esc(nameOf(x))}</span>
      <button class="btn-primary resume" data-i="${i}">${t("capture.photos.resume")}</button>
      <button class="icon-btn resume-x" data-i="${i}" aria-label="${esc(t("capture.photos.resumeDiscard", { name: nameOf(x) }))}">✕</button></div>`).join("")}` : "";
  box.querySelectorAll(".resume").forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      const x = (await listAbandoned()).find((y) => y.id === list[+b.dataset.i].id);
      if (!x) { paintUnfinished(box); return; } // inzwischen in einem anderen Fenster fortgesetzt
      putUnfinished(x); // ab jetzt gehört es diesem Fenster
      const recipe = x.editId ? getStoredRecipe(x.editId) : null; // inzwischen gelöscht → als neues Rezept
      if (recipe) openForm(recipe, { restored: x });
      else openForm(null, { draft: true, restored: x, ...(await draftHooks(x.from)) });
      b.closest(".resume-row").remove();
      box.hidden = !box.querySelector(".resume-row");
    };
  });
  box.querySelectorAll(".resume-x").forEach((b) => {
    b.onclick = () => { dropUnfinished(list[+b.dataset.i].id); paintUnfinished(box); };
  });
}

/** shared: über das Teilen-Menü geöffnet — die Fotos liegen im Zwischenspeicher (photoInbox.js). */
export function renderCapture(container, { shared = false } = {}) {
  const reason = gate.aiUnavailableReason();
  const aiNote = reason === "offline"
    ? `🟡 ${t("capture.offlineNote")}`
    : reason === "nokey"
      ? `${t("capture.lockedNote")} (<a href="#/ai-settings">${t("aiSet.title")}</a>)`
      : t("capture.keyOk");
  let running = false;   // nur eine KI-Analyse gleichzeitig

  container.innerHTML = `
    ${appHeader({ icon: "📸", title: t("capture.title"), sub: t("capture.subtitle"), source: "capture" })}
    <main class="app-main">
      <div class="card set-card" id="cap-unfinished" hidden></div>

      <div class="card set-card">
        <h3>${t("capture.howHeading")}</h3>
        <p class="set-note">${t("capture.howBody")}</p>
        <p class="set-note">${aiNote}</p>
      </div>
${photoCardHtml()}

      <div class="card set-card" id="card-url">
        <h3>${t("capture.urlHeading")}</h3>
        <form id="cap-url-form" style="display:flex;gap:8px">
          <input class="f" id="cap-url" aria-label="${t("a11y.recipeUrl")}" type="url" inputmode="url" enterkeyhint="go" placeholder="${t("capture.urlPlaceholder")}" style="flex:1" />
          <button class="btn-primary ai-run" id="cap-url-analyze" type="submit">${t("capture.urlAnalyze")}</button>
        </form>
        <div class="cap-slot" aria-live="polite"></div>
      </div>

      <div class="card set-card" id="card-bulk">
        <h3>${t("capture.bulkHeading")}</h3>
        <p class="set-note">${t("capture.bulkBody")}</p>
        <textarea class="f" id="cap-bulk" aria-label="${t("a11y.bulkText")}" rows="5" placeholder="${t("capture.bulkPlaceholder")}"></textarea>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-primary ai-run" id="cap-bulk-text">${t("capture.bulkFromText")}</button>
          <button class="btn-sec ai-run" id="cap-bulk-gen">${t("capture.bulkGenerate")}</button>
        </div>
        <div class="cap-slot" aria-live="polite"></div>
        <div id="cap-bulk-review"></div>
      </div>

      <div class="card set-card">
        <h3>${t("capture.manualHeading")}</h3>
        <p class="set-note">${t("capture.manualBody")}</p>
        <button class="btn-sec" id="cap-manual" style="width:100%">${t("capture.manualBtn")}</button>
      </div>
    </main>
    ${buildLine()}`;

  wireHeader(container, "capture");
  paintUnfinished(container.querySelector("#cap-unfinished"));
  const urlInput = container.querySelector("#cap-url");
  const slotOf = (cardId) => container.querySelector(`#${cardId} .cap-slot`);

  /** Meldung in der Karte zeigen (und in Sicht scrollen). */
  function say(slot, html) {
    slot.innerHTML = html ? `<p class="set-note cap-msg">${html}</p>` : "";
    if (html) slot.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function requireKey(slot) {
    const r = gate.aiUnavailableReason();
    if (!r) return true;
    say(slot, r === "offline"
      ? `📡 ${t("capture.offlineNote")}`
      : `${t("capture.lockedNote")} — <a href="#/ai-settings">${t("aiSet.title")}</a>`);
    return false;
  }

  // A2: sichtbarer Arbeits-Zustand (Spinner + zweistufiger Text) — jetzt in der aktiven Karte.
  let buildTimer = null;
  function showBusy(slot, text, sub = "") {
    slot.innerHTML = `<div class="cap-busy"><div class="spinner"></div><div><div class="cap-busy-text">${esc(text)}</div><div class="cap-busy-sub">${esc(sub || t("capture.analyzing"))}</div></div></div>`;
    slot.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function stopBusyTimer() { if (buildTimer) { clearTimeout(buildTimer); buildTimer = null; } }

  /** Während einer Analyse alle KI-Knöpfe sperren (kein Doppel-Tippen, keine Parallel-Läufe). */
  function lock(on) {
    running = on;
    container.querySelectorAll(".ai-run").forEach((b) => { b.disabled = on; });
  }

  async function runParse(input, slot) {
    if (running || !requireKey(slot)) return;
    lock(true);
    showBusy(slot, t("capture.reading"));
    // Nach kurzer Zeit auf „baue zusammen“ wechseln — beides passiert im selben KI-Aufruf.
    buildTimer = setTimeout(() => showBusy(slot, t("capture.building")), 1600);
    try {
      const [staples, language] = await Promise.all([getStaples().catch(() => []), getAiLanguage().catch(() => undefined)]);
      const draft = await parseCapture({ ...input, staples, language });
      stopBusyTimer();
      urlInput.value = ""; // A1: nach erfolgreicher Analyse ein sauberes Blatt
      say(slot, "✓ " + t("capture.gotRecipe"));
      openForm(draft, { draft: true });  // Review-vor-Speichern
    } catch (e) {
      stopBusyTimer();
      say(slot, errorHtml(e));
    } finally {
      lock(false);
    }
  }

  const stopPhotos = wirePhotos(container, { say, showBusy, requireKey, lock, isRunning: () => running, errorHtml }, { shared });

  // URL analysieren — Knopf ODER Enter/„Los“ auf der Tastatur
  container.querySelector("#cap-url-form").onsubmit = (e) => {
    e.preventDefault();
    const url = urlInput.value.trim();
    const slot = slotOf("card-url");
    if (!url) { say(slot, t("capture.enterUrl")); return; }
    runParse({ url }, slot);
  };

  // Manuell
  container.querySelector("#cap-manual").onclick = () => openForm(draftFromInput({}), { draft: true });

  /* ---------- C1: Mehrere Rezepte auf einmal ---------- */
  const bulkInput = container.querySelector("#cap-bulk");
  const bulkSlot = slotOf("card-bulk");
  const bulkReview = createReview(container.querySelector("#cap-bulk-review"), {
    prefix: "bulk", say: (html) => say(bulkSlot, html), onSaved: () => { bulkInput.value = ""; },
  });

  async function runBulk({ generate }) {
    if (running || !requireKey(bulkSlot)) return;
    const text = bulkInput.value.trim();
    if (!generate && !text) { say(bulkSlot, t("capture.bulkNeedsText")); return; }
    bulkReview.clear();
    lock(true);
    showBusy(bulkSlot, generate ? t("capture.building") : t("capture.reading"));
    try {
      const [profile, staples, goal, language] = await Promise.all([getProfile().catch(() => null), getStaples().catch(() => []), getNutritionGoal().catch(() => null), getAiLanguage().catch(() => undefined)]);
      const recipes = await parseBulk({ text, generate, wish: generate ? text : "", count: 6, profile, goal, staples, language });
      say(bulkSlot, "");
      bulkReview.show(recipes);
    } catch (e) {
      say(bulkSlot, errorHtml(e));
    } finally {
      lock(false);
    }
  }

  container.querySelector("#cap-bulk-text").onclick = () => runBulk({ generate: false });
  container.querySelector("#cap-bulk-gen").onclick = () => runBulk({ generate: true });

  return stopPhotos;
}
