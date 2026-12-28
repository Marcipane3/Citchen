// cooked.js — das kleine Blatt gleich nach dem Kochen: „How was it?“ mit 👍 👌 👎. Ein Tipp speichert und schließt; ✕ und
// daneben tippen lassen die Bewertung, wie sie ist. Ändern geht jederzeit mit den Sternen im Rezept.
// Steckt etwas aus dem Kühlschrank im Gericht, folgt „What’s used up?“ (lager/usedUp.js); dann bleibt das Blatt bis „Done“ offen.

import { getRecipe, updateRecipe } from "../../store.js";
import { VERDICTS, ratingFor, verdictOf } from "../../data/taste.js";
import { esc } from "../../ui/helpers.js";
import { openSheet } from "../../ui/sheet.js";
import { showNotice } from "../../ui/dialog.js";
import { showUsedUp } from "../lager/usedUp.js";
import { t } from "../../i18n.js";

const ICON = { up: "👍", ok: "👌", down: "👎" };

/** Einmal je Kochen, aufgerufen von markCooked. */
export function afterCooked(id) {
  const r = getRecipe(id);
  if (!r) return;
  const now = verdictOf(r.rating);
  const { el, close } = openSheet(`
    <div class="sheet-head"><span class="cat-label">${t("rate.title")}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    <p class="rate-name">${esc(r.name)}</p>
    <div class="rate-btns" role="group" aria-label="${t("rate.title")}">
      ${Object.keys(VERDICTS).map((v) => `<button class="btn-sec rate-btn" data-verdict="${v}" aria-pressed="${v === now}"><span aria-hidden="true">${ICON[v]}</span>${t("rate." + v)}</button>`).join("")}
    </div>
    <p class="dlg-note">${t("rate.note")}</p>
    <div class="cooked-stock"></div>`, { onClose: () => {
    // Der Knopf, der gefragt hat, ist gerade gesperrt und nimmt den Fokus nicht zurück.
    if (document.activeElement !== document.body) return;
    const next = document.querySelector(".overlay:last-of-type .sheet") || document.querySelector(`[data-open="${CSS.escape(id)}"]`);
    next?.focus({ preventScroll: true });
  } });
  let asksStock = false;
  showUsedUp(el.querySelector(".cooked-stock"), id).then((shown) => {
    asksStock = shown;
    if (!shown) return;
    const done = document.createElement("button");
    done.className = "btn-sec cooked-done";
    done.textContent = t("common.done");
    done.onclick = close;
    el.append(done);
  }).catch((e) => console.warn("Lager nicht gelesen:", e)); // die Bewertung geht auch ohne
  el.querySelectorAll(".rate-btn").forEach((b) => {
    b.onclick = () => {
      if (asksStock) el.querySelectorAll(".rate-btn").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      else close();
      updateRecipe(id, (x) => { x.rating = ratingFor(b.dataset.verdict, x.rating); })
        .catch((e) => showNotice(t("rate.failed", { e: e.message })));
    };
  });
}
