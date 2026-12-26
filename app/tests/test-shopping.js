// Tests: shopping/logic.js + catalog.js — Vorrats-Abzug (🛒-Konvention + Fallback),
// Aggregation mit Mengensummen, Katalog-Zuordnung, Merge-Verhalten.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { needsBuying, aggregateIngredients, mergeItems, addOne, itemKey, itemLabel, formatListAsText, DEFAULT_STAPLES, inStockMatch, stripNote, sameKey, splitIngredients, dropStaleIng } from "../src/features/shopping/logic.js";
import { ingMatchCat, itemIcon, ingredientIcons, enForms, CATALOG, SECTION_ORDER } from "../src/data/catalog.js";
import { DEFAULT_PANTRY, getInStockNames } from "../src/features/lager/logic.js";
import { buildIndex, bilingualIndex, matchLine } from "../src/data/ingredientMatch.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const R = JSON.parse(readFileSync(join(__dirname, "..", "data", "rezepte.snapshot.json"), "utf8")).recipes;
const EN = JSON.parse(readFileSync(join(__dirname, "..", "data", "rezepte.snapshot.en.json"), "utf8")).recipes;
const enOf = (r) => ({ ...r, ...(Array.isArray(EN) ? EN.find((x) => x.id === r.id) : EN[r.id]) });

/* ---------- Vorrats-Abzug ---------- */

test("needsBuying: 🛒-Konvention — markiert kaufen, unmarkiert Vorrat", () => {
  assert(needsBuying("2 Knoblauchzehen, gehackt 🛒", { recipeUsesMarkers: true }));
  assert(!needsBuying("400g Kichererbsen (Dose)", { recipeUsesMarkers: true }));
  assert(!needsBuying("Salz, Pfeffer, Öl", { recipeUsesMarkers: true }));
});

test("needsBuying: Fallback ohne Marker — Vorratsliste entscheidet", () => {
  // Rezept ohne jegliche 🛒-Marker (z.B. die zwei alten Rezepte)
  assert(!needsBuying("400g Kichererbsen (Dose, abgetropft)", { recipeUsesMarkers: false }), "Kichererbsen sind Vorrat");
  assert(!needsBuying("1 Zwiebel, gewürfelt", { recipeUsesMarkers: false }), "Zwiebeln sind Vorrat");
  assert(needsBuying("2 Süßkartoffeln, gewürfelt", { recipeUsesMarkers: false }), "Süßkartoffeln sind KEIN Vorrat");
  assert(needsBuying("200g Feta", { recipeUsesMarkers: false }), "Feta ist kein Vorrat");
});

test("needsBuying: eigene Staples-Liste überschreibt Default", () => {
  assert(needsBuying("400g Kichererbsen", { recipeUsesMarkers: false, staples: ["Mehl"] }));
  assert(!needsBuying("500g Mehl", { recipeUsesMarkers: false, staples: ["Mehl"] }));
});

/* ---------- Katalog-Zuordnung ---------- */

test("ingMatchCat: ordnet echte Zutaten sinnvollen Gängen zu", () => {
  assertEqual(ingMatchCat("2 Süßkartoffeln, gewürfelt").cat, "Gemüse");
  assertEqual(ingMatchCat("200g Feta").cat, "Käse");
  assertEqual(ingMatchCat("400ml Kokosmilch (Dose)").cat, "Konserven & Vorrat");
  assertEqual(ingMatchCat("völlig unbekanntes Dings"), null);
});

test("CATALOG: 14 Gänge, SECTION_ORDER endet mit Sonderfächern", () => {
  assertEqual(CATALOG.length, 14);
  assertEqual(SECTION_ORDER[SECTION_ORDER.length - 1], "Sonstiges");
  assertEqual(SECTION_ORDER[SECTION_ORDER.length - 2], "Aus Rezepten");
});

/* ---------- Aggregation ---------- */

test("aggregateIngredients: Shakshuka — nur 🛒-Zutaten, Rest übersprungen", () => {
  const shak = R.find((r) => r.name === "Shakshuka");
  const { items, skipped } = aggregateIngredients([shak]);
  // 🛒 in Shakshuka: Knoblauch, Feta+Petersilie, Brot → 3 markierte Zeilen
  const marked = shak.ingredients.filter((i) => /🛒/.test(i)).length;
  assertEqual(items.length, marked);
  assertEqual(skipped, shak.ingredients.length - marked);
});

test("aggregateIngredients: gleiche Zutat + Einheit über Rezepte summiert", () => {
  const a = { id: "a", name: "A", category: "Pasta & Nudeln", ingredients: ["200g Feta 🛒", "1 Zitrone 🛒"] };
  const b = { id: "b", name: "B", category: "Pasta & Nudeln", ingredients: ["100g Feta 🛒"] };
  const { items } = aggregateIngredients([a, b]);
  const feta = items.find((i) => i.name === "Feta");
  assertEqual(feta.amount, 300);
  assertEqual(feta.unit, "g");
  assertEqual(feta.sources.length, 2);
  assertEqual(feta.cat, "Käse");
  const zitrone = items.find((i) => i.name === "Zitrone");
  assertEqual(zitrone.amount, 1);
});

test("aggregateIngredients: Portions-Faktor skaliert Mengen", () => {
  const a = { id: "a", name: "A", category: "Pasta & Nudeln", ingredients: ["200g Feta 🛒"] };
  const { items } = aggregateIngredients([a], { factorById: { a: 2 } });
  assertEqual(items[0].amount, 400);
});

test("aggregateIngredients: unterschiedliche Einheiten → EINE Zeile mit beiden Mengen (T5, seit v2.15.3)", () => {
  const a = { id: "a", name: "A", category: "Pasta & Nudeln", ingredients: ["200g Joghurt 🛒", "2 EL Joghurt 🛒"] };
  const { items } = aggregateIngredients([a]);
  assertEqual(items.length, 1);
  assertEqual(itemLabel(items[0]), "200g + 2 tbsp Joghurt");
});

test("aggregateIngredients: Rezept ohne Marker nutzt Staples-Fallback", () => {
  const curry = R.find((r) => r.id === "r01"); // Süßkartoffel-Curry, keine Marker
  const { items } = aggregateIngredients([curry]);
  const names = items.map((i) => i.name.toLowerCase());
  assert(names.some((n) => n.includes("süßkartoffel")), "Süßkartoffeln müssen auf die Liste");
  assert(!names.some((n) => n.includes("kichererbsen")), "Kichererbsen (Vorrat) nicht auf der Liste");
  assert(!names.some((n) => n.includes("kokosmilch")), "Kokosmilch (Vorrat) nicht auf der Liste");
});

/* ---------- Merge & Label ---------- */

