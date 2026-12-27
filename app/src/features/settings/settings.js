// settings.js — Einstellungen (#/settings).
// 🔑 KI (Status, Details in aiSettings.js) · ☁️ Drive · 📚 Rezepte sichern/importieren (+ Umzug) ·
// 🥫 Lager-Link · 🎨 Design · ℹ️ Features & Versionen.

import { state, applySynced, getStoredRecipes } from "../../store.js";
import { askConfirm, showNotice } from "../../ui/dialog.js";
import * as drive from "../../data/drive.js";
import * as sync from "../../data/sync.js";
import { getTheme, setTheme } from "../../data/settings.js";
import { copyExport, exportFile } from "../cookbook/export.js";
import { pickAndImport } from "../cookbook/importFile.js";
import { aiStatusHtml } from "./aiSettings.js";
import * as gate from "../../ai/gate.js";
import { appHeader, wireHeader } from "../../ui/helpers.js";
import { moveCardHtml, wireMove } from "./move.js";
import { householdCardHtml, wireHousehold } from "./household.js";
import { dailyOn, setDailyOn } from "../longevity/daily.js";
import { navigate } from "../../router.js";
import { BUILD } from "../../version.js";
import { t } from "../../i18n.js";

export function renderSettings(container) {
  container.innerHTML = `
    ${appHeader({ icon: "⚙️", title: t("settings.title"), source: "settings" })}
    <main class="app-main">

      <div class="card set-card" id="ai-card">
        <h3>${t("aiSet.heading")}</h3>
        ${aiStatusHtml()}
        <button class="${gate.isPremium() ? "btn-sec" : "btn-primary"}" id="open-ai" style="width:100%">${t(gate.isPremium() ? "aiSet.open" : "aiSet.setup")}</button>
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

      <div class="card set-card" id="data-card">
        <h3>${t("settings.data.heading")}</h3>
        <p class="set-note">${t("settings.data.note")}</p>
        <button class="btn-sec data-row" id="data-import"><span>📥 ${t("nav.importFile")}</span><small>${t("settings.data.importNote")}</small></button>
        <button class="btn-sec data-row" id="data-export"><span>📦 ${t("nav.exportFile")}</span><small>${t("settings.data.exportNote")}</small></button>
        <button class="btn-sec data-row" id="data-md"><span>⬇️ ${t("nav.export")}</span><small>${t("settings.data.mdNote")}</small></button>
${moveCardHtml()}
      </div>

      ${householdCardHtml()}

      <div class="card set-card">
        <h3>${t("settings.lagerHeading")}</h3>
        <p class="set-note">${t("settings.lagerNote")}</p>
        <button class="btn-sec" id="open-lager" style="width:100%">${t("settings.lagerOpen")}</button>
      </div>

      <div class="card set-card">
        <h3>${t("settings.themeHeading")}</h3>
        <label class="check"><input type="radio" name="set-theme" value="system"/> ${t("settings.themeSystem")}</label>
        <label class="check"><input type="radio" name="set-theme" value="light"/> ${t("settings.themeLight")}</label>
        <label class="check"><input type="radio" name="set-theme" value="dark"/> ${t("settings.themeDark")}</label>
      </div>

      <div class="card set-card">
        <h3>🌱 ${t("longevity.daily.title")}</h3>
        <label class="check"><input type="checkbox" id="set-daily" ${dailyOn() ? "checked" : ""}/> ${t("longevity.daily.setting")}</label>
      </div>

      <div class="card set-card">
        <h3>${t("settings.aboutHeading")}</h3>
        <p class="set-note">${t("settings.aboutLine", { b: BUILD, n: state.recipes.length, src: state.meta?.source === "drive" ? t("settings.srcDrive") : t("settings.srcLocal") })}</p>
        <button class="btn-sec" id="open-guide" style="width:100%;margin-top:6px">${t("settings.guideBtn")}</button>
        <button class="btn-sec" id="open-feedback" style="width:100%;margin-top:8px">💬 ${t("nav.feedback")}</button>
      </div>

    </main>`;

  wireHeader(container, "settings");
  container.querySelector("#open-lager").onclick = () => navigate("lager");
  container.querySelector("#open-guide").onclick = () => navigate("guide");
  container.querySelector("#open-feedback").onclick = () => navigate("feedback");

  container.querySelector("#set-daily").onchange = (e) => setDailyOn(e.target.checked);
  container.querySelector("#open-ai").onclick = () => navigate("ai-settings");

  /* ---------- Rezepte sichern & importieren ---------- */
  container.querySelector("#data-import").onclick = () => pickAndImport();
  container.querySelector("#data-export").onclick = () => exportFile(getStoredRecipes()).catch((e) => showNotice(e.message));
  container.querySelector("#data-md").onclick = () => copyExport(getStoredRecipes());

  /* ---------- Drive ---------- */
  const driveStatus = container.querySelector("#drive-status");
  const paintDrive = () => {
    driveStatus.textContent = state.signedIn ? t("settings.driveConnected", { s: sync.getStatus() || "ok" }) : t("settings.driveNot");
    container.querySelector("#drive-connect").style.display = state.signedIn ? "none" : "";
    container.querySelector("#drive-sync").style.display = state.signedIn ? "" : "none";
    container.querySelector("#drive-disconnect").style.display = state.signedIn ? "" : "none";
  };
  paintDrive();
  container.querySelector("#drive-connect").onclick = () => drive.login().catch((e) => showNotice(e.message));
  container.querySelector("#drive-sync").onclick = async (e) => {
    const btn = e.currentTarget; // nach dem await ist e.currentTarget null
    btn.disabled = true;
    applySynced(await sync.syncWithDrive());
    btn.disabled = false; paintDrive();
  };
  container.querySelector("#drive-disconnect").onclick = async () => {
    if (!(await askConfirm(t("settings.driveConfirmDisconnect"), { ok: t("common.disconnect"), danger: true }))) return;
    drive.logout(); paintDrive();
  };
  // Abmelden beim Verlassen der Route (Router ruft die Rückgabe auf). Vorher blieben die Listener
  // hängen: paintDrive() lief nach dem Verlassen auf fremdem DOM, warf — und brach jedes spätere
  // Speichern ab („Speichern fehlgeschlagen“, Drive-Push nie ausgeführt). Gefunden von der E2E-Suite.
  const offAuth = drive.onAuthChange(paintDrive);
  const offStatus = sync.onStatus(paintDrive);

  /* ---------- Umzug auf die neue Adresse (P5, #108) ---------- */
  wireMove(container);
  wireHousehold(container);

  /* ---------- Theme ---------- */
  getTheme().then((th) => {
    const r = container.querySelector(`input[name="set-theme"][value="${th}"]`);
    if (r) r.checked = true;
  });
  container.querySelectorAll('input[name="set-theme"]').forEach((r) => { r.onchange = () => setTheme(r.value); });

  return () => { offAuth(); offStatus(); };
}
