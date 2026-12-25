// Tests: filter.js — Suche & Filter (pur, gegen echte Daten) + export.js.
import { test, assert, assertEqual } from "./runner.js";
import {
  availableChips, chipLabel, filterRecipes, distinctValues, isSpecialChip, activeFilterCount,
  sortRecipes, cookedMonthKey, searchNorm, SORTS, similarRecipe, nutritionChips,
} from "../src/features/cookbook/filter.js";
import { exportMarkdown, recipeToMarkdown, CATEGORY_LABELS_EN, shareRecipeText } from "../src/features/cookbook/export.js";
import { DE_MONTHS } from "../src/i18n.js";
import { CATEGORIES } from "../src/data/schema.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(readFileSync(join(__dirname, "..", "data", "rezepte.snapshot.json"), "utf8"));
const R = DATA.recipes;

/* ---------- Suche (v1-Parität: Name ODER Zutat) ---------- */

test("Suche nach Name: 'curry' findet Currys", () => {
  const hits = filterRecipes(R, { query: "curry" });
  assert(hits.length >= 3, `erwartet ≥3 Treffer, war ${hits.length}`);
  assert(hits.some((r) => r.name === "Süßkartoffel-Curry mit Kichererbsen"));
});

test("Suche nach Zutat: 'kichererbsen' findet Rezepte ohne den Namen", () => {
  const hits = filterRecipes(R, { query: "kichererbsen" });
  assert(hits.some((r) => r.name === "Pasta e Ceci"), "Pasta e Ceci hat Kichererbsen als Zutat");
});

test("Suche: Groß/klein egal, leere Suche = alles", () => {
  assertEqual(filterRecipes(R, { query: "HUMMUS" }).length, filterRecipes(R, { query: "hummus" }).length);
  assertEqual(filterRecipes(R, { query: "" }).length, R.length);
});

/* ---------- Chips ---------- */

test("Chips: Alle + Favoriten + vorhandene Spezials + benutzte Kategorien", () => {
  const chips = availableChips(R);
  assertEqual(chips[0], "Alle");
  assertEqual(chips[1], "__fav");
  assert(chips.includes("__alltag") && chips.includes("__besonders"));
  assert(chips.includes("__mealprep") && chips.includes("__totry"));
  assert(chips.includes("__quick"), "≤30-Min-Chip muss bei echten Daten erscheinen");
  assert(chips.includes("Pasta & Nudeln"));
  // 16 benutzte Kategorien + Alle + fav + 4 Spezials + 3 Zeit-Chips (≤ 15 / 30 / 60, v2.17)
  assert(chips.includes("__t15") && chips.includes("__t60"), "Zeit-Chips ≤ 15 und ≤ 60 bei echten Daten");
  assertEqual(chips.length, 2 + 4 + 3 + 16);
});

test("Chips: Spezial-Chips fehlen, wenn Daten sie nicht hergeben", () => {
  const minimal = [{ id: "a", name: "X", category: "Pasta & Nudeln" }];
  const chips = availableChips(minimal);
  assert(!chips.includes("__alltag") && !chips.includes("__mealprep") && !chips.includes("__quick"));
});

test("chipLabel: Kürzungen wie v1", () => {
  assertEqual(chipLabel("Alle"), "All");
  assertEqual(chipLabel("__fav"), "♥ Favorites");
  assertEqual(chipLabel("Backen: Süßes & Kuchen"), "Baking");
  assertEqual(chipLabel("Middle Eastern & Mediterran"), "Middle");
});

/* ---------- Filterlogik ---------- */

test("Filter effort: alltag/besonders disjunkt und vollständig (103 von 105)", () => {
  const a = filterRecipes(R, { chip: "__alltag" });
  const b = filterRecipes(R, { chip: "__besonders" });
  assertEqual(a.length + b.length, 103); // 2 alte Rezepte ohne effort
  assert(a.every((r) => r.effort === "alltag"));
});

test("Filter mealPrep & toTry: korrekte Zählung gegen echte Daten", () => {
  assertEqual(filterRecipes(R, { chip: "__mealprep" }).length, 80);
  assertEqual(filterRecipes(R, { chip: "__totry" }).length, 27);
});

test("Filter __quick: alle Treffer haben totalMinutes ≤ 30", () => {
  const q = filterRecipes(R, { chip: "__quick" });
  assert(q.length > 0);
  assert(q.every((r) => (r.totalTime ?? 999) <= 30 || !r.totalTime));
});

