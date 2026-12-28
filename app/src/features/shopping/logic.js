// logic.js — PURE Einkaufslisten-Logik (unit-getestet, kein DOM/DB).
// Vorrats-Abzug nach der 🛒-Konvention (SCHEMA.md): markiert = kaufen,
// unmarkiert = Vorrat. Fallback für Rezepte OHNE Marker: Vorratsliste
// (Projektwissen) per Substring-Match. Seit v2.15.3 (T6): was im Lager als vorhanden
// steht, wird nie gekauft — auch nicht mit 🛒.
// Seit v2.15.3 (T5): EINE Regel „derselbe Artikel?“ (sameKey/findSame) für Rezepte, Plan,
// Katalog-Kacheln, Freitext, Freunde und den Partner-Abgleich.

import { parseIngredient, scaleIngredient } from "../../data/derive.js";
import { matchLine, isNear } from "../../data/ingredientMatch.js";
import { unitFromText, unitLabel } from "../../data/units.js";
import { CATALOG, ingMatchCat, sectionRank, sectionIcon, sectionLabel, enForms, enNames, clearPaprika } from "../../data/catalog.js";
import { pantryLabel } from "../lager/logic.js";

/** Vorrats-Grundausstattung aus Projektwissen1.md — in Phase 3 editierbar (Settings). */
export const DEFAULT_STAPLES = [
  // Trockenwaren
  "Mehl", "Roggenmehl", "Brotmehl", "Zucker", "Salz", "Spaghetti", "Pasta", "Nudeln",
  "Reis", "Couscous", "Bulgur", "Haferflocken", "Rote Bohnen", "Kichererbsen",
  "Erbsen", "Karotten (Dose)", "Thunfisch", "Mandeln", "Pudding", "Erdnussbutter",
  "Honig", "Kokosmilch",
  // Gemüse/Obst (regelmäßig da)
  "Zucchini", "Paprika", "Tomaten", "Gurke", "Zwiebel", "Äpfel", "Bananen", "TK-Gemüse",
  // Milchprodukte & Eier
  "Eier", "Ei", "Butter", "Sahne", "Milch", "Buttermilch", "Käse",
  // Konserven & Soßen
  "Dosentomaten", "Tomatensoße", "Tomatensauce",
  // Backen
  "Backpulver", "Hefe", "Sonnenblumenkerne", "Leinsamen",
  // Gewürze (bestätigt vorhanden) + Basics
  "Pfeffer", "Paprikapulver", "Kreuzkümmel", "Cumin", "Curry", "Chiliflocken",
  "Rosmarin", "Muskat", "Zimt", "Öl", "Olivenöl", "Wasser",
];

/** Der Artikel einer Zeile ohne Menge und Gruppe: in „Curry: 200g Tofu“ ist „Curry“ nur die Überschrift. */
const itemOf = (text) => parseIngredient(String(text ?? "")).item || String(text ?? "");

// „curry paste“, „peanut butter“: gleich geschriebene Namen (Curry, Butter) stecken in einem anderen Produkt.
// Alle Wörter davor gehören dazu: „apple cider vinegar“ ist kein Apfel, „honey soy sauce“ kein Honig.
const EN_COMPOUND = /\bchill?i oil\b|\b(?:\p{L}+[ -])+(?:paste|powder|sauce|juice|leaves|chutney|noodles|vinegar)\b|\b(?:peanut|almond|cashew|nut|apple) butter\b|\b(?:pudding|short-grain) rice\b|\bbutter (?:beans|lettuce)\b|\bbutter(?:nut|milk)\b/gu;

/* ============================================================
   #237: englische Zeilen. Vorrat und Lager sind deutsch gespeichert; jeder deutsche Name bringt seine
   englischen Formen mit. Im Zweifel wird gekauft: lieber eine Zeile zu viel als eine Zutat, die fehlt.
   ============================================================ */

/** Englische Namen, die weder der Katalog noch die Vorratsliste hat (Schlüssel: deutscher Name, klein). */
const EN_MORE = {
  "butter": ["soft butter"], "mandeln": ["ground almonds"], "mehl": ["flour", "wheat flour", "all-purpose flour", "plain flour"], "brotmehl": ["bread flour"], "zucker": ["white sugar", "granulated sugar", "caster sugar"],
  "nudeln": ["noodles", "pasta", "chinese noodles", "egg noodles"], "rote bohnen": ["red beans", "red kidney beans"], "erbsen": ["peas"], "pudding": ["pudding"],
  "ei": ["egg", "egg yolk", "egg white"], "eier": ["egg", "egg yolk", "egg white"], "milch": ["whole milk"], "sahne": ["heavy cream", "whipping cream"],
  "tomatensoße": ["tomato sauce"], "tomatensauce": ["tomato sauce"], "dosentomaten": ["tinned tomatoes", "crushed tomatoes"],
  "hefe": ["dry yeast", "instant yeast"], "trockenhefe": ["yeast", "dry yeast", "dried yeast", "instant yeast", "active dry yeast"], "leinsamen": ["flaxseed", "linseed"], "pfeffer": ["black pepper", "ground pepper", "ground black pepper"], "salz": ["sea salt", "coarse salt", "fine salt"], "curry": ["curry powder"],
  "muskat": ["nutmeg", "ground nutmeg"], "muskatnuss": ["ground nutmeg"], "cumin": ["cumin", "ground cumin"], "kreuzkümmel": ["ground cumin"],
  "zimt": ["ground cinnamon"], "paprikapulver": ["smoked paprika powder", "sweet paprika powder"], "reis": ["white rice"], "käse": ["grated cheese"], "öl": ["oil", "vegetable oil", "cooking oil"], "olivenöl": ["extra virgin olive oil"],
};
const HARMLESS_EN = new Set("large small medium medium-sized big thick thin ripe overripe fresh freshly organic softened melted cold warm lukewarm unsalted salted some very little bit plenty of a an the".split(" "));
const TRAILING_EN = /\s(?:for|to|as|at|cut|of your)\s.*$/;
// Nach dem Komma steht nur dann ein Zusatz, wenn er eindeutig ist („finely diced“, „cut into rings“). „red onion“ oder
// „minced beef“ ist ein weiteres Produkt.
const PREP = "(?!red\\b|jelly\\b|\\p{L}*(?:seed|weed)\\b)[\\p{L}-]+(?:ed|ly)|and|very|well|thin|thick|fine|whole|warm|cold|soft|strong|lukewarm|room|temperature|juice|zest|only|optional|ripe|torn|split|beaten";
const NOTE_EN = new RegExp(`^(?:(?:cut|for|to|or|about|if|preferably|in|at|without|plus (?:extra|more))\\s|(?:${PREP})(?:\\s+(?:${PREP}))*\\s*(?:\\(|,|\\sin(?:to)?\\s|$))`, "iu");

const enCache = new Map();
/** Deutscher (oder eigener) Vorratsname → englische Vergleichsformen. */
function englishForms(name) {
  if (enCache.has(name)) return enCache.get(name);
  const key = baseName(name).toLowerCase();
  const canon = CANON.get(key) || key;
  const forms = [pantryLabel(name), ...(EN_MORE[key] || [])].flatMap(enForms);
  for (const sec of CATALOG) for (const it of sec.items) if (CANON.get(baseName(it.name).toLowerCase()) === canon) forms.push(...enNames(it));
  // „paprika“ allein ist auf Deutsch das Gemüse: das Pulver zählt nur ausgeschrieben (clearPaprika macht „1 tsp paprika“ dazu).
  const out = new Set(key === "paprikapulver" ? forms.filter((f) => f !== "paprika") : forms);
  if (enCache.size > 500) enCache.clear(); // eigene Artikel sind frei getippt
  enCache.set(name, out);
  return out;
}

