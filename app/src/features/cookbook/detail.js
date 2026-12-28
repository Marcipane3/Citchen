// detail.js — Rezept-Detailansicht (Bottom-Sheet). v1-Parität P5.1–P5.13
// plus v2: strukturierte Tipps prominent (Priorität laut Spec).

import { getItemIndex, getRecipe, getStoredRecipe, updateRecipe, deleteRecipe, onState } from "../../store.js";
import * as drive from "../../data/drive.js";
import { parseTipps, hasStructuredTipps, formatTime } from "../../data/derive.js";
import { esc, metaBadges, loadHeroInto, compressImage, clickOnKey } from "../../ui/helpers.js";
import { ingredientIcons } from "../../data/catalog.js";
import { openSheet, closeAllSheets } from "../../ui/sheet.js";
import { askConfirm, showNotice } from "../../ui/dialog.js";
import { recipeToMarkdown, shareRecipeText } from "./export.js";
import { openForm } from "./form.js";
import { afterCooked } from "./cooked.js";
import { navigate } from "../../router.js";
import { isPremium } from "../../ai/gate.js";
import { t, tn, tCat, tLastCooked } from "../../i18n.js";
import { estimateNutrition, formatMacros } from "../../data/nutrition.js";
import { goalShare } from "../../data/nutritionGoal.js";
import { getNutritionGoal } from "../../data/settings.js";
import { foodGroup } from "../../data/foodGroup.js";
import { cookedMeal, dayString } from "../../data/mealLog.js";
import { cookedToday, forgetCooked, noteCooked } from "../../data/cookedToday.js";
import { logMeals } from "../../data/mealStore.js";
import { MEAL_CATEGORIES } from "../planner/logic.js";

function tippsHTML(r) {
  if (!r.tips) return "";
  const p = parseTipps(r.tips);
  if (!hasStructuredTipps(p)) {
    return `<h3>${t("detail.tips")}</h3><p class="tips-box">${esc(p.rest || r.tips)}</p>`;
  }
  return `
    <h3>${t("detail.tips")}</h3>
    <div class="tips-box">
      ${p.toppings.length ? `<div class="tipp-sec"><span class="tl">${t("detail.tippTopping")}</span><br>${p.toppings.map(esc).join("<br>")}</div>` : ""}
      ${p.variationen.length ? `<div class="tipp-sec"><span class="tl">${t("detail.tippVariation")}</span><br>${p.variationen.map(esc).join("<br>")}</div>` : ""}
      ${p.alltagsUpgrade ? `<div class="tipp-sec"><span class="tl">${t("detail.tippUpgrade")}</span><br>${esc(p.alltagsUpgrade)}</div>` : ""}
      ${p.technik ? `<div class="tipp-sec"><span class="tl">${t("detail.tippTechnik")}</span><br>${esc(p.technik)}</div>` : ""}
      ${p.rest ? `<div class="tipp-sec">${esc(p.rest)}</div>` : ""}
    </div>`;
}

function nutritionHTML(r) {
  const m = formatMacros(estimateNutrition(r, getItemIndex()));
  if (!m) return "";
  const cells = ["kcal", "protein", "carbs", "fat"].map((k) => `<span class="nut-cell"><b>${esc(m[k])}</b>${k === "kcal" ? "" : " " + esc(t("detail.nut." + k))}</span>`).join(" · ");
  return `<p class="nutrition" style="font-size:13px;color:var(--muted);margin-top:4px">${cells} <span class="nut-per">(${esc(t(m.per === "piece" ? "detail.nut.perPiece" : "detail.nut.perServing"))})</span></p>`;
}

/** Zeile unter den Nährwerten: Anteil am Tagesziel. Nur mit Zielwert (kcal oder Protein), nur auf diesem Gerät. */
async function showGoalShare(el, r) {
  const line = el.querySelector(".nutrition");
  if (!line) return;
  const est = estimateNutrition(r, getItemIndex());
  const share = goalShare(est, await getNutritionGoal());
  if (!share) return;
  const a = est.approx ? "≈ " : "";
  const parts = ["kcal", "protein"].filter((k) => share[k] !== null).map((k) => t("detail.nut.share." + k, { n: a + share[k] }));
  const p = document.createElement("p");
  p.className = "nut-goal";
  p.textContent = t(est.per === "piece" ? "detail.nut.sharePiece" : "detail.nut.shareServing", { v: parts.join(` ${t("detail.nut.and")} `) });
  line.after(p);
}

const ratingText = (n) => (n ? t("a11y.rating", { n }) : t("a11y.notRated"));

