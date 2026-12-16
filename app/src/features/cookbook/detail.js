// detail.js — Rezept-Detailansicht (Bottom-Sheet). v1-Parität P5.1–P5.13
// plus v2: strukturierte Tipps prominent (Priorität laut Spec).

import { state, getItemIndex, getRecipe, getRecipeDe, updateRecipe, deleteRecipe } from "../../store.js";
import * as drive from "../../data/drive.js";
import { parseTipps, hasStructuredTipps, formatTime } from "../../data/derive.js";
import { esc, metaBadges, loadHeroInto, compressImage } from "../../ui/helpers.js";
import { ingredientIcons } from "../../data/catalog.js";
import { openSheet, closeAllSheets } from "../../ui/sheet.js";
import { recipeToMarkdown, shareRecipeText } from "./export.js";
import { openForm } from "./form.js";
import { navigate } from "../../router.js";
import { isPremium } from "../../ai/gate.js";
import { t, tn, tCat, tLastCooked, getLang } from "../../i18n.js";
import { estimateNutrition, formatMacros } from "../../data/nutrition.js";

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
  const m = formatMacros(estimateNutrition(r, getItemIndex()), getLang());
  if (!m) return "";
  const cells = ["kcal", "protein", "carbs", "fat"].map((k) => `<span class="nut-cell"><b>${esc(m[k])}</b> ${esc(t("detail.nut." + k))}</span>`).join(" · ");
  return `<p class="nutrition" style="font-size:13px;color:var(--muted);margin-top:4px">${cells} <span class="nut-per">(${esc(t(m.per === "piece" ? "detail.nut.perPiece" : "detail.nut.perServing"))})</span></p>`;
}

