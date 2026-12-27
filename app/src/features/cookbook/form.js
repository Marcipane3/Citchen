// form.js — Neues Rezept / Bearbeiten (Bottom-Sheet). v1-Parität P7.1–P7.5,
// Validierung gegen Schema v3 vor dem Speichern.

import { CATEGORIES, DIFFICULTY_VALUES, changedFields, repairedFields } from "../../data/schema.js";
import { addRecipe, updateRecipe, state, getItemIndex } from "../../store.js";
import { itemsForSave } from "../../data/items.js";
import { similarRecipe } from "./filter.js";
import { esc, makeListEditor, pickPhotos } from "../../ui/helpers.js";
import { makeIngredientEditor } from "../../ui/ingredientRows.js";
import { openSheet } from "../../ui/sheet.js";
import { askConfirm, showNotice } from "../../ui/dialog.js";
import { newId } from "../../data/windows.js";
import { handOver } from "../capture/photoInbox.js";
import { navigate } from "../../router.js";
import { putUnfinished, dropUnfinished } from "./unfinished.js";
import { openDetail } from "./detail.js";
import { t, tCat, tCuisine, tSeason, tDifficulty, canonicalCuisine, canonicalSeason } from "../../i18n.js";

/**
 * #65 (QW-4): Hinweis „Schon in deinem Kochbuch: …“ für einen Entwurfs-Namen (HTML, Name escaped),
 * oder "" ohne Treffer. Blockiert nie.
 */
export function similarNoteHtml(name) {
  const hit = similarRecipe(name, state.recipes);
  return hit ? t("form.similar", { name: esc(hit.name) }) : "";
}

/**
 * Neues Rezept / Bearbeiten / Entwurf prüfen.
 * draft=true: existing füllt nur die Felder vor (Review-vor-Speichern,
 * z.B. aus der Erfassung) — gespeichert wird als NEUES Rezept via addRecipe.
 * onSubmit(fields): statt zu speichern nur die Felder zurückgeben (C2: Bearbeiten in der
 * Sammel-Erfassung — gespeichert wird dort erst mit „Ausgewählte speichern“, kein Duplikat).
 * onSaving(läuft): Speichern hat begonnen / ist gescheitert (der Entwurf ist solange für die Liste gesperrt).
 * onStored(): das neue Rezept liegt lokal, Drive steht noch aus (Foto-Entwurf aus der Warteliste nehmen, #275).
 * claim(start): Speichern nur, wenn der Entwurf noch da ist, sonst false (#282, features/capture/photos.js).
 * restored: Eintrag aus unfinished.js — das Formular macht mit dem getippten Stand weiter (#281).
 */
