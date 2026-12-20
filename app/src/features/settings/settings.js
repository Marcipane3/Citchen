// settings.js — Einstellungen (#/settings). Frei nutzbar, schaltet Premium frei.
// 🔑 KI (BYOK) · 🥫 Lager-Link · ☁️ Drive · 🎨 Design · 🌍 Sprache · ℹ️ Guide.

import { state, applySynced } from "../../store.js";
import * as gate from "../../ai/gate.js";
import { testKey, AiError } from "../../ai/client.js";
import { getUsageLog, summarizeUsage, clearUsage } from "../../ai/usage.js";
import * as drive from "../../data/drive.js";
import * as sync from "../../data/sync.js";
import { getTheme, setTheme, getProfile, setProfile, resetProfile, getInstructions, setInstructions, resetInstructions, getNutritionGoal, setNutritionGoal, resetNutritionGoal } from "../../data/settings.js";
import { GOAL_PRESETS, KCAL_RANGE, PROTEIN_RANGE, goalRangeErrors } from "../../data/nutritionGoal.js";
import { TEMPLATE_VARIABLES, missingVariables, addBackVariables, appendedFixedPart } from "../../ai/prompts.js";
import { esc, appHeader, wireHeader } from "../../ui/helpers.js";
import { moveCardHtml, wireMove } from "./move.js";
import { navigate } from "../../router.js";
import { BUILD } from "../../version.js";
import { t, LANGS, getLang, setLang } from "../../i18n.js";