/** Ein Artikel ohne Menge und Größe: „2 ripe bananas for the top“ → „bananas“. */
function englishName(piece, keepAll = false) {
  const p = parseIngredient(piece);
  const words = ` ${p.item.toLowerCase()} `.replace(keepAll ? /$/ : TRAILING_EN, " ").split(/\s+/).filter((w) => w && !HARMLESS_EN.has(w));
  const name = words.join(" ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return name;
}

/** „almond or oat milk“ → „almond milk“, „oat milk“: das gemeinsame Hauptwort gehört zu jeder Möglichkeit. */
function eitherOf(text) {
  const all = text.trim().split(/\s+or\s+|\s*\/\s*/i);
  const noun = all[all.length - 1].match(/\s(milk|butter|cream|stock|broth|sauce|juice|vinegar|powder|paste|oil|flour|sugar|beans|seeds|noodles|cheese)$/i)?.[1];
  return noun ? all.map((x) => (new RegExp(`\\b${noun}$`, "i").test(x) ? x : `${x} ${noun}`)) : all;
}

/**
 * Ist ALLES in dieser englischen Zeile vorhanden? „rice and beans“ und „salt, basil“ sind zwei Produkte: beide müssen
 * da sein, bei „butter or oil“ reicht eins. Verglichen wird der ganze Name („brown sugar“ ist nicht „sugar“).
 */
function matchesEnglish(text, names) {
  const forms = new Set(names.flatMap((n) => [...englishForms(n)]));
  const has = (x) => forms.has(englishName(x));
  const line = clearPaprika(text).replace(/🛒/g, " ").replace(/\(.*?(?:\)|$)/g, " ").trim();
  const body = parseIngredient(line).group ? line.replace(/^[^:]*:\s*/, "") : line;
  if (forms.has(englishName(body, true))) return true; // „peas & carrots“ als ein Artikel
  const [first, ...rest] = body.split(/\s*,\s+/).filter(Boolean);
  return !!first && [first, ...rest.filter((x) => !NOTE_EN.test(x))]
    .every((seg) => seg.split(/\s+and\s+|\s*[&+]\s*/i).every((x) => eitherOf(x).some(has)));
}

/* ============================================================
   T6 (BH-04): Lager schlägt 🛒
   ============================================================ */

const words = (s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Suchformen eines Lager-Namens: ohne Klammerzusatz, dazu Einzahl/Mehrzahl auf -n/-en. */
function stockForms(name) {
  const base = words(String(name ?? "").replace(/\(.*?\)/g, " "));
  if (base.length < 2) return [];
  if (base === "ei" || base === "eier") return ["ei", "eier", "eigelb", "eigelbe", "eiweiß", "eiweiße"];
  if (base.length < 4) return [base];
  return [...new Set([base, base.replace(/en$/, ""), base.replace(/n$/, ""), base + "n", base + "en"])].filter((f) => f.length >= 3);
}

const idCache = new WeakMap(); // Stamm-Index → Map(Text → Stamm-Id oder null)
/** Stamm-Id eines Namens oder einer Zeile; null, wenn sie unbekannt, nur ähnlich (`near`) oder nicht eindeutig ist. */
function idOf(text, index) {
  if (!index) return null;
  if (!idCache.has(index)) idCache.set(index, new Map());
  const cache = idCache.get(index);
  if (!cache.has(text)) {
    if (cache.size > 1000) cache.clear(); // freier Text
    cache.set(text, ingOf(text, index) || null);
  }
  return cache.get(text);
}
/** Sammel-Einträge im Stamm: „Penne“ und „Spaghetti“ haben dieselbe Id, sind im Laden aber nicht dasselbe. */
const BROAD = new Set(["pasta", "cheese", "sausage", "salad-leaves", "rice"]);

const noBrackets = (x) => x.replace(/\([^)]*\)?/g, " ");
/** „Frühlings-Zwiebeln“ ist ein Wort, wenn der Stamm es kennt; „Bio-Eier“ sind Eier. Pulver ist immer ein eigenes Produkt. */
const joinHyphens = (x, index) => x.replace(/\p{L}+-\p{Lu}\p{L}*/gu, (w) => {
  const one = w.replace(/-(.)/, (_, c) => c.toLowerCase());
  return idOf(one, index) || /pulver$/.test(one) ? one : w;
});

const stockCache = new WeakMap(); // Stamm-Index → Map(Vorrats-Name → was der Vergleich braucht)
function stockInfo(raw, index) {
  const cache = index && (stockCache.get(index) || stockCache.set(index, new Map()).get(index));
  if (cache?.has(raw)) return cache.get(raw);
  const name = joinHyphens(String(raw ?? ""), index), base = baseName(name);
  // „Hefe“ im Vorrat ist die Trockenhefe.
  const info = { id: idOf(/^hefe$/i.test(base) ? "Trockenhefe" : base, index), base: words(base), forms: stockForms(name), several: /[+&]/.test(name) };
  info.variant = !!info.id && isOtherVariant(name, info.id, index); // „Butter (vegan)“ im Vorrat deckt vegane Butter
  if (cache?.size > 500) cache.clear(); // eigene Artikel sind frei getippt
  cache?.set(raw, info);
  return info;
}

/* #279: „vegane Butter“, „butter (vegan)“, „Linsen-Pasta“: ein Wort davor oder dahinter macht ein anderes Produkt daraus. */
const FREE_OF = [
  // vegan zählt nur, wo das Übliche vom Tier kommt: „vegane Pasta“ ist Pasta.
  [/^(?:(?:vegan|pflanzlich|milchfrei)(?:e[rnsm]?)?|pflanzen|non-dairy|(?:plant|soy|oat|nut)-based|dairy-free)$/i, (rec) => /^(?:dairy|cheese|meat-fish)$/.test(rec.aisle) || /^(?:mayonnaise|honey)$/.test(rec.id)],
  [/^(?:laktosefrei(?:e[rnsm]?)?|lactose-free)$/i, (rec) => /^(?:dairy|cheese)$/.test(rec.aisle)],
  [/^(?:glutenfrei(?:e[rnsm]?)?|gluten-free)$/i, (rec) => /^(?:grains|bakery)$/.test(rec.aisle) || rec.id === "soy-sauce"],
  [/^(?:unreif(?:e[rnsm]?)?|unripe)$/i, (rec) => rec.aisle === "fruit"],
];
const joinFree = (x) => x.replace(/\b(dairy|gluten|lactose)[ -](free)\b|\b(plant)[ -](based)\b/gi, (_, a, b, c, d) => `${a || c}-${b || d}`);
const isFreeOf = (w) => FREE_OF.some(([re]) => re.test(w));
const isVariantWord = (w, rec) => FREE_OF.some(([re, matters]) => re.test(w) && matters(rec));
const wordsOfLine = (x) => joinFree(x).split(/[^\p{L}\p{N}-]+/u).filter(Boolean);

// Woraus Pasta statt Hartweizen ist. Bewusst eine Liste: „tomatoes (plum)“ oder „Thunfisch (Wasser)“ nennen kein anderes Produkt.
const PASTA_OF = /(?:^|[\s-])(?:lentils?|chickpeas?|peas?|beans?|rice|corn|buckwheat|spelt|quinoa|konjac|linsen|kichererbsen|erbsen|bohnen|reis|mais|buchweizen|dinkel)$/i;
const NOTE_FILLER = /^(?:block|variante|version|rein)$/i;
const isMadeOf = (text, id) => id === "pasta" && PASTA_OF.test(text);
// „(or vegan)“, „(vegan, if needed)“, „nicht vegan“: ein Vorschlag oder das Gegenteil.
const MAYBE = /(?<!\p{L})(?:oder|or|optional|if|falls|ggf|evtl|bei|wahlweise|auch|any|bzw|nicht|not)(?!\p{L})/iu;

/** Nennt dieser Zusatz (Klammer oder nach dem Komma) ein anderes Produkt: „(vegan)“, „(lentil)“, „, green“ bei Papaya? */
function isVariantNote(note, id, index) {
  const rec = index?.byId.get(id), all = wordsOfLine(note);
  if (!rec || !all.length || all.length > 2 || /\d/.test(note)) return false;
  if (all.every((w) => isFreeOf(w) || HARMLESS_EN.has(w.toLowerCase()) || NOTE_FILLER.test(w)) && all.some((w) => isVariantWord(w, rec))) return true;
  return isMadeOf(all.join(" "), id) || (id === "papaya" && /^(?:(?:still|noch) )?(?:green|grün)$/i.test(all.join(" ")));
}
const hasVariantNote = (text, id, index) => [...text.matchAll(/\(([^)]*)\)?/g)]
  .some(([, inner]) => !MAYBE.test(inner) && inner.split(",").some((n) => isVariantNote(n, id, index)));

/** „vegane Butter“, „Linsen-Pasta“, „butter (vegan)“ sind nicht die Zutat `id`. */
function isOtherVariant(choice, id, index) {
  const rec = index?.byId.get(id);
  if (!rec) return false;
  if (hasVariantNote(choice, id, index)) return true;
  const head = noBrackets(parseIngredient(choice).item).replace(/^[^:]*:\s+/, "").split(",")[0].replace(TRAILING_EN, " ").replace(/\s(?:für|zum|zur|mit)\s.*$/i, " ");
  return !MAYBE.test(head) && wordsOfLine(head).some((w) => {
    if (isVariantWord(w, rec)) return true;
    const cut = w.lastIndexOf("-"), kind = w.slice(0, cut);
    return cut > 0 && idOf(w.slice(cut + 1), index) === id && (isVariantWord(kind, rec) || isMadeOf(kind, id)); // „Linsen-Pasta“, nicht „Bio-Butter“
  });
}

const INSTEAD = "(?:z\\.\\s?B|alternativ|ersatzweise|am besten|statt|idealerweise)\\b";
const SPLIT = new RegExp(`(?:,\\s+(?!${INSTEAD})|,(?=\\p{L})|\\s+und\\s+|\\s*[+&]\\s*)(?![^(]*\\))`, "iu");
const SUBSTITUTE = new RegExp(`\\(oder\\s[^)]*\\)?|,\\s+${INSTEAD}.*`, "gi");
/**
 * #261: Die Zutaten einer Zeile, die alle da sein müssen: „Mehl, Butter und Puderzucker“ sind drei. Was der Stamm
 * hinter Komma oder „und“ nicht kennt, ist ein Zusatz („Zwiebel, gewürfelt“, „Eier, Größe M“),
 * ebenso „Zitrone, Saft und Abrieb“ und „Zwiebeln, für den Salat“.
 */
