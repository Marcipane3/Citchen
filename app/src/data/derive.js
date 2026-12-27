// derive.js — Deterministische In-Memory-Sichten auf das flache v3-Schema.
// NICHTS hiervon wird in rezepte.json zurückgeschrieben — die Datei bleibt v3-flach.
// Hier leben: Zeit-Parsing, strukturierte Tipps, Zutaten-Parsing (Mengen/Einheiten/🛒),
// Portionsskalierung und die tags-Sicht für Filter/Planer.

/* ---------- Zeit ---------- */

// Zahl: „1 1/2“, „1/2“, „1 ½“, „½“, „1,5“, „12“. Danach optional ein Bereich („12–15“): es zählt die Obergrenze.
const NUM = "(?:\\d+\\s+)?\\d+\\/\\d+|(?:\\d+\\s*)?[½¼¾]|\\d+(?:[.,]\\d+)?";
const RANGE = `(${NUM})\\s*(?:[–\\-]\\s*(${NUM})\\s*)?`;
// Einheiten nur als ganzes Wort (BH-21: „2 Hähnchen“ sind keine Stunden, „5 Minzblätter“ keine Minuten).
// Das kurze „h“ gilt nur klein. Minuten auch spanisch/dänisch: eigene Rezepte können in jeder Sprache stehen.
const MIN = "(?:MIN|[Mm]in(?:uten?|utes?|utos?|ut|utters?|s)?)(?!\\p{L})";
const HOUR = "(?:STD|[Ss]td|[Ss]tunden?|[Hh]ours?|[Hh]rs?|h)(?!\\p{L})";
const HOUR_MIN_RE = new RegExp(`${RANGE}${HOUR}\\.?\\s*(?:(?:und|and)\\s+)?(\\d+)\\s*${MIN}`, "u");
const MIN_RE = new RegExp(RANGE + MIN, "u");
const HOUR_RE = new RegExp(RANGE + HOUR, "u");
const GLYPH = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

function timeNumber(s) {
  let m = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/);
  // „1/2“, „3/4“ ist ein Bruch; „10/15 Min“ meint 10 bis 15.
  if (m) return Number(m[2]) < Number(m[3]) && Number(m[3]) <= 4 ? Number(m[1] || 0) + Number(m[2]) / Number(m[3]) : Number(m[3]);
  m = s.match(/^(\d*)\s*([½¼¾])$/);
  return m ? Number(m[1] || 0) + GLYPH[m[2]] : parseFloat(s.replace(",", "."));
}

/**
 * Minuten aus Freitext lesen: "12–15 Min" -> 15, "2 Std" -> 120, "1 h 30 Min" -> 90, sonst null.
 * Stehen Stunden und Minuten nicht direkt nebeneinander, zählt wie bisher die erste Minutenangabe.
 */
export function parseMinutes(text) {
  if (!text) return null;
  const s = String(text);
  const upper = (m) => timeNumber(m[2] || m[1]);
  const min = s.match(MIN_RE);
  let both = min && s.match(HOUR_MIN_RE);
  if (both && both.index > min.index) both = null; // „10 Min anbraten, dann 1 h 30 Min schmoren“: die erste Angabe zählt
  const hour = both || min ? null : s.match(HOUR_RE);
  const n = both ? upper(both) * 60 + Number(both[3]) : min ? upper(min) : hour ? upper(hour) * 60 : 0;
  return Math.round(n) || null;
}

/** Anzeige der Zeitangabe: "35 Min" -> "35 min", "24 Std" -> "24 h". Gespeicherter Wert bleibt unverändert. */
export function formatTime(text) {
  if (text == null) return "";
  return String(text).replace(/\bMin\b/g, "min").replace(/\bStd\b/g, "h");
}

/** Gesamtminuten eines Rezepts: totalTime (Zahl) bevorzugt, sonst aus time-String. */
export function getTotalMinutes(r) {
  if (typeof r.totalTime === "number" && Number.isFinite(r.totalTime)) return r.totalTime;
  return parseMinutes(r.time);
}

/* ---------- Tags-Sicht (02_DATA_SCHEMA §4) ---------- */

/** Strukturierte tags-Sicht aus den flachen v3-Feldern. */
export function getTags(r) {
  return {
    effort: r.effort || null,                 // "alltag" | "besonders" | null
    cuisine: r.cuisine || null,
    mealPrep: r.mealPrep === true,
    toTry: r.toTry === true,
    season: r.season ? [r.season] : [],
    free: Array.isArray(r.tags) ? r.tags : [], // freie v3-Schlagworte
  };
}

