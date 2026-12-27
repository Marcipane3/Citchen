// aiSettings.js — KI-Einstellungen (#/ai-settings): alles zur KI an einem Ort.
// Verbindung (eigener Schlüssel) · Modell · Kosten · was die KI weiß (Profil, Ziel, Anweisungen).

import * as gate from "../../ai/gate.js";
import { askConfirm } from "../../ui/dialog.js";
import { testKey } from "../../ai/client.js";
import { aiErrorText, aiErrorHtml } from "../../ai/errorText.js";
import { CHAT_MODELS, PRICES, TASKS } from "../../ai/models.js";
import { getUsageLog, summarizeUsage, clearUsage, spendOfMonth, getLimit, setLimit, MAX_LIMIT } from "../../ai/usage.js";
import { getProfile, setProfile, resetProfile, getInstructions, setInstructions, resetInstructions, getNutritionGoal, setNutritionGoal, resetNutritionGoal, getAiLanguage, setAiLanguage } from "../../data/settings.js";
import { AI_LANGUAGES } from "../../ai/languages.js";
import { GOAL_PRESETS, KCAL_RANGE, PROTEIN_RANGE, goalRangeErrors } from "../../data/nutritionGoal.js";
import { TEMPLATE_VARIABLES, missingVariables, addBackVariables, appendedFixedPart } from "../../ai/prompts.js";
import { PROFILE_LABELS, profileForAi, instructionsForAi, parseProfileText } from "../../ai/shareText.js";
import { esc, appHeader, wireHeader, buildLine } from "../../ui/helpers.js";
import { navigate } from "../../router.js";
import { BUILD } from "../../version.js";
import { t, DICT, LOCALE, shortDate } from "../../i18n.js";

const CONSOLE_URL = "https://platform.claude.com/settings/keys";
const usd = (x) => (x > 0 && x < 0.1 ? x.toFixed(3) : x.toFixed(2));
const price = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2));
const modelLabel = (id) => CHAT_MODELS.find((m) => m.id === id)?.label || id;

/** Vom Schlüssel sind nur Anfang und Ende zu sehen — genug, um ihn in der Konsole wiederzufinden. */
export function maskKey(key) {
  const k = String(key || "");
  return k.length > 16 ? `${k.slice(0, 7)}…${k.slice(-4)}` : "…";
}

/** Kurzstatus für die Karte in den Einstellungen (HTML). */
export function aiStatusHtml() {
  if (!gate.isPremium()) return `<p class="set-note">${t("aiSet.off")}</p>`;
  const month = spendOfMonth();
  return `<p class="set-status">${esc(t("aiSet.on", { m: modelLabel(gate.getModel()) }))}</p>
    <p class="set-note">${esc(t("aiSet.month", { usd: usd(month.cost) }))}</p>
    ${month.over ? `<p class="set-note spend-over">${esc(t("aiSet.spendOver", { limit: usd(month.limit) }))}</p>` : ""}`;
}

function fold(id, heading, body) {
  return `
      <details class="card set-card set-fold" id="${id}">
        <summary><h3>${heading}</h3></summary>
${body}      </details>`;
}

const list = (key) => `<ul>${DICT.aiSet.guide[key].map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`;

/** Kleine Anleitung: was die KI schon weiß, wie eine gute Anfrage aussieht, welches Modell wofür. */
const guideBody = () => {
  const g = (k, p) => esc(t("aiSet.guide." + k, p));
  return `
        <div class="ai-guide">
          <h4>${g("seesT")}</h4>${list("sees")}
          <h4>${g("askT")}</h4>
          <p class="set-note">${g("askNote")}</p>
          <p class="ai-ex">${g("weak")}<span>${g("weakOut")}</span></p>
          <p class="ai-ex good">${g("good")}<span>${g("goodOut")}</span></p>
          ${list("tips")}
          <h4>${g("modelT")}</h4>
          <ul><li>${g("haiku")}</li><li>${g("sonnet")}</li></ul>
          <p class="set-note">${g("order")}</p>
          <p class="set-note">${g("photos", { m: modelLabel(TASKS.capture.model) })}</p>
          <h4>${g("limitsT")}</h4>
          <p class="set-note">${g("limits")}</p>
        </div>
`;
};

