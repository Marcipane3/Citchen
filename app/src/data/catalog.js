// catalog.js — D2: der EINE Artikel-Katalog der App (14 Gänge, aus v1 übernommen).
// Name → Symbol → Gang für alle drei Nutzer: Einkaufsliste (Gänge + Kacheln), Lager
// (Vorrat-Chips, Kühlschrank) und Rezept-Zutaten (Detail + Kochmodus). Pur, unit-testbar.
// Neue Artikel/Symbole NUR hier pflegen — nirgends sonst Name→Symbol-Tabellen anlegen.

export const CATALOG = [
  { name: "Gemüse", icon: "🥦", items: [
    { name: "Brokkoli", icon: "🥦" }, { name: "Karotten", icon: "🥕" }, { name: "Zwiebeln", icon: "🧅" }, { name: "Knoblauch", icon: "🧄" },
    { name: "Tomaten", icon: "🍅" }, { name: "Paprika", icon: "🫑" }, { name: "Gurke", icon: "🥒" }, { name: "Kartoffeln", icon: "🥔" },
    { name: "Süßkartoffel", icon: "🍠" }, { name: "Salat", icon: "🥬" }, { name: "Spinat", icon: "🥬" }, { name: "Zucchini", icon: "🥒" },
    { name: "Aubergine", icon: "🍆" }, { name: "Champignons", icon: "🍄" }, { name: "Mais", icon: "🌽" }, { name: "Blumenkohl", icon: "🥦" },
    { name: "Lauch", icon: "🥬" }, { name: "Avocado", icon: "🥑" }, { name: "Ingwer", icon: "🫚" }, { name: "Chili", icon: "🌶️" },
    { name: "Petersilie", icon: "🌿" }, { name: "Basilikum", icon: "🌿" }, { name: "Koriander", icon: "🌿" }, { name: "Dill", icon: "🌿" },
    { name: "Minze", icon: "🌿" }, { name: "Schalotten", icon: "🧅" } ] },
  { name: "Obst", icon: "🍎", items: [
    { name: "Äpfel", icon: "🍎" }, { name: "Bananen", icon: "🍌" }, { name: "Orangen", icon: "🍊" }, { name: "Zitronen", icon: "🍋" },
    { name: "Limetten", icon: "🍋" }, { name: "Trauben", icon: "🍇" }, { name: "Erdbeeren", icon: "🍓" }, { name: "Blaubeeren", icon: "🫐" },
    { name: "Birnen", icon: "🍐" }, { name: "Kiwi", icon: "🥝" }, { name: "Mango", icon: "🥭" }, { name: "Ananas", icon: "🍍" },
    { name: "Wassermelone", icon: "🍉" }, { name: "Datteln", icon: "🌴" }, { name: "Apfel", icon: "🍎" }, { name: "Beeren", icon: "🫐" } ] },
  { name: "Milch & Eier", icon: "🥛", items: [
    { name: "Milch", icon: "🥛" }, { name: "Eier", icon: "🥚" }, { name: "Butter", icon: "🧈" }, { name: "Naturjoghurt", icon: "🥛" },
    { name: "Joghurt", icon: "🥛" }, { name: "Sahne", icon: "🥛" }, { name: "Quark", icon: "🥛" }, { name: "Skyr", icon: "🥛" },
    { name: "Buttermilch", icon: "🥛" }, { name: "Hafermilch", icon: "🌾" } ] },
  { name: "Käse", icon: "🧀", items: [
    { name: "Gouda", icon: "🧀" }, { name: "Mozzarella", icon: "🧀" }, { name: "Parmesan", icon: "🧀" }, { name: "Feta", icon: "🧀" },
    { name: "Frischkäse", icon: "🧀" }, { name: "Halloumi", icon: "🧀" }, { name: "Reibekäse", icon: "🧀" }, { name: "Käse", icon: "🧀" } ] },
  { name: "Fleisch & Fisch", icon: "🥩", items: [
    { name: "Hähnchen", icon: "🍗" }, { name: "Hackfleisch", icon: "🥩" }, { name: "Speck", icon: "🥓" }, { name: "Lachs", icon: "🐟" },
    { name: "Thunfisch", icon: "🐟" }, { name: "Garnelen", icon: "🦐" }, { name: "Schinken", icon: "🍖" }, { name: "Wurst", icon: "🌭" } ] },
  { name: "Vegetarisch", icon: "🌱", items: [
    { name: "Tofu", icon: "🧊" }, { name: "Tempeh", icon: "🌱" }, { name: "Hummus", icon: "🥣" }, { name: "Falafel", icon: "🧆" },
    { name: "Veggie-Burger", icon: "🍔" }, { name: "Sojaschnetzel", icon: "🌱" } ] },
  { name: "Nudeln, Reis & Co.", icon: "🍝", items: [
    { name: "Nudeln (Fusilli)", icon: "🍝" }, { name: "Spaghetti", icon: "🍝" }, { name: "Penne", icon: "🍝" }, { name: "Reis", icon: "🍚" },
    { name: "Basmatireis", icon: "🍚" }, { name: "Couscous", icon: "🌾" }, { name: "Bulgur", icon: "🌾" }, { name: "Quinoa", icon: "🌾" },
    { name: "Haferflocken", icon: "🌾" }, { name: "Mehl", icon: "🌾" }, { name: "Lasagneplatten", icon: "🍝" }, { name: "Pasta", icon: "🍝" } ] },
  { name: "Konserven & Vorrat", icon: "🥫", items: [
    { name: "Dosentomaten", icon: "🥫" }, { name: "Tomatenmark", icon: "🥫" }, { name: "Kokosmilch", icon: "🥥" }, { name: "Kichererbsen (Dose)", icon: "🫘" },
    { name: "Bohnen (Dose)", icon: "🫘" }, { name: "Mais (Dose)", icon: "🌽" }, { name: "Linsen", icon: "🫘" }, { name: "Oliven", icon: "🫒" },
    { name: "Brühe", icon: "🥣" }, { name: "Erdnussbutter", icon: "🥜" }, { name: "Honig", icon: "🍯" }, { name: "Marmelade", icon: "🍓" },
    { name: "Tahin", icon: "🥣" }, { name: "Mandeln", icon: "🌰" }, { name: "Sonnenblumenkerne", icon: "🌻" }, { name: "Hefe", icon: "🍞" },
    { name: "Kakao", icon: "🍫" }, { name: "Natron", icon: "🧂" } ] },
  { name: "Gewürze & Öl", icon: "🧂", items: [
    { name: "Salz", icon: "🧂" }, { name: "Pfeffer", icon: "🧂" }, { name: "Olivenöl", icon: "🫒" }, { name: "Sonnenblumenöl", icon: "🌻" },
    { name: "Essig", icon: "🫗" }, { name: "Sojasauce", icon: "🥢" }, { name: "Zucker", icon: "🍬" }, { name: "Currypulver", icon: "🍛" },
    { name: "Paprikapulver", icon: "🌶️" }, { name: "Kreuzkümmel", icon: "🌿" }, { name: "Chiliflocken", icon: "🌶️" }, { name: "Oregano", icon: "🌿" },
    { name: "Backpulver", icon: "🧁" }, { name: "Curry", icon: "🍛" }, { name: "Zimt", icon: "🟤" }, { name: "Muskatnuss", icon: "🌰" },
    { name: "Rosmarin", icon: "🌿" }, { name: "Sojasoße", icon: "🥢" }, { name: "Senf", icon: "🟡" }, { name: "Ketchup", icon: "🍅" }, { name: "Mayonnaise", icon: "🥚" } ] },
  { name: "Brot & Backwaren", icon: "🍞", items: [
    { name: "Brot", icon: "🍞" }, { name: "Vollkornbrot", icon: "🍞" }, { name: "Toast", icon: "🍞" }, { name: "Brötchen", icon: "🥖" },
    { name: "Baguette", icon: "🥖" }, { name: "Tortillas", icon: "🌯" }, { name: "Croissant", icon: "🥐" }, { name: "Knäckebrot", icon: "🍘" } ] },
  { name: "Tiefkühl", icon: "🧊", items: [
    { name: "TK-Erbsen", icon: "🫛" }, { name: "TK-Spinat", icon: "🥬" }, { name: "TK-Beeren", icon: "🫐" }, { name: "TK-Gemüse", icon: "🥦" },
    { name: "Pizza", icon: "🍕" }, { name: "Pommes", icon: "🍟" }, { name: "Eis", icon: "🍦" } ] },
  { name: "Getränke", icon: "🥤", items: [
    { name: "Wasser", icon: "💧" }, { name: "Sprudelwasser", icon: "💧" }, { name: "Orangensaft", icon: "🧃" }, { name: "Saft", icon: "🧃" },
    { name: "Kaffee", icon: "☕" }, { name: "Tee", icon: "🍵" }, { name: "Bier", icon: "🍺" }, { name: "Wein", icon: "🍷" }, { name: "Cola", icon: "🥤" } ] },
  { name: "Snacks & Süßes", icon: "🍫", items: [
    { name: "Schokolade", icon: "🍫" }, { name: "Chips", icon: "🥔" }, { name: "Kekse", icon: "🍪" }, { name: "Nüsse", icon: "🥜" },
    { name: "Müsliriegel", icon: "🍫" }, { name: "Popcorn", icon: "🍿" }, { name: "Cracker", icon: "🍘" } ] },
  { name: "Haushalt & Drogerie", icon: "🧴", items: [
    { name: "Klopapier", icon: "🧻" }, { name: "Küchenrolle", icon: "🧻" }, { name: "Spülmittel", icon: "🧴" }, { name: "Müllbeutel", icon: "🗑️" },
    { name: "Zahnpasta", icon: "🪥" }, { name: "Shampoo", icon: "🧴" }, { name: "Seife", icon: "🧼" }, { name: "Waschmittel", icon: "🧺" },
    { name: "Alufolie", icon: "🌫️" }, { name: "Frischhaltefolie", icon: "🌫️" }, { name: "Backpapier", icon: "📄" } ] },
];

