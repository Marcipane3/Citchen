// deck.js — „Swipe through dishes“: fünf Gerichte als Karten zum Durchwischen, oben ein Filter. Jede Karte führt direkt in
// den Kochmodus oder in den Wochenplan; einen Tag muss niemand wählen. Wischen ist gewöhnliches Scrollen: es entscheidet nichts.

import { getItemIndex, getRecipe, state } from "../../store.js";
import { getPantry, getFridge } from "../../data/lager.js";
import { getTotalMinutes } from "../../data/derive.js";
import { estimateNutrition, formatKcal } from "../../data/nutrition.js";
import { esc, hydrateHeroes, keepFocus } from "../../ui/helpers.js";
import { closeAllSheets, openSheet } from "../../ui/sheet.js";
import { showNotice } from "../../ui/dialog.js";
import { navigate } from "../../router.js";
import { stockCheck } from "../cookbook/cooknow.js";
import { openDetail } from "../cookbook/detail.js";
import { rankIdeas, filterIdeas, ideaFilters, deckFrom } from "./ideas.js";
import { t, tDay } from "../../i18n.js";

const LINES = 7; // so viele Zutaten zeigt eine Karte
const NAMES = 3;

const names = (list) => list.slice(0, NAMES).join(", ") + (list.length > NAMES ? ` ${t("ideas.more", { n: list.length - NAMES })}` : "");
const filterLabel = (f) => t(["all", "home", "quick"].includes(f) ? "ideas." + f : "ideas.group." + f);

function whyHTML({ recipe, stock }) {
  const lines = [];
  const other = stock?.uses.filter((x) => !stock.soon.includes(x)) || [];
  if (stock?.soon.length) lines.push(t("ideas.soon", { items: names(stock.soon) }));
  if (other.length) lines.push(t("ideas.uses", { items: names(other) }));
  if (stock) lines.push(stock.missing.length ? t("ideas.missing", { items: names(stock.missing) }) : t("ideas.have"));
  if (recipe.favorite) lines.push(t("ideas.fav"));
  else if (recipe.toTry && !recipe.cookedCount) lines.push(t("ideas.totry"));
  return lines.map((x) => `<p>${esc(x)}</p>`).join("");
}

const weekLabel = (day) => (day ? t("ideas.planned", { d: tDay(day) }) : t("ideas.week"));

function cardHTML(idea, i, count, day) {
  const r = idea.recipe, mins = getTotalMinutes(r), kcal = formatKcal(estimateNutrition(r, getItemIndex()));
  const lines = (r.ingredients || []).map((x) => x.replace(/🛒/gu, "").trim());
  const title = `idea-${i}`;
  return `
    <article class="idea" data-id="${esc(r.id)}" aria-labelledby="${title}">
      <div class="idea-hero" data-hero="${esc(r.id)}"></div>
      <div class="idea-top">${idea.group ? `<span class="badge">${t("ideas.group." + idea.group)}</span>` : ""}<span class="idea-pos">${t("ideas.pos", { n: i + 1, m: count })}</span></div>
      <h3 class="idea-name" id="${title}">${esc(r.name)}</h3>
      <p class="idea-meta">${esc([mins ? `⏱ ${mins} min` : "", kcal].filter(Boolean).join(" · "))}</p>
      <div class="idea-why">${whyHTML(idea)}</div>
      <ul>${lines.slice(0, LINES).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <button class="idea-full" aria-describedby="${title}">${lines.length > LINES ? `${t("ideas.more", { n: lines.length - LINES })} · ` : ""}${t("ideas.full")} →</button>
      <div class="idea-actions">
        <button class="btn-sec idea-week" aria-describedby="${title}" aria-disabled="${!!day}">${weekLabel(day)}</button>
        <button class="btn-primary idea-cook" aria-describedby="${title}">${t("ideas.cook")}</button>
      </div>
    </article>`;
}

/**
 * plannedIds/avoidIds: siehe rankIdeas. onWeek(recipe) plant ein → { day, text, newWeek } oder null, wenn nichts geplant wurde.
 * newWeek: Der Plan hat neu begonnen, was hier vorher eingeplant wurde, steht nicht mehr darin.
 */