/* ---------- Strukturierte Tipps (02_DATA_SCHEMA §3) ---------- */

// Labels, die in den Bestandsdaten vorkommen ("Topping: … Swap: … Alltags-Upgrade: … Technik: …"),
// und dieselben auf Englisch (#196: "Everyday upgrade: … Technique: …")
const TIPP_LABELS = [
  { key: "toppings", re: /^Toppings?$/i },
  { key: "variationen", re: /^(Swaps?|Variante|Variation(en|s)?)$/i },
  { key: "alltagsUpgrade", re: /^(Alltags[- ]?|Everyday )Upgrade$/i },
  { key: "technik", re: /^(Technik|Technique)$/i },
];

/**
 * Zerlegt den tips-String in eine strukturierte Sicht:
 * { toppings: [], variationen: [], alltagsUpgrade: "", technik: "", rest: "", raw: "" }
 * Best-effort: unbekannte/unlabelte Teile landen in rest (Anzeige-Fallback).
 */
export function parseTipps(tips) {
  const out = { toppings: [], variationen: [], alltagsUpgrade: "", technik: "", rest: "", raw: tips || "" };
  if (!tips || typeof tips !== "string") return out;

  // Segmente an "Label:" Grenzen schneiden. Label = 1–2 Wörter vor einem Doppelpunkt.
  const re = /(?:^|(?<=[.!?])\s+)(Everyday upgrade|[A-ZÄÖÜ][\wÄÖÜäöüß-]*(?:[- ][A-ZÄÖÜ][\wÄÖÜäöüß-]*)?):\s*/g;
  const segments = [];
  let lastLabel = null, lastIndex = 0, m;
  while ((m = re.exec(tips)) !== null) {
    if (m.index > lastIndex) segments.push({ label: lastLabel, text: tips.slice(lastIndex, m.index).trim() });
    lastLabel = m[1];
    lastIndex = re.lastIndex;
  }
  segments.push({ label: lastLabel, text: tips.slice(lastIndex).trim() });

  const restParts = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const hit = seg.label && TIPP_LABELS.find((l) => l.re.test(seg.label));
    if (!hit) {
      restParts.push(seg.label ? `${seg.label}: ${seg.text}` : seg.text);
    } else if (hit.key === "toppings" || hit.key === "variationen") {
      out[hit.key].push(seg.text);
    } else {
      out[hit.key] = out[hit.key] ? out[hit.key] + " " + seg.text : seg.text;
    }
  }
  out.rest = restParts.join(" ").trim();
  return out;
}

/** true, wenn parseTipps mindestens ein strukturiertes Feld gefüllt hat. */
export function hasStructuredTipps(parsed) {
  return parsed.toppings.length > 0 || parsed.variationen.length > 0 ||
    !!parsed.alltagsUpgrade || !!parsed.technik;
}

/* ---------- Zutaten: Parsing, 🛒, Skalierung ---------- */

// Einheiten, die direkt an der Zahl oder mit Leerzeichen folgen können.
const UNITS = [
  "kg", "g", "ml", "l", "Liter", "EL", "TL", "Pck\\.?", "Päckchen", "Prise[n]?", "Dose[n]?",
  "Bund", "Zehe[n]?", "Stück", "Scheibe[n]?", "Tasse[n]?", "Becher", "Glas", "Würfel",
  "cm", "Daumen", // v2.15.3 (TW-13): „2 cm Ingwer“ → Artikel „Ingwer“, nicht „cm Ingwer“
];
const UNIT_RE = new RegExp(`^(${UNITS.join("|")})\\b\\.?`, "i");
// #237: englische Einheiten. Nur wenn danach noch ein Name kommt: „3 cloves“ sind Nelken, „3 cloves garlic“ Zehen.
const UNIT_EN_RE = /^(tsps?|teaspoons?|tbsps?|tablespoons?|cups?|pinch(?:es)?|packets?|cans?|cloves?|slices?|bunch(?:es)?|pieces?|jars?|tubs?|cubes?|lit(?:er|re)s?|oz|ounces?|lbs?|pounds?(?!\s+cakes?\b))\b\.?(\s+of)?(?=\s+(?:\([^)]*\)\s*)?\p{L})/iu;
/** Hat die Zeile ihre Einheit auf Englisch? */
export const isEnglishUnit = (unit) => UNIT_EN_RE.test(`${unit} x`);

const FRACTIONS = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };

