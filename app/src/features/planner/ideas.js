// ideas.js — PURE Auswahl für „Swipe through dishes“: welche Gerichte in welcher Reihenfolge auf die Karten kommen.
// Kein DOM/DB, unit-getestet. Die Karten zeichnet deck.js.

import { getTotalMinutes } from "../../data/derive.js";
import { isDisliked } from "../../data/taste.js";
import { foodGroup, FOOD_GROUPS } from "../../data/foodGroup.js";
import { MEAL_CATEGORIES, makeRng, score, seasonOf, weekdayIndex } from "./logic.js";

export const DECK_SIZE = 5;
const QUICK_MINUTES = 30;

const fits = (d, filter) => {
  if (filter === "home") return !!d.stock && !d.stock.missing.length;
  if (filter === "quick") { const m = getTotalMinutes(d.recipe); return m !== null && m <= QUICK_MINUTES; }
  return filter === "all" || d.group === filter;
};

/**
 * Alle Gerichte, das passendste zuerst: [{ recipe, group, stock: { missing, uses } | null }].
 * plannedIds stehen schon im Plan und kommen nicht; ihre Gruppen und avoidIds (kürzlich gekocht oder geplant) rutschen
 * nach hinten. Mit 1–2 Sternen (👎) kommt ein Gericht gar nicht. check kommt aus cooknow.stockCheck. Der Zufall hängt am seed: beim nächsten Öffnen liegt anderes oben.
 */
export function rankIdeas(recipes, { index = null, check = null, plannedIds = [], avoidIds = new Set(), today = new Date(), seed = 1 } = {}) {
  const rng = makeRng(seed);
  const planned = new Set(plannedIds);
  const groupOf = (r) => foodGroup(r, index);
  const inWeek = recipes.filter((r) => planned.has(r.id)).map(groupOf);
  const day = { slot: weekdayIndex(today) < 5 ? "alltag" : "besonders", cuisineCount: new Map(), currentSeason: seasonOf(today), avoidIds };
  return recipes
    .filter((r) => MEAL_CATEGORIES.includes(r.category) && !planned.has(r.id) && !isDisliked(r))
    .map((recipe) => {
      const group = groupOf(recipe), stock = check && recipe.ingredients?.length ? check(recipe) : null;
      let s = score(recipe, day) + rng() * 3;
      if (group) s -= inWeek.filter((g) => g === group).length;
      if (stock) s += 1.5 * Math.min(stock.uses.length, 2) + 2 * Math.min(stock.soon.length, 2) - 0.5 * Math.min(stock.missing.length, 6);
      return { recipe, group, stock, s };
    })
    .sort((a, b) => b.s - a.s)
    .map(({ s, ...idea }) => idea);
}

export const filterIdeas = (ideas, filter) => ideas.filter((d) => fits(d, filter));

/** Nur Filter, unter denen auch etwas liegt; „all“ immer. */
export function ideaFilters(ideas) {
  return ["all", ...["home", "quick", ...FOOD_GROUPS].filter((f) => ideas.some((d) => fits(d, f)))];
}

/** Die nächsten Karten ab `from`; am Ende geht es von vorn los. */
export function deckFrom(ideas, from) {
  const cards = ideas.slice(from, from + DECK_SIZE);
  const rest = ideas.length - from - cards.length;
  return { cards, next: rest > 0 ? from + DECK_SIZE : 0, nextCount: Math.min(rest, DECK_SIZE) };
}
