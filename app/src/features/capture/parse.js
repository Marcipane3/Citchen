// parse.js — Capture-Logik: Foto/URL → Rezept-Entwurf (flaches v3-Schema).
// Foto + URL laufen als feste Aufgabe "capture" (Modell/Effort in ai/models.js); URL via
// web_fetch-Server-Tool (kein CORS).
// Ergebnis läuft IMMER durch coerceRecipe (Schema-Validierung) und dann durchs
// Review-Formular — nie auto-speichern.

import { complete, visionMessage, blobToBase64, WEB_FETCH_TOOL } from "../../ai/client.js";
import { extractJson, coerceRecipe } from "../../ai/parse.js";
import { compressImage, esc } from "../../ui/helpers.js";
import { CATEGORIES } from "../../data/schema.js";
import { cleanLanguage, languageName, DEFAULT_AI_LANGUAGE, LANGUAGE_EXCEPTIONS } from "../../ai/languages.js";
import { profileBlock, goalBlock, shopMarkerRule } from "../../ai/prompts.js";

// C2: Fehler tragen einen CODE — die UI übersetzt ihn via t("capture.err.<code>"); Details optional.
export class CaptureParseError extends Error {
  constructor(code, detail = "") { super(detail || code); this.kind = "parse"; this.code = code; this.detail = detail; }
}

/** "shakshuka-mit-feta_2024" → "Shakshuka Mit Feta" */
function nameFromSlug(slug) {
  const words = slug.replace(/\.(html?|php|aspx?)$/i, "").split(/[-_+%0-9]+/).filter((w) => w.length > 1);
  if (!words.length) return "";
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}

/** Rezeptnamen-Vermutung aus einer URL (für den manuellen Fallback). */
export function guessNameFromUrl(url) {
  try {
    const u = new URL(url);
    const segs = u.pathname.split("/").filter(Boolean);
    for (let i = segs.length - 1; i >= 0; i--) {
      const n = nameFromSlug(decodeURIComponent(segs[i]));
      if (n) return n;
    }
    return u.hostname.replace(/^www\./, "");
  } catch (e) {
    return "";
  }
}

/** Leerer/teilbefüllter Entwurf fürs Review-Formular (manueller Pfad). */
export function draftFromInput({ url = "", note = "" } = {}) {
  const tipsParts = [];
  if (note.trim()) tipsParts.push(note.trim());
  if (url.trim()) tipsParts.push("Source: " + url.trim());
  return {
    name: url ? guessNameFromUrl(url) : "",
    category: "Vegetarische Hauptgerichte", time: "", servings: "~4",
    effort: "", difficulty: "", cuisine: "", season: "",
    mealPrep: false, toTry: true, image: "",
    ingredients: [], steps: [], tips: tipsParts.join(" "),
  };
}

/**
 * Buchtitel aus dem Eingabefeld: eine Zeile, gekürzt, ohne Anführungszeichen (landet im Prompt).
 */