const profileAiHtml = () => `
        <details id="prof-ai" class="prof-ai">
          <summary>${t("settings.profAi.heading")}</summary>
          <ol class="prof-steps">${DICT.settings.profAi.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
          <button class="btn-sec" id="prof-copy">${t("settings.profAi.copy")}</button>
          <label for="prof-paste" class="set-label">${t("settings.profAi.pasteLabel")}</label>
          <textarea class="f" id="prof-paste" rows="4" placeholder="${esc(t("settings.profAi.placeholder"))}"></textarea>
          <div class="btn-row"><button class="btn-sec" id="prof-apply">${t("settings.profAi.apply")}</button></div>
          <p class="set-note" id="prof-ai-status" role="status"></p>
        </details>`;

const dropCopyBox = (status) => status.parentElement.querySelector(".copy-box")?.remove();

/** Text in die Zwischenablage; wo das nicht geht, steht er markiert in einem Feld unter der Meldung. */
async function copyText(text, status, done = t("settings.profAi.copied")) {
  dropCopyBox(status);
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = done;
  } catch (e) {
    status.textContent = t("settings.profAi.copyFail");
    const box = document.createElement("textarea");
    box.className = "f copy-box";
    box.readOnly = true;
    box.rows = 6;
    box.value = text;
    status.after(box);
    box.select();
  }
}

const goalBody = () => `
        <p class="set-note">${t("settings.goalNote")}</p>
        <label for="goal-preset">${t("settings.goalPreset")}</label>
        <select class="f" id="goal-preset">${GOAL_PRESETS.map((p) => `<option value="${esc(p)}">${esc(t("settings.goalPresets." + p))}</option>`).join("")}</select>
        <label for="goal-kcal">${t("settings.goalKcal")}</label><input class="f" id="goal-kcal" type="number" inputmode="numeric" min="800" max="6000" step="1" />
        <label for="goal-protein">${t("settings.goalProtein")}</label><input class="f" id="goal-protein" type="number" inputmode="numeric" min="10" max="400" step="1" />
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-primary" id="goal-save">${t("settings.goalSave")}</button>
          <button class="btn-sec" id="goal-reset">${t("settings.goalReset")}</button>
        </div>
        <p class="set-note" id="goal-status" role="status"></p>
`;

const profileBody = () => `
        <p class="set-note">${t("settings.profileNote")}</p>
${profileAiHtml()}
        <label for="prof-level">${t("settings.profileLevel")}</label><input class="f" id="prof-level" placeholder="${esc(t("settings.profileEx.level"))}" />
        <label for="prof-diet">${t("settings.profileDiet")}</label><input class="f" id="prof-diet" placeholder="${esc(t("settings.profileEx.diet"))}" />
        <label for="prof-servings">${t("settings.profileServings")}</label><input class="f" id="prof-servings" />
        <div style="display:flex;gap:10px">
          <div style="flex:1"><label for="prof-weekday">${t("settings.profileWeekday")}</label><input class="f" id="prof-weekday" /></div>
          <div style="flex:1"><label for="prof-weekend">${t("settings.profileWeekend")}</label><input class="f" id="prof-weekend" placeholder="${esc(t("settings.profileEx.weekend"))}" /></div>
        </div>
        <label for="prof-shopping">${t("settings.profileShopping")}</label><input class="f" id="prof-shopping" placeholder="${esc(t("settings.profileEx.shopping"))}" />
        <label for="prof-equipment">${t("settings.profileEquipment")}</label><input class="f" id="prof-equipment" />
        <label for="prof-spices">${t("settings.profileSpices")}</label><textarea class="f" id="prof-spices" rows="2"></textarea>
        <label for="prof-notes">${t("settings.profileNotes")}</label><textarea class="f" id="prof-notes" rows="2" placeholder="${esc(t("settings.profileEx.notes"))}"></textarea>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-primary" id="prof-save">${t("settings.profileSave")}</button>
          <button class="btn-sec" id="prof-reset">${t("settings.profileReset")}</button>
        </div>
        <p class="set-note" id="prof-status" role="status"></p>
`;

