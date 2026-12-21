// errorText.js — KI-Fehler → Text in der App-Sprache. client.js wirft AiError mit einer Art (`kind`);
// was der Nutzer liest, steht nur hier bzw. in i18n (errors.*).

import { AiError } from "./client.js";
import { esc } from "../ui/helpers.js";
import { t } from "../i18n.js";

const KNOWN = ["nokey", "offline", "auth", "ratelimit", "overloaded", "refusal", "credit"];
const BILLING_URL = "https://platform.claude.com/settings/billing";

/** Klartext (für alert / textContent). Unbekannte API-Fehler behalten ihr technisches Detail. */
export function aiErrorText(e) {
  if (!(e instanceof AiError)) return (e && e.message) || t("errors.unknown");
  return KNOWN.includes(e.kind) ? t("errors." + e.kind) : t("errors.api", { e: e.message });
}

/** HTML (escaped) mit dem Link, der das Problem löst: Schlüssel → KI-Einstellungen, Guthaben → Konto. */
export function aiErrorHtml(e) {
  const kind = e instanceof AiError ? e.kind : "";
  const link = kind === "auth" || kind === "nokey" ? ` <a href="#/ai-settings">${t("aiSet.title")}</a>`
    : kind === "credit" ? ` <a href="${BILLING_URL}" target="_blank" rel="noopener">${t("errors.creditLink")}</a>` : "";
  return `⚠️ ${esc(aiErrorText(e))}${link}`;
}