/* ---------- Englische Anzeigenamen (D8, 2026-12-03: nur Englisch für die Oberfläche) ----------
   Gespeichert und gematcht wird weiter über den deutschen Namen; EN ist Anzeige + zusätzliche Suchform. */
const EN_SECTIONS = {
  "Gemüse": "Vegetables",
  "Obst": "Fruit",
  "Milch & Eier": "Dairy & eggs",
  "Käse": "Cheese",
  "Fleisch & Fisch": "Meat & fish",
  "Vegetarisch": "Vegetarian",
  "Nudeln, Reis & Co.": "Pasta, rice & grains",
  "Konserven & Vorrat": "Canned & pantry",
  "Gewürze & Öl": "Spices & oil",
  "Brot & Backwaren": "Bread & bakery",
  "Tiefkühl": "Frozen",
  "Getränke": "Drinks",
  "Snacks & Süßes": "Snacks & sweets",
  "Haushalt & Drogerie": "Household & toiletries",
  "Aus Rezepten": "From recipes",
  "Sonstiges": "Other",
};
const EN_ITEMS = {
  "Brokkoli": "Broccoli",
  "Karotten": "Carrots",
  "Zwiebeln": "Onions",
  "Knoblauch": "Garlic",
  "Tomaten": "Tomatoes",
  "Paprika": "Bell pepper",
  "Gurke": "Cucumber",
  "Kartoffeln": "Potatoes",
  "Süßkartoffel": "Sweet potato",
  "Salat": "Lettuce",
  "Spinat": "Spinach",
  "Zucchini": "Zucchini",
  "Aubergine": "Eggplant",
  "Champignons": "Mushrooms",
  "Mais": "Corn",
  "Blumenkohl": "Cauliflower",
  "Lauch": "Leek",
  "Avocado": "Avocado",
  "Ingwer": "Ginger",
  "Chili": "Chili",
  "Petersilie": "Parsley",
  "Basilikum": "Basil",
  "Koriander": "Cilantro",
  "Dill": "Dill",
  "Minze": "Mint",
  "Schalotten": "Shallots",
  "Äpfel": "Apples",
  "Bananen": "Bananas",
  "Orangen": "Oranges",
  "Zitronen": "Lemons",
  "Limetten": "Limes",
  "Trauben": "Grapes",
  "Erdbeeren": "Strawberries",
  "Blaubeeren": "Blueberries",
  "Birnen": "Pears",
  "Kiwi": "Kiwi",
  "Mango": "Mango",
  "Ananas": "Pineapple",
  "Wassermelone": "Watermelon",
  "Datteln": "Dates",
  "Apfel": "Apples",
  "Beeren": "Berries",
  "Milch": "Milk",
  "Eier": "Eggs",
  "Butter": "Butter",
  "Naturjoghurt": "Plain yogurt",
  "Joghurt": "Yogurt",
  "Sahne": "Cream",
  "Quark": "Quark",
  "Skyr": "Skyr",
  "Buttermilch": "Buttermilk",
  "Hafermilch": "Oat milk",
  "Gouda": "Gouda",
  "Mozzarella": "Mozzarella",
  "Parmesan": "Parmesan",
  "Feta": "Feta",
  "Frischkäse": "Cream cheese",
  "Halloumi": "Halloumi",
  "Reibekäse": "Grated cheese",
  "Käse": "Cheese",
  "Hähnchen": "Chicken",
  "Hackfleisch": "Ground meat",
  "Speck": "Bacon",
  "Lachs": "Salmon",
  "Thunfisch": "Tuna",
  "Garnelen": "Shrimp",
  "Schinken": "Ham",
  "Wurst": "Sausage",
  "Tofu": "Tofu",
  "Tempeh": "Tempeh",
  "Hummus": "Hummus",
  "Falafel": "Falafel",
  "Veggie-Burger": "Veggie burger",
  "Sojaschnetzel": "Soy chunks",
  "Nudeln (Fusilli)": "Pasta (fusilli)",
  "Spaghetti": "Spaghetti",
  "Penne": "Penne",
  "Reis": "Rice",
  "Basmatireis": "Basmati rice",
  "Couscous": "Couscous",
  "Bulgur": "Bulgur",
  "Quinoa": "Quinoa",
  "Haferflocken": "Rolled oats",
  "Mehl": "Flour",
  "Lasagneplatten": "Lasagne sheets",
  "Pasta": "Pasta",
  "Dosentomaten": "Canned tomatoes",
  "Tomatenmark": "Tomato paste",
  "Kokosmilch": "Coconut milk",
  "Kichererbsen (Dose)": "Chickpeas (canned)",
  "Bohnen (Dose)": "Beans (canned)",
  "Mais (Dose)": "Corn (canned)",
  "Linsen": "Lentils",
  "Oliven": "Olives",
  "Brühe": "Broth",
  "Erdnussbutter": "Peanut butter",
  "Honig": "Honey",
  "Marmelade": "Jam",
  "Tahin": "Tahini",
  "Mandeln": "Almonds",
  "Sonnenblumenkerne": "Sunflower seeds",
  "Hefe": "Yeast",
  "Kakao": "Cocoa",
  "Natron": "Baking soda",
  "Salz": "Salt",
  "Pfeffer": "Pepper",
  "Olivenöl": "Olive oil",
  "Sonnenblumenöl": "Sunflower oil",
  "Essig": "Vinegar",
  "Sojasauce": "Soy sauce",
  "Zucker": "Sugar",
  "Currypulver": "Curry powder",
  "Paprikapulver": "Paprika powder",
  "Kreuzkümmel": "Cumin",
  "Chiliflocken": "Chili flakes",
  "Oregano": "Oregano",
  "Backpulver": "Baking powder",
  "Curry": "Curry",
  "Zimt": "Cinnamon",
  "Muskatnuss": "Nutmeg",
  "Rosmarin": "Rosemary",
  "Sojasoße": "Soy sauce",
  "Senf": "Mustard",
  "Ketchup": "Ketchup",
  "Mayonnaise": "Mayonnaise",
  "Brot": "Bread",
  "Vollkornbrot": "Whole-grain bread",
  "Toast": "Toast",
  "Brötchen": "Bread rolls",
  "Baguette": "Baguette",
  "Tortillas": "Tortillas",
  "Croissant": "Croissant",
  "Knäckebrot": "Crispbread",
  "TK-Erbsen": "Frozen peas",
  "TK-Spinat": "Frozen spinach",
  "TK-Beeren": "Frozen berries",
  "TK-Gemüse": "Frozen vegetables",
  "Pizza": "Pizza",
  "Pommes": "Fries",
  "Eis": "Ice cream",
  "Wasser": "Water",
  "Sprudelwasser": "Sparkling water",
  "Orangensaft": "Orange juice",
  "Saft": "Juice",
  "Kaffee": "Coffee",
  "Tee": "Tea",
  "Bier": "Beer",
  "Wein": "Wine",
  "Cola": "Cola",
  "Schokolade": "Chocolate",
  "Chips": "Chips",
  "Kekse": "Cookies",
  "Nüsse": "Nuts",
  "Müsliriegel": "Muesli bars",
  "Popcorn": "Popcorn",
  "Cracker": "Crackers",
  "Klopapier": "Toilet paper",
  "Küchenrolle": "Paper towels",
  "Spülmittel": "Dish soap",
  "Müllbeutel": "Trash bags",
  "Zahnpasta": "Toothpaste",
  "Shampoo": "Shampoo",
  "Seife": "Soap",
  "Waschmittel": "Laundry detergent",
  "Alufolie": "Aluminum foil",
  "Frischhaltefolie": "Plastic wrap",
  "Backpapier": "Baking paper",
};
/* Weitere englische Suchwörter (britisch, Kurzformen), nur zum Finden, nie als Anzeige. */
const EN_ALIASES = {
  "Paprika": ["Peppers"],
  "Zucchini": ["Courgette"],
  "Aubergine": ["Aubergine"],
  "Koriander": ["Coriander"],
  "Garnelen": ["Prawns"],
  "Haferflocken": ["Oats"],
  "Nudeln (Fusilli)": ["Noodles"],
  "Brühe": ["Stock"],
};
/* Nur für Symbol, Gang und Vorrat, nicht für „derselbe Artikel“: rote und grüne Paprika bleiben zwei Zeilen. */
const EN_FIND = {
  "Paprika": ["Red pepper", "Green pepper", "Yellow pepper", "Orange pepper"],
  "Chiliflocken": ["Red pepper flakes"],
};
for (const sec of CATALOG) {
  sec.en = EN_SECTIONS[sec.name];
  for (const it of sec.items) { it.en = EN_ITEMS[it.name]; it.enAlso = EN_ALIASES[it.name] || []; it.enFind = EN_FIND[it.name] || []; }
}