const instructionsBody = () => `
        <p class="set-note">${t("settings.instrNote")}</p>
        <textarea class="f" id="instr-text" aria-label="${t("settings.instrHeading")}" rows="14" spellcheck="false" style="font-family:monospace;font-size:13px"></textarea>
        <label style="margin-top:10px">${t("settings.instrVarsHeading")}</label>
        <ul class="set-note" id="instr-vars" style="margin:0;padding-left:18px">
          ${TEMPLATE_VARIABLES.map((v) => `<li><code>${esc("{" + v + "}")}</code> — ${t("settings.instrVar." + v)}</li>`).join("")}
        </ul>
        <details id="instr-fixed" style="margin-top:10px">
          <summary>${t("settings.instrFixed")}</summary>
          <pre id="instr-fixed-text" class="set-note" style="white-space:pre-wrap;font-size:12px;margin:6px 0 0"></pre>
        </details>
        <div id="instr-warn" style="display:none;margin-top:10px">
          <p class="set-note" id="instr-warn-text" style="color:var(--danger)"></p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn-primary" id="instr-addback">${t("settings.instrAddBack")}</button>
            <button class="btn-sec" id="instr-anyway">${t("settings.instrSaveAnyway")}</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-primary" id="instr-save">${t("settings.instrSave")}</button>
          <button class="btn-sec" id="instr-copy">${t("settings.instrCopy")}</button>
          <button class="btn-sec" id="instr-reset">${t("settings.instrReset")}</button>
        </div>
        <p class="set-note" id="instr-status" role="status"></p>
`;