// #246: „1.000“ / „1,000“ g oder ml sind tausend, nicht eins. Bei kg, l und Zählmengen bleibt der Punkt ein
// Dezimalpunkt („1.500 kg“ = anderthalb Kilo); „0.125“ ist nie eine Tausenderzahl.
const THOUSANDS = /^[1-9]\d{0,2}([.,])\d{3}$/;
/** Mengen-Text ohne Tausenderpunkt, wenn er bei dieser Einheit einer ist; sonst unverändert. */
export function plainThousands(amount, unit) {
  return typeof amount === "string" && /^(g|ml)$/i.test(unit || "") && THOUSANDS.test(amount.trim())
    ? amount.trim().replace(/[.,]/, "") : amount;
}

const AMOUNT = "(?:\\d+\\s+)?\\d+\\/[1-9]\\d*|(?:\\d+\\s*)?[½¼¾⅓⅔⅛]|\\d+(?:[.,]\\d+)?";
const AMOUNT_RE = new RegExp(`^(${AMOUNT})\\s*(?:(?:[–-]|to(?=\\s+\\d))\\s*(${AMOUNT}))?\\s*`);

function parseAmountToken(s) {
  // "1,5" | "1.5" | "400" | "½" | "1 ½"
  s = s.trim();
  let m = s.match(/^(?:(\d+)\s+)?(\d+)\/(\d+)$/); // „1/2“, „1 1/2“
  if (m) return Number(m[3]) ? Number(m[1] || 0) + Number(m[2]) / Number(m[3]) : null;
  m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/);
  if (m) return parseInt(m[1], 10) + FRACTIONS[m[2]];
  if (FRACTIONS[s] !== undefined) return FRACTIONS[s];
  m = s.match(/^(\d+(?:[.,]\d+)?)$/);
  if (m) return parseFloat(m[1].replace(",", "."));
  return null;
}

/**
 * Zerlegt eine Zutaten-Zeile (Freitext) in:
 * { raw, group, amount, amountHigh, unit, item, toBuy, optional }
 * - group:  "Teig" | "Belag" | "Streusel" | … (Prefix "Xyz: …"), sonst null
 * - amount: Zahl oder null (z.B. "Salz, Pfeffer, Öl" -> null)
 * - amountHigh: bei Bereichen "2–3 EL" die Obergrenze, sonst null
 * - of:     nur bei „1 pinch of salt“: das „of“ steht nicht in item, bleibt aber für die Anzeige erhalten
 * - toBuy:  true, wenn 🛒-Marker (SCHEMA.md-Konvention: nicht im Vorrat)
 */
export function parseIngredient(raw) {
  const out = {
    raw, group: null, amount: null, amountHigh: null, unit: null,
    item: "", toBuy: /🛒/.test(raw), optional: /\boptional\b/i.test(raw),
  };
  let s = raw.replace(/🛒/g, "").trim();

  // Gruppen-Prefix "Teig: 300g Mehl"
  const g = s.match(/^(\p{Lu}[\p{L}\d_-]{1,20}):\s+(.*)$/u);
  if (g) { out.group = g[1]; s = g[2]; }

  // Menge (inkl. Bereich "12–15", Bruch "½", Komma "1,5")
  s = s.replace(/^(\d+)-(?=\d+\/[1-9])/, "$1 "); // amerikanisch „1-1/2 cups“ = anderthalb, kein Bereich
  const a = s.match(AMOUNT_RE);
  if (a && a[0].trim()) {
    out.amount = parseAmountToken(a[1]);
    if (a[2]) out.amountHigh = parseAmountToken(a[2]);
    s = s.slice(a[0].length);
    // Einheit direkt nach der Zahl ("400g", "2 EL")
    const u = s.match(UNIT_EN_RE) || s.match(UNIT_RE);
    if (u) {
      out.unit = /^(l|lit(er|re)s?)$/i.test(u[1]) ? "l" : u[1].replace(/\.$/, ""); // R3.1: „Liter“/„L“ → l
      if (/\sof$/i.test(u[0])) out.of = true;
      s = s.slice(u[0].length).trim();
      out.amount = parseAmountToken(plainThousands(a[1], out.unit));
      if (a[2]) out.amountHigh = parseAmountToken(plainThousands(a[2], out.unit));
    }
  }
  out.item = s.trim();
  return out;
}

const METRIC_UNITS = /^(kg|g|ml|l)$/i;