test("mergeItems: summiert Mengen, erhöht qty, weckt erledigte Artikel", () => {
  const existing = [
    { name: "Feta", amount: 200, unit: "g", cat: "Käse", icon: "🧀", qty: 1, done: true },
    { name: "Brot", amount: null, unit: null, cat: "Brot & Backwaren", icon: "🍞", qty: 1, done: false },
  ];
  const incoming = [
    { name: "Feta", amount: 100, unit: "g", cat: "Käse", icon: "🧀", qty: 1, done: false },
    { name: "Brot", amount: null, unit: null, cat: "Brot & Backwaren", icon: "🍞", qty: 1, done: false },
    { name: "Minze", amount: null, unit: null, cat: "Aus Rezepten", icon: "🍳", qty: 1, done: false },
  ];
  const out = mergeItems(existing, incoming);
  assertEqual(out.length, 3);
  const feta = out.find((x) => x.name === "Feta");
  assertEqual(feta.amount, 300);
  assertEqual(feta.done, false, "wieder offen (v1-Verhalten)");
  assertEqual(out.find((x) => x.name === "Brot").qty, 2);
  // Original unverändert (keine Mutation)
  assertEqual(existing[0].amount, 200);
});

test("itemKey/itemLabel", () => {
  assertEqual(itemKey("  Feta ", "g"), "feta|g");
  assertEqual(itemLabel({ name: "Feta", amount: 300, unit: "g" }), "300g Feta");
  assertEqual(itemLabel({ name: "Zitrone", amount: 1.5, unit: null }), "1.5 Zitrone");
  assertEqual(itemLabel({ name: "Brot", amount: null, unit: null, qty: 2 }), "Brot");
});

/* ---------- formatListAsText ---------- */

test("formatListAsText: leere Liste → leerer String", () => {
  assertEqual(formatListAsText([]), "");
});

test("formatListAsText: offene Artikel bekommen • Prefix, erledigte ✓", () => {
  const items = [
    { name: "Feta", amount: 200, unit: "g", cat: "Käse", icon: "🧀", qty: 1, done: false },
    { name: "Brot", amount: null, unit: null, cat: "Brot & Backwaren", icon: "🍞", qty: 1, done: true },
  ];
  const text = formatListAsText(items);
  assert(text.includes("• 200g Feta"), "offener Artikel mit Menge");
  assert(text.includes("✓ Brot"), "erledigter Artikel");
});

test("formatListAsText: qty > 1 ohne Menge zeigt ×qty", () => {
  const items = [{ name: "Zitrone", amount: null, unit: null, cat: "Gemüse", icon: "🍋", qty: 3, done: false }];
  const text = formatListAsText(items);
  assert(text.includes("• Zitrone ×3"), "qty ×3");
});

test("formatListAsText: offene Artikel vor erledigten innerhalb Sektion", () => {
  const items = [
    { name: "Butter", amount: null, unit: null, cat: "Milchprodukte", icon: "🧈", qty: 1, done: true },
    { name: "Milch", amount: null, unit: null, cat: "Milchprodukte", icon: "🥛", qty: 1, done: false },
  ];
  const text = formatListAsText(items);
  const milchIdx = text.indexOf("• Milch");
  const butterIdx = text.indexOf("✓ Butter");
  assert(milchIdx < butterIdx, "offene vor erledigten");
});

test("formatListAsText: Sektionen folgen SECTION_ORDER", () => {
  const items = [
    { name: "Brot", amount: null, unit: null, cat: "Brot & Backwaren", icon: "🍞", qty: 1, done: false },
    { name: "Äpfel", amount: null, unit: null, cat: "Obst", icon: "🍎", qty: 1, done: false },
  ];
  const text = formatListAsText(items);
  // Obst kommt vor Brot & Backwaren in SECTION_ORDER
  const obstIdx = text.indexOf("Obst");
  const brotIdx = text.indexOf("Brot & Backwaren");
  assert(obstIdx < brotIdx || (obstIdx === -1 && brotIdx === -1), "Reihenfolge aus SECTION_ORDER");
});

test("DEFAULT_STAPLES: deckt die Projektwissen-Gewürze ab", () => {
  for (const g of ["Salz", "Pfeffer", "Paprikapulver", "Kreuzkümmel", "Curry", "Chiliflocken", "Rosmarin", "Muskat", "Zimt"]) {
    assert(DEFAULT_STAPLES.includes(g), g);
  }
});

/* ---------- #237: englische Zeilen ---------- */

const PLAIN = { recipeUsesMarkers: false };
// So sieht der Vorrat in der App aus: deutsche Namen aus dem Lager plus die Basics (settings.getStaples).
const APP_STAPLES = [...getInStockNames(DEFAULT_PANTRY, []), "Öl", "Olivenöl", "Wasser", "Salz", "Pfeffer"];

test("english staples are skipped", () => {
  for (const line of ["Salt, pepper, oil", "2 cups flour", "1 tbsp sugar", "eggs", "2 eggs, beaten", "3 onions, sliced into rings", "salt and pepper", "1/2 cup butter, melted", "butter", "250ml milk, lukewarm", "1 pinch of salt", "400g chickpeas (canned, drained)", "1 onion, diced", "chili flakes to taste", "1 tsp paprika"]) {
    assert(!needsBuying(line, PLAIN), line);
  }
  for (const line of ["Salt, pepper, oil", "2 cups flour", "1 tbsp sugar", "400g canned tomatoes", "1 tsp paprika", "2 tbsp olive oil", "1 tsp curry powder"]) {
    assert(!needsBuying(line, { ...PLAIN, staples: APP_STAPLES }), "Lager der App: " + line);
  }
  assert(!needsBuying("Salz, Pfeffer, Öl", PLAIN) && !needsBuying("500g Mehl", PLAIN), "Deutsch geht weiter");
  assert(needsBuying("2 cups flour", { ...PLAIN, staples: ["Zucker"] }), "Vorrat aus → kaufen, auch auf Englisch");
});

test("english products that only sound like a staple are bought", () => {
  for (const line of ["2 bell peppers", "1 red pepper", "2 peppers", "1 pepper, sliced", "200g ice cream", "1 tbsp curry paste", "2 tbsp tomato paste", "2 eggplants", "1 tbsp rice vinegar", "400ml coconut milk", "3 sweet potatoes", "1 poblano pepper", "half a pepper", "a pepper", "1 roasted pepper", "100g brown sugar", "1 tbsp sesame oil", "100g almond flour", "1 cup rice and 200g chicken", "oil, garlic, chili", "salt, red onion", "salt, minced beef", "butter, smoked salmon", "salt, whole milk rice", "flour, plus 2 lemons", "rice with beans", "butternut squash", "oil, linseed"]) {
    const staples = APP_STAPLES.filter((s) => s !== "Kokosmilch").concat("Milch", "Sahne", "Eier", "Tomaten");
    assert(needsBuying(line, { ...PLAIN, staples }), line);
  }
});

