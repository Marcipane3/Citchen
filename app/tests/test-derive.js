// Tests: derive.js — Zeit-Parsing, Tipps-Struktur, Zutaten-Parsing, Skalierung.
// Testfälle stammen aus den ECHTEN Bestandsdaten (rezepte.json).
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import {
  parseMinutes, getTotalMinutes, getTags, parseTipps, hasStructuredTipps,
  parseIngredient, scaleIngredient, parseServings,
} from "../src/data/derive.js";

/* ---------- parseMinutes (v1-Parität) ---------- */

test("parseMinutes: v1-Fälle", () => {
  assertEqual(parseMinutes("12–15 Min köcheln"), 15);
  assertEqual(parseMinutes("5 Min"), 5);
  assertEqual(parseMinutes("Öl erhitzen, Zwiebel 3–4 Min glasig braten"), 4);
  assertEqual(parseMinutes("Über Reis servieren."), null);
  assertEqual(parseMinutes(""), null);
  assertEqual(parseMinutes(null), null);
});

test("parseMinutes: Stunden", () => {
  assertEqual(parseMinutes("2 Std backen"), 120);
  assertEqual(parseMinutes("24 Std (inkl. Gehzeit)"), 1440);
});

test("parseMinutes: zusammengesetzte Zeit-Strings aus echten Daten", () => {
  assertEqual(parseMinutes("55 Min (15 Vorb · 40 Backen)"), 55);
  assertEqual(parseMinutes("125 Min (30 Vorb · 35 Backen · 60 Gehen)"), 125);
});

test("getTotalMinutes: totalTime bevorzugt, sonst time-String, sonst null", () => {
  assertEqual(getTotalMinutes({ totalTime: 100, time: "55 Min" }), 100);
  assertEqual(getTotalMinutes({ time: "35 Min" }), 35);
  assertEqual(getTotalMinutes({ time: "5–7 Tage (je 5 Min/Tag)" }), 5); // "5 Min" greift — bewusst dokumentiert
  assertEqual(getTotalMinutes({}), null);
});

/* ---------- Tags-Sicht ---------- */

test("getTags: flache v3-Felder -> strukturierte Sicht", () => {
  const r = { effort: "alltag", cuisine: "Middle Eastern", mealPrep: true, toTry: false, season: "Herbst", tags: ["bowl"] };
  assertDeepEqual(getTags(r), {
    effort: "alltag", cuisine: "Middle Eastern", mealPrep: true, toTry: false,
    season: ["Herbst"], free: ["bowl"],
  });
});

test("getTags: fehlende Felder -> neutrale Sicht (v1-Rezepte)", () => {
  assertDeepEqual(getTags({}), { effort: null, cuisine: null, mealPrep: false, toTry: false, season: [], free: [] });
});

/* ---------- parseTipps ---------- */

test("parseTipps: echte Konvention Topping/Swap/Alltags-Upgrade/Technik", () => {
  const tips = "Topping: vor dem Servieren mit Puderzucker 🛒 bestäuben oder Sahne/Vanilleeis 🛒 dazu. Swap: Zitronensaft kann weg, geht auch ohne. Alltags-Upgrade: 50g gehackte Mandeln in die Streusel mischen = mehr Biss. Technik: Butter muss wirklich kalt sein (notfalls kurz einfrieren), Äpfel nicht zu dünn, sonst werden sie matschig.";
  const p = parseTipps(tips);
  assert(hasStructuredTipps(p));
  assertEqual(p.toppings.length, 1);
  assert(p.toppings[0].includes("Puderzucker"));
  assertEqual(p.variationen.length, 1);
  assert(p.variationen[0].includes("Zitronensaft"));
  assert(p.alltagsUpgrade.includes("Mandeln"));
  assert(p.technik.includes("kalt"));
  assertEqual(p.raw, tips);
});

test("parseTipps: unstrukturierter Freitext landet in rest (v1-Rezepte)", () => {
  const tips = "Joghurt oder Buttermilch drüber = frischer. Gefrorene Erbsen/Spinat am Ende einrühren.";
  const p = parseTipps(tips);
  assert(!hasStructuredTipps(p));
  assertEqual(p.rest, tips);
});

test("parseTipps: leer/fehlend", () => {
  const p = parseTipps("");
  assert(!hasStructuredTipps(p));
  assertEqual(p.rest, "");
});

/* ---------- parseIngredient ---------- */

test("parseIngredient: einfache Menge + Stück", () => {
  const p = parseIngredient("2 Süßkartoffeln, gewürfelt (~2 cm)");
  assertEqual(p.amount, 2);
  assertEqual(p.unit, null);
  assertEqual(p.item, "Süßkartoffeln, gewürfelt (~2 cm)");
  assertEqual(p.toBuy, false);
});

