// fresh.js — „Use soon“ (#323): wie lange liegt etwas im Kühlschrank, und ab wann sollte es bald weg? Pur, kein DOM/DB.
// Die Tage sind unsere eigenen Startwerte für „zuerst verkochen“, KEINE Haltbarkeit: die App sagt nie, etwas sei schlecht.

import { AISLES } from "../../data/ingredients.js";
import { ingMatchCat } from "../../data/catalog.js";
import { dayString, isDay, parseDay } from "../../data/mealLog.js";
import { isPreserved, itemIng } from "../shopping/logic.js";
import { germanFridgeName } from "./logic.js";

/** Nach so vielen Tagen steht ein Artikel dieses Gangs unter „Use soon“; andere Gänge nie. */
const AISLE_DAYS = {
  "Fleisch & Fisch": 1, "Gemüse": 5, "Obst": 5, "Milch & Eier": 6, "Käse": 8, "Vegetarisch": 6, "Brot & Backwaren": 3,
};
const LONG = 14; // ab hier: hält lange und ist nach einem Gericht selten ganz weg

/** Ausnahmen je Zutat des Stamms: [Tage, ids]. */
const EXCEPTIONS = [
  [3, "salad-leaves spinach rocket watercress mushrooms oyster-mushrooms shiitake king-oyster-mushrooms porcini bean-sprouts asparagus basil dill mint coriander-fresh chervil raspberries strawberries blackberries"],
  [5, "bacon ham sausage smoked-salmon prosciutto pancetta merguez"],
  [LONG, "carrot potato sweet-potato onion shallot garlic ginger white-cabbage red-cabbage savoy-cabbage celeriac beetroot turnip swede parsnip jerusalem-artichoke kohlrabi radish daikon chili-fresh jalapeno horseradish lemongrass galangal curry-leaves lime-leaves apple lemon lime orange lemon-juice lemon-zest lime-juice lime-zest orange-zest grapefruit mandarin pomegranate quince egg puff-pastry shortcrust-pastry pizza-dough filo-pastry kataifi tortilla"],
  [30, "butter parmesan pecorino manchego gruyere chorizo butternut-squash pumpkin"],
  [Infinity, "tuna-canned evaporated-milk ghee kimchi black-garlic dates sourdough-starter breadcrumbs"],
];
const DAYS_BY_ID = new Map(EXCEPTIONS.flatMap(([days, ids]) => ids.split(" ").map((id) => [id, days])));

const IN_A_JAR = /eingelegt|pickle|(?:roasted|geröstet).*(?:pepper|paprika)|(?<!\p{L})saure\p{L}* (?:gurke|kirsch)|(?<!\p{L})(?:im glas|jar|uht|h-milch)(?!\p{L})/iu;

/** Zutat im Stamm; „rote Zwiebeln“ und „Bio-Eier“ zählen wie Zwiebeln und Eier, wenn der Stamm sie nicht so kennt. */
const idOf = (name, index) => itemIng(name, index) ?? itemIng(name.replace(/^(?:bio-|\S+\s+)/i, ""), index);

const sectionOf = (name, index) => {
  const rec = index?.byId.get(idOf(name, index));
  return (rec && AISLES[rec.aisle]) || ingMatchCat(name)?.cat;
};

/** Ab wie vielen Tagen im Kühlschrank „bald verbrauchen“ gilt; Infinity = nie (Konserven, Tiefkühl, Unbekanntes). */
export function keepDays(name, index = null) {
  const de = germanFridgeName(name);
  if (isPreserved(de) || IN_A_JAR.test(de)) return Infinity;
  return DAYS_BY_ID.get(idOf(de, index)) ?? AISLE_DAYS[sectionOf(de, index)] ?? Infinity;
}

/** Volle Kalendertage seit dem Einräumen; null ohne (gültiges) Datum. */
export function daysIn(item, today = new Date()) {
  return isDay(item?.added) ? Math.round((parseDay(dayString(today)) - parseDay(item.added)) / 864e5) : null;
}

/** Bald verbrauchen? Einträge ohne Datum (alle von früher) nie. */
export function isDue(item, today = new Date(), index = null) {
  const days = daysIn(item, today);
  return days !== null && days >= keepDays(item.name, index);
}

const GONE = new Set(["Fleisch & Fisch", "Gemüse", "Obst", "Käse", "Vegetarisch"]);

/** Ist das nach einem Gericht meist ganz weg? Ja bei Spinat oder Lachs, nein bei Zwiebeln, Butter, Eiern, Milch. */
export function likelyGone(name, index = null) {
  const de = germanFridgeName(name);
  return keepDays(de, index) < LONG && GONE.has(sectionOf(de, index));
}