test("inStockMatch (Lager): English fridge item, English and German names", () => {
  assert(inStockMatch("1 onion, diced", ["onion"]));
  assert(inStockMatch("2 onions", ["onion"]));
  assert(inStockMatch("1 onion, diced", ["Zwiebeln"]), "gespeichert ist der deutsche Name");
  assert(inStockMatch("2 ripe tomatoes", ["Tomaten"]));
  assert(inStockMatch("1 lemon (juice)", ["Zitronen"]));
  assert(inStockMatch("butter or oil", ["Butter"]), "eins von beiden reicht");
  assert(inStockMatch("rice and beans", ["Reis", "Bohnen (Dose)"]), "beides da");
  assert(inStockMatch("2 onions, cut into rings", ["Zwiebeln"]));
  const stock = getInStockNames(DEFAULT_PANTRY, [{ name: "Butter" }, { name: "Milch" }, { name: "Tomaten" }, { name: "Ingwer" }, { name: "Hähnchen" }]);
  for (const line of ["2 tbsp curry paste 🛒", "olive oil 🛒", "2 tbsp peanut butter and jelly mix 🛒", "coconut water 🛒", "2 bell peppers 🛒", "2 Paprika 🛒", "2 tbsp tomato paste 🛒", "powdered sugar 🛒", "rice and beans 🛒", "pasta and beans 🛒", "oil & vinegar 🛒", "salt and vinegar chips 🛒", "rice, beans 🛒", "oil for frying, garlic 🛒", "flour for dusting and 2 lemons 🛒", "salt to taste, parsley 🛒", "200ml almond or oat milk 🛒", "almond/oat milk 🛒", "chicken or vegetable stock 🛒", "salt, basil, parsley 🛒", "1 tsp ground ginger 🛒", "ground chicken 🛒", "Curry: 200g Tofu 🛒"]) {
    assert(needsBuying(line, { recipeUsesMarkers: true, inStock: stock.filter((s) => s !== "Erdnussbutter") }), line);
  }
});

test("aggregateIngredients: english r01 equals german r01", () => {
  const r = R.find((x) => x.id === "r01");
  const shape = (x) => aggregateIngredients([x]).items.map((i) => [i.amount, i.unit, i.cat, i.icon]);
  assertEqual(JSON.stringify(shape(enOf(r))), JSON.stringify(shape(r)));
  assertEqual(aggregateIngredients([enOf(r)]).items.map((i) => i.name).join(), "sweet potatoes,garlic cloves");
});

test("english lines: every starter recipe gives a clean list, amounts as in German", () => {
  const amounts = (x) => aggregateIngredients([x], { staples: [] }).items.map((i) => i.amount);
  let same = 0;
  for (const r of R) {
    const items = aggregateIngredients([enOf(r)], { staples: [] }).items;
    for (const i of items) {
      for (const n of [i.name, i.nameDe]) {
        assertEqual((n.match(/\(/g) || []).length, (n.match(/\)/g) || []).length, "offene Klammer: " + n);
        assert(!/^(tsp|tbsp|cups?|pinch|packets?|cans?|of)\b/i.test(n), "Einheit im Namen: " + n);
      }
      assert(SECTION_ORDER.includes(i.cat), i.cat);
    }
    if (JSON.stringify(amounts(r)) === JSON.stringify(amounts(enOf(r)))) same++;
  }
  assert(same >= 95, `nur ${same} von ${R.length} gleich`);
});

test("english lines give the same icons", () => {
  let n = 0, same = 0;
  for (const r of R) {
    const de = ingredientIcons(r.ingredients), en = ingredientIcons(enOf(r).ingredients);
    de.forEach((x, i) => { n++; if (x === en[i]) same++; });
  }
  assert(same / n >= 0.95, `${same} von ${n}`);
  assertEqual(itemIcon("2 sweet potatoes, diced (~2 cm)"), "🍠");
  assertEqual(itemIcon("2 tsp curry powder, 1 tsp cumin, ½ tsp chili flakes"), "🌶️");
  assertEqual(itemIcon("salt, pepper, oil"), "🧂");
  assertEqual(itemIcon("ice cream"), "🍦");
  assertEqual(itemIcon("1 tsp red pepper flakes"), "🌶️");
  assertEqual(itemIcon("1 red pepper"), "🫑");
});

test("English forms: singular and plural, and pepper is not peppers", () => {
  assertEqual(enForms("Tomatoes").join(), "tomatoes,tomato");
  assert(enForms("Sweet potato").includes("sweet potatoes") && enForms("Berries").includes("berry"));
  assertEqual(enForms("Couscous").join(), "couscous");
  assertEqual(enForms("Hummus").join(), "hummus");
  assertEqual(sameKey("tomato"), sameKey("Tomaten"));
  assertEqual(sameKey("peppers"), sameKey("Paprika"));
  assertEqual(sameKey("pepper"), sameKey("Pfeffer"));
});

// #229 (TW-36): Steht ein englischer Name für zwei Katalog-Artikel, gewinnt der erste. Kommt hier eine Zeile dazu,
// landen zwei verschiedene Artikel unter einem englischen Namen auf der Einkaufsliste — erst prüfen, dann eintragen.
test("#229: English names shared by two catalog items: this list and no more, and the first one wins", () => {
  const owners = new Map(); // englische Form → deutsche Katalognamen
  for (const sec of CATALOG) for (const it of sec.items) {
    for (const f of [it.en, ...it.enAlso].flatMap(enForms)) owners.set(f, (owners.get(f) || new Set()).add(it.name));
  }
  const shared = [...owners].map(([f, names]) => [f, sameKey(f), [...names].filter((n) => sameKey(n) !== sameKey(f))])
    .filter(([, , losers]) => losers.length).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  assertDeepEqual(shared, [
    ["apple", "äpfel", ["Apfel"]],
    ["apples", "äpfel", ["Apfel"]],
    ["pasta", "pasta", ["Nudeln (Fusilli)"]],
    ["pastas", "nudeln", ["Pasta"]],
    ["soy sauce", "sojasauce", ["Sojasoße"]],
    ["soy sauces", "sojasauce", ["Sojasoße"]],
  ]);
});

test("names: notes go, brackets stay closed, two products stay two", () => {
  assertEqual(stripNote("chickpeas (canned, drained)"), "chickpeas (canned)");
  assertEqual(stripNote("Kichererbsen (Dose, abgetropft)"), "Kichererbsen (Dose)");
  assertEqual(stripNote("chickpeas (canned, drained), rinsed"), "chickpeas (canned)");
  assertEqual(stripNote("ginger, grated"), "ginger");
  assertEqual(stripNote("basil, parsley"), "basil, parsley");
  assertEqual(stripNote("Salz, Pfeffer"), "Salz, Pfeffer");
});