/** Anzeige-Reihenfolge der Gänge in der Liste (v1: Katalog-Reihenfolge + Sonderfächer). */
export const SECTION_ORDER = [...CATALOG.map((s) => s.name), "Aus Rezepten", "Sonstiges"];
/** Reihenfolge eines Gangs beim Sortieren; unbekannte Gänge kommen ans Ende. */
export const sectionRank = (cat) => { const i = SECTION_ORDER.indexOf(cat); return i < 0 ? 99 : i; };

/** Suchformen eines Katalog-Artikels: Name ohne Klammerzusatz + Singular für Plural auf -n
 *  („Zwiebeln“ findet auch „1 Zwiebel“, „Karotten“ auch „Karotte“). */
function forms(name) {
  const base = name.toLowerCase().replace(/\s*\(.*?\)\s*/g, " ").trim();
  return base.length >= 6 && base.endsWith("n") ? [base, base.slice(0, -1)] : [base];
}
const INDEX = CATALOG.flatMap((sec) => sec.items.flatMap((it) => (
  forms(it.name).filter((f) => f.length >= 3).map((f) => ({ f, cat: sec.name, icon: it.icon || sec.icon }))
)));

const wordsOf = (s) => ` ${String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Englische Suchformen: ohne Klammerzusatz, dazu Einzahl bzw. Mehrzahl ("onions" ↔ "onion", "tomatoes" ↔ "tomato"). */
export function enForms(en) {
  const base = wordsOf(String(en ?? "").replace(/\(.*?\)/g, " ")).trim();
  if (base.length < 3) return [];
  if (/^peppers?$/.test(base)) return [base]; // "pepper" ist das Gewürz, "peppers" sind Paprika
  if (base.length >= 4 && /[^su]s$/.test(base)) { // nicht "couscous", "hummus"
    if (/(?:o|sh|ch|x)es$/.test(base)) return [base, base.slice(0, -2)];
    return /ies$/.test(base) ? [base, base.slice(0, -1), base.slice(0, -3) + "y"] : [base, base.slice(0, -1)];
  }
  if (/(?:s|sh|ch|x)$/.test(base)) return [base];
  if (/o$/.test(base)) return [base, base + "s", base + "es"];
  return [base, /[^aeiou]y$/.test(base) ? base.slice(0, -1) + "ies" : base + "s"];
}
/** Alle englischen Suchformen eines Katalog-Artikels. */
export function enNames(it) { return [it.en, ...it.enAlso, ...it.enFind].flatMap(enForms); }

// „2 peppers“, „1 large pepper“ und „half a pepper“ sind das Gemüse, „pepper“ und „1 tsp pepper“ das Gewürz.
const PEPPER_ADJ = "(?:large|small|medium|medium-sized|big|mini|ripe|fresh|sweet|pointed|red|green|yellow|orange|mixed|whole|halved|chopped|diced|sliced|roasted|grilled)";
const PEPPER_MANY = new RegExp(`(^|[^\\p{L}\\s-]\\s*|\\b(?:${PEPPER_ADJ}|and|or|of|the|some|\\d*(?:g|kg|lbs?|oz))\\s+)(?=peppers\\b)`, "giu");
const PEPPER_ONE = new RegExp(`((?:[\\d½¼¾⅓⅔]|\\b(?:an?|one|half))\\s*(?:\\b${PEPPER_ADJ}\\s+)*)\\bpepper\\b(?!\\s+(?:mill|flakes|paste|sauce|powder|jelly|corns?)\\b)`, "giu");

/**
 * Englisch "1 tsp paprika" ist das Pulver, deutsch „2 Paprika“ das Gemüse; "2 peppers" ist Paprika, "pepper" Pfeffer:
 * eindeutig machen, bevor verglichen wird.
 */
export function clearPaprika(text) {
  return String(text ?? "").replace(/\b((?:tsps?|teaspoons?|tbsps?|tablespoons?|pinch(?:es)?)\.?(?:\s+of)?(?:\s+(?:smoked|sweet|hot))*|smoked|ground)\s+paprika\b(?!\s+powder)/gi, "$1 paprika powder")
    .replace(/\b((?:salt|pepper|cumin|oil|flakes|powder)\s*(?:,|and|&)\s*)paprika\b(?!\s+powder)/gi, "$1paprika powder")
    .replace(/\bpaprika(?=\s+for\s+(?:dusting|sprinkling))/gi, "paprika powder")
    .replace(PEPPER_MANY, "$1bell ").replace(PEPPER_ONE, "$1bell pepper");
}

// Englisch wird auf GANZE Wörter verglichen ("tea" trifft nicht "steak").
// `rank` = Länge des deutschen Namens: stehen mehrere Zutaten in einer Zeile, gewinnt dieselbe wie auf Deutsch.
const EN_INDEX = CATALOG.flatMap((sec) => sec.items.flatMap((it) => enNames(it)
  .filter((f) => f.length >= 3).map((f) => ({ f: ` ${f} `, rank: forms(it.name)[0].length, cat: sec.name, icon: it.icon || sec.icon }))));
const EN_LONGEST_FIRST = [...EN_INDEX].sort((a, b) => b.f.length - a.f.length);

let masterLookup = null;
/** Zutaten-Stamm anschließen (aisleLookup), sobald er geladen ist. Ohne ihn zählt nur der Katalog. */
export function setMasterLookup(fn) { masterLookup = fn || null; }

/**
 * Ordnet eine Freitext-Zutat einem Katalog-Gang zu. Substring-Match gegen
 * Katalog-Artikel (ohne Klammerzusatz); der LÄNGSTE Treffer gewinnt —
 * "Kokosmilch" schlägt "Milch" (v1 nahm den ersten Treffer und lag da daneben).
 * Deutsche UND englische Namen werden erkannt ("2 Zwiebeln" = "2 onions"). Englisch zählt ein Name nicht,
 * der in einem längeren steckt ("cream" in "ice cream", "potato" in "sweet potatoes").
 * Kennt der Zutaten-Stamm einen längeren Namen ("Chilipaste" statt "Chili"), gelten sein Gang und sein Symbol.
 */
export function ingMatchCat(text) {
  const low = clearPaprika(text).toLowerCase();
  let best = null, bestLen = 0, matched = "";
  for (const x of INDEX) {
    if (x.f.length > bestLen && low.includes(x.f)) { best = { cat: x.cat, icon: x.icon }; bestLen = x.f.length; matched = x.f; }
  }
  let hay = wordsOf(low);
  const found = new Set();
  for (const x of EN_LONGEST_FIRST) if (hay.includes(x.f)) { found.add(x); hay = hay.replaceAll(x.f, " | "); }
  for (const x of EN_INDEX) {
    if (found.has(x) && x.rank > bestLen) { best = { cat: x.cat, icon: x.icon }; bestLen = x.rank; matched = x.f.trim(); }
  }
  return masterLookup?.(low, matched) || best;
}

/** Anzeigename eines Katalog-Artikels: Englisch in der englischen App, sonst der deutsche Name. */
export function catName(it, lang) {
  return lang === "en" && it.en ? it.en : it.name;
}

/** Anzeigename eines Gangs (gespeichert bleibt der deutsche Name): "Gemüse" → "Vegetables". */
export function sectionLabel(name, lang) {
  if (lang !== "en") return name;
  const sec = CATALOG.find((s) => s.name === name);
  if (sec) return sec.en;
  return EN_SECTIONS[name] || name;
}

/** Kacheln eines Gangs in Anzeigesprache; gleiche Anzeigenamen ("Apple"/"Apples") nur einmal. */
export function catTiles(sec, lang) {
  const seen = new Set();
  return sec.items.filter((it) => {
    const k = catName(it, lang).toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Symbol für einen Artikel-/Zutatennamen (oder `fallback`, wenn nichts passt). */
export function itemIcon(text, fallback = "") {
  const m = ingMatchCat(text);
  return m ? m.icon : fallback;
}

/**
 * Symbole für eine Zutatenliste. Gematcht wird auf der DEUTSCHEN Zeile (der Katalog ist deutsch),
 * angezeigt wird die lokalisierte — beide sind 1:1, solange die Längen gleich sind (wie S3).
 */
export function ingredientIcons(display = [], german = []) {
  const src = german.length === display.length ? german : display;
  return display.map((_, i) => itemIcon(src[i]));
}

export function sectionIcon(name) {
  const sec = CATALOG.find((s) => s.name === name);
  if (sec) return sec.icon;
  if (name === "Aus Rezepten") return "🍳";
  return "🛒";
}
