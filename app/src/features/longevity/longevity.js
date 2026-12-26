// longevity.js — „Longevity Kitchen“ (#/longevity, US-20): Themenkarten zu gesundem Essen, jede Aussage mit
// Quelle und Bewertung. Die Texte stehen in data/longevity.json und werden erst beim Öffnen geladen.

import { state } from "../../store.js";
import { esc, appHeader, wireHeader, buildLine } from "../../ui/helpers.js";
import { navigate } from "../../router.js";
import { t, shortDate } from "../../i18n.js";
import { RATINGS, recipesFor } from "./logic.js";

const BADGE = { strong: "alltag", mixed: "besonders", weak: "totry", guideline: "prep" };
const badge = (r) => `<span class="badge ${BADGE[r]}">${t("longevity.rating." + r)}</span>`;

const claimHtml = (c) => `
  <li>
    <div class="lk-claim">${badge(c.rating)} <strong>${esc(c.text)}</strong></div>
    <div class="set-note">${esc(c.note)} <a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.source)}</a></div>
  </li>`;

function topicHtml(topic) {
  const recipes = recipesFor(topic, state.recipes);
  return `
    <details class="card set-card lk-topic" data-topic="${esc(topic.id)}">
      <summary><span class="lk-icon" aria-hidden="true">${esc(topic.icon)}</span><span><span class="lk-title">${esc(topic.title)}</span><span class="lk-teaser">${esc(topic.teaser)}</span></span></summary>
      <p>${esc(topic.body)}</p>
      <h3>${t("longevity.kitchen")}</h3>
      <p>${esc(topic.kitchen)}</p>
      ${recipes.length ? `<div class="btn-row">${recipes.map((r) => `<button class="chip lk-recipe" data-recipe="${esc(r.id)}">${esc(r.name)}</button>`).join("")}</div>` : ""}
      <h3>${t("longevity.evidence")}</h3>
      <ul class="lk-claims">${topic.claims.map(claimHtml).join("")}</ul>
    </details>`;
}

export function renderLongevity(container) {
  container.innerHTML = `
    ${appHeader({ icon: "🌱", title: t("longevity.title"), sub: t("longevity.sub"), source: "longevity" })}
    <main class="app-main">
      <div class="card set-card">
        <p>${t("longevity.intro")}</p>
        <details>
          <summary>${t("longevity.howRated")}</summary>
          <ul class="lk-claims">${RATINGS.map((r) => `<li>${badge(r)} ${t("longevity.ratingNote." + r)}</li>`).join("")}</ul>
          <p class="set-note">${t("longevity.ratedBy")}</p>
        </details>
      </div>
      <div id="lk-topics"><p class="set-note" role="status">${t("longevity.loading")}</p></div>
      ${buildLine()}
    </main>`;
  wireHeader(container, "longevity");

  const box = container.querySelector("#lk-topics");
  box.onclick = (e) => {
    const chip = e.target.closest(".lk-recipe");
    if (chip) navigate("cook/" + encodeURIComponent(chip.dataset.recipe));
  };
  fetch(new URL("../../../data/longevity.json", import.meta.url))
    .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then((data) => {
      box.innerHTML = data.topics.map(topicHtml).join("")
        + `<p class="set-note">${esc(t("longevity.checked", { d: shortDate(data.checked) }))}</p>`;
    })
    .catch((err) => {
      console.warn("Longevity-Texte nicht ladbar:", err);
      box.innerHTML = `<p class="set-note" role="alert">${t("longevity.loadError")}</p>`;
    });
}