export function openForm(existing, { draft = false, onSubmit = null, onSaving = () => {}, onStored, claim = null, restored = null } = {}) {
  const prefill = restored ? { ...existing, ...restored.fields } : existing || null; // füllt die Felder
  const ed = draft ? null : existing || null; // nur echte Rezepte werden aktualisiert

  const html = `
    <div class="sheet-head"><span class="cat-label">${draft ? t("form.reviewDraft") : ed ? t("form.editRecipe") : t("form.newRecipe")}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    ${prefill ? "" : `<div class="photo-from">
      <button type="button" class="photo-add" id="f-camera">${t("capture.photos.camera")}</button>
      <button type="button" class="photo-add" id="f-gallery">${t("capture.photos.gallery")}</button>
    </div>
    <p class="set-note" style="margin-top:6px">${t("form.photoNote")}</p>`}
    <label for="f-name">${t("form.name")}</label><input class="f" id="f-name" placeholder="${t("form.namePlaceholder")}" />
    <label for="f-cat">${t("form.category")}</label>
    <select class="f" id="f-cat">${CATEGORIES.map((c) => `<option value="${esc(c)}" ${prefill && prefill.category === c ? "selected" : ""}>${esc(tCat(c))}</option>`).join("")}</select>
    <div style="display:flex;gap:10px">
      <div style="flex:1"><label for="f-time">${t("form.time")}</label><input class="f" id="f-time" placeholder="25 min" /></div>
      <div style="flex:1"><label for="f-serv">${t("form.servings")}</label><input class="f" id="f-serv" value="~4" /></div>
    </div>
    <div style="display:flex;gap:10px">
      <div style="flex:1"><label for="f-effort">${t("form.effort")}</label>
        <select class="f" id="f-effort"><option value="">${t("form.effortNone")}</option><option value="alltag">${t("form.effortAlltag")}</option><option value="besonders">${t("form.effortBesonders")}</option></select>
      </div>
      <div style="flex:1"><label for="f-diff">${t("form.difficulty")}</label>
        <select class="f" id="f-diff"><option value="">${t("form.effortNone")}</option>${DIFFICULTY_VALUES.filter(Boolean).map((d) => `<option value="${esc(d)}">${esc(tDifficulty(d))}</option>`).join("")}</select>
      </div>
    </div>
    <div style="display:flex;gap:10px">
      <div style="flex:1"><label for="f-cuisine">${t("form.cuisine")}</label><input class="f" id="f-cuisine" placeholder="${t("form.cuisinePlaceholder")}" /></div>
      <div style="flex:1"><label for="f-season">${t("form.season")}</label><input class="f" id="f-season" placeholder="${t("form.seasonPlaceholder")}" /></div>
    </div>
    <label class="check" style="margin-top:12px"><input type="checkbox" id="f-mealprep"/> ${t("form.mealprep")}</label>
    <label class="check"><input type="checkbox" id="f-totry"/> ${t("form.totry")}</label>
    <label for="f-image">${t("form.imageUrl")}</label><input class="f" id="f-image" placeholder="https://…" />
    <label>${t("form.ingredients")}</label><div id="f-ing" role="group" aria-label="${t("form.ingredients")}"></div>
    <label>${t("form.steps")}</label><div id="f-steps" role="group" aria-label="${t("form.steps")}"></div>
    <label for="f-tips">${t("form.tips")}</label><textarea class="f" id="f-tips" rows="3" placeholder="${t("form.tipsPlaceholder")}"></textarea>
    ${draft ? `<p class="set-note similar-note" id="f-similar" aria-live="polite" hidden></p>` : ""}
    <button class="save-btn">${onSubmit ? t("form.apply") : t("common.save")}</button>
  `;

  const formId = restored ? restored.id : newId();
  const { el, close } = openSheet(html, { onClose: () => {
    document.removeEventListener("visibilitychange", keepUnfinished);
    window.removeEventListener("pagehide", keepUnfinished);
    dropUnfinished(formId);
  } });

  if (prefill) {
    el.querySelector("#f-name").value = prefill.name || "";
    el.querySelector("#f-time").value = prefill.time || "";
    el.querySelector("#f-serv").value = prefill.servings || "";
    el.querySelector("#f-image").value = prefill.image || "";
    el.querySelector("#f-tips").value = prefill.tips || "";
    el.querySelector("#f-effort").value = prefill.effort || "";
    el.querySelector("#f-diff").value = prefill.difficulty || "";
    el.querySelector("#f-cuisine").value = tCuisine(prefill.cuisine || "");
    el.querySelector("#f-season").value = tSeason(prefill.season || "");
    el.querySelector("#f-mealprep").checked = !!prefill.mealPrep;
    el.querySelector("#f-totry").checked = !!prefill.toTry;
  }
  if (draft) {
    const nameInput = el.querySelector("#f-name");
    const note = el.querySelector("#f-similar");
    const showSimilar = () => { note.innerHTML = similarNoteHtml(nameInput.value); note.hidden = !note.innerHTML; };
    nameInput.addEventListener("input", showSimilar);
    showSimilar();
  }
  const getIng = makeIngredientEditor(el.querySelector("#f-ing"), prefill ? prefill.ingredients : []);
  const getSteps = makeListEditor(el.querySelector("#f-steps"), prefill ? prefill.steps : [], t("form.stepPlaceholder"), true);

  /** Alle Felder, wie sie gerade im Formular stehen, und die gewählten Zutaten. */
  const readForm = () => {
    const pairs = getIng();
    const picks = {}; // Zeilentext → gewählte Stamm-ID (#164)
    for (const p of pairs) {
      const ing = p.ing || restored?.picks?.[p.line]; // vor dem Neuladen gewählt
      if (ing) picks[p.line] = ing;
    }
    const fields = {
      name: el.querySelector("#f-name").value.trim(),
      category: el.querySelector("#f-cat").value,
      time: el.querySelector("#f-time").value.trim(),
      servings: el.querySelector("#f-serv").value.trim(),
      image: el.querySelector("#f-image").value.trim(),
      ingredients: pairs.map((p) => p.line),
      steps: getSteps(),
      tips: el.querySelector("#f-tips").value.trim(),
      effort: el.querySelector("#f-effort").value,
      difficulty: el.querySelector("#f-diff").value,
      cuisine: canonicalCuisine(el.querySelector("#f-cuisine").value),
      season: canonicalSeason(el.querySelector("#f-season").value),
      mealPrep: el.querySelector("#f-mealprep").checked,
      toTry: el.querySelector("#f-totry").checked,
    };
    return { fields, picks };
  };
  // #209: Stand beim Öffnen. Gespeichert wird nur, was hier geändert wurde: was ein Abgleich inzwischen
  // an anderen Feldern mitgebracht hat, bleibt, und ohne Änderung entsteht keine eigene Version.
  const opened = restored ? restored.opened : readForm().fields;

  // #281: Getipptes sichern, wenn die App in den Hintergrund geht oder neu lädt.
  let stored = false;
  function keepUnfinished(e) {
    if (stored || (e.type === "visibilitychange" && document.visibilityState !== "hidden")) return;
    const { fields, picks } = readForm();
    if (!Object.keys(changedFields(opened, fields)).length) { dropUnfinished(formId); return; }
    putUnfinished({ id: formId, editId: ed ? ed.id : undefined, from: restored ? restored.from : draft && existing ? JSON.stringify(existing) : undefined, opened, fields, picks });
  }
  /** Lokal gespeichert, auch wenn der Drive-Abgleich noch läuft: nicht mehr zum Weitermachen anbieten. */
  const formStored = () => { stored = true; dropUnfinished(formId); };
  document.addEventListener("visibilitychange", keepUnfinished);
  window.addEventListener("pagehide", keepUnfinished);

  if (!prefill) {
    // US-09: Foto in zwei Tipps von der Startseite. Gelesen und geprüft wird in der Erfassung.
    const toCapture = async (files) => {
      if (Object.keys(changedFields(opened, readForm().fields)).length && !(await askConfirm(t("form.photoLeave"), { ok: t("common.continue") }))) return;
      handOver(files);
      close();
      navigate("capture");
    };
    el.querySelector("#f-camera").onclick = () => pickPhotos(toCapture, { camera: true });
    el.querySelector("#f-gallery").onclick = () => pickPhotos(toCapture);
  }

  let submitting = false;
  const saveBtn = el.querySelector(".save-btn");
  const unlock = () => {
    onSaving(false);
    submitting = false;
    saveBtn.disabled = false;
    saveBtn.textContent = t("common.save");
  };
  saveBtn.onclick = async () => {
    if (submitting) return;
    const name = el.querySelector("#f-name").value.trim();
    if (!name) { showNotice(t("form.nameMissing")); return; }
    submitting = true;
    saveBtn.disabled = true;
    saveBtn.textContent = t("common.saving");

    const { fields, picks } = readForm();

    if (onSubmit) { close(); onSubmit(fields); return; }
    const index = getItemIndex();

    onSaving(true);
    try {
      if (ed) {
        const changed = changedFields(opened, fields);
        await updateRecipe(ed.id, (x) => {
          Object.assign(x, repairedFields(x, fields), changed); // Ungültiges ersetzt das Formular immer, sonst scheitert jedes Speichern
          const items = itemsForSave(x, index, picks);
          if (items) x.items = items;
        }, { onStored: formStored });
        close();
        openDetail(ed.id); // v1-Verhalten: zurück zur Rezeptansicht
      } else {
        const items = itemsForSave(fields, index, picks);
        let saved;
        const start = async (done = () => {}) => {
          saved = await addRecipe(items ? { ...fields, items } : fields, {
            onStored: async () => { formStored(); if (onStored) await onStored(); done(); },
          });
        };
        if (!claim) await start();
        else if (!(await claim(start))) {
          if (!(await askConfirm(t("form.draftGone"), { ok: t("common.save") }))) { unlock(); return; }
          await start();
        }
        close();
        if (draft) openDetail(saved.id); // Review-Flow: das Ergebnis direkt zeigen
      }
    } catch (err) {
      unlock();
      showNotice(t("form.saveFailed", { e: err.message }));
    }
  };
}