test("English and German units add up; paprika powder is not a bell pepper", () => {
  const list = (...lines) => aggregateIngredients(lines.map((l, i) => ({ id: "x" + i, ingredients: [l] })), { staples: [] }).items;
  assertEqual(itemLabel(list("2 tbsp soy sauce 🛒", "1 tablespoon soy sauce 🛒")[0]), "3 tbsp soy sauce");
  assertEqual(list("2 EL Sojasauce 🛒", "1 tbsp soy sauce 🛒").map(itemLabel).join(), "3 tbsp Sojasauce");
  assertEqual(list("2 Paprika 🛒", "1 tsp paprika 🛒").length, 2);
  assertEqual(list("1 red pepper 🛒", "2 green peppers 🛒").length, 2, "Farben bleiben getrennt wie auf Deutsch");
  assertEqual(list("1 can (400g) chickpeas 🛒", "1 can chickpeas 🛒").length, 1);
  assertEqual(list("1 egg 🛒", "2 eggs 🛒").length, 1);
  assertEqual(list("3 cloves (whole) 🛒", "1 can (large) 🛒").length, 2);
  assertEqual(list("1 lemon, juice 🛒", "2 lemons 🛒").length, 1);
});

test("units are shown in English, stored as they are", () => {
  const row = { name: "soy sauce", nameDe: "Sojasoße", amount: 3, unit: "EL" };
  assertEqual(itemLabel(row), "3 tbsp soy sauce");
  assertEqual(itemLabel({ name: "ginger", amount: 1, unit: "Stück", more: [{ amount: 2, unit: "Prisen" }] }), "1 piece + 2 pinches ginger");
  assertEqual(itemLabel({ name: "flour", amount: 400, unit: "g" }), "400g flour");
  assertEqual(itemLabel({ name: "chives", amount: 2, unit: "Handvoll" }), "2 Handvoll chives", "unbekannt bleibt");
  assertEqual(row.unit, "EL");
});

/* ---------- #261: Vorrat zählt als ganzes Wort oder als dieselbe Zutat, nicht als Buchstabenfolge ---------- */

const MASTER_INDEX = buildIndex(JSON.parse(readFileSync(new URL("../data/ingredients.json", import.meta.url), "utf8")));
const STOCK_261 = [...APP_STAPLES, "Zwiebel", "Eier", "Ei", "Milch", "Sahne", "Käse", "Essig", "Tomaten"];

test("#261: a staple does not swallow a longer name", () => {
  const lines = ["1 Bund Frühlingszwiebeln", "2 EL Rotweinessig", "100 ml Rotwein", "1 EL Reisessig", "2 EL Sesamöl", "2 Salzzitronen", "100 g Zuckerschoten", "50 g brauner Zucker", "200 g saure Sahne", "2 EL Currypaste", "200 g Ziegenkäse", "250 g Halloumi, in Scheiben", "50 g getrocknete Tomaten", "350 ml Buttermilch"];
  const off = lines.filter((l) => !needsBuying(l, { ...PLAIN, staples: STOCK_261, index: MASTER_INDEX }));
  assertDeepEqual(off, []);
  // ohne geladenen Stamm: ganze Wörter gelten trotzdem
  for (const l of ["1 Bund Frühlingszwiebeln", "100 ml Rotwein", "250 g Halloumi, in Scheiben"]) assert(needsBuying(l, { ...PLAIN, staples: STOCK_261 }), l);
  for (const l of ["4 spring onions", "2 tbsp red wine vinegar", "50g brown sugar", "200g goat cheese"]) assert(needsBuying(l, { ...PLAIN, staples: STOCK_261, index: MASTER_INDEX }), l);
});

test("#261: the staple itself is still covered, also inside a longer word", () => {
  const lines = ["500 g Weizenmehl", "1 rote Zwiebel", "2 Zwiebeln, gewürfelt", "2 Eigelb", "1 Prise Meersalz", "1 Päckchen Trockenhefe", "2 EL Öl zum Braten", "500 ml warmes Wasser", "150 ml Rotwein oder Wasser", "100 g Butter (oder Öl)", "3 reife Tomaten", "2 onions", "500g flour", "2 egg yolks"];
  const off = lines.filter((l) => needsBuying(l, { ...PLAIN, staples: STOCK_261, index: MASTER_INDEX }));
  assertDeepEqual(off, []);
});

test("#261: a marked line is bought although a different product is in stock; the same product is not", () => {
  const list = (line, inStock) => aggregateIngredients([{ id: "x", ingredients: [line] }], { inStock, index: MASTER_INDEX }).items.length;
  assertEqual(list("50 g brauner Zucker 🛒", ["Zucker"]), 1);
  assertEqual(list("200 g saure Sahne 🛒", ["Sahne"]), 1);
  assertEqual(list("1 rote Zwiebel 🛒", ["Zwiebeln"]), 0);
  assertEqual(list("50 g Zucker 🛒", ["Zucker"]), 0);
});

test("#261: several ingredients in one line are all needed at home, an unknown addition does not count", () => {
  const inStock = ["Zwiebeln", "Butter", "Milch", "Sahne", "Mehl", "Zucker", "Salz", "Pfeffer", "Eier"];
  const buys = (l) => needsBuying(l, { ...PLAIN, staples: [...inStock, "Wasser", "Öl"], index: MASTER_INDEX });
  for (const l of ["Petersilie, Salz, Pfeffer", "1 Zitrone, Wasser, Salz", "Zwiebeln und Frühlingszwiebeln", "Mehl, Butter, Puderzucker", "500 g Mehl + 50 g Puderzucker"]) {
    assert(buys(l), l);
    assert(needsBuying(l + " 🛒", { recipeUsesMarkers: true, inStock, index: MASTER_INDEX }), l + " 🛒");
  }
  for (const l of ["Salz und Pfeffer nach Geschmack", "Zwiebel, gewürfelt", "3 Eier, Größe M", "Butter, Zimmertemperatur", "Teig: 500 g Mehl, 250 ml Milch", "100 g Butter, geschmolzen (oder Öl)"]) assert(!buys(l), l);
});

test("#261: the same ingredient under another name is at home (Dosentomaten, Rapsöl, Salzwasser)", () => {
  const o = { recipeUsesMarkers: true, inStock: ["Dosentomaten", "Tomaten", "Paprikapulver", "Paprika", "Öl", "Wasser", "Eier"], index: MASTER_INDEX };
  for (const l of ["400 g gehackte Tomaten (Dose) 🛒", "1 TL Paprika edelsüß 🛒", "2 EL Rapsöl 🛒", "500 ml Salzwasser 🛒", "100 ml Nudelwasser 🛒", "2 Rispentomaten 🛒", "2 Eigelb 🛒"]) assert(!needsBuying(l, o), l);
  for (const l of ["30 g Eiweiß-Pulver 🛒", "2 Cherry-Tomaten 🛒"]) assert(needsBuying(l, o), l);
});

