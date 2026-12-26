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

// Beim Einlesen gelten auch die Beschriftungen aus dem Formular.
const ALIASES = { shopping: "Shopping access", equipment: "Kitchen equipment", spices: "Spices on hand", notes: "Extra notes" };
const FIELD_OF = Object.fromEntries([...Object.entries(PROFILE_LABELS), ...Object.entries(ALIASES)].map(([k, label]) => [label.toLowerCase(), k]));
const LABEL_RE = new RegExp(`^[\\s>#]*(?:[-*•]\\s+|\\d+[.)]\\s+)?[*_]*(${Object.keys(FIELD_OF).join("|")})(?: \\(optional\\))?[*_]*\\s*:(.*)$`, "i");
/** Markdown am Rand weg: "** Vegan**" → "Vegan". */
const bare = (s) => oneLine(s).replace(/^[*_`\s]+|[*_`\s]+$/g, "");
const size = (o) => Object.keys(o).length;

/**
 * Zeilen → Durchgänge [{ feld: text }]. Kommt eine Beschriftung zum zweiten Mal, beginnt ein neuer Durchgang:
 * unter dem Profil steht oft noch eine Liste, was geändert wurde ("Diet: more concrete").
 */
function readRuns(text) {
  const runs = [{}];
  let field = null;
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(LABEL_RE);
    if (m) {
      field = FIELD_OF[m[1].toLowerCase()];
      if (field in runs.at(-1)) runs.push({});
      runs.at(-1)[field] = bare(m[2]);
      continue;
    }
    const line = raw.trim();
    if (!line || line.startsWith(FENCE)) { field = null; continue; } // Leerzeile beendet das Feld: danach kommt oft noch Geplauder
    if (!field) continue;
    const run = runs.at(-1);
    const item = bare(line.replace(/^[-*•]\s+/, ""));
    const sep = !run[field] ? "" : /^[-*•]\s/.test(line) ? ", " : " ";
    run[field] += sep + item;
  }
  // Ausdrücklich leer → ""; Beschriftung ohne Text sagt nichts, das Feld bleibt.
  return runs.map((run) => Object.fromEntries(Object.entries(run).filter(([, v]) => v).map(([k, v]) => [k, /^\(?empty\)?\.?$/i.test(v) ? "" : v])));
}

const fullest = (list) => list.reduce((best, x) => (size(x) > size(best) ? x : best), {});

/**
 * Antwort der KI → { feld: text } nur mit den gefundenen Feldern; "" = ausdrücklich leer. {} = nichts erkannt.
 * Es gilt der Codeblock mit den meisten Feldern (bei Gleichstand der letzte), ohne Codeblock der vollste Durchgang.
 */
export function parseProfileText(text) {
  const src = String(text ?? "");
  const blocks = [...src.matchAll(/```[^\n]*\n([\s\S]*?)(?:```|$)/g)].map((m) => fullest(readRuns(m[1]))).filter(size);
  const best = fullest(blocks.reverse());
  if (size(best) === 1 && blocks.length > 1) return Object.assign({}, ...blocks.reverse()); // ein Block pro Feld
  return size(best) ? best : fullest(readRuns(src));
}