export async function openDeck({ plannedIds, avoidIds, onWeek }) {
  const [pantry, fridge] = await Promise.all([getPantry(), getFridge()]);
  const index = getItemIndex();
  let ideas = rankIdeas(state.recipes, {
    index, check: stockCheck({ pantry, fridge, index }), plannedIds, avoidIds, seed: Date.now() & 0xffffffff,
  });
  const plannedOn = new Map(); // hier eingeplant: Rezept-ID → Tag
  let filter = "all", from = 0;

  const { el } = openSheet(`
    <div class="sheet-head"><span class="cat-label">${t("ideas.title")}</span><button class="icon-btn close" aria-label="${t("common.close")}">✕</button></div>
    <div class="chips idea-filters" role="group" aria-label="${t("ideas.filters")}"></div>
    <div class="idea-deck" role="region" aria-label="${t("ideas.cards")}"></div>
    <p class="idea-said" role="status"></p>`);
  el.classList.add("idea-sheet");
  const chips = el.querySelector(".idea-filters"), deck = el.querySelector(".idea-deck"), said = el.querySelector(".idea-said");

  function paint() {
    chips.querySelectorAll(".chip").forEach((b) => {
      b.classList.toggle("active", b.dataset.key === filter);
      b.setAttribute("aria-pressed", String(b.dataset.key === filter));
    });
    const list = filterIdeas(ideas, filter);
    const { cards, next, nextCount } = deckFrom(list, from);
    keepFocus(deck, () => {
      deck.innerHTML = cards.map((d, i) => cardHTML(d, from + i, list.length, plannedOn.get(d.recipe.id))).join("")
        + (nextCount || from ? `<button class="idea-next">↻ ${nextCount ? t("ideas.next", { n: nextCount }) : t("ideas.again")}</button>` : "")
        + (cards.length ? "" : `<p class="empty">${t("ideas.none")}</p>`);
    });
    deck.scrollLeft = 0;
    hydrateHeroes(deck, state.recipes);
    const more = deck.querySelector(".idea-next");
    if (more) more.onclick = () => { from = next; paint(); deck.querySelector(".idea-full")?.focus({ preventScroll: true }); };
  }

  chips.innerHTML = ideaFilters(ideas).map((f) => `<button class="chip" data-key="${f}">${filterLabel(f)}</button>`).join("");
  chips.onclick = (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    filter = chip.dataset.key;
    from = 0;
    paint();
  };

  deck.onclick = async (e) => {
    const card = e.target.closest(".idea"), btn = e.target.closest("button");
    if (!card || !btn) return;
    const { recipe } = ideas.find((d) => d.recipe.id === card.dataset.id);
    if (!getRecipe(recipe.id)) { // im vollen Rezept darüber gelöscht
      ideas = ideas.filter((d) => d.recipe !== recipe);
      from = 0;
      paint();
      return;
    }
    if (btn.matches(".idea-full")) openDetail(recipe.id);
    if (btn.matches(".idea-cook")) { closeAllSheets(); navigate(`cook/${encodeURIComponent(recipe.id)}`); }
    if (!btn.matches(".idea-week") || btn.getAttribute("aria-disabled") === "true") return;
    btn.setAttribute("aria-disabled", "true"); // nicht disabled: der Fokus soll auf dem Knopf bleiben
    let done = null;
    try { done = await onWeek(recipe); } catch (err) { showNotice(t("ideas.failed", { e: err.message })); }
    if (done?.newWeek) plannedOn.clear();
    if (done) plannedOn.set(recipe.id, done.day);
    deck.querySelectorAll(".idea").forEach((c) => {
      const b = c.querySelector(".idea-week"), day = plannedOn.get(c.dataset.id);
      if (!done && b !== btn) return;
      b.setAttribute("aria-disabled", String(!!day));
      b.textContent = weekLabel(day);
    });
    if (!done) return;
    said.textContent = done.text;
  };
  paint();
}