export function openDetail(id) {
  const r = getRecipe(id);
  if (!r) return;

  const html = `
    <div class="sheet-head">
      <span class="cat-label">${esc(tCat(r.category))}</span>
      <div class="hd-r">
        <button class="heart" title="${t("detail.favoriteTitle")}">${r.favorite ? "♥" : "♡"}</button>
        <button class="icon-btn close" aria-label="${t("common.close")}">✕</button>
      </div>
    </div>
    <div class="hero" data-hero="${esc(r.id)}"></div>
    <div class="detail-name">${esc(r.name)}</div>
    <div class="stars" data-rate>${[1, 2, 3, 4, 5].map((i) => `<span class="star ${i <= r.rating ? "on" : ""}" data-v="${i}">★</span>`).join("")}</div>
    <div class="rmeta">${r.time ? `⏱ ${esc(formatTime(r.time))}` : ""} ${r.servings ? `· ${t("detail.servings", { v: esc(r.servings) })}` : ""} ${r.cookedCount ? `· ${t("detail.timesCooked", { n: r.cookedCount })}` : ""}</div>
    ${nutritionHTML(r)}
    ${metaBadges(r) ? `<div class="badges">${metaBadges(r)}</div>` : ""}
    ${(r.prepTime || r.cookTime || r.totalTime) ? `<p style="font-size:13px;color:var(--muted);margin-top:4px">⏱ ${[r.prepTime ? `${r.prepTime}′` : "", r.cookTime ? `${r.cookTime}′` : "", r.totalTime ? `Σ ${r.totalTime}′` : ""].filter(Boolean).join(" · ")}</p>` : ""}
    ${r.lastCooked ? `<p style="font-size:13px;color:var(--muted);font-style:italic;margin-top:4px">${t("detail.lastCooked", { v: esc(tLastCooked(r.lastCooked)) })}</p>` : ""}

    <button class="photo-add">${t("detail.addPhoto")}</button>
    ${r.photos && r.photos.length ? `<div class="photostrip">${r.photos.map((p) => `
      <div class="ph"><div class="thumb" data-photo="${esc(p.id)}"></div><button class="rm" data-rm="${esc(p.id)}" aria-label="${t("common.remove")}">✕</button></div>`).join("")}</div>` : ""}

    ${r.ingredients && r.ingredients.length ? `<h3>${t("detail.ingredients")}</h3><ul class="ing-list">${ingLines(r)}</ul>
      <button class="btn-sec add-ing-shop" style="width:100%;margin-top:6px">${t("detail.toShopping")}</button>` : ""}
    ${r.steps && r.steps.length ? `<h3>${t("detail.steps")}</h3><ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
    ${tippsHTML(r)}

    <h3>${t("detail.noteTitle")}</h3>
    <textarea class="f fb" placeholder='${t("detail.notePlaceholder")}'>${esc(r.feedback || "")}</textarea>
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

  const { el, close } = openSheet(html);

  // Bilder laden
  loadHeroInto(el.querySelector(".hero"), r);
  el.querySelectorAll("[data-photo]").forEach((ph) => {
    if (drive.isSignedIn()) {
      drive.imageUrl(ph.dataset.photo).then((u) => { ph.style.backgroundImage = `url("${u}")`; }).catch(() => {});
    }
  });

  // Bewertung (gleicher Stern nochmal = eins runter, v1-Verhalten)
  el.querySelectorAll("[data-rate] .star").forEach((s) => {
    s.onclick = async () => {
      const v = +s.dataset.v;
      const newRating = (r.rating === v) ? v - 1 : v;
      el.querySelectorAll("[data-rate] .star").forEach((x) => x.classList.toggle("on", +x.dataset.v <= newRating));
      try { await updateRecipe(r.id, (x) => { x.rating = newRating; }); r.rating = newRating; } catch (err) { alert(err.message); }
    };
  });

  // Favorit
  el.querySelector(".heart").onclick = async (e) => {
    const newVal = !r.favorite;
    e.target.textContent = newVal ? "♥" : "♡";
    try { await updateRecipe(r.id, (x) => { x.favorite = newVal; }); r.favorite = newVal; } catch (err) { alert(err.message); }
  };

  // Foto aufnehmen/hochladen (frischer Input pro Klick — mobil zuverlässiger)
  el.querySelector(".photo-add").onclick = () => {
    if (!drive.isSignedIn()) { alert(t("detail.photoNeedsLogin")); return; }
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
      } catch (err) { alert(t("detail.photoFail", { msg: err.message })); }
    };
    inp.click();
  };

  // Foto löschen
  el.querySelectorAll("[data-rm]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm(t("detail.confirmPhotoDelete"))) return;
      const fid = b.dataset.rm;
      try {
        await updateRecipe(r.id, (x) => { x.photos = (x.photos || []).filter((p) => p.id !== fid); });
        drive.deleteFile(fid);
        close();
        openDetail(r.id);
      } catch (err) { alert(err.message); }
    };
  });

  // Notiz für Claude
  el.querySelector(".fb-save").onclick = async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    const val = el.querySelector(".fb").value.trim();
    btn.disabled = true;
    btn.textContent = t("common.saved");
    try { await updateRecipe(r.id, (x) => { x.feedback = val; }); } catch (err) { alert(err.message); }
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
      // Einkaufsliste matcht gegen den deutschen Katalog → deutsches Rezept aggregieren;
      // angezeigt wird der Artikelname in der UI-Sprache (S3). Lager wird abgezogen (T6).
      res = await addRecipesToList([getRecipeDe(r.id) || r], { displayById: { [r.id]: r } });
    } finally {
      addIngBtn.disabled = false;
    }
    const { items, skipped } = res;
    if (!items.length) { alert(skipped ? t("detail.allInStock") : t("detail.nothingToAdd")); return; }
    // T9 (UX-14): Ergebnis-Blatt statt confirm() — zeigt, was neu ist und was aufaddiert wurde.
    showAddedSheet(res, { onToList: () => { closeAllSheets(); navigate("shopping"); } });
  };

  // Aktionen
  el.querySelector(".back").onclick = close;
  el.querySelector(".act-share").onclick = async (e) => {
    const btn = e.currentTarget;
    const orig = btn.textContent;
    try {
      // Immer das deutsche Original teilen, nie die Übersetzung (Rezepttext „wie gespeichert“).
      const src = getRecipeDe(r.id) || r;
      const res = await shareRecipeText(recipeToMarkdown(src), src.name);
      if (res === "copied") {
        btn.textContent = t("detail.shareCopied");
        setTimeout(() => { btn.textContent = orig; }, 2000);
      }
    } catch (err) {
      alert(t("detail.shareFail", { msg: err.message }));
    }
  };
  el.querySelector(".act-cook").onclick = () => { closeAllSheets(); navigate(`cook/${r.id}`); };
  // T3 (DG-02): bearbeitet wird immer das deutsche Original, nie die Übersetzung — sonst landet
  // der übersetzte Text in der deutschen Drive-Datei (geteilt mit v1 + Projekt-Claude).
  el.querySelector(".edit").onclick = () => { close(); openForm(getRecipeDe(r.id) || r); };
  // G3.2 (#73): Assistent mit diesem Rezept (deutsches Original) im Anhang öffnen; ohne Schlüssel unsichtbar.
  const aiChange = el.querySelector(".act-ai-change");
  if (aiChange) aiChange.onclick = () => import("../assistant/assistant.js").then((m) => m.startChange(r.id));
  el.querySelector(".cooked").onclick = async (e) => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = t("detail.cookedDone");
    try {
      await updateRecipe(r.id, (x) => {
        x.lastCooked = new Date().toLocaleDateString("de-DE", { month: "long", year: "numeric" });
        x.cookedCount = (x.cookedCount || 0) + 1;
      });
    } catch (err) { alert(err.message); }
    setTimeout(() => { if (btn.isConnected) { btn.disabled = false; btn.textContent = t("detail.cookedToday"); } }, 1600);
  };
  el.querySelector(".del").onclick = async () => {
    if (!confirm(t("detail.confirmDelete"))) return;
    try { await removeRecipe(r); close(); } catch (err) { alert(err.message); }
  };
}

/** Rezept löschen wie in der Detailansicht: Drive-Fotos aufräumen, dann das Rezept entfernen (auch für den Assistenten, #74). */
export async function removeRecipe(r) {
  (r.photos || []).forEach((p) => drive.deleteFile(p.id)); // Drive-Fotos mit aufräumen
  await deleteRecipe(r.id);
}

/** D2: Zutaten mit Katalog-Symbol (Match auf der deutschen Zeile, Anzeige lokalisiert). */
function ingLines(r) {
  const de = getRecipeDe(r.id);
  const icons = ingredientIcons(r.ingredients, (de && de.ingredients) || []);
  return r.ingredients.map((i, n) => `<li><span class="ing-ic" aria-hidden="true">${icons[n] || "·"}</span><span>${esc(i)}</span></li>`).join("");
}
