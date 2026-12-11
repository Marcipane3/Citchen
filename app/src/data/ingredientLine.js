// ingredientLine.js — R4.2: Editor-Zeile { amount, unit, name } ⇄ kanonische deutsche Zutaten-Zeile.
// Pur, ohne DOM. Gespeichert wird weiter nur der Text in `ingredients[]` (SCHEMA.md); dieses Modul ist
// die eine Stelle, die Zeile ⇄ Teile übersetzt. Einheiten kommen aus units.js (keine zweite Tabelle).
import { parseIngredient } from "./derive.js";
import { UNITS, unitFromText } from "./units.js";

const FRACTIONS = { 0.5: "½", 0.25: "¼", 0.75: "¾", 0.125: "⅛" };
const METRIC = new Set(["g", "kg", "ml", "l"]);

function toNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== "string") return null;
  const n = parseFloat(v.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Gleiche Schreibweise wie derive.js (fmtAmount): Brüche bei Zähl-Einheiten, Komma statt Punkt.
function fmt(n, metric) {
  if (!metric) {
    const whole = Math.floor(n + 1e-9);
    const frac = n - whole;
    const key = Object.keys(FRACTIONS).find((k) => Math.abs(k - frac) < 0.01);
    if (key && frac > 0.01) return (whole ? whole + " " : "") + FRACTIONS[key];
  }
  if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

const str = (v) => (typeof v === "string" ? v.trim() : "");

/** Editor-Teile → deutsche Zeile. `{ free }` gibt den Text unverändert zurück. Leer → "". */
export function composeLine(parts) {
  const p = parts && typeof parts === "object" ? parts : {};
  if (typeof p.free === "string") return p.free;
  const name = str(p.name);
  const amount = toNumber(p.amount);
  const raw = str(p.unit);
  const id = raw ? unitFromText(raw) : null;
  const unit = id ? UNITS[id].names.de : raw;
  let lead = "";
  if (amount !== null) {
    const metric = !!id && METRIC.has(id);
    const max = toNumber(p.amountMax);
    lead = fmt(amount, metric) + (max !== null && max > amount ? "–" + fmt(max, metric) : "");
    if (unit) lead += metric ? unit : " " + unit;
  } else if (unit) lead = unit;
  const group = str(p.group);
  const optional = p.optional && !/\boptional\b/i.test(name) ? "optional" : "";
  const line = [lead, name, optional].filter(Boolean).join(" ");
  const withGroup = group && line ? group + ": " + line : line;
  return p.buy && withGroup ? withGroup + " 🛒" : withGroup;
}

// Zeilen ohne Menge, die erkennbar mehr als einen Namen / eine Angabe enthalten → Freitext.
const LOOSE = /,|\bnach\b|\betwas\b|\bund\b|\boder\b|\bevtl|\bn\.\s?b\b|\bje\b|\(/i;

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
  };
  return composeLine(parts) === line ? parts : { free: line };
}
