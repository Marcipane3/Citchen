// ingredientLine.js — R4.2: Editor-Zeile { amount, unit, name } ⇄ Zutaten-Zeile. Neue Zeilen sind englisch
// ("2 tbsp sugar", E2 #196); Zeilen von früher behalten beim Bearbeiten ihre Schreibweise („2 EL Zucker“, „1,5kg“).
// Pur, ohne DOM. Gespeichert wird weiter nur der Text in `ingredients[]` (SCHEMA.md); dieses Modul ist
// die eine Stelle, die Zeile ⇄ Teile übersetzt. Einheiten kommen aus units.js (keine zweite Tabelle).
import { parseIngredient, plainThousands, isEnglishUnit } from "./derive.js";
import { UNITS, unitFromText, unitLabel } from "./units.js";

const FRACTIONS = { 0.5: "½", 0.25: "¼", 0.75: "¾", 0.125: "⅛" };
const METRIC = new Set(["g", "kg", "ml", "l"]);
const ATTACHED = /^(g|kg|ml|l)$/; // „400g“, aber „1 liter“

const UNI = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅛": 0.125, "⅓": 1 / 3, "⅔": 2 / 3 };
const UNI_CHARS = Object.keys(UNI).join("");
const PLAIN = /^\d+(?:[.,]\d+)?$/;
const FRAC = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/;
const UNIFRAC = new RegExp("^(?:(\\d+)\\s*)?([" + UNI_CHARS + "])$");

// Nur ein *ganzer* Text, der eine Zahl ist (2, 1,5, 1/2, 1 1/2, ½, 1 ½), wird zur Zahl; sonst null.
function parseAmount(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (PLAIN.test(s)) return parseFloat(s.replace(",", "."));
  let m = FRAC.exec(s);
  if (m) return Number(m[2]) && Number(m[3]) ? Number(m[1] || 0) + Number(m[2]) / Number(m[3]) : null;
  m = UNIFRAC.exec(s);
  return m ? Number(m[1] || 0) + UNI[m[2]] : null;
}

function toNumber(v) {
  const n = parseAmount(v);
  return n !== null && n > 0 ? n : null;
}

// Mengen-Text, der keine positive Zahl ist (2-3, ca. 2, 0): bleibt wörtlich in der Zeile, nichts wird abgeschnitten.
function verbatimAmount(v) {
  if (typeof v !== "string") return "";
  const s = v.trim();
  return s && toNumber(s) === null ? s : "";
}

// Gleiche Schreibweise wie derive.js (fmtAmount): Brüche bei Zähl-Einheiten. `comma`: die Zeile hatte ein Dezimalkomma.
function fmt(n, metric, comma) {
  if (!metric) {
    const whole = Math.floor(n + 1e-9);
    const frac = n - whole;
    const key = Object.keys(FRACTIONS).find((k) => Math.abs(k - frac) < 0.01);
    if (key && frac > 0.01) return (whole ? whole + " " : "") + FRACTIONS[key];
  }
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  const s = String(Math.round(n * 100) / 100);
  return comma ? s.replace(".", ",") : s;
}

/**
 * Einheit für die Zeile. `written` ist, wie sie in der bearbeiteten Zeile stand: { unit, amount, of, comma }.
 * Das bleibt, solange die Einheit dieselbe ist; ein englisches Zählwort richtet sich nach der neuen Menge.
 */
function unitText(id, amount, written) {
  const was = written && unitFromText(written.unit) === id ? written : null;
  if (!was) return unitLabel(id, "en", amount ?? 1);
  const word = was.amount === amount || !isEnglishUnit(was.unit) ? was.unit : unitLabel(id, "en", amount ?? 1);
  return word + (was.of ? " of" : "");
}

const str = (v) => (typeof v === "string" ? v.trim() : "");

/** Editor-Teile → Zeile. `{ free }` gibt den Text unverändert zurück. Leer → "". */
export function composeLine(parts) {
  const p = parts && typeof parts === "object" ? parts : {};
  if (typeof p.free === "string") return p.free;
  const name = str(p.name);
  const raw = str(p.unit);
  const id = raw ? unitFromText(raw) : null;
  const amount = toNumber(plainThousands(p.amount, id));
  const verbatim = amount === null ? verbatimAmount(p.amount) : "";
  const max = toNumber(p.amountMax);
  const high = amount !== null && max !== null && max > amount ? max : null;
  const unit = id ? unitText(id, high ?? amount, p.written) : raw;
  let lead = "";
  if (amount !== null) {
    const metric = !!id && METRIC.has(id);
    const comma = !!(p.written && p.written.comma);
    lead = fmt(amount, metric, comma) + (high !== null ? "–" + fmt(high, metric, comma) : "");
    if (unit) lead += ATTACHED.test(unit) ? unit : " " + unit;
  } else if (verbatim) {
    lead = verbatim + (unit ? " " + unit : "");
  } else if (unit) lead = unit;
  const group = str(p.group);
  const optional = p.optional && !/\boptional\b/i.test(name) ? "optional" : "";
  const line = [lead, name, optional].filter(Boolean).join(" ");
  const withGroup = group && line ? group + ": " + line : line;
  return p.buy && withGroup ? withGroup + " 🛒" : withGroup;
}

// Zeilen ohne Menge, die erkennbar mehr als einen Namen / eine Angabe enthalten → Freitext.
const LOOSE = /,|\bnach\b|\betwas\b|\bund\b|\boder\b|\bevtl|\bn\.\s?b\b|\bje\b|\band\b|\bor\b|\beach\b|\bto taste\b|\bsome\b|\(/i;

/**
 * Zeile → Editor-Teile für die Vorbelegung. Nur wenn compose(split(zeile)) exakt dieselbe Zeile
 * ergibt, sonst `{ free: zeile }` (keine verlustbehaftete Vermutung).
 */
export function splitLineParts(line) {
  if (typeof line !== "string") return { free: "" };
  const p = parseIngredient(line);
  const unit = p.unit ? unitFromText(p.unit) : null;
  if ((p.unit && !unit) || !p.item || (p.amount === null && (p.group || LOOSE.test(p.item)))) return { free: line };
  if (p.group && LOOSE.test(p.item)) return { free: line };
  const parts = {
    amount: p.amount, amountMax: p.amountHigh, unit, name: p.item,
    group: p.group, optional: p.optional, buy: p.toBuy,
    written: { unit: p.unit, amount: p.amountHigh ?? p.amount, of: !!p.of, comma: /^[^\p{L}]*\d,\d/u.test(p.group ? line.slice(line.indexOf(":") + 1) : line) },
  };
  return composeLine(parts) === line ? parts : { free: line };
}