export function renderAiSettings(container) {
  container.innerHTML = `
    ${appHeader({
      left: `<button class="icon-btn" id="backBtn" aria-label="${esc(t("common.back"))}" title="${esc(t("common.back"))}">←</button>`,
      title: t("aiSet.title"),
      source: "settings",
    })}
    <main class="app-main">
      <div class="card set-card" id="ai-conn">
        <h3>${t("aiSet.connHeading")}</h3>
        ${connectionHtml()}
      </div>

      <div id="ai-active">
        <div class="card set-card" id="ai-model">
          <h3>${t("aiSet.modelHeading")}</h3>
          <p class="set-note">${esc(t("aiSet.modelNote", { m: modelLabel(TASKS.capture.model) }))}</p>
          ${CHAT_MODELS.map((m) => `
          <label class="model-opt"><input type="radio" name="set-model" value="${m.id}" ${gate.getModel() === m.id ? "checked" : ""}/>
            <span><strong>${esc(m.label)}</strong><span class="set-note">${t("aiSet.modelDesc." + m.tier)}</span><span class="model-price">${esc(t("aiSet.modelPrice", { i: price(PRICES[m.id].input), o: price(PRICES[m.id].output) }))}</span></span></label>`).join("")}
        </div>

        <div class="card set-card" id="ai-lang">
          <h3>${t("aiSet.langHeading")}</h3>
          <label for="set-ai-lang">${t("aiSet.langLabel")}</label>
          <select class="f" id="set-ai-lang">${AI_LANGUAGES.map((l) => `<option value="${l.id}">${esc(l.label)}</option>`).join("")}</select>
          <p class="set-note">${t("aiSet.langNote")}</p>
          <p class="set-note" id="ai-lang-limit" hidden>${t("aiSet.langLimit")}</p>
          <p class="set-note" id="ai-lang-status" role="status"></p>
        </div>

        <div class="card set-card" id="ai-spend">
          <h3>${t("aiSet.spendHeading")}</h3>
          <p class="set-status" id="usage-month"></p>
          <p class="set-note spend-over" id="usage-over" role="status" hidden></p>
          <p class="set-note">${t("aiSet.spendNote")}</p>
          <label for="usage-limit" class="set-label">${t("aiSet.limitLabel")}</label>
          <input class="f" id="usage-limit" type="number" inputmode="decimal" min="0" max="${MAX_LIMIT}" step="any" placeholder="${esc(t("aiSet.limitOff"))}" />
          <p class="set-note" id="usage-limit-status" role="status">${t("aiSet.limitNote")}</p>
          <details id="usage-details">
            <summary>${t("aiSet.spendMore")}</summary>
            <div id="usage-box"></div>
            <div class="btn-row">
              <button class="btn-sec" id="usage-copy">${t("settings.usageCopy")}</button>
              <button class="btn-sec btn-del" id="usage-clear">${t("settings.usageClear")}</button>
            </div>
            <p class="set-note" id="usage-status" role="status"></p>
          </details>
        </div>
      </div>

${fold("guide-card", t("aiSet.guide.heading"), guideBody())}
      <h2 class="set-section">${t("aiSet.knowsHeading")}</h2>
${fold("goal-card", t("settings.goalHeading"), goalBody())}
${fold("profile-card", t("settings.profileHeading"), profileBody())}
${fold("instr-card", t("settings.instrHeading"), instructionsBody())}
    </main>
    ${buildLine()}`;

  container.querySelector("#backBtn").onclick = () => navigate("settings");
  wireHeader(container, "settings");
  wireConnection(container);
  wireUsage(container);
  container.querySelectorAll('input[name="set-model"]').forEach((r) => { r.onchange = () => gate.setModel(r.value); });

  /* ---------- Sprache der KI ---------- */
  const langSelect = container.querySelector("#set-ai-lang");
  const fixedText = container.querySelector("#instr-fixed-text");
  const showLang = (id) => {
    langSelect.value = id;
    container.querySelector("#ai-lang-limit").hidden = ["en", "de"].includes(id);
    fixedText.textContent = appendedFixedPart(id);
  };
  getAiLanguage().then(showLang);
  langSelect.onchange = async () => {
    showLang(await setAiLanguage(langSelect.value));
    container.querySelector("#ai-lang-status").textContent = t("aiSet.langSaved", { l: langSelect.selectedOptions[0].textContent });
  };

  /* ---------- Koch-Profil (A3) ---------- */
  const PROF_FIELDS = ["level", "diet", "servings", "weekday", "weekend", "shopping", "equipment", "spices", "notes"];
  const profStatus = container.querySelector("#prof-status");
  const fillProfile = (p) => PROF_FIELDS.forEach((k) => { const el = container.querySelector("#prof-" + k); if (el) el.value = p[k] || ""; });
  getProfile().then(fillProfile);
  const readProfile = () => Object.fromEntries(PROF_FIELDS.map((k) => [k, container.querySelector("#prof-" + k).value]));
  container.querySelector("#prof-save").onclick = async () => {
    fillProfile(await setProfile(readProfile()));
    profStatus.textContent = t("settings.profileSaved");
  };
  container.querySelector("#prof-reset").onclick = async () => {
    if (!(await askConfirm(t("settings.profileReset") + "?", { ok: t("common.reset"), danger: true }))) return;
    fillProfile(await resetProfile());
    profStatus.textContent = t("settings.profileResetDone");
  };

  /* ---------- Profil mit einer beliebigen KI verbessern: kopieren, zurückholen, prüfen, speichern ---------- */
  const profAiStatus = container.querySelector("#prof-ai-status");
  container.querySelector("#prof-copy").onclick = () => copyText(profileForAi(readProfile()), profAiStatus);
  container.querySelector("#prof-apply").onclick = () => {
    dropCopyBox(profAiStatus);
    const found = parseProfileText(container.querySelector("#prof-paste").value);
    if (!Object.keys(found).length) { profAiStatus.textContent = t("settings.profAi.bad"); return; }
    const before = readProfile();
    const changed = PROF_FIELDS.filter((k) => k in found && found[k] !== before[k].replace(/\s+/g, " ").trim());
    fillProfile({ ...before, ...Object.fromEntries(changed.map((k) => [k, found[k]])) });
    profStatus.textContent = "";
    profAiStatus.textContent = changed.length ? t("settings.profAi.applied", { f: changed.map((k) => PROFILE_LABELS[k]).join(", ") }) : t("settings.profAi.same");
  };

  /* ---------- Ernährungsziel (M1, nur dieses Gerät) ---------- */
  const goalStatus = container.querySelector("#goal-status");
  const fillGoal = (g) => {
    container.querySelector("#goal-preset").value = g.preset;
    container.querySelector("#goal-kcal").value = g.dailyKcal ?? "";
    container.querySelector("#goal-protein").value = g.dailyProtein ?? "";
  };
  getNutritionGoal().then(fillGoal);
  container.querySelector("#goal-save").onclick = async () => {
    const input = {
      preset: container.querySelector("#goal-preset").value,
      dailyKcal: container.querySelector("#goal-kcal").value,
      dailyProtein: container.querySelector("#goal-protein").value,
    };
    const err = goalRangeErrors(input);
    if (err.dailyKcal || err.dailyProtein) {
      const hints = [];
      if (err.dailyKcal) hints.push(t("settings.goalKcalRange", { min: KCAL_RANGE[0], max: KCAL_RANGE[1] }));
      if (err.dailyProtein) hints.push(t("settings.goalProteinRange", { min: PROTEIN_RANGE[0], max: PROTEIN_RANGE[1] }));
      goalStatus.textContent = hints.join(" · ");
      return;
    }
    fillGoal(await setNutritionGoal(input));
    goalStatus.textContent = t("settings.goalSaved");
  };
  container.querySelector("#goal-reset").onclick = async () => {
    fillGoal(await resetNutritionGoal());
    goalStatus.textContent = t("settings.goalResetDone");
  };

  /* ---------- Assistenten-Anweisungen (Q4.2) ---------- */
  const instrText = container.querySelector("#instr-text");
  const instrStatus = container.querySelector("#instr-status");
  const instrWarn = container.querySelector("#instr-warn");
  const showInstr = (text, msg) => {
    dropCopyBox(instrStatus);
    instrText.value = text;
    instrWarn.style.display = "none";
    instrStatus.textContent = msg;
  };
  getInstructions().then((text) => { instrText.value = text; });
  const saveInstr = async (text) => {
    const empty = text.trim() === ""; // leer = Reset: der Assistent läuft nie ohne Anweisungen
    showInstr(await setInstructions(text), t(empty ? "settings.instrResetDone" : "settings.instrSaved"));
  };
  container.querySelector("#instr-save").onclick = async () => {
    const text = instrText.value;
    const missing = text.trim() === "" ? [] : missingVariables(text);
    if (!missing.length) { await saveInstr(text); return; }
    container.querySelector("#instr-warn-text").textContent = t("settings.instrMissing", { vars: missing.map((v) => "{" + v + "}").join(", ") });
    instrWarn.style.display = "";
    instrStatus.textContent = "";
  };
  container.querySelector("#instr-addback").onclick = () => saveInstr(addBackVariables(instrText.value, missingVariables(instrText.value)));
  container.querySelector("#instr-anyway").onclick = () => saveInstr(instrText.value);
  container.querySelector("#instr-copy").onclick = () => copyText(instructionsForAi(instrText.value), instrStatus);
  container.querySelector("#instr-reset").onclick = async () => {
    if (!(await askConfirm(t("settings.instrReset") + "?", { ok: t("common.reset"), danger: true }))) return;
    showInstr(await resetInstructions(), t("settings.instrResetDone"));
  };
}