test("Filter Kategorie: exakte Zuordnung", () => {
  assertEqual(filterRecipes(R, { chip: "Backen: Süßes & Kuchen" }).length, 13);
  assertEqual(filterRecipes(R, { chip: "Pasta & Nudeln" }).length, 7);
});

test("Filter kombiniert: Chip + Suche + Küche", () => {
  const hits = filterRecipes(R, { chip: "__besonders", query: "auberginen", cuisine: "Italienisch" });
  assertEqual(hits.length, 1);
  assertEqual(hits[0].name, "Auberginen-Parmigiana");
});

test("Filter Saison", () => {
  const herbst = filterRecipes(R, { season: "Herbst" });
  assert(herbst.length >= 3);
  assert(herbst.every((r) => r.season === "Herbst"));
});

test("distinctValues: Küchen alphabetisch, ohne Leerwerte", () => {
  const c = distinctValues(R, "cuisine");
  assertEqual(c.length, 8);
  assertEqual(c[0], "Asiatisch");
  assert(!c.includes(""));
});

/* ---------- F2: Mehrfach-Auswahl + UND/ODER ---------- */

test("isSpecialChip: Spezial vs. Kategorie", () => {
  assert(isSpecialChip("__fav") && isSpecialChip("__quick"));
  assert(!isSpecialChip("Pasta & Nudeln") && !isSpecialChip("Alle"));
});

test("Multi-Kategorie: ODER innerhalb der Facette", () => {
  const a = filterRecipes(R, { chip: "Pasta & Nudeln" }).length;
  const b = filterRecipes(R, { chip: "Backen: Süßes & Kuchen" }).length;
  const both = filterRecipes(R, { chips: ["Pasta & Nudeln", "Backen: Süßes & Kuchen"] });
  assertEqual(both.length, a + b); // disjunkte Kategorien → Summe
  assert(both.every((r) => r.category === "Pasta & Nudeln" || r.category === "Backen: Süßes & Kuchen"));
});

test("Facetten kombiniert: (Kategorie) UND (Spezial) — Schnittmenge", () => {
  const cat = filterRecipes(R, { chips: ["Pasta & Nudeln"] });
  const andQuick = filterRecipes(R, { chips: ["Pasta & Nudeln", "__quick"] }); // mode default "and"
  assert(andQuick.length <= cat.length, "UND verengt die Menge");
  assert(andQuick.every((r) => r.category === "Pasta & Nudeln"));
});

test("mode 'or': Vereinigung über Facetten hinweg", () => {
  const pasta = filterRecipes(R, { chips: ["Pasta & Nudeln"] }).length;
  const quick = filterRecipes(R, { chips: ["__quick"] }).length;
  const orSet = filterRecipes(R, { chips: ["Pasta & Nudeln", "__quick"], mode: "or" });
  // |A ∪ B| = |A| + |B| − |A ∩ B|
  const inter = filterRecipes(R, { chips: ["Pasta & Nudeln", "__quick"], mode: "and" }).length;
  assertEqual(orSet.length, pasta + quick - inter);
});

test("Multi-Küche: (Italienisch ODER Asiatisch) als ODER innerhalb der Küche-Facette", () => {
  const it = filterRecipes(R, { cuisine: "Italienisch" }).length;
  const as = filterRecipes(R, { cuisine: "Asiatisch" }).length;
  const both = filterRecipes(R, { cuisines: ["Italienisch", "Asiatisch"] });
  assertEqual(both.length, it + as);
  assert(both.every((r) => r.cuisine === "Italienisch" || r.cuisine === "Asiatisch"));
});

test("query bleibt immer UND — auch im ODER-Modus", () => {
  const hits = filterRecipes(R, { chips: ["Pasta & Nudeln", "__quick"], mode: "or", query: "pasta" });
  assert(hits.length > 0);
  // Seit v2.17 durchsucht die Suche auch Tipps und Küche.
  assert(hits.every((r) => [r.name, ...(r.ingredients || []), r.tips, r.cuisine].join(" ").toLowerCase().includes("pasta")));
});

test("activeFilterCount zählt belegte Facetten-Werte", () => {
  assertEqual(activeFilterCount({}), 0);
  assertEqual(activeFilterCount({ chip: "Alle" }), 0);
  assertEqual(activeFilterCount({ chips: ["Pasta & Nudeln", "__quick"], cuisines: ["Italienisch"] }), 3);
});

