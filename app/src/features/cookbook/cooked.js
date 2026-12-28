// cooked.js — das kleine Blatt gleich nach dem Kochen: „How was it?“ mit 👍 👌 👎. Ein Tipp speichert und schließt; ✕ und
// daneben tippen lassen die Bewertung, wie sie ist. Ändern geht jederzeit mit den Sternen im Rezept.

import { getRecipe, updateRecipe } from "../../store.js";
import { VERDICTS, ratingFor, verdictOf } from "../../data/taste.js";
import { esc } from "../../ui/helpers.js";
import { openSheet } from "../../ui/sheet.js";
import { showNotice } from "../../ui/dialog.js";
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
    <p class="dlg-note">${t("rate.note")}</p>`, { onClose: () => {
    // Der Knopf, der gefragt hat, ist gerade gesperrt und nimmt den Fokus nicht zurück.
    if (document.activeElement !== document.body) return;
    const next = document.querySelector(".overlay:last-of-type .sheet") || document.querySelector(`[data-open="${CSS.escape(id)}"]`);
    next?.focus({ preventScroll: true });
  } });
  el.querySelectorAll(".rate-btn").forEach((b) => {
    b.onclick = () => {
      close();
      updateRecipe(id, (x) => { x.rating = ratingFor(b.dataset.verdict, x.rating); })
        .catch((e) => showNotice(t("rate.failed", { e: e.message })));
    };
  });
}