/* ---------- Verbindung (auch als Schritt der Tour, #201) ---------- */
export function connectionHtml() {
  return `<div id="ai-conn-body"></div>
        <p class="set-note" id="key-status" role="status"></p>
        <p class="set-note">🔒 ${t("aiSet.privacy")}</p>`;
}

/** onChange läuft, wenn ein Schlüssel verbunden oder entfernt wurde; onBusy(true/false) um den Schlüssel-Test herum. */
export function wireConnection(container, { onChange, onBusy } = {}) {
  const body = container.querySelector("#ai-conn-body");
  const status = container.querySelector("#key-status");
  const active = container.querySelector("#ai-active");
  let attempt = 0; // jeder Neuaufbau (Abbrechen, Entfernen) macht einen laufenden Test ungültig

  function paint({ editing = false } = {}) {
    attempt++;
    const connected = gate.isPremium();
    if (active) active.hidden = !connected; // in der Tour gibt es nur das Formular
    if (connected && !editing) {
      body.innerHTML = `
        <p class="set-status" id="key-stored">✓ ${esc(t("aiSet.stored", { k: maskKey(gate.getKey()) }))}</p>
        <div class="btn-row">
          <button class="btn-sec" id="key-test">${t("aiSet.retest")}</button>
          <button class="btn-sec" id="key-change">${t("aiSet.change")}</button>
          <button class="btn-sec btn-del" id="key-del">${t("common.remove")}</button>
        </div>`;
      body.querySelector("#key-test").onclick = (e) => retest(e.currentTarget);
      body.querySelector("#key-change").onclick = () => { status.textContent = ""; paint({ editing: true }); body.querySelector("#set-key").focus(); };
      body.querySelector("#key-del").onclick = async () => {
        if (!(await askConfirm(t("aiSet.removeConfirm"), { ok: t("common.remove"), danger: true }))) return;
        gate.clearKey();
        paint();
        if (onChange) onChange();
        status.textContent = t("aiSet.removed");
      };
      return;
    }
    const steps = connected ? "" : `
        <p class="set-note">${t("aiSet.intro")}</p>
        <ol class="set-steps"><li>${t("aiSet.step1")}</li><li>${t("aiSet.step2")}</li><li>${t("aiSet.step3")}</li></ol>`;
    body.innerHTML = `${steps}
        <p><a href="${CONSOLE_URL}" target="_blank" rel="noopener">${t("aiSet.stepLink")}</a></p>
        <form id="key-form">
          <label for="set-key" class="set-label">${t("aiSet.keyLabel")}</label>
          <div style="display:flex;gap:8px">
            <input class="f" id="set-key" type="password" placeholder="sk-ant-…" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1" />
            <button type="button" class="btn-sec" id="key-toggle" aria-pressed="false" aria-label="${esc(t("aiSet.show"))}" title="${esc(t("aiSet.show"))}">👁</button>
          </div>
          <div class="btn-row">
            <button class="btn-primary" id="key-save" type="submit">${t("aiSet.connect")}</button>
            ${connected ? `<button type="button" class="btn-sec" id="key-cancel">${t("common.cancel")}</button>` : ""}
          </div>
        </form>`;
    const input = body.querySelector("#set-key");
    body.querySelector("#key-toggle").onclick = (e) => {
      input.type = input.type === "password" ? "text" : "password";
      e.currentTarget.setAttribute("aria-pressed", String(input.type === "text"));
    };
    const cancel = body.querySelector("#key-cancel");
    if (cancel) cancel.onclick = () => { status.textContent = ""; paint(); };
    body.querySelector("#key-form").onsubmit = (e) => { e.preventDefault(); connect(input, body.querySelector("#key-save")); };
  }

  /**
   * Ein Schritt: testen und speichern. Ein gespeicherter Schlüssel wird nur durch einen erfolgreich getesteten
   * ersetzt; bei der ersten Einrichtung darf offline/überlastet auch ungetestet gespeichert werden.
   */
  async function connect(input, btn) {
    const key = input.value.trim();
    if (!key) { status.textContent = t("aiSet.none"); return; }
    if (!gate.looksLikeKey(key) && !(await askConfirm(t("aiSet.keyWeird"), { ok: t("aiSet.connect") }))) return;
    // Gekürzt kopierte Schlüssel („sk-ant-…abcd“) passen in keinen HTTP-Header und sähen sonst wie „offline“ aus.
    if (!/^[\x21-\x7e]+$/.test(key)) { status.textContent = t("aiSet.badChars"); return; }
    btn.disabled = true;
    status.textContent = t("aiSet.testing");
    if (onBusy) onBusy(true);
    const mine = attempt;
    let msg = t("aiSet.saved"), err = null;
    try { await testKey(key, gate.getModel()); } catch (e) { err = e; }
    if (onBusy) onBusy(false);
    if (mine !== attempt || !btn.isConnected) return; // inzwischen abgebrochen oder Ansicht verlassen
    if (err) {
      if (err.kind === "auth" || err.status === 403 || gate.isPremium()) {
        status.textContent = t("aiSet.notSaved", { e: aiErrorText(err) });
        btn.disabled = false;
        return;
      }
      msg = t("aiSet.savedUntested", { e: aiErrorText(err) }); // offline/überlastet sagt nichts über den Schlüssel
    }
    gate.setKey(key);
    paint();
    if (onChange) onChange();
    status.textContent = msg;
  }

  async function retest(btn) {
    btn.disabled = true;
    status.textContent = t("aiSet.testing");
    try {
      const res = await testKey(gate.getKey(), gate.getModel());
      status.textContent = t("aiSet.ok", { m: res.displayName });
    } catch (err) { status.innerHTML = aiErrorHtml(err); }
    btn.disabled = false;
  }

  paint();
}