test("#261: „oder“: one of both is enough, a replacement in brackets does not cancel a marked line", () => {
  const o = { recipeUsesMarkers: true, inStock: ["Zucker", "Mehl"], index: MASTER_INDEX };
  assert(!needsBuying("50 g weißer oder brauner Zucker 🛒", o));
  assert(!needsBuying("50 g brauner oder weißer Zucker 🛒", o));
  assert(needsBuying("1 TL Speisestärke 🛒 (oder Mehl)", o));
});

/** Kaufen? Zeile mit und ohne 🛒 gegen Lager (Standard-Vorrat + `fridge`) und Basics, wie in der App. */
function buys261(line, fridge, marked) {
  const inStock = [...getInStockNames(DEFAULT_PANTRY, []), ...fridge];
  return needsBuying(marked ? line + " 🛒" : line, { recipeUsesMarkers: marked, inStock, staples: [...inStock, "Öl", "Olivenöl", "Wasser", "Salz", "Pfeffer"], index: MASTER_INDEX });
}
const wrong261 = (cases, want, marks = [true, false]) => cases.flatMap(([line, ...fridge]) => marks.filter((m) => buys261(line, fridge, m) !== want).map((m) => (m ? "🛒 " : "") + line));

test("#261: words in brackets describe the product, they do not cover it", () => {
  assertDeepEqual(wrong261([["1 Bund Suppengrün (Karotten, Lauch)", "Karotten"], ["Gemüse nach Wahl (Paprika, Zucchini)", "Paprika"], ["Burger-Patties (Rind/Tofu)", "Tofu"],
    ["Gnocchi (ohne Ei)", "Eier"], ["Gewürzmischung (Salz, Pfeffer, Kräuter)"], ["Müsli (ohne Zucker)"]], true), []);
});

test("#261: broad master entries do not make Penne and Spaghetti the same", () => {
  assertDeepEqual(wrong261([["500 g Penne"], ["200 g Gouda", "Käse"], ["geriebener Käse", "Gouda"]], true), []);
  assertDeepEqual(wrong261([["300 g Basmatireis"], ["2 Bratwurst", "Wurst"]], true, [true]), []);
});

test("#261: & and commas without a space separate, „oder“ belongs to its own part", () => {
  assertDeepEqual(wrong261([["Zwiebeln & Frühlingszwiebeln", "Zwiebeln"], ["Mehl,Butter,Puderzucker", "Butter"], ["Petersilie oder Schnittlauch, Salz"],
    ["Hähnchen, Salz, Pfeffer oder Chili"], ["1 tsp cumin, fresh coriander"]], true), []);
  assertDeepEqual(wrong261([["Erbsen & Karotten"], ["Milch, z.B. Hafermilch", "Milch"], ["Zwiebel, ersatzweise Schalotte", "Zwiebeln"]], false), []);
});

test("#261: hyphens and extra words: Bio-Eier are eggs, a peeled clove is garlic", () => {
  assertDeepEqual(wrong261([["2 Frühlings-Zwiebeln", "Zwiebeln"], ["100 g Cherry-Tomaten", "Tomaten"]], true), []);
  assertDeepEqual(wrong261([["2 Bio-Eier", "Eier"], ["3 frische Bio-Eier", "Bio-Eier"], ["H-Milch", "Milch"], ["100 g Cherry-Tomaten, halbiert", "Cherry-Tomaten"]], false), []);
  assertDeepEqual(wrong261([["500 g Weizenmehl Type 405"], ["1 rote Paprikaschote", "Paprika"], ["2 geschälte Knoblauchzehen", "Knoblauch"], ["kochendes Salzwasser"], ["100 g Butter, geschmolzen (oder Öl)"]], false, [false]), []);
});

test("#261: notes about use are no second ingredient, a suggested substitute does not cancel a marked line", () => {
  assertDeepEqual(wrong261([["1 Zitrone, Saft und Abrieb", "Zitronen"], ["1 Bio-Zitrone, nur der Saft", "Zitronen"], ["1 Orange, Saft und Schale", "Orangen"],
    ["Zwiebeln, für den Salat", "Zwiebeln"], ["Butter, zum Brot", "Butter"]], false), []);
  assertDeepEqual(wrong261([["Seitan, statt Tofu", "Tofu"], ["Agar-Agar, alternativ Pudding", "Pudding"], ["Dip, am besten mit Joghurt", "Joghurt"]], true, [true]), []);
  assertDeepEqual(wrong261([["Mehl, Zitronensaft"], ["Hähnchen, Salz, frischer Zitronensaft"]], true), []);
});

/* ---------- PR 266, Befunde aus dem Review: englische Namen im zweisprachigen Index ---------- */
const MASTER266 = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../data/ingredients.json"), "utf8"));
const INDEX266 = bilingualIndex(buildIndex(MASTER266), buildIndex(MASTER266, "en"));
const STOCK266 = ["Pfeffer", "Äpfel", "Honig", "Ingwer", "Knoblauch", "Tomaten", "Zitronen", "Spinat", "Zwiebeln", "Reis", "Mandeln", "Butter", "Milch"];
const buys266 = (line) => needsBuying(line + " 🛒", { recipeUsesMarkers: true, inStock: STOCK266, index: INDEX266 });

test("#196 (BH-01): counted peppers are the vegetable, pepper is the spice", () => {
  for (const l of ["2 peppers, sliced", "1 pepper", "2 large peppers", "1 chopped pepper", "half a pepper", "½ pepper", "2 red peppers", "500 g peppers", "1kg peppers"]) {
    assert(buys266(l), l + " → kaufen");
    assertEqual(matchLine(l, INDEX266)[0].ing, "bell-pepper", l);
  }
  for (const l of ["pepper", "1 tsp pepper", "salt and pepper", "1 pinch of pepper", "2 g black pepper", "freshly ground black pepper"]) {
    assert(matchLine(l, INDEX266).some((h) => h.ing === "pepper") && !matchLine(l, INDEX266).some((h) => h.ing === "bell-pepper"), l);
  }
  assertEqual(matchLine("3 chili peppers", INDEX266)[0].ing, "chili-fresh");
  const { items } = aggregateIngredients([{ id: "a", ingredients: ["1 tsp pepper 🛒"] }, { id: "b", ingredients: ["2 peppers 🛒"] }], { index: INDEX266 });
  assertDeepEqual(items.map((i) => [i.ing, i.amount, i.unit]), [["pepper", 1, "tsp"], ["bell-pepper", 2, null]]);
});

test("#196 (BH-02): a product with a longer name is not its first word", () => {
  for (const l of ["2 tbsp apple cider vinegar", "3 tbsp honey soy sauce", "honey mustard sauce", "1 tbsp ginger garlic paste", "ginger-garlic paste", "garlic chili sauce",
    "1 jar tomato basil sauce", "tomato pasta sauce", "tomato chili paste", "lemon curry paste", "spinach lasagna noodles", "onion garlic powder"]) assert(buys266(l), l + " → kaufen");
  for (const l of ["apple cider vinegar", "tomato pasta sauce", "honey soy sauce", "onion garlic powder"]) {
    assert(needsBuying(l, { recipeUsesMarkers: false, index: INDEX266 }), l + " ohne 🛒 → kaufen");
  }
  for (const l of ["1 tbsp honey", "2 garlic cloves", "2 onions, diced", "100 g butter, melted", "2 apples", "200 g tomatoes"]) assert(!buys266(l), l + " → im Lager");
});

