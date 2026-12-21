// parse.js — Capture-Logik: Foto/URL → Rezept-Entwurf (flaches v3-Schema).
// Foto + URL laufen als feste Aufgabe "capture" (Modell/Effort in ai/models.js); URL via
// web_fetch-Server-Tool (kein CORS).
// Ergebnis läuft IMMER durch coerceRecipe (Schema-Validierung) und dann durchs
// Review-Formular — nie auto-speichern.

import { FLAGS } from "../../flags.js";
import { complete, visionMessage, blobToBase64, WEB_FETCH_TOOL } from "../../ai/client.js";
import { extractJson, coerceRecipe } from "../../ai/parse.js";
import { compressImage, esc } from "../../ui/helpers.js";
import { CATEGORIES } from "../../data/schema.js";
import { profileBlock, shopMarkerRule } from "../../ai/prompts.js";

// C2: Fehler tragen einen CODE — die UI übersetzt ihn via t("capture.err.<code>"); Details optional.
export class CaptureDisabledError extends Error {
  constructor() { super("disabled"); this.kind = "disabled"; this.code = "disabled"; }
}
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
  if (url.trim()) tipsParts.push("Quelle: " + url.trim());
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
  return `\n- Die Fotos stammen aus dem Kochbuch „${book}“. Übernimm Zutaten, Mengen, Zeiten und Temperaturen exakt. Formuliere jeden Schritt kurz in eigenen Worten neu, übernimm keine Sätze aus dem Buch und lass Einleitung, Geschichten und Anekdoten weg.
- Ergänze pro Rezept "page": int — die aufgedruckte Seitenzahl, falls sichtbar, sonst weglassen.`;
}

/** Quelle (Buch, Seite) an die Tipps hängen. Kein neues Feld: dieselbe Konvention wie „Quelle: <URL>“. */
export function withBookSource(recipe, book, page) {
  if (!book) return recipe;
  const n = Number(page);
  const source = `Quelle: ${book}${Number.isInteger(n) && n > 0 && n < 5000 ? `, S. ${n}` : ""}.`;
  // Punkt davor, damit parseTipps „Quelle:“ als eigenes Segment erkennt.
  const tips = (recipe.tips || "").trim();
  return { ...recipe, tips: tips ? `${/[.!?]$/.test(tips) ? tips : tips + "."} ${source}` : source };
}

/**
 * Pur & testbar: der Extraktions-Prompt (flaches v3-Schema, 16 Kategorien).
 * C3: Mit `staples` (Vorrat) markiert die KI fehlende Zutaten mit 🛒 — inhaltlich bleibt das
 * Rezept der Quelle treu (beim Abschreiben wird nichts ans Profil angepasst).
 */
export function buildCapturePrompt(sourceHint = "", { staples = [] } = {}) {
  return `Extrahiere EIN Rezept ${sourceHint} und gib es als GENAU EIN JSON-Objekt zurück (ohne Markdown-Zaun, ohne Text davor/danach), exakt in diesem flachen Schema:
{"name":string,"category":string,"time":"25 Min","servings":"~4","effort":"alltag"|"besonders"|"","difficulty":"einfach"|"mittel"|"aufwändig"|"","cuisine":string,"prepTime":int,"cookTime":int,"totalTime":int,"mealPrep":bool,"toTry":true,"season":string,"tags":[string],"ingredients":[string],"steps":[string],"tips":string}
Regeln:
- "category" MUSS exakt eine von diesen 16 sein: ${CATEGORIES.join(" / ")}
- "ingredients": eine Zutat pro Eintrag, mit Menge ("400g Kichererbsen (Dose)").
- "steps": kurze, nummerierbare Schritte; Zeitangaben als "X Min".
- "tips": ein String (Konvention "Topping: … Swap: … Alltags-Upgrade: …"), darf leer sein.
- Übernimm das Rezept inhaltlich treu (Mengen, Portionen, Zutaten) — nichts erfinden oder umschreiben.${staples.length ? "\n- " + shopMarkerRule(staples) : ""}
- Wenn kein Rezept erkennbar ist, gib {"error":"kein Rezept erkennbar"} zurück.
- Antworte auf Deutsch.`;
}

/**
 * C1: Prompt für MEHRERE Rezepte auf einmal (Text einfügen ODER KI-Ideen).
 * C3: Beim Erfinden richtet sich die KI nach dem Koch-Profil (Ernährung, Portionen, Zeit,
 * Ausstattung, Gewürze); beim Auslesen bleibt der Text maßgeblich. Beide markieren mit 🛒.
 */