/* ---------- Kosten (v2.16, Q3) ---------- */
function wireUsage(container) {
  const status = container.querySelector("#usage-status");
  const paint = () => {
    const log = getUsageLog();
    const month = spendOfMonth(log);
    container.querySelector("#usage-month").textContent = t("aiSet.spendMonth", { usd: usd(month.cost), n: month.calls });
    const over = container.querySelector("#usage-over");
    over.hidden = !month.over;
    over.textContent = month.over ? t("aiSet.spendOver", { limit: usd(month.limit) }) : "";
    container.querySelector("#usage-box").innerHTML = usageTableHtml(summarizeUsage(log));
  };
  paint();
  const limit = container.querySelector("#usage-limit");
  limit.value = getLimit() || "";
  limit.onchange = () => {
    // Unlesbare Eingabe liefert value "" und würde sonst als „keine Warnung“ gespeichert.
    const ok = !limit.validity.badInput && setLimit(limit.value);
    if (ok) limit.value = getLimit() || "";
    container.querySelector("#usage-limit-status").textContent = !ok ? t("aiSet.limitBad", { max: MAX_LIMIT.toLocaleString(LOCALE) })
      : getLimit() ? t("aiSet.limitSaved", { limit: usd(getLimit()) }) : t("aiSet.limitSavedOff");
    paint();
  };
  container.querySelector("#usage-copy").onclick = async () => {
    const log = getUsageLog();
    const json = JSON.stringify({ build: BUILD, summary: summarizeUsage(log), log }, null, 1);
    await copyText(json, status, t("settings.usageCopied"));
  };
  container.querySelector("#usage-clear").onclick = async () => {
    if (!(await askConfirm(t("settings.usageClearConfirm"), { ok: t("common.delete"), danger: true }))) return;
    clearUsage(); paint(); dropCopyBox(status); status.textContent = "";
  };
}