function fmtAmount(n, { metric = false } = {}) {
  if (n === null || n === undefined) return "";
  if (!metric) {
    // Stück-Mengen: Brüche sind küchenüblich ("½ Zwiebel", "1 ½ Zehen")
    const whole = Math.floor(n + 1e-9);
    const frac = n - whole;
    const fracStr = Object.entries(FRACTIONS).find(([, v]) => Math.abs(v - frac) < 0.01);
    if (fracStr && frac > 0.01) return (whole ? whole + " " : "") + fracStr[0];
  }
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return String(Math.round(n * 100) / 100);
}

/**
 * Skaliert eine Zutaten-Zeile um factor und gibt den neuen Anzeige-String zurück.
 * Zeilen ohne erkennbare Menge bleiben unverändert ("Salz, Pfeffer, Öl").
 * Auch eingebettete Mengen in Klammern etc. werden NICHT angefasst — nur die führende Menge.
 */
export function scaleIngredient(raw, factor, round = (n) => n) {
  const p = parseIngredient(raw);
  if (p.amount === null || /^(?:%|-\p{L})/u.test(p.item)) return raw; // „70% chocolate“, „7-spice“: keine Menge
  const metric = p.unit !== null && METRIC_UNITS.test(p.unit);
  const lead = fmtAmount(round(p.amount * factor, p.unit), { metric }) +
    (p.amountHigh !== null ? "–" + fmtAmount(round(p.amountHigh * factor, p.unit), { metric }) : "");
  const unitPart = p.unit ? (METRIC_UNITS.test(p.unit) ? p.unit : " " + p.unit) + (p.of ? " of" : "") : "";
  const groupPart = p.group ? p.group + ": " : "";
  const buyPart = p.toBuy ? " 🛒" : "";
  // 🛒 stand evtl. mitten im String — wir hängen ihn normiert ans Ende (Konvention laut SCHEMA.md)
  const item = p.item ? " " + p.item : "";
  return `${groupPart}${lead}${unitPart}${item}${buyPart}`.replace(/\s+/g, " ").trim();
}

// „, 1 egg“, „ and 2 tbsp water“, „ or 2 shallots“: hier beginnt die nächste Menge. Nicht in Klammern.
const NEXT_AMOUNT = /(\s*,\s+|\s+(?:and|und|or|oder|plus)\s+|\s*[+&]\s*)(?=[\d½¼¾⅓⅔⅛])(?![^(]*\))/iu;
const LINE_PREFIX = /^[^\d:,()½¼¾⅓⅔⅛]{2,40}:\s+(?=[\d½¼¾⅓⅔⅛])/u;
const SIZE_NOTE = /^[^\p{L}°%]*(?:cm|mm|inch(?:es)?|min(?:utes?|uten)?|days?|hours?|°)(?!\p{L})/iu;

/** So genau, wie man in der Küche misst: ab 10 g oder ml ganze Zahlen, sonst Viertel; ⅓ und ⅛ aus dem Rezept bleiben. */
function kitchenRound(n, unit) {
  if (/^(?:g|ml)$/i.test(unit || "")) return n >= 10 ? Math.round(n) : n;
  if (/^(?:kg|l)$/i.test(unit || "") || Object.values(FRACTIONS).some((f) => Math.abs(n - Math.floor(n) - f) < 0.01)) return n;
  return Math.max(0.25, Math.round(n * 4) / 4);
}

/** Eine ganze Zeile zum Anzeigen skalieren, auch mit mehreren Mengen: „Dough: 125g flour, 125g butter, 1 egg“. */
export function scaleLine(raw, factor) {
  const prefix = (raw.match(LINE_PREFIX) || [""])[0];
  return prefix + raw.slice(prefix.length).split(NEXT_AMOUNT)
    .map((x, i) => {
      if (i % 2 || (i && SIZE_NOTE.test(x))) return x;
      const cart = (x + " 🛒").indexOf(" 🛒"); // die Marke bleibt an ihrer Zutat
      return scaleIngredient(x.slice(0, cart), factor, kitchenRound) + x.slice(cart);
    }).join("");
}

/**
 * Portionsfaktor aus servings-String ableiten: "~4" -> 4, "12 Stücke" -> 12.
 * Nicht-numerische Angaben ("1 Zucchini, 2 Paprika") -> null (Scaler zeigt dann nur Faktor).
 */
export function parseServings(servings) {
  if (typeof servings === "number") return servings;
  if (!servings) return null;
  const m = String(servings).match(/(\d+)/);
  return m ? parseInt(m[1], 10) : null;
}
