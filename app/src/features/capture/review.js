// review.js — Prüfliste für mehrere Entwürfe (Text, KI-Ideen, Fotos): anhaken, bearbeiten, speichern.
// Gespeichert wird nur über den Speichern-Knopf, nie automatisch.

import { addRecipe, getItemIndex } from "../../store.js";
import { askConfirm } from "../../ui/dialog.js";
import { unmatchedLines } from "../../data/items.js";
import { getTotalMinutes } from "../../data/derive.js";
import { unmatchedNoteHtml } from "./parse.js";
import { openForm, similarNoteHtml } from "../cookbook/form.js";
import { esc } from "../../ui/helpers.js";
import { t } from "../../i18n.js";

// Gespeichert wird ein Rezept nach dem anderen. Wer dabei die Ansicht verlässt und zurückkommt, bekommt eine neue
// Prüfliste: „speichert gerade“ und die sichtbare Liste gelten deshalb je Präfix, nicht je Ansicht.
/** Entwürfe, die gerade ein Formular speichert (es kann hinter einem langsamen Abgleich warten): die Liste lässt sie aus. */
export const held = new WeakSet();
const saving = new Set();
const shown = new Map(); // prefix → paint der zuletzt angelegten Liste

/**
 * mount: Element · prefix: ID-Präfix ("bulk" → #bulk-list, #bulk-save) · say(html): Meldung in der Karte.
 * keepRest: nicht Gespeichertes bleibt in der Liste (bezahlte Foto-Entwürfe) statt zu verfallen.
 * onChange(recipes): Liste geändert (bearbeitet, verworfen, je gespeichertem Rezept; wird abgewartet) · onSaved(): nach dem Speichern.
 * claim(rezept, start): Speichern nur, wenn es noch in die Liste gehört; false = ein anderes Fenster war schneller (#282).
 *   start(stored) speichert und ruft stored(), sobald das Rezept lokal liegt und aus der Liste ist.
 * show(recipes) arbeitet auf dem übergebenen Array, damit Aufrufer weitere Entwürfe anhängen können.
 */