/* ---------- Export ---------- */

test("exportMarkdown: Struktur wie v1 (Kategorien-Reihenfolge, Felder)", () => {
  const md = exportMarkdown(R.map((r) => (r.id === "r01" ? { ...r, rating: 3, lastCooked: "Mai 2026" } : r)));
  assert(md.startsWith("# 📖 Recipe collection"));
  assert(md.includes("## Breakfast & Brunch"));
  assert(md.includes("### Süßkartoffel-Curry mit Kichererbsen (★★★)"), "Rating als Sterne im Titel");
  assert(md.includes("**Time:** 35 Min | **Servings:** ~4 | **Last cooked:** Mai 2026"));
  assert(md.includes("#### Ingredients"));
  assert(md.includes("#### Instructions"));
  assert(md.includes("#### Tips"));
  assert(!/Zutaten\n|Zubereitung\n|\*\*Zeit|\*\*Portionen/.test(md), "keine deutschen Labels");
  // Kategorie-Reihenfolge: Frühstück vor Grundrezepte
  assert(md.indexOf("## Breakfast & Brunch") < md.indexOf("## Basic recipes & sauces"));
});

test("exportMarkdown: leere Kategorien tauchen nicht auf", () => {
  const md = exportMarkdown([{ id: "a", name: "Nur Pasta", category: "Pasta & Nudeln" }]);
  assert(md.includes("## Pasta & noodles"));
  assert(!md.includes("## Breakfast & Brunch"));
});

test("G2.4: jede kanonische Kategorie hat ein englisches Label", () => {
  for (const c of CATEGORIES) assert(CATEGORY_LABELS_EN[c] && typeof CATEGORY_LABELS_EN[c] === "string", "Label fehlt: " + c);
  assertEqual(Object.keys(CATEGORY_LABELS_EN).length, CATEGORIES.length);
});

const one = { id: "x", name: "Linsen-Dal", category: "Reis & Getreide", rating: 2, time: "30 Min", servings: "4",
  ingredients: ["200 g Linsen", "1 Zwiebel"], steps: ["Kochen", "Würzen"], tips: "Mit Joghurt servieren" };

test("G2.4: recipeToMarkdown — Titel mit Sternen, Zeit/Portionen, Zutaten, nummerierte Schritte, Tipps", () => {
  const md = recipeToMarkdown(one);
  assert(md.startsWith("# Linsen-Dal (★★)\n"));
  assert(md.includes("Rice & grains"), "englische Kategorie");
  assert(md.includes("**Time:** 30 Min | **Servings:** 4"));
  assert(md.includes("## Ingredients\n- 200 g Linsen\n- 1 Zwiebel"));
  assert(md.includes("## Instructions\n1. Kochen\n2. Würzen"));
  assert(md.includes("## Tips\nMit Joghurt servieren"));
});

test("G2.4: recipeToMarkdown — ohne Tipps/Bewertung keine leeren Abschnitte", () => {
  const md = recipeToMarkdown({ ...one, tips: "", rating: 0 });
  assert(!md.includes("Tips"));
  assert(md.startsWith("# Linsen-Dal\n"));
});

test("G2.4: recipeToMarkdown — Labels sind Englisch", () => {
  const md = recipeToMarkdown(one);
  assert(md.includes("## Ingredients") && md.includes("Rice & grains"));
});

test("G2.4: shareRecipeText — navigator.share({text}) wenn vorhanden", async () => {
  let got = null;
  const nav = { share: async (d) => { got = d; } };
  assertEqual(await shareRecipeText("# A", "A", nav), "shared");
  assertEqual(got.text, "# A");
});

test("G2.4: shareRecipeText — Abbruch im Share-Sheet ist still, kein Kopieren", async () => {
  let copied = false;
  const nav = { share: async () => { const e = new Error("x"); e.name = "AbortError"; throw e; }, clipboard: { writeText: async () => { copied = true; } } };
  assertEqual(await shareRecipeText("# A", "A", nav), "cancelled");
  assert(!copied);
});

test("G2.4: shareRecipeText — ohne share in die Zwischenablage", async () => {
  let clip = "";
  assertEqual(await shareRecipeText("# A", "A", { clipboard: { writeText: async (x) => { clip = x; } } }), "copied");
  assertEqual(clip, "# A");
});

/* ---------- v2.17 (F4): Suche, Zeit-Chips, Sortierung ---------- */