test("parseIngredient: Gramm direkt an der Zahl", () => {
  const p = parseIngredient("400g Kichererbsen (Dose, abgetropft)");
  assertEqual(p.amount, 400);
  assertEqual(p.unit, "g");
  assertEqual(p.item, "Kichererbsen (Dose, abgetropft)");
});

test("parseIngredient: ml, EL/TL, Komma-Dezimal, kg", () => {
  assertEqual(parseIngredient("400ml Kokosmilch (Dose)").unit, "ml");
  const el = parseIngredient("2 EL Zucker");
  assertEqual(el.amount, 2);
  assertEqual(el.unit, "EL");
  const kg = parseIngredient("1,5kg Äpfel (5–6 mittelgroß), geschält, in Scheiben");
  assertEqual(kg.amount, 1.5);
  assertEqual(kg.unit, "kg");
});

test("parseIngredient: Gruppen-Prefix Teig:/Belag:/Streusel:", () => {
  const p = parseIngredient("Teig: 300g Mehl (Typ 405)");
  assertEqual(p.group, "Teig");
  assertEqual(p.amount, 300);
  assertEqual(p.unit, "g");
  assertEqual(p.item, "Mehl (Typ 405)");
});

test("parseIngredient: 🛒-Marker und optional", () => {
  const p = parseIngredient("1 EL Zitronensaft 🛒 (optional)");
  assertEqual(p.toBuy, true);
  assertEqual(p.optional, true);
  assertEqual(p.amount, 1);
  assertEqual(p.unit, "EL");
});

test("parseIngredient: Bruch ½ und ohne Menge", () => {
  const f = parseIngredient("½ TL Chiliflocken");
  assertEqual(f.amount, 0.5);
  assertEqual(f.unit, "TL");
  const none = parseIngredient("Salz, Pfeffer, Öl");
  assertEqual(none.amount, null);
  assertEqual(none.item, "Salz, Pfeffer, Öl");
});

test("parseIngredient: Prise/Dose/Zehen als Einheit", () => {
  assertEqual(parseIngredient("1 Prise Salz").unit, "Prise");
  assertEqual(parseIngredient("3 Knoblauchzehen, gehackt").amount, 3);
  assertEqual(parseIngredient("1 Päckchen Trockenhefe (7g)").unit, "Päckchen");
});

test("parseIngredient: Liter und L sind Einheiten (R3.1)", () => {
  const p = parseIngredient("1,2 Liter Gemüsebrühe 🛒");
  assertEqual(p.amount, 1.2);
  assertEqual(p.unit, "l");
  assertEqual(p.item, "Gemüsebrühe");
  assertEqual(p.toBuy, true);
  const one = parseIngredient("1 Liter Milch");
  assertEqual(one.unit, "l");
  assertEqual(one.item, "Milch");
  const big = parseIngredient("2 L Wasser");
  assertEqual(big.amount, 2);
  assertEqual(big.unit, "l");
  assertEqual(big.item, "Wasser");
  assertEqual(parseIngredient("1l Milch").unit, "l");
  // kein Einheiten-Treffer mitten im Wort
  assertEqual(parseIngredient("2 Limetten").unit, null);
  assertEqual(parseIngredient("2 Literflaschen Saft").unit, null);
});

test("scaleIngredient: Liter wird als metrische Einheit skaliert (R3.1)", () => {
  assertEqual(scaleIngredient("1,2 Liter Gemüsebrühe 🛒", 2), "2.4l Gemüsebrühe 🛒");
});

/* ---------- scaleIngredient ---------- */

test("scaleIngredient: verdoppeln", () => {
  assertEqual(scaleIngredient("400g Kichererbsen (Dose, abgetropft)", 2), "800g Kichererbsen (Dose, abgetropft)");
  assertEqual(scaleIngredient("2 Süßkartoffeln, gewürfelt (~2 cm)", 2), "4 Süßkartoffeln, gewürfelt (~2 cm)");
});

test("scaleIngredient: halbieren mit Bruch-Ausgabe", () => {
  assertEqual(scaleIngredient("1 Zwiebel, gewürfelt", 0.5), "½ Zwiebel, gewürfelt");
  assertEqual(scaleIngredient("3 Knoblauchzehen, gehackt", 0.5), "1 ½ Knoblauchzehen, gehackt");
});

test("scaleIngredient: ohne Menge unverändert", () => {
  assertEqual(scaleIngredient("Salz, Pfeffer, Öl", 2), "Salz, Pfeffer, Öl");
  assertEqual(scaleIngredient("Reis als Beilage", 3), "Reis als Beilage");
});

test("scaleIngredient: Gruppe + 🛒 bleiben erhalten", () => {
  assertEqual(scaleIngredient("Teig: 300g Mehl (Typ 405)", 2), "Teig: 600g Mehl (Typ 405)");
  assertEqual(scaleIngredient("1 EL Zitronensaft 🛒 (optional)", 2), "2 EL Zitronensaft (optional) 🛒");
});