export function createReview(mount, { prefix, say, keepRest = false, claim = (r, start) => start(() => {}).then(() => true), onChange = () => {}, onSaved = () => {} }) {
  let recipes = [];
  let off = new Set(); // Rezepte ohne Haken
  shown.set(prefix, () => paint());

  const busy = () => (saving.has(prefix) ? "disabled" : "");

  function rowHtml(r, i) {
    const mins = getTotalMinutes(r);
    const sub = [esc(r.category), mins ? esc(t("capture.bulkMins", { n: mins })) : "", esc(t("capture.bulkIngs", { n: r.ingredients.length }))]
      .filter(Boolean).join(" · ");
    const similar = similarNoteHtml(r.name);
    const unmatched = unmatchedNoteHtml(unmatchedLines(r, getItemIndex()), t);
    return `<label class="bulk-row" data-row="${i}">
      <input type="checkbox" class="bulk-cb" data-i="${i}" ${off.has(r) ? "" : "checked"} ${busy() || (held.has(r) ? "disabled" : "")} />
      <span class="bulk-meta"><span class="bulk-name">${esc(r.name)}</span>${similar ? `<span class="bulk-similar">${similar}</span>` : ""}<span class="bulk-sub">${sub}</span>${unmatched ? `<span class="bulk-unmatched">${unmatched}</span>` : ""}</span>
      <button type="button" class="btn-sec bulk-edit" aria-label="${esc(t("a11y.edit", { name: r.name }))}" data-i="${i}" ${busy() || (held.has(r) ? "disabled" : "")}>${t("capture.bulkEdit")}</button>
    </label>`;
  }

  function wireRow(row) {
    const i = +row.dataset.row;
    row.querySelector(".bulk-cb").onchange = (e) => { if (e.target.checked) off.delete(recipes[i]); else off.add(recipes[i]); };
    row.querySelector(".bulk-edit").onclick = (e) => {
      e.preventDefault();
      const edited = recipes[i];
      openForm(edited, {
        draft: true,
        onSubmit: (fields) => {
          const at = recipes.indexOf(edited); // die Liste kann inzwischen gewachsen/geschrumpft sein
          // Inzwischen in einem anderen Fenster gespeichert oder verworfen (#282): als Entwurf behalten, was hier getippt wurde.
          const next = { ...edited, ...fields };
          if (at < 0) recipes.push(next); else recipes[at] = next;
          if (off.delete(edited)) off.add(next);
          paint();
          onChange(recipes);
          say("✓ " + t("capture.bulkEdited"));
        },
      });
    };
    // Knopf klappt die Liste der nicht zugeordneten Zeilen auf/zu (im <label>: kein Haken-Wechsel).
    row.querySelectorAll(".bulk-unmatched-btn").forEach((b) => {
      b.onclick = (e) => {
        e.preventDefault();
        const list = b.nextElementSibling;
        list.hidden = !list.hidden;
        b.setAttribute("aria-expanded", String(!list.hidden));
      };
    });
  }

  function paint() {
    if (!recipes.length) { mount.innerHTML = ""; return; }
    mount.innerHTML = `
      <p class="set-note" style="margin-top:12px">${t("capture.bulkReview", { n: recipes.length })}</p>
      <div id="${prefix}-list">${recipes.map(rowHtml).join("")}</div>
      <button class="btn-primary" id="${prefix}-save" style="width:100%;margin-top:10px" ${busy()}>${t("capture.bulkSave")}</button>
      ${keepRest ? `<button class="btn-sec btn-del" id="${prefix}-discard" style="width:100%;margin-top:8px" ${busy()}>${t("capture.photos.discard")}</button>` : ""}`;
    mount.querySelectorAll(".bulk-row").forEach(wireRow);
    mount.querySelector(`#${prefix}-save`).onclick = save;
    const discard = mount.querySelector(`#${prefix}-discard`);
    if (discard) discard.onclick = async () => {
      const asked = [...recipes];
      if (!(await askConfirm(t("capture.photos.discardConfirm"), { ok: t("common.discard"), danger: true }))) return;
      // Nur, was bei der Frage da war: währenddessen kann ein weiteres Foto fertig gelesen sein.
      for (const r of asked) {
        const at = recipes.indexOf(r);
        if (at >= 0) recipes.splice(at, 1);
        off.delete(r);
      }
      paint();
      onChange(recipes);
      say("");
    };
  }

  async function save() {
    if (saving.has(prefix)) return;
    const list = recipes;
    const picked = list.filter((r) => !off.has(r) && !held.has(r));
    if (!picked.length) { say(t("capture.bulkNonePicked")); return; }
    saving.add(prefix);
    paint();
    let saved = 0, failed = 0;
    try {
      for (const r of picked) {
        // Aus der Liste, sobald das Rezept lokal liegt, nicht erst nach dem Drive-Abgleich (#275): schließt die
        // App dazwischen, kommt beim nächsten Öffnen nur zurück, was noch nicht im Kochbuch ist.
        const start = (stored) => addRecipe(r, { onStored: async () => {
          const at = list.indexOf(r);
          if (at >= 0) list.splice(at, 1);
          await onChange(list);
          stored();
        } });
        try { if (await claim(r, start)) saved++; } catch (_) { failed++; }
      }
    } finally { saving.delete(prefix); }
    if (!keepRest && recipes === list) recipes = [];
    shown.get(prefix)();
    onSaved();
    say(t("capture.bulkSaved", { n: saved }) + (failed ? " ⚠️ " + t("capture.bulkSomeFailed", { n: failed }) : ""));
  }

  return {
    /** Neue Liste zeigen (Haken zurückgesetzt). */
    show(list) { recipes = list; off = new Set(); paint(); },
    /** Dieselbe Liste neu zeichnen, nachdem Entwürfe angehängt wurden (Haken bleiben). */
    refresh() { paint(); },
    clear() { recipes = []; off = new Set(); mount.innerHTML = ""; },
  };
}