function ingredientParts(item, index) {
  if (!index) return [item];
  const parts = [];
  for (const x of item.split(SPLIT)) {
    const known = () => !/^\s*(?:für|zum|zur|nur|davon)\s|\bsaft\s*$/i.test(x) && (isNear(x, index) || matchLine(noBrackets(x), index).some((h) => h.ing) || CANON.has(words(x).split(" ").pop()));
    if (!parts.length || known()) parts.push(x);
    else {
      const last = parts[parts.length - 1];
      const id = matchLine(noBrackets(last), index)[0]?.ing;
      parts[parts.length - 1] += !MAYBE.test(item) && isVariantNote(x, id, index) ? ` (${x.trim()})` : ` ${x.match(/\(oder\s.*$/i)?.[0] || ""}`; // „Butter, vegan“, „Butter, geschmolzen (oder Öl)“
    }
  }
  return parts;
}

/** Die Möglichkeiten bei „oder“ und „/“; „weißer oder brauner Zucker“ → „weißer Zucker“, „brauner Zucker“. */
function choicesOf(part) {
  const all = part.split(/\s*\(?\boder\s+|\/(?![^(]*\))/i).filter((x) => x.trim());
  const noun = all.length > 1 && all[all.length - 1].match(/\p{Lu}[\p{L}-]*/u)?.[0];
  return noun ? all.map((x) => (/\p{Lu}/u.test(x) ? x : `${x} ${noun}`)) : all;
}

/* #274: „lentil pasta“ ist keine Pasta, „avocado oil“ keine Avocado. Namen, die auf Deutsch und Englisch gleich sind
   (Pasta, Butter, Chili), stehen in englischen Zeilen als eigenes Wort neben dem, was das Produkt ausmacht. */
const EN_STATE = /^(?:fine|coarse|dry|short|long|boneless|skinless|salted|extra|more|plus|additional|favou?rite|quality|good|best|your|any|kind|other|choice|half|plain|torn|low|fat|room|temperature|hot|mild|thai|hass|greek|yellow|green|red|chunks?|cubes?|pieces?|slices?|halves|wedges|strips|segments|flesh|shavings|crumbles|balls?|blocks?|knobs?|pats?|curls|shapes|shells|packs?|packages?|packets?|bags?|sticks?|handfuls?|dollops?|lbs?|pounds?|oz|ounces?|x)$/i;
// „melted“, „freshly“ ändern nichts am Einkauf; „smoked“, „dried“ schon.
const EN_PREPARED = /^(?!(?:smoked|dried|fried|candied|pickled|roasted|toasted|canned|tinned|preserved|powdered|flavou?red|based|filled|seeded|seasoned|marinated|breaded|fermented|infused|stuffed|red)$|\p{L}*(?:seed|weed)$)\p{L}[\p{L}-]*(?:ed|ly)$/iu;
const EN_KIND = /^(?:smoked|protein|silken|truffle|cookie|maple|caramel|herb)$/i;
const EN_PRODUCT = /^(?:oils?|beans?|milk|cream|flour|chips|crisps|salad|soup|sauce|dressing|dip|spread|seeds?|water|powder|paste|juice|seasoning|bread|cake|ice|mayo|mayonnaise|crisp|jam|jelly|pur[eé]e|cookies?|puffs?|dough|toast|chutney)$/i;

/** Heißt die Zutat auf Englisch genauso wie dieser Vorrats-Name? */
const isEnglishName = (rec, form) => [rec?.names?.en, rec?.plural?.en, ...(rec?.aliases?.en || [])].some((n) => n && words(n) === form);

/**
 * Macht ein weiteres Wort einer englischen Zeile daraus ein anderes Produkt? `extra` = was der Stamm neben der Zutat
 * übrig lässt. Deutsche Zeilen („weiche Butter“, „Butter zum Braten“) bleiben, wie sie sind.
 */
function isOtherEnglishProduct(choice, form, extra, id, index) {
  const rec = index.byId.get(id);
  if (!isEnglishName(rec, form)) return false;
  const text = noBrackets(parseIngredient(choice).item).split(",")[0].replace(TRAILING_EN, " ");
  const all = wordsOfLine(text);
  const at = all.findIndex((w) => words(w) === form.split(" ")[0]);
  if (at < 0) return false;
  const extras = new Set(words(extra).split(" "));
  const plain = (w) => HARMLESS_EN.has(w.toLowerCase()) || [HARMLESS, HARMLESS_ING_EN, EN_STATE, EN_PREPARED].some((re) => re.test(w)) || idOf(w, index) === id
    || (/^cheese$/i.test(w) && rec.aisle === "cheese") || (/^peppers?$/i.test(w) && id === "chili-fresh") || (/^dried$/i.test(w) && rec.aisle === "grains") || (/^wheat$/i.test(w) && id === "bulgur");
  const known = (w) => isFreeOf(w) || !EN_KIND.test(w) && (w.includes("-") ? w.split("-").every(plain) || HARMLESS_EN.has(w.toLowerCase()) : plain(w)); // „extra-firm“; „vegan pasta“ ist Pasta (isOtherVariant)
  // „lentil“, „chickpea“: eine andere Zutat. Deutsche Mengenwörter („Packung“, „gestr.“) kennt der Stamm nicht.
  const isKind = (w) => EN_KIND.test(w) || [w, `${w}s`].some((x) => { const other = idOf(x, index); return !!other && other !== id; });
  const rest = all.map((w, i) => ({ w, i })).filter(({ w, i }) => i !== at && !/\d/.test(w) && words(w).split(" ").some((x) => extras.has(x)) && !known(w));
  if (/^\p{Ll}/u.test(all[at])) return rest.length > 0; // klein geschrieben: Englisch
  return rest.some(({ w, i }) => (i < at ? isKind(w) : EN_PRODUCT.test(w))); // „Avocado oil“, „Vegan Butter“, aber „1 Packung Butter“
}

/**
 * Deckt dieser Vorrats-Name eine einzelne Zutat? Dieselbe Stamm-Id, oder ganzes Wort und laut Stamm nichts anderes.
 * `loose` (Zeile ohne 🛒): auch ein Wort, in dem der Name steckt („rote Paprikaschote“), wenn es dieselbe Id hat.
 */
function covers({ id, base, forms, variant }, choice, index, loose) {
  if (id && !variant && isOtherVariant(choice, id, index)) return false;
  if (id && !BROAD.has(id) && idOf(choice, index) === id) return true;
  const hay = ` ${words(noBrackets(choice))} `;
  const form = forms.find((f) => hay.includes(` ${f} `));
  if (form) {
    const hits = id ? matchLine(choice, index) : [];
    if (hits.some((h) => h.ing === id && h.prep && isOtherEnglishProduct(choice, form, h.prep, id, index))) return false;
    return !hits.length || hits.some((h) => !h.ing || h.ing === id); // „brauner Zucker“ ist nicht „Zucker“, Unbekanntes schon
  }
  return !!loose && !!id && base.length > 1 && hay.split(" ").some((w) => w.includes(base) && idOf(w, index) === id);
}

/** Ist alles in dieser Zeile unter den Vorrats-Namen? */
function coveredBy(itemName, stock, index, loose) {
  // Gleich geschriebene Namen (Curry, Butter): „curry paste“ und „peanut butter“ sind ein eigenes Produkt.
  const item = joinHyphens(itemOf(clearPaprika(itemName)).replace(EN_COMPOUND, " "), index);
  if (item.trim() && !/\s(?:and|or)\s/i.test(itemName)) {
    const names = stock.map((s) => stockInfo(s, index));
    const has = (x) => names.some((s) => covers(s, x, index, loose));
    if (names.some((s) => s.several && covers(s, item, index)) // „Erbsen+Karotten“ ist ein Vorrats-Artikel
      || ingredientParts(item, index).every((part) => choicesOf(part).some(has))) return true;
  }
  // matchesEnglish lässt Klammern weg: „butter (vegan)“ vorher prüfen.
  if (index && !/\sor\s/i.test(noBrackets(itemName)) && ingredientParts(item, index).some((part) => hasVariantNote(part, matchLine(noBrackets(part), index)[0]?.ing, index))) return false;
  return matchesEnglish(itemName, stock);
}

/**
 * Steht dieser Artikel im Lager (Vorrat an / Kühlschrank)? Verglichen wird auf GANZE Wörter —
 * „Ei“ trifft nicht „Reis“, „Ingwer“ nicht „Ingwerpulver“, „Milch“ nicht „Kokosmilch“. Mit Stamm (`index`)
 * zählt auch dieselbe Zutat unter anderem Namen („Weizenmehl“), und „Zucker“ trifft nicht „brauner Zucker“ (#261).
 * Ein Ersatz zählt nicht: „Speisestärke 🛒 (oder Mehl)“, „Seitan, statt Tofu“ wird gekauft, auch wenn Mehl oder Tofu da ist.
 */
export function inStockMatch(itemName, stock = [], index = null) {
  return coveredBy(String(itemName ?? "").replace(SUBSTITUTE, " "), stock, index);
}

/**
 * Muss diese Zutat gekauft werden?
 * - T6: Steht sie im Lager (`inStock`, Vorrat an + Kühlschrank) → nein, auch mit 🛒.
 * - Rezept nutzt 🛒-Marker (mindestens einer): markiert=kaufen, unmarkiert=Vorrat.
 * - Rezept ohne Marker (alte/manuelle Rezepte): Vorratslisten-Match entscheidet.
 */
export function needsBuying(rawIngredient, { recipeUsesMarkers, staples = DEFAULT_STAPLES, inStock = [], index = null }) {
  if (inStock.length && inStockMatch(rawIngredient, inStock, index)) return false;
  if (/🛒/.test(rawIngredient)) return true;
  if (recipeUsesMarkers) return false;
  return !coveredBy(rawIngredient, staples, index, true);
}

/** Normalisierter Schlüssel (Artikeltext, Einheit) — nur noch für alte Aufrufer; die Liste nutzt sameKey. */
export function itemKey(item, unit) {
  return `${(item || "").toLowerCase().replace(/\s+/g, " ").trim()}|${(unit || "").toLowerCase()}`;
}

/* ============================================================
   T5: EINE Regel „derselbe Artikel?“ (BH-05…08, DG-08/09, SI-04/05, AR-08, UX-11)
   ============================================================ */

/**
 * Text bis zum ersten Komma, nach dem `isNote(Rest)` gilt. Ein Komma in einer Klammer kürzt nur die Klammer:
 * „chickpeas (canned, drained)“ → „chickpeas (canned)“, nie eine offene Klammer (#237).
 */
function cutNote(text, isNote) {
  let depth = 0, inner = -1, out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") { if (!depth++) inner = -1; }
    else if (c === ")" && depth) { if (!--depth) inner = -1; }
    else if (c === "," && isNote(text.slice(i + 1).trim())) {
      if (!depth) return out.trim();
      if (inner < 0) inner = out.length;
      out = out.trimEnd();
    }
    if (inner < 0) out += c;
  }
  return out.trim();
}

