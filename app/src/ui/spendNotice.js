// spendNotice.js — Hinweis über jeder Ansicht, wenn die KI-Ausgaben den Warnbetrag erreichen (US-12).
// Bleibt stehen, bis er geschlossen wird: der Aufruf endet oft, während niemand hinsieht.

import { t } from "../i18n.js";
import { esc } from "./helpers.js";
import { navigate } from "../router.js";

export function showSpendNotice({ cost, limit }) {
  document.querySelector(".spend-notice")?.remove();
  const el = document.createElement("div");
  el.className = "snack spend-notice";
  el.setAttribute("role", "status");
  el.innerHTML = `<span class="snack-txt">${esc(t("aiSet.noticeText", { usd: cost.toFixed(2), limit: limit.toFixed(2) }))}</span>
    <button type="button" class="spend-open">${esc(t("aiSet.noticeOpen"))}</button>
    <button type="button" class="spend-close" aria-label="${esc(t("common.close"))}">✕</button>`;
  document.body.append(el);
  el.querySelector(".spend-open").onclick = () => { el.remove(); navigate("ai-settings"); };
  el.querySelector(".spend-close").onclick = () => el.remove();
}
