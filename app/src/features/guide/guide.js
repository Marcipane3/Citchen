// guide.js — ℹ️ Features & Versionen (#/guide). In-App-Übersicht, aus den
// Einstellungen geöffnet. Reines HTML (kein Markdown), i18n-fähig.

import { esc, appHeader, wireHeader, buildLine } from "../../ui/helpers.js";
import { navigate } from "../../router.js";
import { BUILD } from "../../version.js";
import { APP_VERSION, CHANGELOG } from "../../version.js";
import { t } from "../../i18n.js";
import { showTour } from "../onboarding/tour-steps.js";

const FEATURES = ["cookbook", "capture", "cooking", "planner", "shopping", "lager", "ai"];

export function renderGuide(container) {
  container.innerHTML = `
    ${appHeader({
      left: `<button class="icon-btn" id="backBtn" aria-label="${t("common.back")}" title="${t("common.back")}">←</button>`,
      title: t("guide.title"),
      sub: `${t("guide.version", { v: APP_VERSION })} · ${t("guide.updated", { d: BUILD.slice(0, 10) })}`,
      source: "settings",
    })}
    <main class="app-main">
      <button class="btn-primary" id="guide-tour" style="width:100%;margin-bottom:14px">🧭 ${t("tour.show")}</button>
      ${FEATURES.map((f) => `
        <div class="guide-feat">
          <div class="gf-t">${t("guide.feats." + f + "T")}</div>
          <div class="gf-b">${t("guide.feats." + f + "B")}</div>
        </div>`).join("")}

      <div class="card set-card">
        <h3>${t("guide.changelogHeading")}</h3>
        <ul class="guide-changelog">
          ${CHANGELOG.map((c) => `<li><strong>${esc(c.v)}</strong> — ${esc(c.txt)}</li>`).join("")}
        </ul>
      </div>
    </main>
    ${buildLine()}`;

  container.querySelector("#backBtn").onclick = () => navigate("settings");
  container.querySelector("#guide-tour").onclick = showTour;
  wireHeader(container, "settings");
}