/**
 * Name ohne Zubereitungs-Zusatz: „Ingwer, gerieben“ → „Ingwer“. Abgeschnitten wird nur ein Zusatz,
 * der klein beginnt — „Salz, Pfeffer“ sind zwei Nomen und bleiben. Klammern bleiben (Anzeige).
 * Englisch ist alles klein: „basil, parsley“ bleibt, weil nach dem Komma ein Katalog-Artikel steht.
 */
export function stripNote(name) {
  return cutNote(String(name ?? "").replace(/🛒/g, " ").replace(/\s+/g, " ").trim(),
    (rest) => /^\p{Ll}/u.test(rest) && (NOTE_EN.test(rest) || !CANON.has(rest.split(",")[0].replace(/\s*\(.*$/, "").trim())));
}

/** Kern des Namens für Vergleiche: ohne Zusatz und ohne Klammern („Ingwer (ca. 3 cm)“ → „Ingwer“). */
export function baseName(name) {
  return stripNote(String(name ?? "").replace(/\(.*?(?:\)|$)/g, " ")); // auch „Kichererbsen (Dose“ (Zusatz in der Klammer schon ab)
}

/** Katalog-Formen → Katalogname („zwiebel“ → „zwiebeln“, „karotte“ → „karotten“). */
const CANON = new Map();
const GERMAN = new Set(); // deutsche Katalognamen, klein (ohne die englischen Formen in CANON)
for (const sec of CATALOG) {
  for (const it of sec.items) {
    const base = it.name.toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
    CANON.set(base, base);
    GERMAN.add(base);
    if (base.length >= 6 && base.endsWith("n") && !CANON.has(base.slice(0, -1))) CANON.set(base.slice(0, -1), base);
  }
}
// Englische Namen zeigen auf denselben Schlüssel wie der deutsche ("onions" = "Zwiebeln"); der erste Treffer gewinnt.
for (const sec of CATALOG) {
  for (const it of sec.items) {
    const key = CANON.get(it.name.toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim());
    for (const f of [it.en, ...it.enAlso].flatMap(enForms)) if (!CANON.has(f)) CANON.set(f, key);
  }
}

/**
 * Der eine Schlüssel „derselbe Artikel“: Name ohne Zusatz, klein, Einheit egal; Einzahl/Mehrzahl
 * eines Katalog-Artikels zählen gleich. Beschreibende Wörter bleiben: „passierte Tomaten“ ≠ „Tomaten“.
 */
export function sameKey(name) {
  const b = baseName(name).toLowerCase();
  return CANON.get(b) || CANON.get(b.replace(/[^\p{L}\p{N}]+/gu, " ").trim()) || b; // „Whole-grain bread“ = „whole grain bread“
}

/**
 * Die Zeile für diesen Namen: eine OFFENE vor einer gelöschten (Tombstone); sonst null.
 * AR-16: mit `ing` (Zutaten-Stamm-Id) zählt zuerst die gleiche id, dann der Name (Zeilen ohne ing).
 * #243: `typed` = getippt oder von einem Freund, also ohne deutschen Namen — dann zählt zuletzt auch der
 * angezeigte Name einer übersetzten Zeile („sweet potatoes“). Kacheln kennen ihren deutschen Namen (#228).
 * `incoming`: die Zeile, die dazukommen soll; ihre Einheit trennt Dose und frisch.
 */
export function findSame(items, name, ing, { typed = false, index = null, incoming = null } = {}) {
  const k = sameKey(name);
  // #265: Kachel „Cream“ und Rezeptzeile „heavy cream“ sind dieselbe Zutat, auch wenn nur eine Zeile eine Id trägt.
  const id = ing || itemIng(name, index);
  if (!k && !ing) return null;
  const byIng = (x) => !!ing && x.ing === ing;
  const byName = (x) => !!k && (x.nameDe ? sameKey(x.nameDe) === k : sameKey(x.name) === k); // #228: nameDe ist die Identität; name nur bei Altzeilen
  // „Paprika“ ist auf Deutsch das Gemüse, auch wenn eine englische Zeile „paprika“ (Paprikapulver) heißt.
  const byShown = (x) => typed && !!k && !GERMAN.has(baseName(name).toLowerCase()) && !!x.nameDe && sameKey(x.name) === k;
  // Eine gespeicherte Id zählt hier nur, wenn dieser Stamm sie nicht kennt: „Spaghetti“ trägt aus älteren Versionen noch `pasta`.
  // Dosen-Tomaten sind keine frischen: „1 can diced tomatoes“ ist nicht die Kachel „Tomaten“.
  const idOfRow = (x) => (x.ing && !index?.byId.has(x.ing) ? x.ing : itemIng(x.nameDe || x.name, index));
  const fresh = /^(?:vegetables|fruit|frozen)$/.test(index?.byId.get(id)?.aisle || "");
  const canned = (x) => !!x && partsOf(x).some((p) => /^(?:can|jar)$/.test(unitKind(p.unit)));
  const byDerived = (x) => !!id && !x.deleted && !(fresh && canned(x) !== canned(incoming)) && idOfRow(x) === id;
  for (const pool of [items.filter((x) => !x.deleted), items]) {
    for (const rule of [byIng, byName, byShown, byDerived]) { const hit = pool.find(rule); if (hit) return hit; }
  }
  return null;
}

// Zusätze, die nichts am Einkauf ändern (Menge, Größe, Reife, Frische, Schnitt). Alles andere ist ein anderes Produkt.
const HARMLESS = /^(?:(?:mittel)?gro(?:ß|ss)|klein|mittel|dick|dünn|reif|überreif|frisch|bio|ganz|(?:(?:fein|grob|klein|frisch)?(?:gehackt|gewürfelt|geschnitten|gerieben|gepresst|gehobelt))|entkernt|fein|grob|etwas|wenig|spritzer)(?:e[rnsm]?)?$/i;
// Dasselbe auf Englisch (#196). Nicht dabei, weil es ein anderes Produkt sein kann: ground, dried, crushed, minced, smoked, unsalted.
const HARMLESS_ING_EN = /^(?:large|small|medium(?:-sized)?|big|thick|thin|ripe|overripe|fresh|freshly|organic|whole|firm|active|cold|warm|lukewarm|softened|melted|chopped|diced|sliced|grated|peeled|pitted|halved|finely|coarsely|roughly|thinly|some|little|splash|bit|of|an?|the|basmati|jasmine|long-grain)$/i;

/**
 * AR-16: Stamm-Id einer Zutat, wenn der Matcher genau EINE gefunden hat (Name, Mehrzahl, Alias); sonst undefined.
 * #244: nur wenn der Name sonst nichts sagt. „passierte Tomaten“, „Puderzucker + Zitronensaft“ und „Zucker oder
 * Honig“ bekommen keine Id und bleiben eine eigene Zeile — lieber eine Zeile mehr als etwas nicht gekauft.
 */
export function ingOf(name, index) {
  if (!index) return undefined;
  const base = baseName(name).replace(/\s(?:zum|zur|für|als|for|to|as)\s.*$/i, ""); // „Brot zum Servieren“, "bread for serving" ist Brot
  if (/[+/]|\s(?:oder|or)\s/i.test(baseName(name))) return undefined;
  const hits = matchLine(base, index);
  if (hits.length !== 1 || !hits[0].ing || isNear(base, index)) return undefined;
  const extra = (hits[0].prep || "").split(/[\s,]+/).filter(Boolean);
  // „frische Kurkuma“ ist nicht das Pulver: Vorrat und Gewürze sind getrocknet oder eingelegt.
  if (extra.some((w) => /^(?:frisch(?:e[rnsm]?)?|fresh)$/i.test(w)) && /^(?:pantry|spices)$/.test(index.byId.get(hits[0].ing)?.aisle)) return undefined;
  return extra.every((w) => HARMLESS.test(w) || HARMLESS_ING_EN.test(w)) ? hits[0].ing : undefined;
}

const ownNames = new WeakMap(); // Stamm-Index → Map(Text → Id oder null)
/**
 * Id für eine Listen-Zeile: wie ingOf, aber bei Sammel-Einträgen nur für deren eigenen Namen. „Penne“ und „Spaghetti“
 * oder „Beeren“ und „TK-Beeren“ sind im Stamm dieselbe Zutat, auf der Liste zwei Zeilen.
 */
export function itemIng(name, index) {
  if (!index || !name) return undefined;
  if (!ownNames.has(index)) ownNames.set(index, new Map());
  const cache = ownNames.get(index);
  if (cache.has(name)) return cache.get(name);
  let id = ingOf(name, index);
  if (id && (BROAD.has(id) || id === "berries-frozen")) {
    const rec = index.byId.get(id), key = words(baseName(name));
    const own = [rec.names?.de, rec.names?.en, rec.plural?.de, rec.plural?.en, ...(id === "pasta" ? ["Nudeln"] : [])];
    // „Nudeln (Fusilli)“ nennt die Sorte in der Klammer.
    if (/\(\s*\p{L}/u.test(name) || !own.some((n) => n && words(n) === key)) id = undefined;
  }
  if (cache.size > 1000) cache.clear(); // freier Text
  cache.set(name, id);
  return id;
}

/**
 * #244: Zeilen aus älteren Versionen tragen noch eine Id, die ihr Name nicht hergibt („passierte Tomaten“ → tomato),
 * und zögen „Tomaten“ weiter an sich. Vor dem Einmischen fällt sie weg. Gelöschte Zeilen behalten ihre Marke:
 * eine neue könnte eine noch nicht abgeglichene Wiederbelebung des Partners überstimmen. Ohne Index: unverändert.
 * Eine Id, die dieser Stamm nicht kennt, kommt von einem neueren Gerät und bleibt; sonst überstimmte die neue Marke
 * dessen Änderungen (z. B. das Abhaken). Aus demselben Grund `only`: nur Zeilen, deren Id gleich gebraucht wird.
 */
export function dropStaleIng(items, index, now = new Date().toISOString(), only = null) {
  if (!index?.byName?.size) return items;
  return items.map((x) => {
    if (!x.ing || (only && !only.has(x.ing)) || !index.byId.has(x.ing) || itemIng(x.nameDe || x.name, index) === x.ing) return x;
    const { ing, ...rest } = x;
    return rest.deleted ? rest : { ...rest, updated: now };
  });
}

/* ---------- Mengen über Einheiten hinweg ---------- */

const COUNT_UNIT = /^(stück|stk|st|pieces?)\.?$/i;
/** Einheiten-Art: "" = Stückzahl (keine Einheit oder „Stück“), sonst die Einheiten-id („EL“ = „tbsp“, „Dose“ = „Dosen“). */
const unitKind = (u) => (!u || COUNT_UNIT.test(String(u).trim()) ? "" : unitFromText(String(u)) || String(u).trim().toLowerCase());

/** Trägt die Zeile eine Menge („500 g“)? Sonst zählt `qty`. */
export const hasAmount = (x) => x.amount !== null && x.amount !== undefined;

/** Mengen einer Zeile als Teile: [{amount, unit}] — eine Zeile ohne Menge ist „qty Stück“. */
export function partsOf(row) {
  if (!hasAmount(row)) return [{ amount: row.qty || 1, unit: null }];
  return [{ amount: row.amount, unit: row.unit ?? null }, ...(Array.isArray(row.more) ? row.more.map((p) => ({ ...p })) : [])];
}

function setParts(row, parts) {
  const [first, ...rest] = parts;
  if (!hasAmount(row) && !rest.length && first.unit === null) {
    row.qty = first.amount;                       // bleibt eine Zählzeile (mit +/−)
  } else {
    if (!hasAmount(row)) row.qty = 1;
    row.amount = first.amount;
    row.unit = first.unit;
  }
  if (rest.length) row.more = rest; else delete row.more;
}

/**
 * Menge zu einer Zeile addieren (mutiert): gleiche Einheiten-Art wird summiert („2 Stück“ + 1 → 3),
 * eine andere Einheit kommt als weiterer Teil dazu („200g + 2 EL Joghurt“) — nie eine zweite Zeile.
 */
export function addAmount(row, amount, unit = null) {
  const parts = partsOf(row);
  const kind = unitKind(unit);
  const hit = parts.find((p) => unitKind(p.unit) === kind);
  if (hit) hit.amount = Math.round((hit.amount + amount) * 1e6) / 1e6;
  else parts.push({ amount, unit: unit ?? null });
  setParts(row, parts);
  return row;
}

/** Menge einer anderen Zeile einrechnen. Ohne Mengenangabe („Feta 🛒“) zählt sie nur bei Zählzeilen. */
export function mergeQuantity(target, other) {
  if (!hasAmount(other)) {
    if (!hasAmount(target)) target.qty = (target.qty || 1) + (other.qty || 1);
    return target;
  }
  for (const p of partsOf(other)) addAmount(target, p.amount, p.unit);
  return target;
}

/** Zahl fürs Kachel-Badge: die Stückzahl der Zeile, sonst ✓ (sie steht mit Gramm o. Ä. drauf). */
export function badgeOf(row) {
  const count = partsOf(row).find((p) => unitKind(p.unit) === "");
  return count ? String(Math.round(count.amount * 100) / 100) : "✓";
}

/**
 * Ein Tipp auf eine Katalog-Kachel / Freitext / Freundes-Vorschlag: +1 auf DIE Zeile dieses
 * Artikels (offene vor gelöschter), sonst eine neue. Mutiert `items`, gibt die Zeile zurück.
 */
export function addOne(items, { name, nameDe, cat, icon }, { now = new Date().toISOString(), id, author = "local", index = null } = {}) {
  const it = findSame(items, nameDe || name, undefined, { typed: !nameDe, index }); // #228: Identität = deutscher Katalogname, Anzeige = name
  if (it && it.deleted) {
    Object.assign(it, { deleted: false, done: false, qty: 1, amount: null, unit: null });
    delete it.more;
  } else if (it) {
    addAmount(it, 1, null);
    it.done = false;
  }
  if (it) { it.updated = now; return it; }
  const row = { id, name, cat: cat || "Sonstiges", icon: icon || "🛒", qty: 1, done: false, amount: null, unit: null, updated: now, author, deleted: false };
  if (nameDe && nameDe !== name) row.nameDe = nameDe;
  items.push(row);
  return row;
}

/** Artikelname aus einer (ggf. skalierten) Zutatenzeile. */
function nameOf(raw) {
  const p = parseIngredient(clearPaprika(raw));
  // „8 oz (225g) pasta“ → „pasta“; „200 g (vegane) Butter“ behält die Klammer.
  const item = p.unit ? p.item.replace(/^\((?:ca\.?|about|approx\.?)?\s*[\d½¼¾⅓⅔][^)%]*\)\s*(?=\p{L})/iu, "") : p.item;
  return (item || p.raw.replace(/🛒/g, "").trim()).replace(/\s+/g, " ").trim();
}

/**
 * BH-09: Zwei Zutaten in einer Zeile („0,5 TL Nelken , 1 TL Ingwerpulver 🛒“) → zwei Zeilen.
 * Getrennt wird nur an „, <Zahl>“ mit Leerzeichen danach (nicht „1,5 kg“), und nur, wenn jedes Stück
 * einen Artikel hat. Ein 🛒 am Zeilenende gilt für alle Stücke.
 */
export function splitLine(raw) {
  const pieces = String(raw).split(/\s*,\s+(?=[\d½¼¾⅓⅔⅛])/).map((x) => x.trim()).filter(Boolean);
  if (pieces.length < 2 || !pieces.every((x) => parseIngredient(x).item.replace(/🛒/g, "").trim())) return [raw];
  const marked = (x) => /🛒/.test(x);
  if (marked(pieces[pieces.length - 1]) && !pieces.slice(0, -1).some(marked)) return pieces.map((x) => (marked(x) ? x : x + " 🛒"));
  return pieces;
}

/* ---------- #265: eine Zeile mit mehreren Zutaten → je Zutat eine Zeile ---------- */

const LIST_SEP = /(,\s+(?:(?:und|and)\s+)?|,(?=\p{L})|\s+(?:und|and)\s+|\s*[+&]\s*)(?![^(]*\))/iu;
// Großgeschriebene Zusätze: „Eier, Größe M“, „Zitrone, Saft und Abrieb“, „Butter, Zimmertemperatur“.
const NOTE_NOUN_DE = /^(?:Größe|Gr|Zimmertemperatur|Raumtemperatur|Saft|Abrieb|Schale|Scheiben?|Stücke?n?|Würfeln?|Streifen|Ringen?|Spalten?|Stiften?|Halbmonden?|Dosen?|Glas|Packung|Bio|Sorte|Art|Type?|Wahl|Geschmack|Belieben|Bedarf|Deko|Dekoration|Garnitur|Topping|Form|Servieren|Braten|Garnieren|Bestreuen|Vollfett|Fett|Hälfte|Rest|Blätter|Blättchen|Stiele|Zweige|Röschen|Kerne|Haut|Knochen|Teile?|Portion(?:en)?|Gewicht|Abtropfgewicht|Körner|Pulver|Flocken|Stangen?|Block|Kugeln?|Menge|Prise|Instant|Freiland|Bodenhaltung|Bio-(?:Qualität|Ware)|XS|S|M|L|XL)$/;
// „Dose Jackfruit“, „Glas Kapern“: nach dem Gebinde steht das Produkt.
const CONTAINER_DE = /^(?:Dosen?|Glas|Packung|Scheiben?|Stücke?n?|Stangen?|Block|Kugeln?|Portion(?:en)?|Prise|Bio)$/;
const NOTE_START = /^(?:in|im|mit|für|zum|zur|zu|nur|davon|ohne|nach|aus|am|als|bei|bis|je|falls|optional|sowie etwas|with|without|for|from|on|plus|preferably|about|such)\s|^(?:optional|z\.\s?b)/iu;
const NOTE_WORD_EN = /^(?:leaves|stems?|sprigs?|bunch|skin|skin-on|bone|bone-in|kosher|flaky|needed|taste|serving|garnish|separated|etc|white|parts?|tender|hard|soft|strong|sharp|boiled|light|dark|full-fat|low-fat|low-sodium|european-style|english|persian|baby|cherry|plum|spring|frozen|fresh|raw|uncooked|stale|day-old|crusty|homemade|store-bought|instant|quick-cooking|thick-cut|whole|heads?|tails?|both|or|as|to|on|off|in|with|if|you|like|not|too|\p{L}+-free)$/iu;

const bare = (x) => noBrackets(x.replace(/🛒/g, " ")).replace(/\s+/g, " ").trim();
/** Beginnt dieses Stück mit einer Zutat aus dem Stamm („reichlich Öl“, „200g chicken“)? → Id oder null */
function listedIng(piece, index) {
  const text = bare(piece);
  if (!text || NOTE_START.test(text) || NOTE_EN.test(text) || /:/.test(text) || /\bsaft$/i.test(text)) return null;
  if (/\s(?:with|in|into|mit)\s/i.test(text)) return null; // „mashed with salt“
  const hits = matchLine(text, index);
  const name = parseIngredient(text).item.split(/\s+/);
  const at = hits[0].ing ? name.findIndex((_, i) => (matchLine(name.slice(0, i + 1).join(" "), index)[0].ing)) : -1;
  return hits.length === 1 && at >= 0 && at <= 3 ? hits[0].ing : null;
}
// „red and yellow bell peppers“, „boneless, skinless chicken“, „Kürbis- und Sonnenblumenkerne“, „juice and zest of 1 lemon“:
// links vom Trenner fehlt das Hauptwort, die Stücke gehören zusammen.
const COLOR_EN = /^(?:red|yellow|green|orange|white|black|brown|purple|pink|blue|golden|dark|light|sweet|sour|bitter|salty|spicy|dry|dried|smoked|roasted|toasted|ground|minced)$/i;
function lacksNoun({ text, ing }, german) {
  const t = bare(text);
  if (/-$/.test(t)) return true; // „Kürbis-“ trifft den Kürbis, gemeint sind Kerne
  if (ing) return false;
  if (/^(?:[\d\s.,/–-]*)(?:the\s)?(?:juice|zest|saft|schale|abrieb)$/i.test(t)) return true;
  const all = parseIngredient(t).item.split(/\s+/).filter(Boolean);
  return all.length > 0 && (german ? !all.some((w) => /^\p{Lu}/u.test(w)) : all.every((w) => HARMLESS_EN.has(w.toLowerCase()) || [COLOR_EN, HARMLESS_ING_EN, EN_STATE, EN_PREPARED].some((re) => re.test(w))));
}
/** „1 cup + 2 tbsp flour“: Menge ohne Namen, also eine Mengenangabe in zwei Teilen. */
const onlyAmount = (text) => { const p = parseIngredient(bare(text)); return p.amount !== null && (!p.item || !!unitFromText(p.item)); };
// „fresh herbs, such as basil and parsley“: ab hier nur noch Beispiele.
const EXAMPLES = /(?:^|\s|\()(?:such as|e\.\s?g\.|like|for example|z\.\s?B\.|zum Beispiel|wie)(?:\s|$)/i;

/** Steht die bekannte Zutat hier auf Englisch? Gleiche Namen („butter“, „Feta“) zählen klein geschrieben als Englisch. */
function isEnglishPiece({ text, ing }, index) {
  const rec = ing && index.byId.get(ing);
  if (!rec) return false;
  const hay = ` ${words(bare(text))} `;
  const has = (lang) => [rec.names?.[lang], rec.plural?.[lang], ...(rec.aliases?.[lang] || []), ...(rec.near?.[lang] || [])].some((n) => n && (hay.includes(` ${words(n)} `) || (lang === "en" && hay.includes(` ${words(n)}s `))));
  return has("en") && (!has("de") || !/\p{Lu}/u.test(bare(text)));
}
/** Sieht dieses Stück wie ein Produkt aus, das der Stamm nicht kennt („Bärlauch“, „ramps“), und nicht wie ein Zusatz? */
function looksLikeProduct(piece, german, inList = false) {
  const text = bare(piece);
  if (!text || /[\d:]/.test(text) || NOTE_START.test(text) || NOTE_EN.test(text)) return false;
  const all = text.split(/\s+/);
  if (all.length > 5) return false;
  if (german) {
    const [noun, next] = all.filter((w) => /^\p{Lu}/u.test(w)).map((w) => w.replace(/\P{L}+$/u, ""));
    if (!noun) return false;
    if (next && CONTAINER_DE.test(noun)) return !NOTE_NOUN_DE.test(next);
    // „Salz, Körner, Quark“: in einer Aufzählung ein Produkt, hinter einer einzelnen Zutat ein Zusatz.
    return !NOTE_NOUN_DE.test(noun) || (inList && /^(?:Körner|Kerne|Knochen)$/.test(noun));
  }
  // „2 eggs, beaten with milk“
  if (/\s(?:with|in|into)\s/i.test(text) && [EN_STATE, EN_PREPARED].some((re) => re.test(all[0]))) return false;
  return all.some((w) => ![HARMLESS_ING_EN, EN_STATE, EN_PREPARED, NOTE_WORD_EN].some((re) => re.test(w)) && !HARMLESS_EN.has(w.toLowerCase()));
}

/**
 * „Petersilie, Salz, Pfeffer“ → drei Stücke; „Zwiebel, gewürfelt“ und „Erbsen & Karotten“ bleiben eins. Ein Zusatz
 * bleibt an seiner Zutat. Unbekanntes ist ein eigenes Stück, wenn die Zeile erkennbar eine Aufzählung ist
 * („Salz, Pfeffer, Bärlauch“); steht nur EINE bekannte Zutat mit Menge da („200 ml Sahne, Vollfett“), gilt es als Zusatz.
 */
export function splitIngredients(raw, index) {
  if (!index) return [raw];
  const [first, ...rest] = String(raw).split(LIST_SEP);
  if (!rest.length || /\s(?:oder|or)\s/i.test(bare(raw)) && /\s(?:und|and)\s/i.test(bare(raw)) || /^(?:je|each)\s/i.test(first)) return [raw];
  const segs = [{ sep: "", text: first }];
  for (let i = 0; i < rest.length; i += 2) segs.push({ sep: rest[i], text: rest[i + 1] });
  // „Erbsen & Karotten“, „peas and carrots“: ein Name im Stamm, der das Bindewort enthält.
  for (let i = segs.length - 1; i > 0; i--) {
    if (!/und|and|&/i.test(segs[i].sep)) continue;
    const both = bare(segs[i - 1].text + segs[i].sep + segs[i].text), hits = matchLine(both, index);
    if (hits.length === 1 && hits[0].ing && !/(?:^|\s)(?:und|and|&)(?:\s|$)/i.test(hits[0].prep || "")) segs.splice(i - 1, 2, { sep: segs[i - 1].sep, text: segs[i - 1].text + segs[i].sep + segs[i].text });
  }
  if (segs.some((s) => onlyAmount(s.text.replace(/^[^:]*:\s+/, "")))) return [raw];
  const ingOfSeg = (s, i) => listedIng(i ? s.text : s.text.replace(/^[^:]*:\s+/, ""), index);
  segs.forEach((s, i) => { s.ing = ingOfSeg(s, i); });
  let known = segs.filter((s) => s.ing);
  if (!known.length) return [raw];
  const german = !known.some((s) => isEnglishPiece(s, index));
  for (let i = segs.length - 2; i >= 0; i--) {
    // Hinten zählt es nur vor einer Zutat: „garlic, minced and mashed with salt“ bleibt ein Zusatz.
    if ((i > 0 && (segs[i + 1].sep.trim() === "," || !segs[i + 1].ing)) || !lacksNoun({ ...segs[i], text: i ? segs[i].text : segs[i].text.replace(/^[^:]*:\s+/, "") }, german)) continue;
    const both = { sep: segs[i].sep, text: segs[i].text + segs[i + 1].sep + segs[i + 1].text };
    both.ing = segs[i + 1].ing;
    segs.splice(i, 2, both);
  }
  known = segs.filter((s) => s.ing);
  const hasQty = parseIngredient(first).amount !== null;
  const list = known.length > 1 || !hasQty;
  const pieces = [];
  let note = false, examples = false;
  for (const s of segs) {
    const prev = pieces[pieces.length - 1];
    const word = /und|and|[+&]/i.test(s.sep);
    // „200g cheese, cheddar“ nennt die Sorte, „Brühe, Gemüsebrühe“ dasselbe noch einmal.
    const variety = (!!prev && !prev.ing && !!s.ing && hasQty && known.length === 1 && s.sep.startsWith(",")) || !!prev?.ing && !!s.ing && s.sep.startsWith(",") && (s.ing === prev.ing || (hasQty && segs.length === 2 && BROAD.has(prev.ing) && index.byId.get(s.ing)?.aisle === index.byId.get(prev.ing)?.aisle));
    examples = examples || (!!prev && EXAMPLES.test(bare(s.text))) || EXAMPLES.test(bare(prev?.text || ""));
    const own = !variety && !examples && (s.ing || ((list || word) && !(word && note) && looksLikeProduct(s.text, german, known.length > 1)));
    if (!prev || own) { pieces.push({ text: s.text, ing: s.ing }); note = false; }
    else { prev.text += s.sep + s.text; note = true; }
  }
  // Nur ein 🛒 am Ende gilt für alle.
  return pieces.map((p) => p.text.trim()).filter((x) => bare(x));
}

const BASICS = new Set(["salt", "pepper", "oil", "olive-oil", "water"]);
/** Die Stücke einer Zeile, die gekauft werden müssen. */
function missingPieces(raw, opts) {
  const pieces = splitIngredients(raw, opts.index);
  if (pieces.length < 2) return needsBuying(raw, opts) ? [raw] : [];
  const marked = pieces.map((x) => /🛒/.test(x));
  if (!marked[marked.length - 1] || marked.slice(0, -1).some(Boolean)) {
    // „Feta 🛒 und Petersilie“: ohne Marker heißt „ist da“. Weiß die App nichts davon, wird es gekauft.
    const mark = (x) => (/🛒/.test(x) ? x : x + " 🛒");
    return pieces.filter((x) => needsBuying(x, opts) || (marked.some(Boolean) && needsBuying(mark(x), opts) && !coveredBy(x, opts.staples, opts.index, true)));
  }
  // „Zitrone, Wasser, Salz 🛒“: der Marker am Ende gilt der Zeile. Basics stehen nicht im Lager; sie fallen weg, solange sie
  // in den Einstellungen an sind und sonst noch etwas zu kaufen ist. Alles andere („Tomaten, Gurke, Feta 🛒“) wird gekauft.
  const wanted = pieces.map((x) => (/🛒/.test(x) ? x : x + " 🛒")).filter((x) => needsBuying(x, opts));
  const missing = wanted.filter((x) => !(BASICS.has(listedIng(x, opts.index)) && coveredBy(x, opts.staples, opts.index, true)));
  return missing.length ? missing : wanted;
}

/**
 * Aggregiert die Kauf-Zutaten mehrerer Rezepte zu Einkaufsartikeln.
 * recipes sind die gespeicherten Rezepte (Starter englisch, eigene auch deutsch): Vorrat, Katalog-Gang
 * und Icon kennen beide Sprachen (#237). factorById: optionaler Skalierungsfaktor pro Rezept (Portions-Anpassung).
 * Derselbe Artikel (sameKey, T5) → EINE Zeile; Mengen werden summiert, andere Einheiten als Zusatz.
 * index (AR-16, optional): Zutaten-Stamm-Index — gleiche Stamm-Id → EINE Zeile (mit `ing`); ohne Index
 * oder ohne Matcher-Treffer gilt nur der Name (sameKey). Die Zeile behält den Namen der ersten Zutat.
 * inStock (T6): Lager-Namen — was dort vorhanden ist, wird übersprungen, auch mit 🛒.
 * Rückgabe: [{ name, nameDe, amount, unit, more?, cat, icon, qty, done, sources }]
 */
export function aggregateIngredients(recipes, { staples = DEFAULT_STAPLES, inStock = [], factorById = {}, index = null } = {}) {
  const map = new Map();
  const scaledKeys = new Set(); // Zeilen mit umgerechneten Mengen
  const vague = new Set(); // Zeilen, die bisher nur aus „ohne Menge“ bestehen („Feta 🛒“)
  let skipped = 0;

  for (const r of recipes) {
    const list = r.ingredients || [];
    const usesMarkers = list.some((i) => /🛒/.test(i));
    const factor = factorById[r.id] || 1;

    for (const line of list) {
      const pieces = splitLine(line).flatMap((x) => {
        const missing = missingPieces(x, { recipeUsesMarkers: usesMarkers, staples, inStock, index });
        if (!missing.length) skipped++;
        return missing;
      });
      for (const raw of pieces) {
        const scaled = factor !== 1 ? scaleIngredient(raw, factor) : raw;
        const p = parseIngredient(scaled);
        const full = nameOf(scaled);
        const name = stripNote(full) || full;
        const ing = itemIng(name, index);
        const key = ing ? "ing:" + ing : sameKey(name);
        const existing = map.get(key);
        if (factor !== 1) scaledKeys.add(key);
        if (existing) {
          if (p.amount !== null) {
            if (vague.has(key)) { existing.amount = p.amount; existing.unit = p.unit; vague.delete(key); }
            else addAmount(existing, p.amount, p.unit);
          }
          if (!existing.sources.includes(r.id)) existing.sources.push(r.id);
        } else {
          const m = ingMatchCat(name);
          if (p.amount === null) vague.add(key);
          map.set(key, {
            name,
            nameDe: name,
            ...(ing ? { ing } : {}),
            amount: p.amount,
            unit: p.unit,
            cat: m ? m.cat : "Aus Rezepten",
            icon: m ? m.icon : "🍳",
            qty: 1,
            done: false,
            sources: [r.id],
          });
        }
      }
    }
  }
  for (const key of scaledKeys) roundUpPieces(map.get(key));
  return { items: [...map.values()], skipped };
}

/** Nach dem Umrechnen: Eier, Dosen und Knoblauchzehen kauft man ganz, Löffel und Tassen auf ¼, Gewicht auf 1 g. */
function roundUpPieces(row) {
  for (const p of [row, ...(row.more || [])]) {
    if (p.amount === null) continue;
    const kind = unitKind(p.unit);
    if (/^(?:kg|l|oz|lb|cm)$/.test(kind)) continue;
    if (/^(?:g|ml)$/.test(kind)) p.amount = Math.ceil(p.amount - 0.01);
    else if (/^(?:tsp|tbsp|cup)$/.test(kind)) p.amount = Math.ceil(p.amount * 4 - 0.01) / 4;
    else p.amount = Math.ceil(p.amount - 0.01);
  }
}

/**
 * Mischt neue Artikel in eine bestehende Liste (mutiert nicht; gibt neue Liste).
 * Derselbe Artikel (findSame, T5 — offene Zeile vor Tombstone, BH-07): Mengen einrechnen,
 * done zurücksetzen (v1-Verhalten), Quellen-Rezepte vereinigen. Nur wenn es ausschließlich
 * eine gelöschte Zeile gibt, wird sie wiederbelebt (gleiche id → der Partner sieht es).
 * Jede Änderung setzt `updated`, damit der Partner-Sync sie übernimmt.
 */
export function mergeItems(existing, incoming, now = new Date().toISOString(), { index = null } = {}) {
  const out = existing.map((x) => ({ ...x }));
  for (const inc of incoming) {
    const hit = findSame(out, inc.nameDe || inc.name, inc.ing, { index, incoming: inc });
    if (hit && hit.deleted) {
      Object.assign(hit, { ...inc, id: hit.id, author: hit.author, deleted: false, done: false });
      if (!inc.more) delete hit.more;
      if (!inc.ing) delete hit.ing;
    } else if (hit) {
      mergeQuantity(hit, inc);
      if (Array.isArray(inc.sources)) hit.sources = [...new Set([...(hit.sources || []), ...inc.sources])];
      if (inc.plan) hit.plan = true;
      if (inc.ing && !hit.ing) hit.ing = inc.ing;
      hit.done = false;
    } else {
      out.push({ ...inc, updated: now });
      continue;
    }
    hit.updated = now;
  }
  return out;
}

/**
 * Formatiert die Einkaufsliste als Klartext für Teilen / Zwischenablage.
 * Nach Gang gruppiert (sectionRank), offene Artikel vor erledigten, ✓-Prefix für done.
 */
export function formatListAsText(items) {
  if (!items.length) return "";
  const cats = [...new Set(items.map((x) => x.cat))].sort((a, b) => sectionRank(a) - sectionRank(b));
  const lines = [];
  for (const cat of cats) {
    const group = items.filter((x) => x.cat === cat);
    const open = group.filter((x) => !x.done);
    const done = group.filter((x) => x.done);
    lines.push(`\n${sectionIcon(cat)} ${sectionLabel(cat)}`);
    for (const it of [...open, ...done]) {
      const label = itemLabel(it);
      const suffix = !hasAmount(it) && it.qty > 1 ? ` ×${it.qty}` : "";
      lines.push(`${it.done ? "✓" : "•"} ${label}${suffix}`);
    }
  }
  return lines.join("\n").trim();
}

/** Eine Menge als Text: "800g", "2 EL", "1,5". */
function fmtPart({ amount, unit }) {
  const numStr = String(Math.round(amount * 100) / 100);
  const unitPart = unit ? (/^(kg|g|ml|l)$/i.test(unit) ? unit : " " + unitLabel(unit, amount)) : "";
  return numStr + unitPart;
}

/** Anzeige-Label eines Artikels: "800g Kichererbsen (Dose)" / "200g + 2 EL Joghurt" / "Zitronen ×2". */
export function itemLabel(it) {
  if (hasAmount(it)) {
    return `${partsOf(it).map((p) => fmtPart(p)).join(" + ")} ${it.name}`.trim();
  }
  return it.name;
}

/* ============================================================
   T9 (v2.16b): Herkunft zeigen, Rückgängig für jede Aktion, Ergebnis nach „Auf die Liste“
   ============================================================ */

/**
 * Woher kommt eine Zeile? → { recipes: [ids], plan, friend, other }
 * friend: null = kein Freundes-Artikel, "" = Freund ohne Namen, sonst sein Name.
 * other: auf einem ANDEREN Gerät angelegt (Partner oder dein zweites Gerät) — `by` ≠ dieses Gerät.
 */
export function originOf(row, { device = "" } = {}) {
  const a = typeof row.author === "string" ? row.author : "";
  return {
    recipes: Array.isArray(row.sources) ? row.sources.filter((x) => typeof x === "string") : [],
    plan: row.plan === true,
    friend: a === "friend" ? "" : a.startsWith("friend:") ? a.slice(7) : null,
    other: !!(device && typeof row.by === "string" && row.by && row.by !== device),
  };
}

/* ---------- QW-5: gekaufte Frischware → Kühlschrankliste ---------- */

const FRESH = new Set(["Gemüse", "Obst", "Milch & Eier", "Käse", "Fleisch & Fisch", "Vegetarisch", "Brot & Backwaren"]);
// „Thunfisch (Dose)“, „Ingwerpulver“, „frozen spinach“ stehen im selben Gang wie die Frischware, gehören aber nicht in den Kühlschrank.
const NOT_FRESH = /(?<!\p{L})(?:tk|dosen?|canned|tinned|frozen|dried|powder|getrocknet\p{L}*|tiefgek\p{L}*|gefroren\p{L}*)(?!\p{L})/iu;
const MADE_OF = /(?:pulver|saft|juice|chips|crumbs|paniermehl|semmelbrösel|sauce|soße|jam|marmelade|cookies|kekse)(?!\p{L})/iu;
// „lemon (juice)“, „Beeren (frisch oder TK)“, „Parmesan (optional)“: gekauft wird die frische Zutat.
const PLAIN_NOTE = /\s*\((?:optional|[^)]*(?<!\p{L})(?:juice|zest|saft|abrieb|schale|fresh|frisch)(?!\p{L})[^)]*)\)/giu;