const mk = (id, extra = {}) => ({ id, name: "Rezept " + id, category: "Vegetarische Hauptgerichte", ingredients: [], steps: [], tips: "", ...extra });

test("Suche (F4): mehrere Wörter müssen alle vorkommen, egal in welchem Feld und welcher Reihenfolge", () => {
  const list = [
    mk("a", { name: "Linsensuppe", ingredients: ["200 g Spinat"] }),
    mk("b", { name: "Spinat-Lasagne" }),
    mk("c", { name: "Dal", tips: "Swap: Linsen statt Erbsen, dazu Spinat." }),
  ];
  const ids = (q) => filterRecipes(list, { query: q }).map((r) => r.id);
  assertEqual(ids("linsen spinat").join(), "a,c", "Name + Zutat bzw. Tipps");
  assertEqual(ids("spinat linsen").join(), "a,c", "Reihenfolge egal");
  assertEqual(ids("  spinat   ").join(), "a,b,c", "Leerzeichen egal");
  assertEqual(ids("lasagne linsen").join(), "", "ein Wort fehlt → kein Treffer");
});

test("Suche (F4): Umlaute, Akzente und ß stören nicht", () => {
  assertEqual(searchNorm("Süßkartoffel"), "susskartoffel");
  assertEqual(searchNorm("Crème brûlée"), "creme brulee");
  const list = [mk("a", { name: "Süßkartoffel-Curry" }), mk("b", { name: "Crème brûlée" })];
  assertEqual(filterRecipes(list, { query: "susskartoffel" }).map((r) => r.id).join(), "a");
  assertEqual(filterRecipes(list, { query: "süßkart" }).map((r) => r.id).join(), "a");
  assertEqual(filterRecipes(list, { query: "creme" }).map((r) => r.id).join(), "b");
});

test("Zeit-Chips (F4): ≤ 15 / ≤ 30 / ≤ 60 filtern nach Gesamtzeit; ein Chip ohne Mehrwert fehlt", () => {
  const list = [mk("a", { time: "10 Min" }), mk("b", { time: "25 Min" }), mk("c", { time: "50 Min" }), mk("d", { time: "2 Std" })];
  const ids = (chip) => filterRecipes(list, { chips: [chip] }).map((r) => r.id).join();
  assertEqual(ids("__t15"), "a");
  assertEqual(ids("__quick"), "a,b");
  assertEqual(ids("__t60"), "a,b,c");
  assert(isSpecialChip("__t15") && isSpecialChip("__t60"));
  // Alle Rezepte ≤ 15 → ≤ 30 und ≤ 60 zeigen dasselbe und erscheinen nicht.
  const fast = availableChips([mk("a", { time: "10 Min" }), mk("b", { time: "12 Min" })]);
  assert(fast.includes("__t15") && !fast.includes("__quick") && !fast.includes("__t60"));
});

test("cookedMonthKey: „Sept“ (auch „Sept.“, „sept“) ist September", () => {
  assertEqual(cookedMonthKey("Sept 2026"), 202609);
  assertEqual(cookedMonthKey("Sept. 2026"), 202609);
  assertEqual(cookedMonthKey("sept 2026"), 202609);
  assertEqual(cookedMonthKey("Septi 2026"), 202600);
});

test("cookedMonthKey: Nicht-Monatswörter („Martes“, „Mayonesa“) zählen nicht als Monat", () => {
  assertEqual(cookedMonthKey("Martes 2025"), 202500);
  assertEqual(cookedMonthKey("Mayonesa 2025"), 202500);
  assertEqual(cookedMonthKey("Maibowle 2025"), 202500);
  assertEqual(cookedMonthKey("Augustiner 2025"), 202500);
});

test("cookedMonthKey: alle 12 Monate in DE/EN, voller Name und 3-Buchstaben-Kürzel", () => {
  const langs = [
    ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"],
    ["January","February","March","April","May","June","July","August","September","October","November","December"],
  ];
  for (const names of langs) names.forEach((n, i) => {
    const want = 202600 + i + 1;
    assertEqual(cookedMonthKey(`${n} 2026`), want, n);
    assertEqual(cookedMonthKey(`${n.slice(0, 3)}. 2026`), want, n.slice(0, 3));
    assertEqual(cookedMonthKey(`${n.slice(0, 3).toUpperCase()} 2026`), want, n.slice(0, 3));
  });
});