/** Verbrauchs-Übersicht: eine Zeile pro Aktion + Summe. „aus Cache“ = Anteil der Eingabe, der
 *  aus dem Prompt-Cache gelesen wurde (zeigt, ob Q2 greift). */
function usageTableHtml(sum) {
  if (!sum.total.calls) return `<p class="set-note">${t("settings.usageEmpty")}</p>`;
  const n = (x) => Math.round(x).toLocaleString(LOCALE);
  const pct = (r) => { const all = r.in + r.cr + r.cw; return all ? Math.round((r.cr / all) * 100) + " %" : "–"; };
  const label = (a) => { const k = "settings.usageAct." + a.replace(/\./g, "_"); const v = t(k); return v === k ? a : v; };
  const row = (r, name) => `<tr><td>${esc(name)}</td><td class="n">${r.calls}</td><td class="n">${n(r.avgIn)} / ${n(r.avgOut)}</td><td class="n">${pct(r)}</td><td class="n">${r.cost < 0.1 ? r.cost.toFixed(4) : r.cost.toFixed(2)}</td></tr>`;
  return `<table class="usage-table">
    <thead><tr><th>${t("settings.usageColAction")}</th><th class="n">${t("settings.usageColCalls")}</th><th class="n">${t("settings.usageColAvg")}</th><th class="n">${t("settings.usageColCache")}</th><th class="n">${t("settings.usageColCost")}</th></tr></thead>
    <tbody>${sum.rows.map((r) => row(r, label(r.action))).join("")}</tbody>
    <tfoot>${row(sum.total, t("settings.usageTotal"))}</tfoot>
  </table>
  <p class="set-note">${t("settings.usageSince", { d: esc(shortDate(sum.since, true)) })}</p>`;
}