export function buildBulkPrompt({ generate = false, wish = "", count = 5, profile = null, staples = [], pages = 0, book = "" } = {}) {
  const head = pages
    ? `Extrahiere ALLE Rezepte aus ${pages > 1 ? `diesen ${pages} Fotos (aufeinanderfolgende Seiten; ein Rezept kann über mehrere Seiten gehen — dann EIN Rezept daraus machen)` : "diesem Foto"}. Übernimm Mengen, Portionen und Zutaten treu, erfinde nichts. Ein Rezept, von dem nur ein Rest ohne Zutaten zu sehen ist, lässt du weg.`
    : generate
    ? `Erfinde ${count} verschiedene, alltagstaugliche Rezepte${wish ? " zum Wunsch: " + wish : ""}. Keine Duplikate untereinander.${profile ? "\nRichte dich nach diesem Profil (Ernährung, Portionen, Zeitbudget, Ausstattung, Gewürze):\n" + profileBlock(profile) : ""}`
    : "Extrahiere ALLE Rezepte aus dem folgenden Text (ein oder mehrere, in beliebigem Format). Übernimm sie inhaltlich treu.";
  return `${head}
Gib GENAU EIN JSON-Objekt zurück (ohne Markdown-Zaun, ohne Text davor/danach):
{"recipes":[ <Rezept>, <Rezept>, … ]}
Jedes <Rezept> exakt in diesem flachen Schema:
{"name":string,"category":string,"time":"25 Min","servings":"~4","effort":"alltag"|"besonders"|"","difficulty":"einfach"|"mittel"|"aufwändig"|"","cuisine":string,"prepTime":int,"cookTime":int,"totalTime":int,"mealPrep":bool,"toTry":true,"season":string,"tags":[string],"ingredients":[string],"steps":[string],"tips":string}
Regeln:
- "category" MUSS exakt eine von diesen 16 sein: ${CATEGORIES.join(" / ")}
- "ingredients": eine Zutat pro Eintrag, mit Menge ("400g Kichererbsen (Dose)").
- "steps": kurze, nummerierbare Schritte; Zeitangaben als "X Min".
- "tips": String (Konvention "Topping: … Swap: … Alltags-Upgrade: …"), darf leer sein.${staples.length ? "\n- " + shopMarkerRule(staples) : ""}${book ? bookRules(book) : ""}
- Wenn keine Rezepte erkennbar sind, gib {"recipes":[]} zurück.
- Antworte auf Deutsch.`;
}

/**
 * input = { text?, generate?, wish?, count? } → Promise<Rezept-Entwürfe[]>.
 * Liefert nur schema-konforme Rezepte; ungültige werden verworfen.
 */
export async function parseBulk({ text = "", generate = false, wish = "", count = 5, profile = null, staples = [] } = {}) {
  if (!FLAGS.captureParse) throw new CaptureDisabledError();
  if (!generate && !text.trim()) throw new CaptureParseError("noText");
  const prompt = buildBulkPrompt({ generate, wish, count, profile, staples });
  const content = generate ? prompt : `${prompt}\n\nTEXT:\n${text}`;
  const { text: out } = await complete({ messages: [{ role: "user", content }], maxTokens: 4000, action: generate ? "capture.ideas" : "capture.text" });
  const json = extractJson(out);
  const arr = json && Array.isArray(json.recipes) ? json.recipes : (Array.isArray(json) ? json : []);
  const recipes = [];
  for (const raw of arr) {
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
export async function parsePhotos({ blobs = [], book = "", staples = [] } = {}) {
  if (!FLAGS.captureParse) throw new CaptureDisabledError();
  if (!blobs.length) throw new CaptureParseError("noInput");
  const title = cleanBook(book);
  const images = [];
  for (const b of blobs) {
    let small;
    try { small = await compressImage(b, 1568, 0.8); } catch (e) { throw new CaptureParseError("badPhoto"); }
    images.push(await blobToBase64(small));
  }
  const prompt = buildBulkPrompt({ pages: blobs.length, book: title, staples });
  const { text } = await complete({ messages: [visionMessage(images, prompt)], task: "capture", action: "capture.photo" });
  const json = extractJson(text);
  const arr = json && Array.isArray(json.recipes) ? json.recipes : (json && json.name ? [json] : []);
  const recipes = [];
  for (const raw of arr) {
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
  if (!FLAGS.captureParse) throw new CaptureDisabledError();

  if (input.url) {
    const prompt = `${buildCapturePrompt("von dieser URL", { staples: input.staples || [] })}\nURL: ${input.url}\nNutze das web_fetch-Werkzeug, um die Seite zu lesen.`;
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