test("cookedMonthKey: „Mai 2026“ und Varianten → JJJJMM, leer/unbekannt → 0", () => {
  assertEqual(cookedMonthKey("Mai 2026"), 202605);
  assertEqual(cookedMonthKey("Oktober 2026"), 202610);
  assertEqual(cookedMonthKey("März 2025"), 202503);
  assertEqual(cookedMonthKey("06/2026"), 202606);
  assertEqual(cookedMonthKey("2026-06-14"), 202606);
  assertEqual(cookedMonthKey("2026"), 202600);
  assertEqual(cookedMonthKey(""), 0);
  assertEqual(cookedMonthKey(undefined), 0);
  assertEqual(cookedMonthKey("märz 2025"), 202503);
  assertEqual(cookedMonthKey("irgendwann"), 0);
});

test("cookedMonthKey (QA-02): englische Monatsnamen → JJJJMM", () => {
  assertEqual(cookedMonthKey("May 2026"), 202605);
  assertEqual(cookedMonthKey("March 2026"), 202603);
  assertEqual(cookedMonthKey("december 2024"), 202412);
});

test("cookedMonthKey (QA-02): deutsche 3-Buchstaben-/Punkt-Kürzel", () => {
  assertEqual(cookedMonthKey("Mär 2026"), 202603);
  assertEqual(cookedMonthKey("Okt. 2026"), 202610);
  assertEqual(cookedMonthKey("Dez. 2025"), 202512);
  assertEqual(cookedMonthKey("Jan 2026"), 202601);
});

test("cookedMonthKey (QA-02): deutsche Vollnamen unverändert, Fremdwort → Monat 0", () => {
  for (let i = 0; i < 12; i++) assertEqual(cookedMonthKey(`${DE_MONTHS[i]} 2026`), 202600 + i + 1);
  assertEqual(cookedMonthKey("irgendwann 2026"), 202600);
});

test("sortRecipes (F4): alle Sortierungen, Gleichstand → neueste zuerst, Eingabe unverändert", () => {
  const list = [
    mk("r01", { name: "Curry", lastCooked: "Mai 2026", cookedCount: 3 }),
    mk("r1749000000000", { name: "Bohnen", favorite: true }),
    mk("r1750000000000", { name: "Apfelkuchen", lastCooked: "Oktober 2026", cookedCount: 1 }),
    mk("r1751000000000", { name: "Dal", lastCooked: "Mai 2026", cookedCount: 5 }),
  ];
  const names = (sort) => sortRecipes(list, sort).map((r) => r.name).join(",");
  assertEqual(SORTS[0], "newest", "Standard beim ersten Öffnen");
  assertEqual(names("newest"), "Dal,Apfelkuchen,Bohnen,Curry", "nach Anlegezeit der id, r01 zuletzt");
  assertEqual(names("lastCooked"), "Apfelkuchen,Dal,Curry,Bohnen", "Monat, dann wie oft; nie gekocht ans Ende");
  assertEqual(names("mostCooked"), "Dal,Curry,Apfelkuchen,Bohnen");
  assertEqual(names("fav"), "Bohnen,Dal,Apfelkuchen,Curry", "♥ zuerst, sonst neueste");
  assertEqual(names("az"), "Apfelkuchen,Bohnen,Curry,Dal");
  assertEqual(names("quatsch"), names("newest"), "unbekannt → Standard");
  assertEqual(list[0].name, "Curry", "Eingabe nicht umsortiert");
});

test("sortRecipes (F4): echte Daten — neueste zuerst ist die Umkehr der Basis-Reihenfolge", () => {
  const sorted = sortRecipes(R, "newest");
  assertEqual(sorted.length, R.length);
  assertEqual(sorted[0].id, R[R.length - 1].id);
  assertEqual(sorted[sorted.length - 1].id, "r01");
});

/* ---------- #65 (QW-4): ähnlicher Name schon im Kochbuch ---------- */

const BOOK = [
  { id: "a", name: "Süßkartoffel-Curry mit Kichererbsen" },
  { id: "b", name: "Chili sin Carne" },
  { id: "c", name: "Pasta e Ceci" },
];

test("#65 similarRecipe: gleicher Name → das vorhandene Rezept", () => {
  assertEqual(similarRecipe("Pasta e Ceci", BOOK)?.id, "c");
});

test("#65 similarRecipe: andere Groß-/Kleinschreibung und Akzente zählen nicht", () => {
  assertEqual(similarRecipe("PASTA E CÉCI", BOOK)?.id, "c");
});