export function renderSettings(container) {
  container.innerHTML = `
    ${appHeader({ icon: "⚙️", title: t("settings.title"), source: "settings" })}
    <main class="app-main">

      <div class="card set-card">
        <h3>${t("settings.aiHeading")}</h3>
        <p class="set-note">${t("settings.aiNote")}</p>
        <label>${t("settings.apiKey")}</label>
        <div style="display:flex;gap:8px">
          <input class="f" id="set-key" type="password" placeholder="sk-ant-…" autocomplete="off" style="flex:1" />
          <button class="btn-sec" id="key-toggle" title="${t("settings.showKey")}">👁</button>
        </div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-primary" id="key-save">${t("settings.keySave")}</button>
          <button class="btn-sec" id="key-test">${t("settings.keyTest")}</button>
          <button class="btn-sec btn-del" id="key-del">${t("settings.keyRemove")}</button>
        </div>
        <p class="set-note" id="key-status"></p>
        <label style="margin-top:14px">${t("settings.model")}</label>
        ${gate.MODELS.map((m) => `
          <label class="check"><input type="radio" name="set-model" value="${m.id}" ${gate.getModel() === m.id ? "checked" : ""}/> ${esc(m.label)}</label>`).join("")}
        <label style="margin-top:14px">${t("settings.usageHeading")}</label>
        <p class="set-note">${t("settings.usageNote")}</p>
        <div id="usage-box"></div>
        <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
          <button class="btn-sec" id="usage-copy">${t("settings.usageCopy")}</button>
          <button class="btn-sec btn-del" id="usage-clear">${t("settings.usageClear")}</button>
        </div>
        <p class="set-note" id="usage-status"></p>
      </div>

      <div class="card set-card">
        <h3>${t("settings.lagerHeading")}</h3>
        <p class="set-note">${t("settings.lagerNote")}</p>
        <button class="btn-sec" id="open-lager" style="width:100%">${t("settings.lagerOpen")}</button>
      </div>

      <div class="card set-card" id="goal-card">
        <h3>${t("settings.goalHeading")}</h3>
        <p class="set-note">${t("settings.goalNote")}</p>
        <label for="goal-preset">${t("settings.goalPreset")}</label>
        <select class="f" id="goal-preset">${GOAL_PRESETS.map((p) => `<option value="${esc(p)}">${esc(t("settings.goalPresets." + p))}</option>`).join("")}</select>
        <label for="goal-kcal">${t("settings.goalKcal")}</label><input class="f" id="goal-kcal" type="number" inputmode="numeric" min="800" max="6000" step="1" />
        <label for="goal-protein">${t("settings.goalProtein")}</label><input class="f" id="goal-protein" type="number" inputmode="numeric" min="10" max="400" step="1" />
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-primary" id="goal-save">${t("settings.goalSave")}</button>
          <button class="btn-sec" id="goal-reset">${t("settings.goalReset")}</button>
        </div>
        <p class="set-note" id="goal-status"></p>
      </div>

      <div class="card set-card">
        <h3>${t("settings.profileHeading")}</h3>
        <p class="set-note">${t("settings.profileNote")}</p>
        <label>${t("settings.profileLevel")}</label><input class="f" id="prof-level" />
        <label>${t("settings.profileDiet")}</label><input class="f" id="prof-diet" />
        <label>${t("settings.profileServings")}</label><input class="f" id="prof-servings" />
        <div style="display:flex;gap:10px">
          <div style="flex:1"><label>${t("settings.profileWeekday")}</label><input class="f" id="prof-weekday" /></div>
          <div style="flex:1"><label>${t("settings.profileWeekend")}</label><input class="f" id="prof-weekend" /></div>
        </div>
        <label>${t("settings.profileShopping")}</label><input class="f" id="prof-shopping" />
        <label>${t("settings.profileEquipment")}</label><input class="f" id="prof-equipment" />
        <label>${t("settings.profileSpices")}</label><textarea class="f" id="prof-spices" rows="2"></textarea>
        <label>${t("settings.profileNotes")}</label><textarea class="f" id="prof-notes" rows="2"></textarea>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn-primary" id="prof-save">${t("settings.profileSave")}</button>
          <button class="btn-sec" id="prof-reset">${t("settings.profileReset")}</button>
        </div>
        <p class="set-note" id="prof-status"></p>
      </div>

      <div class="card set-card" id="instr-card">
        <h3>${t("settings.instrHeading")}</h3>
        <p class="set-note">${t("settings.instrNote")}</p>
        <textarea class="f" id="instr-text" rows="14" spellcheck="false" style="font-family:monospace;font-size:13px"></textarea>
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
          <button class="btn-sec" id="instr-reset">${t("settings.instrReset")}</button>
        </div>
        <p class="set-note" id="instr-status"></p>
      </div>

      <div class="card set-card">
        <h3>${t("settings.driveHeading")}</h3>
        <p class="set-note">${t("settings.driveNote")}</p>
        <p id="drive-status" style="font-weight:600;margin-bottom:10px"></p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn-primary" id="drive-connect">${t("settings.driveConnect")}</button>
          <button class="btn-sec" id="drive-sync">${t("settings.driveSync")}</button>
          <button class="btn-sec btn-del" id="drive-disconnect">${t("settings.driveDisconnect")}</button>
        </div>
      </div>
${moveCardHtml()}

      <div class="card set-card">
        <h3>${t("settings.langHeading")}</h3>
        <div class="lang-toggle">
          ${LANGS.map((l) => `<button class="lang-btn ${getLang() === l.code ? "on" : ""}" data-setlang="${l.code}"><span class="lang-flag">${l.flag}</span>${l.label}</button>`).join("")}
        </div>
      </div>

      <div class="card set-card">
        <h3>${t("settings.themeHeading")}</h3>
        <label class="check"><input type="radio" name="set-theme" value="system"/> ${t("settings.themeSystem")}</label>
        <label class="check"><input type="radio" name="set-theme" value="light"/> ${t("settings.themeLight")}</label>
        <label class="check"><input type="radio" name="set-theme" value="dark"/> ${t("settings.themeDark")}</label>
      </div>

      <div class="card set-card">
        <h3>${t("settings.aboutHeading")}</h3>
        <p class="set-note">${t("settings.aboutLine", { b: BUILD, n: state.recipes.length, src: state.meta?.source === "drive" ? t("settings.srcDrive") : t("settings.srcLocal") })}</p>
        <button class="btn-sec" id="open-guide" style="width:100%;margin-top:6px">${t("settings.guideBtn")}</button>
      </div>

    </main>`;

  wireHeader(container, "settings");
  container.querySelector("#open-lager").onclick = () => navigate("lager");
  container.querySelector("#open-guide").onclick = () => navigate("guide");

  /* ---------- Koch-Profil (A3) ---------- */
  const PROF_FIELDS = ["level", "diet", "servings", "weekday", "weekend", "shopping", "equipment", "spices", "notes"];
  const profStatus = container.querySelector("#prof-status");
  const fillProfile = (p) => PROF_FIELDS.forEach((k) => { const el = container.querySelector("#prof-" + k); if (el) el.value = p[k] || ""; });
  getProfile().then(fillProfile);
  container.querySelector("#prof-save").onclick = async () => {
    const p = {};
    PROF_FIELDS.forEach((k) => { p[k] = container.querySelector("#prof-" + k).value; });
    fillProfile(await setProfile(p));
    profStatus.textContent = t("settings.profileSaved");
  };
  container.querySelector("#prof-reset").onclick = async () => {
    if (!confirm(t("settings.profileReset") + "?")) return;
    fillProfile(await resetProfile());
    profStatus.textContent = t("settings.profileResetDone");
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
    instrText.value = text;
    instrWarn.style.display = "none";
    instrStatus.textContent = msg;
  };
  container.querySelector("#instr-fixed-text").textContent = appendedFixedPart();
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
  container.querySelector("#instr-reset").onclick = async () => {
    if (!confirm(t("settings.instrReset") + "?")) return;
    showInstr(await resetInstructions(), t("settings.instrResetDone"));
  };

  /* ---------- KI / Key ---------- */
  const keyInput = container.querySelector("#set-key");
  const keyStatus = container.querySelector("#key-status");
  if (gate.isPremium()) { keyInput.value = gate.getKey(); keyStatus.textContent = t("settings.keyActive"); }
  container.querySelector("#key-toggle").onclick = () => { keyInput.type = keyInput.type === "password" ? "text" : "password"; };
  container.querySelector("#key-save").onclick = () => {
    const k = keyInput.value.trim();
    if (k && !gate.looksLikeKey(k) && !confirm(t("settings.keyWeird"))) return;
    gate.setKey(k);
    keyStatus.textContent = k ? t("settings.keyStored") : t("settings.keyRemoved");
  };
  container.querySelector("#key-del").onclick = () => {
    gate.clearKey(); keyInput.value = ""; keyStatus.textContent = t("settings.keyRemoved");
  };
  container.querySelector("#key-test").onclick = async (e) => {
    const btn = e.currentTarget;
    const k = keyInput.value.trim() || gate.getKey();
    if (!k) { keyStatus.textContent = t("settings.keyNone"); return; }
    btn.disabled = true; keyStatus.textContent = t("settings.keyTesting");
    try {
      const res = await testKey(k, gate.getModel());
      keyStatus.textContent = t("settings.keyOk", { m: res.displayName, vision: res.vision ? t("settings.keyVision") : "" });
    } catch (err) {
      keyStatus.textContent = t("settings.keyBad", { e: err.message });
    }
    btn.disabled = false;
  };
  container.querySelectorAll('input[name="set-model"]').forEach((r) => { r.onchange = () => gate.setModel(r.value); });

  /* ---------- KI-Verbrauch (v2.16, Q3) ---------- */
  const usageBox = container.querySelector("#usage-box");
  const usageStatus = container.querySelector("#usage-status");
  const paintUsage = () => { usageBox.innerHTML = usageTableHtml(summarizeUsage(getUsageLog())); };
  paintUsage();
  container.querySelector("#usage-copy").onclick = async () => {
    const log = getUsageLog();
    const json = JSON.stringify({ build: BUILD, summary: summarizeUsage(log), log }, null, 1);
    try { await navigator.clipboard.writeText(json); usageStatus.textContent = t("settings.usageCopied"); }
    catch (e) { window.prompt(t("settings.usageCopy"), json); }
  };
  container.querySelector("#usage-clear").onclick = () => {
    if (!confirm(t("settings.usageClearConfirm"))) return;
    clearUsage(); paintUsage(); usageStatus.textContent = "";
  };

  /* ---------- Drive ---------- */
  const driveStatus = container.querySelector("#drive-status");
  const paintDrive = () => {
    driveStatus.textContent = state.signedIn ? t("settings.driveConnected", { s: sync.getStatus() || "ok" }) : t("settings.driveNot");
    container.querySelector("#drive-connect").style.display = state.signedIn ? "none" : "";
    container.querySelector("#drive-sync").style.display = state.signedIn ? "" : "none";
    container.querySelector("#drive-disconnect").style.display = state.signedIn ? "" : "none";
  };
  paintDrive();
  container.querySelector("#drive-connect").onclick = () => drive.login().catch((e) => alert(e.message));
  container.querySelector("#drive-sync").onclick = async (e) => {
    const btn = e.currentTarget; // nach dem await ist e.currentTarget null
    btn.disabled = true;
    applySynced(await sync.syncWithDrive());
    btn.disabled = false; paintDrive();
  };
  container.querySelector("#drive-disconnect").onclick = () => {
    if (!confirm(t("settings.driveConfirmDisconnect"))) return;
    drive.logout(); paintDrive();
  };
  // Abmelden beim Verlassen der Route (Router ruft die Rückgabe auf). Vorher blieben die Listener
  // hängen: paintDrive() lief nach dem Verlassen auf fremdem DOM, warf — und brach jedes spätere
  // Speichern ab („Speichern fehlgeschlagen“, Drive-Push nie ausgeführt). Gefunden von der E2E-Suite.
  const offAuth = drive.onAuthChange(paintDrive);
  const offStatus = sync.onStatus(paintDrive);

  /* ---------- Umzug auf die neue Adresse (P5, #108) ---------- */
  wireMove(container);

  /* ---------- Sprache ---------- */
  container.querySelectorAll("[data-setlang]").forEach((b) => {
    b.onclick = () => setLang(b.dataset.setlang); // löst Re-Render via onLangChange aus
  });

  /* ---------- Theme ---------- */
  getTheme().then((th) => {
    const r = container.querySelector(`input[name="set-theme"][value="${th}"]`);
    if (r) r.checked = true;
  });
  container.querySelectorAll('input[name="set-theme"]').forEach((r) => { r.onchange = () => setTheme(r.value); });

  return () => { offAuth(); offStatus(); };
}

