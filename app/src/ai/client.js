// client.js — Einzige Stelle, die die Anthropic-API aufruft (BYOK, direkt
// aus dem Browser; kein SDK, kein Backend). Schlüssel kommt aus gate.js und
// wird ausschließlich als x-api-key-Header an api.anthropic.com gesendet.
// Browser-Direktzugriff erfordert den Header
// "anthropic-dangerous-direct-browser-access: true" (CORS-Opt-in der API).

import { getKey, getModel } from "./gate.js";
import { TASKS, CHAT_MODELS, VISION_MODEL, FALLBACK_BETA } from "./models.js";
import { normalizeUsage, addUsage, recordUsage } from "./usage.js";

const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";

// Vision-Aufgaben (Foto-/Kühlschrank-Scan) laufen über eine feste Aufgabe aus models.js
// (`task: "capture"` / `"fridge"`), unabhängig von der Textmodell-Wahl des Nutzers.
export { VISION_MODEL };
// Server-Tool für URL-Import: Anthropic holt die Seite serverseitig (kein CORS).
export const WEB_FETCH_TOOL = { type: "web_fetch_20260209", name: "web_fetch", max_uses: 3 };

export class AiError extends Error {
  constructor(msg, kind, status = 0) { super(msg); this.kind = kind; this.status = status; } // "nokey"|"offline"|"auth"|"ratelimit"|"overloaded"|"refusal"|"credit"|"api"; UI-Text: errorText.js
}

function headers(key, beta = "") {
  const h = {
    "Content-Type": "application/json",
    "x-api-key": key,
    "anthropic-version": API_VERSION,
    "anthropic-dangerous-direct-browser-access": "true",
  };
  if (beta) h["anthropic-beta"] = beta;
  return h;
}

/**
 * Pur & testbar: der Anfrage-Body. Mit `task` (models.TASKS) kommen Modell, Effort, Token-Limit
 * und Fallback aus der Konfiguration; sonst das gewählte Textmodell mit seiner Konfiguration aus
 * models.CHAT_MODELS (effort, Token-Boden, Fallback nur wo das Modell ihn kennt).
 * cacheSystem (Q2): der System-Prompt wird als Block mit cache_control gesendet → Folge-Anfragen
 * mit demselben Prompt lesen ihn aus dem Cache (~10 % des Preises). Unter der Mindestlänge des
 * Modells cached die API still nicht — kein Fehler.
 */
export function buildRequest({ system, messages, maxTokens = 4096, model = null, tools = null, task = null, cacheSystem = false }) {
  const taskCfg = task ? TASKS[task] : null;
  if (task && !taskCfg) throw new Error(`Unbekannte KI-Aufgabe: ${task}`);
  const id = (taskCfg && taskCfg.model) || model || getModel();
  const chatCfg = taskCfg ? null : CHAT_MODELS.find((m) => m.id === id) || null;
  const cfg = taskCfg || chatCfg;
  const body = {
    model: id,
    max_tokens: taskCfg ? taskCfg.maxTokens : Math.max(maxTokens, (chatCfg && chatCfg.maxTokens) || 0),
    system: system ? (cacheSystem ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] : system) : undefined,
    messages,
    tools: tools || undefined,
  };
  if (cfg && cfg.effort) body.output_config = { effort: cfg.effort };
  if (cfg && cfg.fallback) body.fallbacks = "default";
  return { body, beta: cfg && cfg.fallback ? FALLBACK_BETA : "" };
}

async function throwForStatus(r) {
  let detail = "";
  try { detail = (await r.json())?.error?.message || ""; } catch (e) { /* egal */ }
  if (r.status === 401) throw new AiError("API key is invalid or was revoked. Check it in the settings.", "auth");
  if (r.status === 429) throw new AiError("Rate limit reached — wait a moment and try again.", "ratelimit");
  if (r.status === 529) throw new AiError("The Anthropic API is overloaded — try again in a moment.", "overloaded");
  // Guthaben leer: die API meldet das als 400/402 mit „credit balance“ im Text.
  if (r.status === 402 || /credit balance/i.test(detail)) throw new AiError("No credit left on the Anthropic account.", "credit");
  throw new AiError(`HTTP ${r.status}${detail ? ": " + detail : ""}`, "api", r.status);
}