test("scaleIngredient: Dezimalausgabe mit Punkt", () => {
  assertEqual(scaleIngredient("1,5kg Äpfel, geschält", 0.5), "0.75kg Äpfel, geschält");
});

/* ---------- parseServings ---------- */

test("parseServings: '~4' -> 4, '12 Stücke' -> 12, Freitext -> null", () => {
  assertEqual(parseServings("~4"), 4);
  assertEqual(parseServings("12 Stücke"), 12);
  assertEqual(parseServings(4), 4);
  assertEqual(parseServings(""), null);
});

/* ---------- #193 Englische Zeitangaben ---------- */
import { formatTime } from "../src/data/derive.js";
import { readFileSync } from "node:fs";

test("formatTime: \"35 Min\" wird \"35 min\", \"Std\" wird \"h\"", () => {
  assertEqual(formatTime("35 Min"), "35 min");
  assertEqual(formatTime("24 Std (inkl. Gehzeit)"), "24 h (inkl. Gehzeit)");
  assertEqual(formatTime("1 h"), "1 h");
  assertEqual(formatTime(undefined), "");
});

test("parseMinutes: liest h, hr, hour(s) wie Std", () => {
  assertEqual(parseMinutes("Let it rise for 2 h"), 120);
  assertEqual(parseMinutes("proof 1 hr"), 60);
  assertEqual(parseMinutes("rest 2 hours"), 120);
  assertEqual(parseMinutes("stretch and fold over 2–3 h"), 180);
  assertEqual(parseMinutes("cook 12–15 min"), 15);
  assertEqual(parseMinutes("add the herbs"), null);
});

test("english snapshot has no German tokens", () => {
  const snap = JSON.parse(readFileSync(new URL("../data/rezepte.snapshot.en.json", import.meta.url), "utf8"));
  const re = /\b(Min|Std|TL|EL|Prise|Stk|Bund|Zehe)\b|[äöüßÄÖÜ]/;
  const bad = [];
  for (const r of snap.recipes) {
    const txt = [r.name, r.time, r.tips, ...(r.ingredients || []), ...(r.steps || [])].filter((x) => typeof x === "string");
    for (const x of txt) if (re.test(x)) bad.push(`${r.id}: ${x.slice(0, 60)}`);
  }
  assertDeepEqual(bad, []);
});

test("english snapshot: same amount per ingredient line as the German line", () => {
  const de = JSON.parse(readFileSync(new URL("../data/rezepte.snapshot.json", import.meta.url), "utf8"));
  const en = JSON.parse(readFileSync(new URL("../data/rezepte.snapshot.en.json", import.meta.url), "utf8"));
  const enById = new Map(en.recipes.map((r) => [r.id, r]));
  const bad = [];
  for (const b of de.recipes) {
    const e = enById.get(b.id);
    assertEqual(e.ingredients.length, b.ingredients.length);
    b.ingredients.forEach((line, i) => {
      const a = parseIngredient(line), c = parseIngredient(e.ingredients[i]);
      if (a.amount !== c.amount) bad.push(`${b.id}[${i}] ${line} / ${e.ingredients[i]}`);
    });
  }
  assertDeepEqual(bad, []);
});

/* ---------- #208 / #211: Stunden und Minuten nur als ganze Wörter ---------- */

test("#208: Wörter mit H oder Min sind keine Zeitangabe", () => {
  for (const s of ["2 Hähnchenbrüste anbraten", "2 Hälften belegen", "4 Hühnerschenkel würzen", "2 Hände voll Spinat", "2 hälften",
    "4 hamburgers", "5 Minzblätter hacken", "3 minced cloves"]) assertEqual(parseMinutes(s), null, s);
  assertEqual(parseMinutes("2 Hähnchenbrüste 12 Min braten"), 12);
  assertEqual(parseMinutes("2 h"), 120);
  assertEqual(parseMinutes("2 hrs"), 120);
});

test("#211: Stunden und Minuten nebeneinander werden addiert, „Stunden“ zählt", () => {
  assertEqual(parseMinutes("1 h 30 Min"), 90);
  assertEqual(parseMinutes("1 Std. 15 Min."), 75);
  assertEqual(parseMinutes("1 Stunde und 10 Minuten"), 70);
  assertEqual(parseMinutes("3 Stunden ruhen lassen"), 180);
  assertEqual(parseMinutes("2 Std gehen lassen, dann 30 Min backen"), 30, "getrennte Angaben: wie bisher die Minuten");
});