test("#65 similarRecipe: „ß“ und „ss“ sind gleich", () => {
  assertEqual(similarRecipe("Susskartoffel-Curry mit Kichererbsen", BOOK)?.id, "a");
});

test("#65 similarRecipe: Klammer-Zusatz wird ignoriert („Chili (vegan)“ → „chili“)", () => {
  assertEqual(similarRecipe("Chili sin Carne (vegan)", BOOK)?.id, "b");
  assertEqual(similarRecipe("Chili (vegan)", [{ id: "x", name: "Chili" }])?.id, "x");
  assertEqual(similarRecipe("Chili", [{ id: "y", name: "Chili [scharf]" }])?.id, "y");
});

test("#65 similarRecipe: andere Wortreihenfolge und Satzzeichen zählen nicht", () => {
  assertEqual(similarRecipe("Kichererbsen mit Süßkartoffel Curry", BOOK)?.id, "a");
  assertEqual(similarRecipe("Carne, sin Chili!", BOOK)?.id, "b");
});

test("#65 similarRecipe: klar anderer Name → null", () => {
  assertEqual(similarRecipe("Linsen-Dal", BOOK), null);
});

test("#65 similarRecipe: ein zusätzliches echtes Wort passt NICHT", () => {
  assertEqual(similarRecipe("Pasta e Ceci al Forno", BOOK), null);
  assertEqual(similarRecipe("Chili sin Carne Bowl", BOOK), null);
});

test("#65 similarRecipe: leerer Name passt nie (auch nicht auf leere Namen)", () => {
  const withEmpty = [...BOOK, { id: "e", name: "" }, { id: "f", name: "(ohne)" }];
  assertEqual(similarRecipe("", withEmpty), null);
  assertEqual(similarRecipe("   ", withEmpty), null);
  assertEqual(similarRecipe("( )", withEmpty), null);
  assertEqual(similarRecipe(undefined, withEmpty), null);
  assertEqual(similarRecipe("Pasta", [{ id: "n" }]), null);
});

test("#65 similarRecipe: das ERSTE passende Rezept gewinnt", () => {
  assertEqual(similarRecipe("chili", [{ id: "1", name: "Chili" }, { id: "2", name: "CHILI" }])?.id, "1");
});

test("#65 similarNoteHtml: vorhandener Name wird escaped, Text mit geschwungenen Anführungen", async () => {
  const { similarNoteHtml } = await import("../src/features/cookbook/form.js");
  const { setRecipes } = await import("../src/store.js");
  setRecipes([{ id: "x1", name: "Toast <b>&</b> Ei" }]);
  try {
    assertEqual(similarNoteHtml("ei toast <b>&</b>"), "Already in your cookbook: “Toast &lt;b&gt;&amp;&lt;/b&gt; Ei”");
    assertEqual(similarNoteHtml("Rührei"), "");
  } finally {
    setRecipes([]);
  }
});

/* ---------- M2 (#165): Nährwert-Chips ---------- */

const estN = (perServing, extra = {}) => ({ perServing, per: "serving", approx: false, none: false, ...extra });
const mkN = (id, perServing, extra) => ({ id, name: id, category: "Pasta & Nudeln", _est: estN(perServing, extra) });
const estOfN = (r) => r._est;

test("chips at the thresholds (25 g / 500 kcal / 20 g, both sides)", () => {
  assertEqual(nutritionChips(estN({ kcal: 500, protein: 24.9, carbs: 20.1 })).join(), "");
  assertEqual(nutritionChips(estN({ kcal: 499.9, protein: 25, carbs: 20 })).join(), "__protein,__light,__lowcarb");
  assertEqual(nutritionChips(estN({ kcal: 499.9, protein: 24.9, carbs: 20.1 })).join(), "__light");
  assertEqual(nutritionChips(estN({ kcal: 500, protein: 25, carbs: 20.1 })).join(), "__protein");
  assertEqual(nutritionChips(estN({ kcal: 500, protein: 10, carbs: 20 })).join(), "__lowcarb");
});

test("piece recipes get no chip", () => {
  assertEqual(nutritionChips(estN({ kcal: 100, protein: 30, carbs: 5 }, { per: "piece" })).length, 0);
  assertEqual(nutritionChips(estN(null, { per: null })).length, 0);
  assertEqual(nutritionChips({ perServing: null, per: null, none: true }).length, 0);
  assertEqual(nutritionChips(null).length, 0);
});

