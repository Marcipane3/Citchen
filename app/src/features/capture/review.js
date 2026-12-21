// review.js — Prüfliste für mehrere Entwürfe (Text, KI-Ideen, Fotos): anhaken, bearbeiten, speichern.
// Gespeichert wird nur über den Speichern-Knopf, nie automatisch.

import { addRecipe, getItemIndex } from "../../store.js";
import { unmatchedLines } from "../../data/items.js";
import { getTotalMinutes } from "../../data/derive.js";
import { unmatchedNoteHtml } from "./parse.js";
import { openForm, similarNoteHtml } from "../cookbook/form.js";
import { esc } from "../../ui/helpers.js";
import { t } from "../../i18n.js";

/**
 * mount: Element · prefix: ID-Präfix ("bulk" → #bulk-list, #bulk-save) · say(html): Meldung in der Karte.
 * keepRest: nicht Gespeichertes bleibt in der Liste (bezahlte Foto-Entwürfe) statt zu verfallen.
 * onChange(recipes): Liste geändert (bearbeitet, gespeichert, verworfen) · onSaved(): nach dem Speichern.
 * show(recipes) arbeitet auf dem übergebenen Array, damit Aufrufer weitere Entwürfe anhängen können.
 */
export function createReview(mount, { prefix, say, keepRest = false, onChange = () => {}, onSaved = () => {} }) {
  let recipes = [];
  let off = new Set(); // Indizes ohne Haken

  function rowHtml(r, i) {
    const mins = getTotalMinutes(r);
    const sub = [esc(r.category), mins ? esc(t("capture.bulkMins", { n: mins })) : "", esc(t("capture.bulkIngs", { n: r.ingredients.length }))]
      .filter(Boolean).join(" · ");
    const similar = similarNoteHtml(r.name);
    const unmatched = unmatchedNoteHtml(unmatchedLines(r, getItemIndex()), t);
    return `<label class="bulk-row" data-row="${i}">
      <input type="checkbox" class="bulk-cb" data-i="${i}" ${off.has(i) ? "" : "checked"} />
      <span class="bulk-meta"><span class="bulk-name">${esc(r.name)}</span>${similar ? `<span class="bulk-similar">${similar}</span>` : ""}<span class="bulk-sub">${sub}</span>${unmatched ? `<span class="bulk-unmatched">${unmatched}</span>` : ""}</span>
      <button type="button" class="btn-sec bulk-edit" data-i="${i}">${t("capture.bulkEdit")}</button>
    </label>`;
  }

  function wireRow(row) {
    const i = +row.dataset.row;
    row.querySelector(".bulk-cb").onchange = (e) => { if (e.target.checked) off.delete(i); else off.add(i); };
    row.querySelector(".bulk-edit").onclick = (e) => {
      e.preventDefault();
      const edited = recipes[i];
      openForm(edited, {
        draft: true,
        onSubmit: (fields) => {
          const at = recipes.indexOf(edited); // die Liste kann inzwischen gewachsen/geschrumpft sein
          if (at < 0) return;
          recipes[at] = { ...edited, ...fields };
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
      <button class="btn-primary" id="${prefix}-save" style="width:100%;margin-top:10px">${t("capture.bulkSave")}</button>
      ${keepRest ? `<button class="btn-sec btn-del" id="${prefix}-discard" style="width:100%;margin-top:8px">${t("capture.photos.discard")}</button>` : ""}`;
    mount.querySelectorAll(".bulk-row").forEach(wireRow);
    mount.querySelector(`#${prefix}-save`).onclick = save;
    const discard = mount.querySelector(`#${prefix}-discard`);
    if (discard) discard.onclick = () => {
      if (!confirm(t("capture.photos.discardConfirm"))) return;
      recipes.splice(0);
      off = new Set();
      paint();
      onChange(recipes);
      say("");
    };
  }

  async function save(e) {
    const picked = recipes.filter((_, i) => !off.has(i));
    if (!picked.length) { say(t("capture.bulkNonePicked")); return; }
    e.currentTarget.disabled = true;
    const saved = new Set();
    for (const r of picked) { try { await addRecipe(r); saved.add(r); } catch (_) { /* unten gemeldet */ } }
    if (keepRest) {
      // Angehakt bleibt, was scheiterte oder während des Speicherns neu dazukam.
      const unpicked = new Set(recipes.filter((r, i) => off.has(i)));
      const rest = recipes.filter((r) => !saved.has(r));
      recipes.splice(0, recipes.length, ...rest);
      off = new Set(rest.flatMap((r, i) => (unpicked.has(r) ? [i] : [])));
    } else {
      recipes = [];
      off = new Set();
    }
    paint();
    onChange(recipes);
    onSaved();
    const failed = picked.length - saved.size;
    say(t("capture.bulkSaved", { n: saved.size }) + (failed ? " ⚠️ " + t("capture.bulkSomeFailed", { n: failed }) : ""));
  }

  return {
    /** Neue Liste zeigen (Haken zurückgesetzt). */
    show(list) { recipes = list; off = new Set(); paint(); },
    /** Dieselbe Liste neu zeichnen, nachdem Entwürfe angehängt wurden (Haken bleiben). */
    refresh() { paint(); },
    clear() { recipes = []; off = new Set(); mount.innerHTML = ""; },
  };
}