/* ---------- #274: ein längerer englischer Name ist ein anderes Produkt ---------- */
const STOCK274 = ["Pasta", "Butter", "Chili", "Avocado", "Feta", "Mozzarella", "Tofu", "Mango", "Bulgur", "Papaya"];
/** Zeilen, bei denen „kaufen?“ mit oder ohne 🛒 nicht `want` ist. */
const wrong274 = (want, lines) => lines.flatMap((l) => [[l + " 🛒", true], [l, false]])
  .filter(([l, recipeUsesMarkers]) => needsBuying(l, { recipeUsesMarkers, inStock: STOCK274, staples: STOCK274, index: INDEX266 }) !== want).map(([l]) => l);

test("#274: lentil pasta is bought although pasta is at home (also vegan butter, chili beans, avocado oil)", () => {
  assertDeepEqual(wrong274(true, ["200g lentil pasta", "Lentil pasta", "200g Lentil Pasta", "chickpea pasta", "50g vegan butter", "2 tbsp Vegan Butter", "1 can chili beans", "Chili beans",
    "2 tbsp avocado oil", "Avocado oil", "Avocado Oil, for frying", "200g smoked tofu", "butter chicken", "vegan feta", "plant-based butter", "Plant-Based Butter", "Gluten-Free Pasta", "Chickpea Pasta", "filled pasta"]), []);
});

test("#274: size, cut, state and notes do not make it another product, German lines stay as they were", () => {
  assertDeepEqual(wrong274(false, ["200g pasta", "300g dried pasta", "pasta, cooked al dente", "fusilli pasta", "Pasta of your choice", "2 tbsp butter, softened", "salted butter", "a knob of butter",
    "3 tbsp melted butter", "butter for greasing", "cold butter, cubed", "1 ripe avocado, sliced", "mashed avocado", "feta cheese", "crumbled feta", "mozzarella balls", "firm tofu, cubed", "1 chili pepper",
    "fresh mango chunks", "150g fine bulgur", "weiche Butter", "Weiche Butter", "Butter zum Braten", "Pasta nach Wahl", "50 g vegetarischer Feta", "1 Avocado, reif"]), []);
});

test("#274: packs, measures and wording in front of the name stay at home, in both languages", () => {
  assertDeepEqual(wrong274(false, ["1 Kugel Mozzarella", "2 Kugeln Mozzarella, gerissen", "1 Packung Feta", "1/2 Packung Feta", "1 Pkg. Feta", "ca. 50 g Butter", "2 gestr. EL Butter", "2 gehäufte EL Butter",
    "1 Esslöffel Butter", "ein Stück Butter", "1 Klecks Butter", "ein bisschen Butter", "sehr weiche Butter", "50 g leicht gesalzene Butter", "1 Handvoll Pasta", "1 Msp. Chili", "200 g TK Mango",
    "100g butter plus extra for greasing", "1 pack butter", "1 package firm tofu", "1 x 125g ball mozzarella, torn", "2 oz. butter", "1 lb butter", "1 dollop butter", "half a stick of butter", "half an avocado",
    "14 oz extra-firm tofu", "low-fat feta", "good-quality butter", "room temperature butter", "Hass avocado", "Greek feta", "400g pasta shells"]), []);
});

test("#272: a papaya at home does not cover a green papaya", () => {
  assertDeepEqual(wrong274(true, ["1 green papaya", "1 grüne Papaya"]), []);
  assertDeepEqual(wrong274(false, ["1 papaya", "1 reife Papaya"]), []);
});

test("#279: vegan, gluten-free, lentil or unripe is another product, in front, behind a comma or in brackets", () => {
  assertDeepEqual(wrong274(true, ["100 g vegane Butter", "Vegane Butter", "50 g pflanzliche Butter", "250 g glutenfreie Pasta", "250 g Linsen-Pasta", "Kichererbsen-Pasta", "1 unreife Papaya", "1 unripe papaya",
    "100 g Butter, vegan", "100 g Butter (vegan)", "2 tbsp butter, vegan", "2 tbsp butter (vegan)", "butter (vegan), melted", "butter, plant-based", "200g pasta (lentil)", "200g pasta (gluten-free)", "gluten free pasta",
    "1 papaya, green", "1 papaya (green)", "1 Papaya (grün)", "1 Papaya, grün", "250 g Rote-Linsen-Pasta", "pasta (red lentil)", "Butter (vegane Variante)", "Pflanzen-Butter", "150 g vegan feta", "veganer Feta", "Truffle Butter", "Maple Butter", "Avocado Mayo", "Chili Crisp", "Chili Jam", "Mango Puree", "Pasta Dough"]), []);
});

test("#279: the ordinary product stays at home, also with a vegan alternative or where vegan changes nothing", () => {
  assertDeepEqual(wrong274(false, ["vegane Pasta", "200g vegan pasta", "200 g Tofu (vegan)", "butter (or vegan butter)", "butter or vegan butter", "vegane oder normale Butter", "Butter für vegane Kekse", "100 g Bio-Butter",
    "2 tbsp butter (softened)", "100 g Butter (weich)", "100 g Butter, weich", "200g pasta (any shape)", "200 g Pasta (Penne)", "1 papaya, ripe", "1 papaya (ripe)", "1 Papaya, reif", "1 avocado (sliced)", "100 g feta, crumbled", "1 chili (chopped)", "butter (vegan, if needed)", "butter, vegan, if needed", "Butter (vegan, falls nötig)", "Butter bzw. vegane Butter", "Butter, wahlweise vegane Butter", "nicht vegane Butter", "Vegane Creme: 100 g Butter"]), []);
  const home = (line, inStock) => !needsBuying(line + " 🛒", { recipeUsesMarkers: true, inStock, index: INDEX266 });
  for (const [line, stock] of [["100 g vegane Butter", "Vegane Butter"], ["2 tbsp vegan butter", "vegan butter"], ["250 g Linsen-Pasta", "Linsen-Pasta"], ["2 tomatoes, chopped", "Tomaten"], ["3 garlic (cloves)", "Knoblauch"], ["200 g tomatoes (chopped)", "Tomaten"]]) assert(home(line, [stock]), line + " ← " + stock);
});