test("approx estimate still gets chips", () => {
  assertEqual(nutritionChips(estN({ kcal: 300, protein: 30, carbs: 10 }, { approx: true })).length, 3);
});

test("nutrition chip hidden when nothing matches", () => {
  const rs = [mkN("a", { kcal: 700, protein: 10, carbs: 80 }), mkN("b", { kcal: 450, protein: 30, carbs: 40 })];
  const chips = availableChips(rs, estOfN);
  assert(chips.includes("__protein") && chips.includes("__light"), "protein + light vorhanden");
  assert(!chips.includes("__lowcarb"), "lowcarb ohne Treffer ausgeblendet");
  assert(!availableChips(rs).some((c) => ["__protein", "__light", "__lowcarb"].includes(c)), "ohne Schätzung keine Chips");
});

test("filterRecipes applies nutrition chips (OR within the facet)", () => {
  const rs = [mkN("a", { kcal: 700, protein: 10, carbs: 80 }), mkN("b", { kcal: 450, protein: 30, carbs: 40 }),
    mkN("c", { kcal: 800, protein: 40, carbs: 90 })];
  assertEqual(filterRecipes(rs, { chips: ["__protein"], estOf: estOfN }).map((r) => r.id).join(), "b,c");
  assertEqual(filterRecipes(rs, { chips: ["__light"], estOf: estOfN }).map((r) => r.id).join(), "b");
  assertEqual(filterRecipes(rs, { chips: ["__light", "__protein"], estOf: estOfN }).map((r) => r.id).join(), "b,c");
  assertEqual(filterRecipes(rs, { chips: ["__light"] }).length, 0);
});

test("nutrition chip labels exist", () => {
  for (const c of ["__protein", "__light", "__lowcarb"]) assert(chipLabel(c) && !chipLabel(c).startsWith("chip."), c);
});

test("#196 (BH-07): Italian and Italienisch are one cuisine filter that finds both", () => {
  const recipes = [{ id: "a", name: "A", cuisine: "Italian" }, { id: "b", name: "B", cuisine: "Italienisch" }];
  assertEqual(distinctValues(recipes, "cuisine").join(), "Italienisch");
  assertEqual(filterRecipes(recipes, { cuisines: ["Italienisch"] }).length, 2);
});

/* ---------- Spezial-Chips verschiedener Art unter UND / ODER ---------- */

const MIXED = [
  mk("quickEveryday", { time: "10 Min", effort: "alltag", favorite: true }),
  mk("quickSpecial", { time: "10 Min", effort: "besonders", mealPrep: true }),
  mk("slowEveryday", { time: "50 Min", effort: "alltag", toTry: true }),
  mk("slowSpecial", { time: "50 Min", effort: "besonders", favorite: true, mealPrep: true, toTry: true }),
];
const mixedIds = (chips, mode) => filterRecipes(MIXED, { chips, mode }).map((r) => r.id).join();

test("AND: “≤ 15 min” + “Everyday” shows only recipes matching both", () => {
  assertEqual(mixedIds(["__t15", "__alltag"], "and"), "quickEveryday");
  assertEqual(mixedIds(["__alltag", "__t15"], "and"), "quickEveryday", "Reihenfolge egal");
});

test("AND: favorites, meal prep and to-try each narrow the list", () => {
  assertEqual(mixedIds(["__fav", "__t15"], "and"), "quickEveryday");
  assertEqual(mixedIds(["__fav", "__mealprep"], "and"), "slowSpecial");
  assertEqual(mixedIds(["__mealprep", "__totry", "__besonders"], "and"), "slowSpecial");
  assertEqual(mixedIds(["__mealprep", "__alltag"], "and"), "");
});

test("OR: “≤ 15 min” + “Everyday” still shows recipes matching either one", () => {
  assertEqual(mixedIds(["__t15", "__alltag"], "or"), "quickEveryday,quickSpecial,slowEveryday");
});

test("AND: two chips of the same kind stay alternatives (times, effort)", () => {
  assertEqual(mixedIds(["__t15", "__t60"], "and").split(",").length, 4);
  assertEqual(mixedIds(["__alltag", "__besonders"], "and").split(",").length, 4);
  assertEqual(mixedIds(["__alltag", "__besonders", "__t15"], "and"), "quickEveryday,quickSpecial");
});