/** Verbrauchs-Übersicht: eine Zeile pro Aktion + Summe. „aus Cache“ = Anteil der Eingabe, der
 *  aus dem Prompt-Cache gelesen wurde (zeigt, ob Q2 greift). */
function usageTableHtml(sum) {
  if (!sum.total.calls) return `<p class="set-note">${t("settings.usageEmpty")}</p>`;
  const n = (x) => Math.round(x).toLocaleString(getLang());
  const usd = (x) => (x < 0.1 ? x.toFixed(4) : x.toFixed(2));
  const pct = (r) => { const all = r.in + r.cr + r.cw; return all ? Math.round((r.cr / all) * 100) + " %" : "–"; };
  const label = (a) => { const k = "settings.usageAct." + a.replace(/\./g, "_"); const v = t(k); return v === k ? a : v; };
  const row = (r, name) => `<tr><td>${esc(name)}</td><td class="n">${r.calls}</td><td class="n">${n(r.avgIn)} / ${n(r.avgOut)}</td><td class="n">${pct(r)}</td><td class="n">${usd(r.cost)}</td></tr>`;
  return `<table class="usage-table">
    <thead><tr><th>${t("settings.usageColAction")}</th><th class="n">${t("settings.usageColCalls")}</th><th class="n">${t("settings.usageColAvg")}</th><th class="n">${t("settings.usageColCache")}</th><th class="n">${t("settings.usageColCost")}</th></tr></thead>
    <tbody>${sum.rows.map((r) => row(r, label(r.action))).join("")}</tbody>
    <tfoot>${row(sum.total, t("settings.usageTotal"))}</tfoot>
  </table>
  <p class="set-note">${t("settings.usageSince", { d: esc(new Date(sum.since).toLocaleDateString(getLang())) })}</p>`;
}
