// menu.js — ☰ Navigations-Sheet für die Nebenbereiche. Die 5 Hauptbereiche stehen seit J2
// in der Tab-Leiste unten (ui/tabs.js) und werden hier bewusst NICHT doppelt geführt.
// Import/Export und „Features & Versionen“ liegen in den Einstellungen.

import { state } from "../store.js";
import * as drive from "../data/drive.js";
import { openSheet } from "../ui/sheet.js";
import { showNotice } from "../ui/dialog.js";
import { navigate } from "../router.js";
import { t } from "../i18n.js";
import { showTour } from "./onboarding/tour-steps.js";

export const ITEMS = [
  { go: "capture", icon: "📸", k: "nav.capture" },
  { go: "longevity", icon: "🌱", k: "nav.longevity" },
  { go: "settings", icon: "⚙️", k: "nav.settings" },
  { go: "feedback", icon: "💬", k: "nav.feedback" },
];

export function openMenu(current) {
  const driveItem = state.signedIn
    ? `<button class="menu-item" disabled style="opacity:.7">☁️ ${t("nav.driveConnected")}<span class="soon">${t("nav.driveSyncActive")}</span></button>`
    : `<button class="menu-item" data-go="__login">☁️ ${t("nav.driveConnect")}</button>`;

  const html = `
    <div class="sheet-head"><span class="cat-label">${t("common.menu")}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    ${ITEMS.map((it) => `
      <button class="menu-item ${current === it.go ? "on" : ""}" data-go="${it.go}"${current === it.go ? ' aria-current="page"' : ""}>
        ${it.icon} ${t(it.k)}
      </button>`).join("")}
    ${driveItem}
    <button class="menu-item" data-go="__tour">🧭 ${t("tour.show")}</button>
  `;
  const { el, close } = openSheet(html);
  el.querySelectorAll(".menu-item:not([disabled])").forEach((b) => {
    b.onclick = () => {
      const go = b.dataset.go;
      close();
      if (go === "__login") drive.login().catch((e) => showNotice(e.message));
      else if (go === "__tour") showTour();
      else navigate(go);
    };
  });
}