/** cook(id): was „Heute gekocht“ tut; der Wochenplan merkt sich dabei auch den Tag. */
export function openDetail(id, { cook = markCooked } = {}) {
  const r = getRecipe(id);
  if (!r) return;

  const html = `
    <div class="sheet-head">
      <span class="cat-label">${esc(tCat(r.category))}</span>
      <div class="hd-r">
        <button class="heart" aria-pressed="${!!r.favorite}" aria-label="${t("detail.favoriteTitle")}" title="${t("detail.favoriteTitle")}">${r.favorite ? "♥" : "♡"}</button>
        <button class="icon-btn close" aria-label="${t("common.close")}">✕</button>
      </div>
    </div>
    <div class="hero" data-hero="${esc(r.id)}"></div>
    <div class="detail-name">${esc(r.name)}</div>
    <div class="stars" data-rate role="group" aria-label="${esc(ratingText(r.rating))}">${[1, 2, 3, 4, 5].map((i) => `<span class="star ${i <= r.rating ? "on" : ""}" data-v="${i}" role="button" tabindex="0" aria-pressed="${i === r.rating}" aria-label="${tn("a11y.stars", i)}">★</span>`).join("")}</div>
    <div class="rmeta">${r.time ? `⏱ ${esc(formatTime(r.time))}` : ""} ${r.servings ? `· ${t("detail.servings", { v: esc(r.servings) })}` : ""} ${r.cookedCount ? `· ${t("detail.timesCooked", { n: r.cookedCount })}` : ""}</div>
    ${nutritionHTML(r)}
    ${metaBadges(r) ? `<div class="badges">${metaBadges(r)}</div>` : ""}
    ${(r.prepTime || r.cookTime || r.totalTime) ? `<p style="font-size:13px;color:var(--muted);margin-top:4px">⏱ ${[r.prepTime ? `${r.prepTime}′` : "", r.cookTime ? `${r.cookTime}′` : "", r.totalTime ? `Σ ${r.totalTime}′` : ""].filter(Boolean).join(" · ")}</p>` : ""}
    ${r.lastCooked ? `<p style="font-size:13px;color:var(--muted);font-style:italic;margin-top:4px">${t("detail.lastCooked", { v: esc(tLastCooked(r.lastCooked)) })}</p>` : ""}

    <button class="photo-add">${t("detail.addPhoto")}</button>
    ${r.photos && r.photos.length ? `<div class="photostrip">${r.photos.map((p) => `
      <div class="ph"><div class="thumb" data-photo="${esc(p.id)}" role="img" aria-label="${t("a11y.photo")}"></div><button class="rm" data-rm="${esc(p.id)}" aria-label="${t("a11y.removePhoto")}">✕</button></div>`).join("")}</div>` : ""}

    ${r.ingredients && r.ingredients.length ? `<h3>${t("detail.ingredients")}</h3><ul class="ing-list">${ingLines(r)}</ul>
      <button class="btn-sec add-ing-shop" style="width:100%;margin-top:6px">${t("detail.toShopping")}</button>` : ""}
    ${r.steps && r.steps.length ? `<h3>${t("detail.steps")}</h3><ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
    ${tippsHTML(r)}

    <h3>${t("detail.noteTitle")}</h3>
    <textarea class="f fb" aria-label="${t("detail.noteTitle")}" placeholder='${t("detail.notePlaceholder")}'>${esc(r.feedback || "")}</textarea>
    <button class="btn-sec fb-save" style="margin-top:8px">${t("detail.noteSave")}</button>
    <p class="fb-note">${t("detail.noteHint")}</p>

    <div class="actions">
      <button class="btn-primary btn-cook act-cook">${t("detail.cookMode")}</button>
      <button class="btn-primary cooked">${t("detail.cookedToday")}</button>
      <button class="btn-sec act-share">${t("detail.share")}</button>
      <button class="btn-sec edit">✎ ${t("common.edit")}</button>
      ${isPremium() ? `<button class="btn-sec act-ai-change">${t("detail.changeWithAssistant")}</button>` : ""}
      <button class="btn-sec btn-del del">🗑 ${t("common.delete")}</button>
    </div>
    <button class="btn-sec back" style="width:100%;margin-top:10px">${t("detail.backToList")}</button>
  `;

  // Die Sterne folgen der gespeicherten Bewertung: „How was it?“ liegt nach dem Kochen über diesem Blatt.
  const paintStars = () => {
    const rating = getRecipe(id)?.rating || 0;
    el.querySelectorAll("[data-rate] .star").forEach((x) => {
      x.classList.toggle("on", +x.dataset.v <= rating);
      x.setAttribute("aria-pressed", String(+x.dataset.v === rating));
    });
    el.querySelector("[data-rate]").setAttribute("aria-label", ratingText(rating));
  };
  const offState = onState(() => paintStars());
  const { el, close } = openSheet(html, { onClose: offState });

  // Bilder laden
  loadHeroInto(el.querySelector(".hero"), r);
  showGoalShare(el, r).catch(() => {}); // nur eine Zusatzzeile: ohne sie bleibt das Rezept vollständig
  el.querySelectorAll("[data-photo]").forEach((ph) => {
    if (drive.isSignedIn()) {
      drive.imageUrl(ph.dataset.photo).then((u) => { ph.style.backgroundImage = `url("${u}")`; }).catch(() => {});
    }
  });

  // Bewertung (gleicher Stern nochmal = eins runter, v1-Verhalten)
  el.querySelector("[data-rate]").onkeydown = clickOnKey;
  el.querySelectorAll("[data-rate] .star").forEach((s) => {
    s.onclick = async () => {
      const v = +s.dataset.v;
      const newRating = getRecipe(id)?.rating === v ? v - 1 : v;
      try { await updateRecipe(id, (x) => { x.rating = newRating; }); } catch (err) { showNotice(err.message); }
    };
  });

  // Favorit
  el.querySelector(".heart").onclick = async (e) => {
    const newVal = !r.favorite;
    e.target.textContent = newVal ? "♥" : "♡";
    e.target.setAttribute("aria-pressed", String(newVal));
    try { await updateRecipe(r.id, (x) => { x.favorite = newVal; }); r.favorite = newVal; } catch (err) { showNotice(err.message); }
  };

  // Foto aufnehmen/hochladen (frischer Input pro Klick — mobil zuverlässiger)
  el.querySelector(".photo-add").onclick = () => {
    if (!drive.isSignedIn()) { showNotice(t("detail.photoNeedsLogin")); return; }
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = "image/*";
    inp.style.cssText = "position:fixed;left:-9999px;opacity:0";
    document.body.appendChild(inp);
    inp.onchange = async () => {
      const f = inp.files && inp.files[0];
      inp.remove();
      if (!f) return;
      try {
        const blob = await compressImage(f);
        const fid = await drive.uploadImage(blob, `kochbuch-foto-${r.id}-${Date.now()}.jpg`);
        await updateRecipe(r.id, (x) => { x.photos = [{ id: fid, added: new Date().toISOString() }, ...(x.photos || [])]; });
        close();
        openDetail(r.id);
      } catch (err) { showNotice(t("detail.photoFail", { msg: err.message })); }
    };
    inp.click();
  };

  // Foto löschen
  el.querySelectorAll("[data-rm]").forEach((b) => {
    b.onclick = async () => {
      if (!(await askConfirm(t("detail.confirmPhotoDelete"), { ok: t("common.delete"), danger: true }))) return;
      const fid = b.dataset.rm;
      try {
        await updateRecipe(r.id, (x) => { x.photos = (x.photos || []).filter((p) => p.id !== fid); });
        drive.deleteFile(fid);
        closeAllSheets();
        openDetail(r.id);
      } catch (err) { showNotice(err.message); }
    };
  });

  // Notiz für Claude
  el.querySelector(".fb-save").onclick = async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    const val = el.querySelector(".fb").value.trim();
    btn.disabled = true;
    btn.textContent = t("common.saved");
    try { await updateRecipe(r.id, (x) => { x.feedback = val; }); } catch (err) { showNotice(err.message); }
    setTimeout(() => { if (btn.isConnected) { btn.disabled = false; btn.textContent = t("detail.noteSave"); } }, 1600);
  };

  // Zutaten auf die Einkaufsliste (P5.8) — aggregiert, Vorrat abgezogen
  const addIngBtn = el.querySelector(".add-ing-shop");
  if (addIngBtn) addIngBtn.onclick = async () => {
    if (addIngBtn.disabled) return;          // BH-10: Doppel-Tipp würde alle Mengen verdoppeln
    addIngBtn.disabled = true;
    let res, showAddedSheet;
    try {
      const shop = await import("../shopping/shopping.js");
      const { addRecipesToList } = shop;
      showAddedSheet = shop.showAddedSheet;
      // Lager wird abgezogen (T6).
      res = await addRecipesToList([getStoredRecipe(r.id) || r]);
    } finally {
      addIngBtn.disabled = false;
    }
    const { items, skipped } = res;
    if (!items.length) { showNotice(skipped ? t("detail.allInStock") : t("detail.nothingToAdd")); return; }
    // T9 (UX-14): Ergebnis-Blatt statt confirm() — zeigt, was neu ist und was aufaddiert wurde.
    showAddedSheet(res, { onToList: () => { closeAllSheets(); navigate("shopping"); } });
  };

  // Aktionen
  el.querySelector(".back").onclick = close;
  el.querySelector(".act-share").onclick = async (e) => {
    const btn = e.currentTarget;
    const orig = btn.textContent;
    try {
      // Rezepttext „wie gespeichert“.
      const src = getStoredRecipe(r.id) || r;
      const res = await shareRecipeText(recipeToMarkdown(src), src.name);
      if (res === "copied") {
        btn.textContent = t("detail.shareCopied");
        setTimeout(() => { btn.textContent = orig; }, 2000);
      }
    } catch (err) {
      showNotice(t("detail.shareFail", { msg: err.message }));
    }
  };
  el.querySelector(".act-cook").onclick = () => { closeAllSheets(); navigate(`cook/${r.id}`); };
  // T3 (DG-02): bearbeitet wird immer das gespeicherte Rezept, nie die Anzeige-Sicht mit abgeleiteten items.
  el.querySelector(".edit").onclick = () => { close(); openForm(getStoredRecipe(r.id) || r); };
  // G3.2 (#73): Assistent mit diesem Rezept im Anhang öffnen; ohne Schlüssel unsichtbar.
  const aiChange = el.querySelector(".act-ai-change");
  if (aiChange) aiChange.onclick = () => import("../assistant/assistant.js").then((m) => m.startChange(r.id));
  el.querySelector(".cooked").onclick = async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = t("detail.cookedDone");
    try {
      // Der Kochmodus hat es heute schon gezählt: dasselbe Kochen, also nur noch einmal fragen.
      if ((await cookedToday(id))?.finished) afterCooked(id);
      else await cook(id);
    } catch (err) { showNotice(err.message); }
    setTimeout(() => { if (btn.isConnected) { btn.disabled = false; btn.textContent = t("detail.cookedToday"); } }, 1600);
  };
  el.querySelector(".del").onclick = async () => {
    if (!(await askConfirm(t("detail.confirmDelete"), { ok: t("common.delete"), danger: true }))) return;
    // Ein Foto-Upload kann das Blatt hinter der Frage neu geöffnet haben: aktuelles Rezept, alle Blätter zu.
    try { await removeRecipe(getStoredRecipe(r.id) || r); closeAllSheets(); } catch (err) { showNotice(err.message); }
  };
}

/**
 * „Heute gekocht“: Monat und Zähler am Rezept (auch für den Wochenplan), dazu ein Eintrag im Ess-Protokoll (#321).
 * Fragt dabei „How was it?“ (cooked.js): gleich beim Tippen, das Speichern kann hinter einem Drive-Abgleich warten.
 * dates: der Tag, an dem es gegessen wurde (sonst heute), danach Tage mit Resten. onStored wie bei updateRecipe.
 */
export function markCooked(id, { dates = [dayString(new Date())], onStored } = {}) {
  noteCooked(id);
  const saved = updateRecipe(id, (x) => {
    x.lastCooked = new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric" });
    x.cookedCount = (x.cookedCount || 0) + 1;
  }, {
    onStored: () => {
      const recipe = getRecipe(id);
      if (recipe && MEAL_CATEGORIES.includes(recipe.category)) {
        const group = foodGroup(recipe, getItemIndex());
        logMeals(dates.map((date, i) => cookedMeal(date, id, group, i > 0))).catch((e) => console.warn("Ess-Protokoll nicht gespeichert:", e));
      }
      return onStored?.();
    },
  });
  afterCooked(id);
  saved.catch(() => forgetCooked(id));
  return saved;
}

/** Rezept löschen wie in der Detailansicht: Drive-Fotos aufräumen, dann das Rezept entfernen (auch für den Assistenten, #74). */
export async function removeRecipe(r) {
  (r.photos || []).forEach((p) => drive.deleteFile(p.id)); // Drive-Fotos mit aufräumen
  await deleteRecipe(r.id);
}

/** D2: Zutaten mit Katalog-Symbol. */
function ingLines(r) {
  const icons = ingredientIcons(r.ingredients);
  return r.ingredients.map((i, n) => `<li><span class="ing-ic" aria-hidden="true">${icons[n] || "·"}</span><span>${esc(i)}</span></li>`).join("");
}
