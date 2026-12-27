// parts.js — gemeinsame Bausteine der Longevity Kitchen: Bewertung, Quellen, Rezept-Links, Laden der Texte.

import { esc } from "../../ui/helpers.js";
import { t } from "../../i18n.js";
import { recipesFor } from "./logic.js";

const BADGE = { strong: "alltag", mixed: "besonders", weak: "totry", guideline: "prep" };
export const badge = (r) => `<span class="badge ${BADGE[r]}">${t("longevity.rating." + r)}</span>`;

const claimHtml = (c) => `
  <li>
    <div class="lk-claim">${badge(c.rating)} <strong>${esc(c.text)}</strong></div>
    <div class="set-note">${esc(c.note)} <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.source)}</a></div>
  </li>`;

export const evidenceHtml = (claims) => `
  <h3>${t("longevity.evidence")}</h3>
  <ul class="lk-claims">${claims.map(claimHtml).join("")}</ul>`;

export function recipeChips(topic, all) {
  const recipes = recipesFor(topic, all);
  return recipes.length ? `<div class="btn-row">${recipes.map((r) => `<button class="chip lk-chip lk-recipe" data-recipe="${esc(r.id)}">${esc(r.name)}</button>`).join("")}</div>` : "";
}

export async function loadJson(file) {
  const r = await fetch(new URL("../../../data/" + file, import.meta.url));
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
