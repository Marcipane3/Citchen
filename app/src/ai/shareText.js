// shareText.js — Koch-Profil und Anweisungen als Text für eine beliebige KI (Claude, ChatGPT …) und zurück.
// Pur, ohne DOM. Das Ernährungsziel ist bewusst nicht dabei: es geht nur an den eigenen Assistenten.

import { DEFAULT_PROFILE, TEMPLATE_VARIABLES } from "./prompts.js";

/** Feld → Beschriftung im Text. Beim Einlesen zählt nur, was so heißt. */
export const PROFILE_LABELS = Object.freeze({
  level: "Cooking level", diet: "Diet", servings: "Servings", weekday: "Weekdays", weekend: "Weekend",
  shopping: "Shopping", equipment: "Equipment", spices: "Spices", notes: "Notes",
});
const FIELDS = Object.keys(DEFAULT_PROFILE);
const EMPTY = "(empty)";
const MAX_FIELD = 600;
const FENCE = "```";

const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

/** Auftrag + Profil zum Kopieren: die KI fragt erst nach und gibt dann genau diese Zeilen zurück. */
export function profileForAi(profile) {
  const p = profile || {};
  return `I use a cookbook app with an AI assistant. The cook profile below goes along with every request, so the better it is, the better the suggestions. Help me improve it.

1. First ask me up to five short questions about what is missing or vague, for example who I cook for, allergies and dislikes, how much time I really have, and what I would like to cook more often. Then wait for my answers.
2. Rewrite the profile. Keep each line short and concrete, keep what still fits, and do not invent anything about me.
3. Give me the finished profile in one code block with exactly these ${FIELDS.length} lines and labels. Write ${EMPTY} where there is nothing to say.

${FENCE}
${FIELDS.map((k) => `${PROFILE_LABELS[k]}: ${oneLine(p[k]) || EMPTY}`).join("\n")}
${FENCE}`;
}

/** Auftrag + Assistenten-Anweisungen zum Kopieren. */
export function instructionsForAi(text) {
  return `Below are the instructions for the AI assistant in my cookbook app. Help me improve them.

1. First ask me up to three short questions about how the assistant should talk and what it should do differently. Then wait for my answers.
2. Rewrite the instructions. Keep them short. Keep the placeholders ${TEMPLATE_VARIABLES.map((v) => `{${v}}`).join(", ")} exactly as they are, each one once: the app replaces them with my data.
3. Do not add rules about JSON or the answer format, because the app adds those itself.
4. Give me the complete new instructions in one code block.

${FENCE}
${String(text ?? "").trim()}
${FENCE}`;
}

const LABEL_RE = new RegExp(
  `^[\\s>]*(?:[-*•]\\s+|\\d+[.)]\\s+)?[*_]*(${Object.values(PROFILE_LABELS).join("|")})[*_]*\\s*:[*_]*\\s*(.*)$`, "i");
const FIELD_OF = Object.fromEntries(FIELDS.map((k) => [PROFILE_LABELS[k].toLowerCase(), k]));

function readLines(text) {
  const out = {};
  let field = null;
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(LABEL_RE);
    if (m) { field = FIELD_OF[m[1].toLowerCase()]; out[field] = m[2].trim(); continue; }
    const line = raw.trim();
    if (!line || line.startsWith(FENCE)) { field = null; continue; } // Leerzeile beendet das Feld: danach kommt oft noch Geplauder
    if (!field) continue;
    const item = line.replace(/^[-*•]\s+/, "");
    const sep = !out[field] ? "" : item !== line ? ", " : " ";
    out[field] += sep + item;
  }
  for (const [k, v] of Object.entries(out)) {
    const value = oneLine(v).slice(0, MAX_FIELD);
    if (/^\(?empty\)?\.?$/i.test(value)) out[k] = "";
    else if (value) out[k] = value;
    else delete out[k]; // Beschriftung ohne Text: nichts gesagt, Feld bleibt
  }
  return out;
}

/**
 * Antwort der KI → { feld: text } nur mit den gefundenen Feldern; "" = ausdrücklich leer. {} = nichts erkannt.
 * Der letzte Codeblock mit Profilzeilen gilt; ohne Codeblock der ganze Text.
 */
export function parseProfileText(text) {
  const src = String(text ?? "");
  const blocks = [...src.matchAll(/```[^\n]*\n([\s\S]*?)(?:```|$)/g)].map((m) => readLines(m[1])).filter((f) => Object.keys(f).length);
  return blocks.length ? blocks.at(-1) : readLines(src);
}
