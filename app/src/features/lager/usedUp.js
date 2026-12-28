// usedUp.js — „What’s used up?“ nach dem Kochen (#323): Chips mit dem, was vom Kühlschrank im Gericht steckt.
// Was meist ganz weg ist, ist vorgewählt; heraus kommt es erst mit dem Knopf, und „Rückgängig“ steht gleich daneben.
// Gerechnet wird bewusst nichts: die Mengen im Lager sind freier Text.

import { emit, getItemIndex, getRecipe } from "../../store.js";
import { getFridge, updateFridge } from "../../data/lager.js";
import { itemIcon } from "../../data/catalog.js";
import { esc } from "../../ui/helpers.js";
import { t, tn } from "../../i18n.js";
import { fridgeUsedBy } from "../cookbook/cooknow.js";
import { likelyGone } from "./fresh.js";
import { fridgeLabel, putBack, takeOut } from "./logic.js";

/** Zeichnet die Frage in `el` → true; false (el bleibt leer), wenn nichts aus dem Kühlschrank im Gericht steckt. */
export async function showUsedUp(el, recipeId) {
  const recipe = getRecipe(recipeId), index = getItemIndex();
  const used = recipe ? fridgeUsedBy(recipe, await getFridge(), index) : [];
  if (!used.length) return false;
  const items = used.map((x) => x.item);
  // Ohne Zutaten-Stamm (Sekunden nach dem Start) wäre die Vorwahl geraten: dann keine.
  const picked = new Set(index ? used.filter((x) => x.sure && likelyGone(x.item.name, index)).map((x) => x.item.name) : []);

  const change = async (fn) => {
    try { await updateFridge(fn); } catch (e) { el.querySelector(".uu-said").textContent = t("lager.takeOutFailed"); return false; }
    emit(); // „What can I cook now?“ dahinter
    return true;
  };

  function ask() {
    el.innerHTML = `<div class="used-up">
      <h3>${t("lager.cookedHeading")}</h3>
      <p class="set-note">${t("lager.cookedNote")}</p>
      <div class="stock-grid">${items.map((f) => `<button class="stock-chip" data-name="${esc(f.name)}">
        <span class="sc-ic" aria-hidden="true">${esc(f.icon || itemIcon(f.name, "🧊"))}</span>${esc(fridgeLabel(f.name))}</button>`).join("")}</div>
      <button class="btn-primary uu-take"></button>
      <p class="set-note uu-said" role="status"></p></div>`;
    const take = el.querySelector(".uu-take");
    const paint = () => {
      el.querySelectorAll(".stock-chip").forEach((b) => {
        b.classList.toggle("on", picked.has(b.dataset.name));
        b.setAttribute("aria-pressed", String(picked.has(b.dataset.name)));
      });
      take.disabled = !picked.size;
      take.textContent = picked.size ? tn("lager.takeOut", picked.size) : t("lager.takeOutNone");
    };
    el.querySelectorAll(".stock-chip").forEach((b) => {
      b.onclick = () => { if (!picked.delete(b.dataset.name)) picked.add(b.dataset.name); paint(); };
    });
    take.onclick = async () => {
      take.disabled = true;
      let taken = [];
      if (await change((f) => { const res = takeOut(f, [...picked]); taken = res.taken; return res.fridge; })) said(taken);
      else take.disabled = false;
    };
    paint();
  }

  function said(taken) {
    el.innerHTML = `<div class="used-up"><div class="uu-done"><p class="uu-said" role="status"></p>
      <button class="btn-sec uu-undo">${t("shopping.undo")}</button></div></div>`;
    el.querySelector(".uu-said").textContent = taken.length ? tn("lager.taken", taken.length) : t("lager.takenElsewhere");
    const undo = el.querySelector(".uu-undo");
    if (!taken.length) { undo.remove(); return; } // ein zweites Fenster war schneller
    undo.focus({ preventScroll: true });
    undo.onclick = async () => {
      undo.disabled = true;
      if (await change((f) => putBack(f, taken))) { ask(); el.querySelector(".uu-take").focus({ preventScroll: true }); }
      else undo.disabled = false;
    };
  }

  ask();
  return true;
}
