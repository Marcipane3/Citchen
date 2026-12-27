// longevity.js — „Longevity Kitchen“ (#/longevity, US-20): Themenkarten zu gesundem Essen, jede Aussage mit
// Quelle und Bewertung. Die Texte stehen in data/longevity.json und werden erst beim Öffnen geladen.

import { state } from "../../store.js";
import { esc, appHeader, wireHeader, buildLine } from "../../ui/helpers.js";
import { navigate } from "../../router.js";
import { t, shortDate } from "../../i18n.js";
import { RATINGS } from "./logic.js";
import { badge, evidenceHtml, recipeChips, loadJson } from "./parts.js";
import { mountBalance } from "./balance.js";
import { loadDailyTopics, dailyListHtml, wireDailyRows } from "./daily.js";

function topicHtml(topic) {
  return `
    <details class="card set-card lk-topic" data-topic="${esc(topic.id)}">
      <summary><span class="lk-icon" aria-hidden="true">${esc(topic.icon)}</span><span><span class="lk-title">${esc(topic.title)}</span><span class="lk-teaser">${esc(topic.teaser)}</span></span></summary>
      <p>${esc(topic.body)}</p>
      <p>${esc(topic.kitchen)}</p>
      ${recipeChips(topic, state.recipes)}
      ${evidenceHtml(topic.claims)}
    </details>`;
}

/** openId: diese Karte steht offen (Link aus dem Thema des Tages). */
export function renderLongevity(container, openId) {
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
      <div class="card set-card bal" id="lk-balance"></div>
      <div id="lk-topics"><p class="set-note" role="status">${t("longevity.loading")}</p></div>
      ${buildLine()}
    </main>`;
  wireHeader(container, "longevity");

  const box = container.querySelector("#lk-topics");
  box.onclick = (e) => {
    const chip = e.target.closest(".lk-recipe");
    if (chip) navigate("cook/" + encodeURIComponent(chip.dataset.recipe));
  };
  const daily = loadDailyTopics().catch((err) => { console.warn("Tagesthemen nicht ladbar:", err); return []; });
  Promise.all([loadJson("longevity.json"), daily])
    .then(([data, list]) => {
      box.innerHTML = data.topics.map(topicHtml).join("") + (list.length ? dailyListHtml(list) : "")
        + `<p class="set-note">${esc(t("longevity.checked", { d: shortDate(data.checked) }))}</p>`;
      wireDailyRows(box);
      const open = openId && [...box.children].find((el) => el.dataset.topic === openId);
      if (!open || !box.isConnected) return;
      open.open = true;
      open.scrollIntoView();
      open.querySelector("summary").focus({ preventScroll: true });
    })
    .catch((err) => {
      console.warn("Longevity-Texte nicht ladbar:", err);
      box.innerHTML = `<p class="set-note" role="alert">${t("longevity.loadError")}</p>`;
    });
  return mountBalance(container.querySelector("#lk-balance"));
}