test("#211: halbe Stunden und Dezimalstunden", () => {
  assertEqual(parseMinutes("1,5 Std"), 90);
  assertEqual(parseMinutes("1/2 Stunde"), 30);
  assertEqual(parseMinutes("1 1/2 Stunden"), 90);
  assertEqual(parseMinutes("½ h"), 30);
  assertEqual(parseMinutes("1 ½ Std"), 90);
  assertEqual(parseMinutes("0 Min"), null);
});

test("parseMinutes: Schritte in anderen Sprachen (Spanisch, Dänisch, Englisch)", () => {
  assertEqual(parseMinutes("cocer 20 minutos"), 20);
  assertEqual(parseMinutes("kog i 20 minutter"), 20);
  assertEqual(parseMinutes("simmer 5 mins"), 5);
});

test("#246: Tausenderpunkt bei g und ml", () => {
  assertEqual(parseIngredient("1.000 g Mehl").amount, 1000);
  assertEqual(parseIngredient("1.000–1.200 ml Brühe").amountHigh, 1200);
  assertEqual(parseIngredient("1.500 kg Kartoffeln").amount, 1.5);
  assertEqual(parseIngredient("0.125 g Safran").amount, 0.125);
  assertEqual(parseIngredient("1,5 g Salz").amount, 1.5);
});

test("parseMinutes: Bereich mit Schrägstrich, Großschreibung, erste Angabe zählt", () => {
  assertEqual(parseMinutes("10/15 Min"), 15);
  assertEqual(parseMinutes("30/35 Min"), 35);
  assertEqual(parseMinutes("3/4 Std"), 45);
  assertEqual(parseMinutes("20 MIN"), 20);
  assertEqual(parseMinutes("2 STD"), 120);
  assertEqual(parseMinutes("10 Min anbraten, dann 1 h 30 Min schmoren"), 10);
});

test("#237: English units are read, a spice called cloves is not a unit", () => {
  const p = (s) => { const x = parseIngredient(s); return [x.amount, x.unit, x.item]; };
  assertDeepEqual(p("2 tbsp sugar"), [2, "tbsp", "sugar"]);
  assertDeepEqual(p("Dough: 1 pinch of salt"), [1, "pinch", "salt"]);
  assertDeepEqual(p("2 cans tomatoes"), [2, "cans", "tomatoes"]);
  assertDeepEqual(p("1.2 liters stock"), [1.2, "l", "stock"]);
  assertDeepEqual(p("1/2 cup flour"), [0.5, "cup", "flour"]);
  assertDeepEqual(p("1 1/2 cups milk"), [1.5, "cups", "milk"]);
  assertEqual(scaleIngredient("1 1/2 cups milk", 2), "3 cups milk");
  assertEqual(scaleIngredient("1/2 to 3/4 cup milk", 2), "1–1 ½ cup milk");
  assertEqual(scaleIngredient("1 to 1 1/2 cups milk", 2), "2–3 cups milk");
  assertEqual(scaleIngredient("1/2–3/4 TL Salz", 2), "1–1 ½ TL Salz");
  assertDeepEqual(p("1-1/2 cups milk"), [1.5, "cups", "milk"]);
  assertEqual(scaleIngredient("2 to 3 tbsp oil", 2), "4–6 tbsp oil");
  assertDeepEqual(p("1 can (400g) chickpeas"), [1, "can", "(400g) chickpeas"]);
  assertDeepEqual(p("3 cloves"), [3, null, "cloves"]);
  assertDeepEqual(p("3 cloves garlic"), [3, "cloves", "garlic"]);
  assertDeepEqual(p("2 garlic cloves"), [2, null, "garlic cloves"]);
  assertEqual(scaleIngredient("1 pinch of salt", 2), "2 pinch of salt");
  assertEqual(scaleIngredient("1 cup flour 🛒", 0.5), "½ cup flour 🛒");
});

test("#258: ounces and pounds are units, shown as written", () => {
  for (const [line, amount, unit, item] of [["8 oz pasta", 8, "oz", "pasta"], ["8oz pasta", 8, "oz", "pasta"], ["8 oz. pasta", 8, "oz", "pasta"], ["1 ounce Parmesan", 1, "ounce", "Parmesan"], ["4 ounces of feta", 4, "ounces", "feta"],
    ["1 lb ground beef", 1, "lb", "ground beef"], ["2 lbs. potatoes", 2, "lbs", "potatoes"], ["1 1/2 pounds carrots", 1.5, "pounds", "carrots"], ["1 pound of butter", 1, "pound", "butter"]]) {
    const p = parseIngredient(line);
    assertEqual(JSON.stringify([p.amount, p.unit, p.item]), JSON.stringify([amount, unit, item]), line);
  }
  assertEqual(parseIngredient("1 pound cake").item, "pound cake", "ein Kuchen, kein Pfund");
  assertEqual(scaleIngredient("1 lb potatoes", 1.5), "1 ½ lb potatoes");
});