test("#279: a harmless note never turns an ingredient into another one (every name in the ingredient list)", () => {
  const off = [];
  // „peas and carrots“ mit Zusatz zählt als zwei Produkte und wird gekauft; das war schon vor #279 so.
  for (const rec of MASTER266.ingredients.filter((r) => !/ and /.test(r.names.en))) for (const [name, notes] of [[rec.names.en, [" (organic)", ", large", ", warm", " (ripe)", ", chopped"]], [rec.names.de, [" (klein)", " (frisch)", " (Bio)", ", weich"]]]) {
    const buys = (line) => needsBuying(line + " 🛒", { recipeUsesMarkers: true, inStock: [name], index: INDEX266 });
    if (!buys(name)) off.push(...notes.map((n) => name + n).filter(buys));
  }
  assertDeepEqual(off, []);
});

test("#279: varieties, packing and an own variant in stock stay at home", () => {
  const home = (line, ...inStock) => !needsBuying(line + " 🛒", { recipeUsesMarkers: true, inStock, index: INDEX266 });
  const cases = [["3 tomatoes (plum)", "Tomaten"], ["mushrooms (chestnut)", "Champignons"], ["1 Paprika (orange)", "Paprika"], ["1 Dose Thunfisch (Wasser)", "Thunfisch"], ["Brot (Sauerteig)", "Brot"], ["Nudeln (Ei)", "Nudeln"],
    ["1 Salat-Gurke", "Gurke"], ["Eier-Nudeln", "Nudeln"], ["salt and pepper (black)", "Salz", "Pfeffer"], ["100 g Butter (vegan)", "Butter (vegan)"], ["100 g vegane Butter", "Butter (vegan)"],
    ["250 g glutenfreie Pasta", "Pasta (glutenfrei)"], ["200 ml Milch (laktosefrei)", "Milch (laktosefrei)"]];
  assertDeepEqual(cases.filter((c) => !home(...c)), []);
});

/* ---------- #258: Unzen und Pfund ---------- */
test("#258: 8 oz pasta is pasta: skipped when at home, adds up, shown as written", () => {
  const list = (lines, opts = {}) => aggregateIngredients(lines.map((l, i) => ({ id: "x" + i, ingredients: [l] })), { staples: [], index: INDEX266, ...opts }).items.map(itemLabel);
  assertDeepEqual(list(["8 oz pasta", "1 lb butter"], { staples: ["Pasta", "Butter"] }), []);
  assertDeepEqual(list(["8 oz pasta", "4 ounces pasta"]), ["12 oz pasta"]);
  assertDeepEqual(list(["1 lb potatoes", "2 pounds potatoes"]), ["3 lb potatoes"]);
  assertDeepEqual(list(["8 oz pasta", "200g pasta"]), ["8 oz + 200g pasta"]);
  assertEqual(matchLine("8 oz pasta", INDEX266)[0].g, 226.8);
  assertEqual(matchLine("1 can chickpeas (15 oz)", INDEX266)[0].g, 425.25);
});

/* ---------- #265: eine Zeile mit mehreren Zutaten ---------- */
const HOME265 = ["Salz", "Pfeffer", "Öl", "Wasser", "Butter"];
const rows265 = (line, { inStock = HOME265, staples = HOME265 } = {}) => aggregateIngredients([{ id: "x", ingredients: [line] }], { staples, inStock, index: INDEX266 }).items.map(itemLabel);

test("#265: only the missing ingredients of a line are added, each as its own row", () => {
  for (const [line, want] of [["Petersilie, Salz, Pfeffer", ["Petersilie"]], ["parsley, salt, pepper", ["parsley"]], ["Zitrone, Wasser, Salz", ["Zitrone"]], ["Salz, Pfeffer, Öl, Parmesan 🛒", ["Parmesan"]],
    ["200 g Mehl, Butter und Puderzucker", ["200g Mehl", "Puderzucker"]], ["feta and parsley", ["feta", "parsley"]], ["Belag: Tomaten, Käse", ["Tomaten", "Käse"]], ["Salz und Pfeffer", []], ["salt and pepper", []]]) {
    assertDeepEqual(rows265(line), want, line);
  }
  // Basics stehen nicht im Lager: der 🛒 am Ende gilt trotzdem nur für das, was fehlt.
  assertDeepEqual(rows265("Zitrone, Wasser, Salz 🛒", { inStock: [] }), ["Zitrone"]);
  assertDeepEqual(aggregateIngredients([{ id: "a", ingredients: ["Zitrone, Salz"] }, { id: "b", ingredients: ["2 Zitronen"] }], { staples: HOME265, index: INDEX266 }).items.map(itemLabel), ["2 Zitrone"]);
});

test("#265: one ingredient with a note stays one row", () => {
  for (const line of ["Zwiebel, gewürfelt", "3 Eier, Größe M", "1 Zitrone, Saft und Abrieb", "Feta, Zimmertemperatur", "200 ml Sahne, Vollfett", "Erbsen & Karotten", "peas and carrots", "1 onion, diced", "2 onions, white part only",
    "4 carrots, peeled and cut into sticks", "1 lemon, zest and juice", "garlic, minced and mashed with salt", "200g cheese, cheddar", "300 g Nudeln, Penne", "Kartoffeln, in Butter geschwenkt", "Mandeln, gehackt (optional)"]) {
    assertEqual(rows265(line).length, 1, line);
  }
});

test("#265: an ingredient the app does not know is never dropped", () => {
  for (const [line, want] of [["Salz, Pfeffer, Bärlauch", ["Bärlauch"]], ["Salz, Bärlauch", ["Bärlauch"]], ["Salz und Bärlauch", ["Bärlauch"]], ["salt, pepper, ramps", ["ramps"]], ["salt, ramps", ["ramps"]], ["salt and ramps", ["ramps"]]]) {
    assertDeepEqual(rows265(line), want, line);
  }
});

test("#265: English and German starter recipes give the same rows for lines with several ingredients", () => {
  const off = [];
  for (const r of R) {
    const en = enOf(r);
    r.ingredients.forEach((l, i) => { const n = (x) => aggregateIngredients([{ id: "x", ingredients: [x] }], { staples: HOME265, inStock: [], index: INDEX266 }).items.length; if ([l, en.ingredients[i]].some((x) => splitIngredients(x, INDEX266).length > 1) && n(l) !== n(en.ingredients[i])) off.push(l + " | " + en.ingredients[i]); });
  }
  assertDeepEqual(off, []);
});