/**
 * Eine Messages-Anfrage. messages = [{role, content}], system optional,
 * tools optional (z.B. WEB_FETCH_TOOL). Bei Server-Tools wird pause_turn
 * automatisch fortgesetzt (max. 4 Runden). Gibt den finalen Text zurück.
 * action (Q3): Name fürs Verbrauchsprotokoll ("assistant", "capture.photo", …) — der summierte
 * `usage` aller Runden wird lokal protokolliert, auch wenn die Antwort danach nicht passt.
 */
export async function complete({ system, messages, maxTokens = 4096, model = null, tools = null, task = null, cacheSystem = false, action = "other" }) {
  const key = getKey();
  if (!key) throw new AiError("No API key saved (Settings → AI).", "nokey");
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new AiError("Offline — AI needs an internet connection.", "offline");
  }

  const convo = messages.slice();
  const { body, beta } = buildRequest({ system, messages: convo, maxTokens, model, tools, task, cacheSystem });
  let data = null;
  let used = normalizeUsage(null);
  try {
    for (let round = 0; round < 4; round++) {
      let r;
      try {
        r = await fetch(API_URL, { method: "POST", headers: headers(key, beta), body: JSON.stringify(body) });
      } catch (e) {
        throw new AiError("No connection to the Anthropic API (offline or blocked).", "offline");
      }
      if (!r.ok) await throwForStatus(r);
      data = await r.json();
      used = addUsage(used, normalizeUsage(data.usage));

      // Server-Tool (web_fetch) hat das Iterationslimit erreicht → fortsetzen.
      if (data.stop_reason === "pause_turn") {
        convo.push({ role: "assistant", content: data.content });
        continue;
      }
      break;
    }
  } finally {
    // Abgerechnet wird auch eine Ablehnung und jede Runde vor einem Abbruch → immer protokollieren.
    // Bei Fallback antwortet ggf. ein anderes Modell (data.model) — dessen Preis zählt.
    if (data) recordUsage({ action, model: data.model || body.model, usage: used });
  }

  if (data.stop_reason === "refusal") {
    throw new AiError("The AI declined this request. Word it differently or try another source.", "refusal");
  }
  // Antwort nach Block-Typ lesen: Sonnet kann leere thinking-Blöcke voranstellen.
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  return { text, usage: used, stopReason: data.stop_reason };
}

/** Baut einen User-Turn mit Bild-Blöcken + Text (Vision). images = [base64Jpeg]. */
export function visionMessage(images, text) {
  const content = images.map((b64) => ({
    type: "image",
    source: { type: "base64", media_type: "image/jpeg", data: b64 },
  }));
  content.push({ type: "text", text });
  return { role: "user", content };
}

/** Blob → reiner base64-String (ohne data:-Präfix). */
export function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => res(String(fr.result).split(",")[1] || "");
    fr.readAsDataURL(blob);
  });
}

/**
 * Schlüssel testen + Modellfähigkeiten prüfen (Models-API).
 * Gibt { ok, vision } zurück oder wirft AiError.
 */
export async function testKey(key, modelId) {
  let r;
  try {
    r = await fetch(`https://api.anthropic.com/v1/models/${encodeURIComponent(modelId || getModel())}`, {
      headers: headers(key || getKey()),
    });
  } catch (e) {
    throw new AiError("Keine Verbindung zur Anthropic-API.", "offline");
  }
  if (!r.ok) await throwForStatus(r);
  const m = await r.json();
  const vision = !!(m.capabilities && m.capabilities.image_input && m.capabilities.image_input.supported);
  return { ok: true, vision, displayName: m.display_name || m.id };
}