/** Haltbar gemacht (Dose, Tiefkühl, getrocknet, Pulver, Soße)? */
export const isPreserved = (name) => NOT_FRESH.test(name) || MADE_OF.test(noBrackets(name));

/** Gehört diese Zeile in den Kühlschrank? Getipptes („Sonstiges“) wird am Namen erkannt, Unbekanntes bleibt auf der Liste. */
function isFresh(row) {
  const name = row.name.replace(PLAIN_NOTE, "");
  if (isPreserved(name) || partsOf(row).some((p) => /^(?:can|jar)$/.test(unitKind(p.unit)))) return false;
  const known = CATALOG.some((sec) => sec.name === row.cat);
  return FRESH.has(known ? row.cat : ingMatchCat(name)?.cat);
}

/** Name für den Kühlschrank: „1 onion“ ist der Katalog-Artikel „Zwiebeln“; „Butter (vegan)“ bleibt, wie sie ist. */
function fridgeName(row) {
  const name = (row.nameDe || row.name).replace(PLAIN_NOTE, "").trim();
  if (/\(/.test(name)) return row.name;
  const key = sameKey(name);
  for (const sec of CATALOG) for (const it of sec.items) if (sameKey(it.name) === key) return it.name;
  return row.name.replace(PLAIN_NOTE, "").trim();
}

/** Menge einer Zeile für die Kühlschrankliste: "500g", "3"; "" bei einem Stück ohne Angabe. */
function amountText(row) {
  return hasAmount(row) || row.qty > 1 ? partsOf(row).map(fmtPart).join(" + ") : "";
}

/** Abgehakte Frischware der Liste → [{ id, label, name, menge, icon }] für stockFridge (lager/logic.js). */
export function boughtFresh(items = []) {
  return items.filter((x) => x.done && !x.deleted && isFresh(x)).map((x) => ({
    id: x.id, label: x.name, name: fridgeName(x), menge: amountText(x),
    icon: /^(?:📝|🛒|🍳)?$/u.test(x.icon || "") ? "" : x.icon, // allgemeine Symbole: der Kühlschrank sucht selbst eins
  }));
}

const rowJson = (x) => JSON.stringify(x);

/** Tiefe Kopie der Liste vor einer Aktion (für Rückgängig). */
export function snapshotItems(items = []) {
  return items.map((x) => JSON.parse(JSON.stringify(x)));
}

/** ids, die eine Aktion geändert oder neu angelegt hat (Vergleich vorher/nachher). */
export function changedIds(before = [], after = []) {
  const prev = new Map(before.map((x) => [x.id, rowJson(x)]));
  return after.filter((x) => x.id && prev.get(x.id) !== rowJson(x)).map((x) => x.id);
}

/**
 * Eine Aktion rückgängig machen — NUR die Zeilen, die sie geändert hat (`ids`); was ein
 * Abgleich inzwischen anderswo geändert hat, bleibt. Geänderte Zeilen → alter Stand, neue → gelöscht.
 * Immer mit neuer Marke, sonst gewinnt beim Partner-Abgleich wieder die Aktion. Mutiert `items`.
 */
export function undoChange(items, before, ids, now = new Date().toISOString()) {
  const prev = new Map(before.map((x) => [x.id, x]));
  const want = new Set(ids);
  let n = 0;
  for (const it of items) {
    if (!want.has(it.id)) continue;
    const old = prev.get(it.id);
    if (!old) {
      if (!it.deleted) { it.deleted = true; it.updated = now; n++; }
      continue;
    }
    for (const k of Object.keys(it)) if (!(k in old)) delete it[k];
    Object.assign(it, JSON.parse(JSON.stringify(old)), { updated: now });
    n++;
  }
  return n;
}

/**
 * UX-14: Was hat „Auf die Liste“ getan? Pro eingemischtem Artikel die Zeile, wie sie jetzt aussieht,
 * und ob sie neu ist oder auf eine schon vorhandene aufaddiert wurde.
 * → [{ label, merged }]
 */
export function addSummary(before = [], after = [], incoming = [], { index = null } = {}) {
  const wasLive = before.filter((x) => !x.deleted);
  const nowLive = after.filter((x) => !x.deleted);
  const seen = new Set();
  const out = [];
  for (const inc of incoming) {
    const name = inc.nameDe || inc.name;
    const row = findSame(nowLive, name, inc.ing, { index, incoming: inc });
    if (!row || seen.has(row)) continue;
    seen.add(row);
    out.push({ label: itemLabel(row), merged: !!findSame(wasLive, name, inc.ing, { index, incoming: inc }) });
  }
  return out;
}
