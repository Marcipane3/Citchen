// dialog.js — Rückfrage, Texteingabe und Hinweis als Sheet der App, statt prompt()/confirm()/alert()
// des Browsers (die zeigen die Web-Adresse als Titel und sehen nach System aus).
// Jede Funktion liefert ein Promise. ✕, Escape, Tipp daneben und Ansichtswechsel zählen als „Abbrechen“.
// Titel, Texte und Beispiele sind Klartext, escaped wird hier.

import { esc } from "./helpers.js";
import { openSheet } from "./sheet.js";
import { t } from "../i18n.js";

let nextId = 0;

/** Sheet über die Bildschirmtastatur heben: sie verdeckt sonst die Knöpfe unten. Gibt das Abmelden zurück. */
function keepAboveKeyboard(ov, sheet) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const fit = () => {
    if (vv.scale > 1.01) return; // hineingezoomt, keine Tastatur
    ov.style.paddingBottom = `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`;
    sheet.style.maxHeight = `${Math.round(vv.height * 0.92)}px`;
  };
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  fit();
  return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
}

/** wire(el, finish) verdrahtet den Inhalt; finish(wert) schließt und liefert den Wert, sonst `cancelled`. */
function dialog(html, cancelled, wire) {
  return new Promise((resolve) => {
    let result = cancelled, release = () => {};
    const { el, ov, close } = openSheet(html, { onClose: () => { release(); resolve(result); } });
    ov.classList.add("dlg"); // liegt auch über Kochmodus und Tour
    release = keepAboveKeyboard(ov, el);
    wire(el, (value) => { result = value; close(); });
  });
}

/**
 * Text eingeben → getrimmter Text, oder null bei Abbruch. Leeres wird nicht abgeschickt.
 * examples: Vorschläge zum Antippen, sie landen im Feld. note: kleiner Satz darunter.
 */
export function askText({ title, label, value = "", placeholder = "", examples = [], note = "", ok = t("common.done") }) {
  const id = `dlg-${++nextId}`;
  return dialog(`
    <div class="sheet-head"><span class="cat-label" id="${id}-t">${esc(title)}</span><button class="icon-btn close" aria-label="${esc(t("common.close"))}">✕</button></div>
    <form class="dlg-form">
      <label for="${id}">${esc(label)}</label>
      <textarea class="f dlg-input" id="${id}" rows="2" enterkeyhint="go" placeholder="${esc(placeholder)}">${esc(value)}</textarea>
      ${examples.length ? `<div class="dlg-examples">${examples.map((x) => `<button type="button" class="chip">${esc(x)}</button>`).join("")}</div>` : ""}
      ${note ? `<p class="dlg-note">${esc(note)}</p>` : ""}
      <div class="dlg-btns">
        <button type="button" class="btn-sec dlg-cancel">${esc(t("common.cancel"))}</button>
        <button type="submit" class="btn-primary dlg-ok">${esc(ok)}</button>
      </div>
    </form>`, null, (el, finish) => {
    el.setAttribute("aria-labelledby", `${id}-t`);
    const input = el.querySelector(".dlg-input"), okBtn = el.querySelector(".dlg-ok");
    const sync = () => { okBtn.disabled = !input.value.trim(); };
    const submit = () => { const v = input.value.trim(); if (v) finish(v); };
    input.oninput = sync;
    input.onkeydown = (e) => {
      if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      submit();
    };
    el.querySelector(".dlg-form").onsubmit = (e) => { e.preventDefault(); submit(); };
    el.querySelectorAll(".dlg-examples .chip").forEach((b) => {
      b.onclick = () => {
        const cur = input.value.trim();
        input.value = cur ? `${cur}, ${b.textContent}` : b.textContent;
        sync();
        input.focus();
      };
    });
    el.querySelector(".dlg-cancel").onclick = () => finish(null);
    sync();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
}

/** Rückfrage → true/false. danger: Löschen und Ähnliches; dann steht der Fokus auf „Abbrechen“. */
export function askConfirm(message, { ok = t("common.ok"), danger = false } = {}) {
  const id = `dlg-${++nextId}`;
  return dialog(`
    <p class="dlg-msg" id="${id}">${esc(message)}</p>
    <div class="dlg-btns">
      <button class="btn-sec dlg-cancel">${esc(t("common.cancel"))}</button>
      <button class="${danger ? "btn-sec btn-del" : "btn-primary"} dlg-ok">${esc(ok)}</button>
    </div>`, false, (el, finish) => {
    el.setAttribute("aria-labelledby", id);
    el.querySelector(".dlg-cancel").onclick = () => finish(false);
    el.querySelector(".dlg-ok").onclick = () => finish(true);
    el.querySelector(danger ? ".dlg-cancel" : ".dlg-ok").focus();
  });
}

/** Hinweis mit einem Knopf; das Promise ist fertig, wenn er geschlossen ist. */
export function showNotice(message) {
  const id = `dlg-${++nextId}`;
  return dialog(`
    <p class="dlg-msg" id="${id}">${esc(message)}</p>
    <div class="dlg-btns"><button class="btn-primary dlg-ok">${esc(t("common.ok"))}</button></div>`, undefined, (el, finish) => {
    el.setAttribute("aria-labelledby", id);
    el.querySelector(".dlg-ok").onclick = () => finish();
    el.querySelector(".dlg-ok").focus();
  });
}