test("#265: a tile and a recipe line for the same ingredient are one row, different kinds are not", () => {
  const both = (tile, nameDe, line) => {
    const inc = aggregateIngredients([{ id: "x", ingredients: [line] }], { staples: [], index: INDEX266 }).items;
    const a = []; addOne(a, { name: tile, nameDe }, { id: "t", index: INDEX266 });
    const b = inc.map((x) => ({ ...x, id: "r" })); addOne(b, { name: tile, nameDe }, { id: "t", index: INDEX266 });
    return [mergeItems(a, inc, undefined, { index: INDEX266 }).length, b.length];
  };
  for (const c of [["Cream", "Sahne", "200ml heavy cream"], ["Cumin", "Kreuzkümmel", "1 tsp ground cumin"], ["Mushrooms", "Champignons", "200g button mushrooms"]]) assertDeepEqual(both(...c), [1, 1], c[2]);
  for (const c of [["Almonds", "Mandeln", "100g ground almonds"], ["Penne", "Penne", "300g spaghetti"], ["Cheese", "Käse", "100g cheddar"], ["Grated cheese", "Reibekäse", "100g gouda"], ["Rice", "Reis", "200g basmati rice"]]) assertDeepEqual(both(...c), [2, 2], c[2]);
});

test("#265: a 🛒 at the end counts for every ingredient; only salt, pepper, oil and water may fall away", () => {
  const rows = (line, off = []) => rows265(line, { inStock: [], staples: DEFAULT_STAPLES.filter((s) => !off.includes(s)) });
  assertDeepEqual(rows("Tomaten, Gurke, Feta 🛒"), ["Tomaten", "Gurke", "Feta"]);
  assertDeepEqual(rows("milk, eggs, bacon 🛒"), ["milk", "eggs", "bacon"]);
  assertDeepEqual(rows("Salz, Pfeffer, Öl, Parmesan 🛒"), ["Parmesan"]);
  assertDeepEqual(rows("Salz, Parmesan 🛒", ["Salz"]), ["Salz", "Parmesan"]);
});

test("#265: amounts in two parts, shared nouns, notes and examples do not become rows", () => {
  for (const line of ["1 cup + 2 tbsp flour", "2 EL + 1 TL Tahin", "100 g + 50 g Tofu", "2 rote und gelbe Paprika", "red and yellow bell peppers", "2 red and 1 green bell pepper", "Kürbis- und Sonnenblumenkerne", "Weiß- und Rotkohl",
    "juice and zest of 1 lemon", "Saft und Schale von 1 Zitrone", "1 lb boneless, skinless chicken thighs", "1 large, ripe avocado", "peas, frozen", "cucumber, English", "Eier, Freiland", "Eier, M", "bread, crusty, torn", "corn, fresh or frozen",
    "shrimp, tails on", "fresh herbs, such as basil and parsley", "200 g Gemüse, z.B. Brokkoli, Karotten und Erbsen", "1 cup nuts, walnuts or pecans"]) {
    assertDeepEqual(splitIngredients(line, INDEX266), [line]);
  }
  assertDeepEqual(rows265("salt, pepper, and parsley"), ["parsley"]);
});

test("#258: a metric weight in brackets after ounces does not hide the ingredient", () => {
  for (const [line, ing, g] of [["8 oz (225g) pasta", "pasta", 226.8], ["1 lb (450 g) ground beef", "beef-mince", 453.6]]) assertDeepEqual([matchLine(line, INDEX266)[0].ing, matchLine(line, INDEX266)[0].g], [ing, g], line);
  assertDeepEqual(rows265("8 oz (225g) pasta"), ["8 oz pasta"]);
});

test("#265: rows from older versions: a tile never lands on another kind, an unrelated recipe does not restamp them", () => {
  const old = { id: "s", name: "Spaghetti", nameDe: "Spaghetti", ing: "pasta", amount: 300, unit: "g", qty: 1, done: true, deleted: false, updated: "2026-01-01T00:00:00.000Z" };
  const items = [{ ...old }];
  addOne(items, { name: "Pasta", nameDe: "Pasta" }, { id: "t", index: INDEX266 });
  assertEqual(items.length, 2);
  assertDeepEqual(items[0], old);
  assertEqual(dropStaleIng([old], INDEX266, "2026-02-02T00:00:00.000Z", new Set(["onion"]))[0], old);
  assertEqual(dropStaleIng([old], INDEX266, "2026-02-02T00:00:00.000Z", new Set(["pasta"]))[0].ing, undefined);
  const cans = [{ id: "c", name: "diced tomatoes", nameDe: "diced tomatoes", ing: "tomato", amount: 1, unit: "can", qty: 1, done: false, deleted: false }];
  addOne(cans, { name: "Tomatoes", nameDe: "Tomaten" }, { id: "t", index: INDEX266 });
  assertEqual(cans.length, 2, "Dosen sind keine frischen Tomaten");
});

test("#265: what the review of the fixes found: brackets, organic products, containers and cans keep their product", () => {
  for (const [line, name] of [["200 g (vegane) Butter", "200g (vegane) Butter"], ["2 cups (gluten-free) flour", "2 cups (gluten-free) flour"], ["1 cup (2%) milk", "1 cup (2%) milk"]]) assertDeepEqual(rows265(line, { inStock: [], staples: [] }), [name]);
  const home = { staples: DEFAULT_STAPLES, inStock: ["Butter", "Salz", "Zwiebeln"] };
  assertDeepEqual(rows265("Butter, Bio-Gemüsebrühe, Lachs", home), ["Bio-Gemüsebrühe", "Lachs"]);
  assertDeepEqual(rows265("Salz, Bio-Bärlauch, Feta", home), ["Bio-Bärlauch", "Feta"]);
  assertDeepEqual(rows265("Zwiebel, Dose Jackfruit, Limette", home), ["Dose Jackfruit", "Limette"]);
  assertDeepEqual(rows265("Salz, Körner, Quark", home), ["Körner", "Quark"]);
  assertDeepEqual(rows265("Feta 🛒 und Petersilie", home), ["Feta", "Petersilie"]);
  assertDeepEqual(rows265("Feta 🛒, Salz", home), ["Feta"]);
  assertDeepEqual(rows265("milk, dairy-free, eggs", { staples: [], inStock: ["Milch", "Eier"] }), ["milk"]); // Milch da, aber nicht die pflanzliche
  const recipe = (line) => aggregateIngredients([{ id: "r", ingredients: [line] }], { staples: [], inStock: [], index: INDEX266 }).items;
  for (const [tile, line] of [[{ name: "Tomatoes", nameDe: "Tomaten" }, "1 can diced tomatoes"], [{ name: "Tomatoes", nameDe: "Tomaten" }, "1 jar diced tomatoes"], [{ name: "Frozen peas", nameDe: "TK-Erbsen" }, "1 can peas"], [{ name: "Pasta", nameDe: "Pasta" }, "500 g Nudeln (Fusilli)"]]) {
    const tileFirst = [];
    addOne(tileFirst, tile, { id: "t", index: INDEX266 });
    assertEqual(mergeItems(tileFirst, recipe(line), undefined, { index: INDEX266 }).length, 2, line + ": Kachel zuerst");
    const recipeFirst = mergeItems([], recipe(line), undefined, { index: INDEX266 });
    addOne(recipeFirst, tile, { id: "t", index: INDEX266 });
    assertEqual(recipeFirst.length, 2, line + ": Rezept zuerst");
  }
});