export function cleanBook(book) {
  return String(book || "").replace(/["„“”\s]+/g, " ").trim().slice(0, 120);
}

/**
 * Rezept aus einem gekauften Kochbuch: Zutaten/Mengen sind Fakten und bleiben exakt; der Text des
 * Buchs wird nicht abgeschrieben, sondern knapp in eigenen Worten wiedergegeben.
 */
function bookRules(book) {
  return `\n- The photos are from the cookbook “${book}”. Take over ingredients, amounts, times and temperatures exactly. Put every step briefly in your own words, copy no sentences from the book, and leave out the introduction, stories and anecdotes.
- Add "page": int per recipe — the printed page number if visible, otherwise leave it out.`;
}

/** Quelle (Buch, Seite) an die Tipps hängen. Kein neues Feld: dieselbe Konvention wie "Source: <URL>". */
export function withBookSource(recipe, book, page) {
  if (!book) return recipe;
  const n = Number(page);
  const source = `Source: ${book}${Number.isInteger(n) && n > 0 && n < 5000 ? `, p. ${n}` : ""}.`;
  // Punkt davor, damit parseTipps "Source:" als eigenes Segment erkennt.
  const tips = (recipe.tips || "").trim();
  return { ...recipe, tips: tips ? `${/[.!?]$/.test(tips) ? tips : tips + "."} ${source}` : source };
}

// Für beide Prompts gleich: das flache Schema und die Regeln dazu. Die Texte werden englisch gespeichert (E2, #196),
// außer der Nutzer hat eine andere KI-Sprache gewählt.
const SCHEMA_LINE = `{"name":string,"category":string,"time":"25 min","servings":"~4","effort":"alltag"|"besonders"|"","difficulty":"einfach"|"mittel"|"aufwändig"|"","cuisine":string,"prepTime":int,"cookTime":int,"totalTime":int,"mealPrep":bool,"toTry":true,"season":string,"tags":[string],"ingredients":[string],"steps":[string],"tips":string}`;
const SCHEMA_RULES = `Rules:
- The German values of "category", "effort" (alltag = everyday, besonders = special) and "difficulty" (einfach = easy, mittel = medium, aufwändig = challenging) are fixed codes: use them exactly as written.
- "category" MUST be exactly one of these 16: ${CATEGORIES.join(" / ")}
- "ingredients": one ingredient per entry, with amount ("400g chickpeas (canned)"). Metric units (g, ml), tsp and tbsp.
- "steps": short steps that can be numbered; write times as "X min".
- "tips": one string (form "Topping: … Swap: … Everyday upgrade: …"), may be empty.`;
function languageRule(language) {
  const rule = `- Write everything in ${languageName(language)}, also when the source is in another language.`;
  return cleanLanguage(language) === DEFAULT_AI_LANGUAGE ? rule : `${rule} ${LANGUAGE_EXCEPTIONS}`;
}

/**
 * Pur & testbar: der Extraktions-Prompt (flaches v3-Schema, 16 Kategorien).
 * C3: Mit `staples` (Vorrat) markiert die KI fehlende Zutaten mit 🛒 — inhaltlich bleibt das
 * Rezept der Quelle treu (beim Abschreiben wird nichts ans Profil angepasst).
 */
export function buildCapturePrompt(sourceHint = "", { staples = [], language } = {}) {
  return `Extract ONE recipe ${sourceHint} and return it as EXACTLY ONE JSON object (no markdown fence, no text before or after), exactly in this flat schema:
${SCHEMA_LINE}
${SCHEMA_RULES}
- Keep the recipe true to the source (amounts, servings, ingredients) — invent or change nothing.${staples.length ? "\n- " + shopMarkerRule(staples) : ""}
- If no recipe can be recognised, return {"error":"no recipe found"}.
${languageRule(language)}`;
}

/**
 * C1: Prompt für MEHRERE Rezepte auf einmal (Text einfügen ODER KI-Ideen).
 * C3: Beim Erfinden richtet sich die KI nach dem Koch-Profil (Ernährung, Portionen, Zeit,
 * Ausstattung, Gewürze); beim Auslesen bleibt der Text maßgeblich. Beide markieren mit 🛒.
 */
export function buildBulkPrompt({ generate = false, wish = "", count = 5, profile = null, goal = null, staples = [], pages = 0, book = "", language } = {}) {
  const head = pages
    ? `Extract ALL recipes from ${pages > 1 ? `these ${pages} photos (consecutive pages; one recipe can run over several pages — then make it ONE recipe)` : "this photo"}. Keep amounts, servings and ingredients true to the source, invent nothing. Leave out a recipe of which only a rest without ingredients is visible.`
    : generate
    ? `Invent ${count} different everyday recipes${wish ? " for this wish: " + wish : ""}. No duplicates among them.${profile ? "\nFollow this profile (diet, servings, time budget, equipment, spices):\n" + profileBlock(profile) : ""}${goalBlock(goal) ? "\n" + goalBlock(goal) : ""}`
    : "Extract ALL recipes from the following text (one or several, in any format). Keep them true to the source.";
  return `${head}
Return EXACTLY ONE JSON object (no markdown fence, no text before or after):
{"recipes":[ <recipe>, <recipe>, … ]}
Each <recipe> exactly in this flat schema:
${SCHEMA_LINE}
${SCHEMA_RULES}${staples.length ? "\n- " + shopMarkerRule(staples) : ""}${book ? bookRules(book) : ""}
- If no recipes can be recognised, return {"recipes":[]}.
${languageRule(language)}`;
}

/**
 * Rohe Rezepte aus der Antwort: {"recipes":[…]} wie verlangt, sonst eine nackte Liste oder ein einzelnes Rezept.
 * extractJson liest nur das erste Objekt; aus einer nackten Liste käme sonst bloß das erste Rezept an.
 */
function rawRecipes(text) {
  const json = extractJson(text);
  if (Array.isArray(json?.recipes)) return json.recipes;
  if (!json?.name) return [];
  const from = text.indexOf("[");
  const list = from >= 0 && from < text.indexOf("{") ? extractJson(`{"recipes":${text.slice(from, text.lastIndexOf("]") + 1)}}`) : null;
  return list ? list.recipes : [json];
}

/**
 * input = { text?, generate?, wish?, count? } → Promise<Rezept-Entwürfe[]>.
 * Liefert nur schema-konforme Rezepte; ungültige werden verworfen.
 */
export async function parseBulk({ text = "", generate = false, wish = "", count = 5, profile = null, goal = null, staples = [], language } = {}) {
  if (!generate && !text.trim()) throw new CaptureParseError("noText");
  const prompt = buildBulkPrompt({ generate, wish, count, profile, goal, staples, language });
  const content = generate ? prompt : `${prompt}\n\nTEXT:\n${text}`;
  const { text: out } = await complete({ messages: [{ role: "user", content }], maxTokens: 4000, action: generate ? "capture.ideas" : "capture.text" });
  const recipes = [];
  for (const raw of rawRecipes(out)) {
    const { recipe } = coerceRecipe(raw);
    if (recipe) recipes.push(recipe);
  }
  if (!recipes.length) throw new CaptureParseError("noRecipes");
  return recipes;
}

async function runAndCoerce(messages, { tools = null, action }) {
  const { text } = await complete({ messages, task: "capture", tools, action });
  const json = extractJson(text);
  if (json && json.error) throw new CaptureParseError("noRecipe");
  const { recipe, errors } = coerceRecipe(json && (json.recipe || json));
  if (!recipe) throw new CaptureParseError(errors.length ? "invalid" : "noRecipe", errors.join("; "));
  return recipe;
}

/**
 * Fotos EINER Rezept-Gruppe (1–n aufeinanderfolgende Seiten) → Rezept-Entwürfe (mind. einer).
 * Eine Buchseite kann mehrere Rezepte enthalten; mit `book` gelten bookRules + Quellenangabe.
 */
export async function parsePhotos({ blobs = [], book = "", staples = [], language } = {}) {
  if (!blobs.length) throw new CaptureParseError("noInput");
  const title = cleanBook(book);
  const images = [];
  for (const b of blobs) {
    let small;
    try { small = await compressImage(b, 1568, 0.8); } catch (e) { throw new CaptureParseError("badPhoto"); }
    images.push(await blobToBase64(small));
  }
  const prompt = buildBulkPrompt({ pages: blobs.length, book: title, staples, language });
  const { text } = await complete({ messages: [visionMessage(images, prompt)], task: "capture", action: "capture.photo" });
  const recipes = [];
  for (const raw of rawRecipes(text)) {
    const { recipe } = coerceRecipe(raw);
    if (recipe) recipes.push(withBookSource(recipe, title, raw.page));
  }
  if (!recipes.length) throw new CaptureParseError("noRecipe");
  return recipes;
}

/**
 * input = { url } → Promise<Rezept-Entwurf (flach v3, ohne id)>.
 * IMMER über das Review-Formular speichern (nie automatisch).
 */
export async function parseCapture(input = {}) {

  if (input.url) {
    const prompt = `${buildCapturePrompt("from this URL", { staples: input.staples || [], language: input.language })}\nURL: ${input.url}\nUse the web_fetch tool to read the page.`;
    return runAndCoerce([{ role: "user", content: prompt }], { tools: [WEB_FETCH_TOOL], action: "capture.url" });
  }
  throw new CaptureParseError("noInput");
}

/**
 * R5.2: Hinweis „n Zeilen nicht zugeordnet“ für die Erfassungs-Prüfung (HTML, Zeilen escaped).
 * Knopf + eingeklappte Liste; "" ohne Zeilen. Rein informativ — ändert nie Rezeptdaten.
 */
export function unmatchedNoteHtml(lines, t) {
  if (!Array.isArray(lines) || !lines.length) return "";
  const label = lines.length === 1 ? t("capture.unmatchedNote1") : t("capture.unmatchedNote", { n: lines.length });
  return `<button type="button" class="bulk-unmatched-btn" aria-expanded="false">${esc(label)}</button>`
    + `<ul class="bulk-unmatched-list" hidden>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
}
