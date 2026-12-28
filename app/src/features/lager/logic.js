// logic.js — PURE Lager-Logik (Vorrat + Kühlschrank), unit-getestet, kein DOM/DB.
// Vorrat (Section A): Artikel mit binärem on/off, gruppiert. Kühlschrank (Section B):
// Liste {name, menge}. getInStockNames() liefert die Namen, die die Einkaufsliste abzieht.

import { CATALOG, catName } from "../../data/catalog.js";

/** Default-Vorrat aus Projektwissen — alles startet als "vorhanden" (on:true). */
export const DEFAULT_PANTRY = [
  // Trockenwaren
  ...["Spaghetti", "Pasta (klein)", "Chinesische Nudeln", "Reis", "Couscous", "Bulgur",
    "Haferflocken", "Mehl (405)", "Roggenmehl", "Zucker", "Salz"].map((name) => ({ name, cat: "Trockenwaren" })),
  // Konserven
  ...["Rote Bohnen", "Kichererbsen", "Erbsen+Karotten", "Thunfisch", "Dosentomaten", "Kokosmilch"]
    .map((name) => ({ name, cat: "Konserven" })),
  // Gewürze
  ...["Pfeffer", "Paprikapulver", "Kreuzkümmel", "Curry", "Chiliflocken", "Rosmarin", "Muskatnuss", "Zimt"]
    .map((name) => ({ name, cat: "Gewürze" })),
  // Backzutaten / Sonstiges
  ...["Backpulver", "Hefe", "Mandeln"].map((name) => ({ name, cat: "Backzutaten" })),
  ...["Erdnussbutter", "Honig", "Öl"].map((name) => ({ name, cat: "Sonstiges" })),
].map((x) => ({ ...x, on: true }));

/* Englische Anzeigenamen der Standard-Artikel (D8). Gespeichert bleibt der deutsche Name, damit
   getInStockNames() weiter deutsche Rezeptzeilen trifft; eigene Artikel werden nie übersetzt. */
const PANTRY_EN = {
  "Spaghetti": "Spaghetti", "Pasta (klein)": "Pasta (small)", "Chinesische Nudeln": "Chinese noodles", "Reis": "Rice",
  "Couscous": "Couscous", "Bulgur": "Bulgur", "Haferflocken": "Rolled oats", "Mehl (405)": "Flour (type 405)",
  "Roggenmehl": "Rye flour", "Zucker": "Sugar", "Salz": "Salt", "Rote Bohnen": "Kidney beans", "Kichererbsen": "Chickpeas",
  "Erbsen+Karotten": "Peas & carrots", "Thunfisch": "Tuna", "Dosentomaten": "Canned tomatoes", "Kokosmilch": "Coconut milk",
  "Pfeffer": "Pepper", "Paprikapulver": "Paprika powder", "Kreuzkümmel": "Cumin", "Curry": "Curry", "Chiliflocken": "Chili flakes",
  "Rosmarin": "Rosemary", "Muskatnuss": "Nutmeg", "Zimt": "Cinnamon", "Backpulver": "Baking powder", "Hefe": "Yeast",
  "Mandeln": "Almonds", "Erdnussbutter": "Peanut butter", "Honig": "Honey", "Öl": "Oil",
};
const PANTRY_CAT_EN = { "Trockenwaren": "Dry goods", "Konserven": "Canned goods", "Gewürze": "Spices", "Backzutaten": "Baking", "Sonstiges": "Other" };

/** Englischer Anzeigename eines Standard-Artikels; eigene Artikel bleiben, wie sie getippt sind. */
export function pantryLabel(name) {
  return Object.prototype.hasOwnProperty.call(PANTRY_EN, name) ? PANTRY_EN[name] : name;
}
/** Anzeigename einer Vorrats-Gruppe; unbekannte (eigene) Gruppen bleiben wie eingegeben. */
export function pantryCatLabel(cat) {
  return Object.prototype.hasOwnProperty.call(PANTRY_CAT_EN, cat) ? PANTRY_CAT_EN[cat] : cat;
}

export const PANTRY_CATEGORIES = ["Trockenwaren", "Konserven", "Gewürze", "Backzutaten", "Sonstiges"];

/** Frische Pantry-Liste (Defaults), als neue Objekte (kein geteilter State). */
export function seedPantry() {
  return DEFAULT_PANTRY.map((x) => ({ ...x }));
}

const norm = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();

/** Vorrats-Artikel an/aus schalten (immutabel). */
export function togglePantry(pantry, name) {
  return pantry.map((p) => (norm(p.name) === norm(name) ? { ...p, on: !p.on } : p));
}

/** Eigenen Vorrats-Artikel hinzufügen (Duplikat → unverändert). */
export function addPantryItem(pantry, name, cat) {
  name = (name || "").trim();
  if (!name) return pantry;
  if (pantry.some((p) => norm(p.name) === norm(name))) return pantry;
  return [...pantry, { name, cat: cat || "Sonstiges", on: true, custom: true }];
}

export function removePantryItem(pantry, name) {
  return pantry.filter((p) => norm(p.name) !== norm(name));
}

/** Pantry nach Kategorie gruppieren (Anzeige-Reihenfolge PANTRY_CATEGORIES). */
export function groupPantry(pantry) {
  const cats = [...new Set([...PANTRY_CATEGORIES, ...pantry.map((p) => p.cat)])];
  return cats
    .map((cat) => ({ cat, items: pantry.filter((p) => p.cat === cat) }))
    .filter((g) => g.items.length);
}

/* ---------- Kühlschrank ---------- */

/** Englischer Katalogname → deutscher Name (gespeichert wird kanonisch Deutsch); alles andere bleibt. */
export function germanFridgeName(name) {
  const n = (name || "").trim();
  const k = norm(n);
  for (const sec of CATALOG) for (const it of sec.items || []) if (it.en && norm(it.en) === k) return it.name;
  return n;
}

/** Anzeigename eines Kühlschrank-Eintrags (Katalog und Standard-Vorrat englisch, sonst wie gespeichert). */
export function fridgeLabel(name) {
  const k = norm(germanFridgeName(name));
  for (const sec of CATALOG) for (const it of sec.items || []) if (norm(it.name) === k) return catName(it);
  return name;
}

/** Gleicher Artikel? Vergleicht den deutschen Namen (alte englische Zeilen zählen mit). */
export function sameFridgeName(a, b) {
  return norm(germanFridgeName(a)) === norm(germanFridgeName(b));
}

/** Frischware-Eintrag hinzufügen/aktualisieren (Dedup auf Namen, neue Menge gewinnt).
 *  icon optional (D1: Katalog-Symbol). Bei Dedup gewinnt ein neues Icon, sonst bleibt das alte.
 *  added (#323): Tag des Einräumens (JJJJ-MM-TT) für „Use soon“; ein vorhandenes Datum bleibt: so ändert man auch
 *  nur die Menge. Neu Gekauftes bekommt es in stockFridge. */
export function addFridgeItem(fridge, name, menge = "", icon = "", added = "") {
  name = germanFridgeName(name);
  if (!name) return fridge;
  const i = fridge.findIndex((f) => sameFridgeName(f.name, name));
  if (i >= 0) {
    const out = fridge.slice();
    // alte englische Zeile wird dabei auf den deutschen Namen migriert
    out[i] = { ...out[i], name: germanFridgeName(out[i].name), menge: menge || out[i].menge, icon: icon || out[i].icon, ...(!out[i].added && added && { added }) };
    return out;
  }
  return [...fridge, { name, menge, icon, ...(added && { added }) }];
}

export function removeFridgeItem(fridge, name) {
  return fridge.filter((f) => !sameFridgeName(f.name, name));
}

/** „Used up?“ nach dem Kochen (#323): Artikel herausnehmen → { fridge, taken: [{ item, at }] }; taken braucht putBack. */
export function takeOut(fridge, names) {
  const gone = (f) => names.some((n) => sameFridgeName(n, f.name));
  return { fridge: fridge.filter((f) => !gone(f)), taken: fridge.flatMap((item, at) => (gone(item) ? [{ item, at }] : [])) };
}

/** Herausnehmen rückgängig, an der alten Stelle; was inzwischen neu eingeräumt wurde, bleibt, wie es ist. */
export function putBack(fridge, taken) {
  const out = fridge.slice();
  for (const { item, at } of taken) if (!fridge.some((f) => sameFridgeName(f.name, item.name))) out.splice(at, 0, item);
  return out;
}

/** Mehrere erkannte Artikel (aus dem Scan) zusammenführen. items = [{name, menge}]. */
export function mergeFridge(fridge, items, added = "") {
  let out = fridge.slice();
  for (const it of items || []) out = addFridgeItem(out, it.name, it.menge || "", it.icon || "", added);
  return out;
}

/* ---------- Einkaufslisten-Integration ---------- */

const MENGE_MAX = 80; // so viel nimmt die Umzugsdatei mit (moveFile.js)

/**
 * QW-5: Gekauftes einräumen. Ist noch ein Rest da, kommt die neue Menge dazu („200g + 500g“) statt ihn zu ersetzen.
 * → { fridge, changes: [{ before, after }] }; changes braucht unstockFridge für „Rückgängig“.
 */
export function stockFridge(fridge, items, added = "") {
  let out = fridge;
  for (const it of items) {
    const old = out.find((f) => sameFridgeName(f.name, it.name))?.menge;
    const sum = old && it.menge ? `${old} + ${it.menge}` : it.menge;
    const prev = out;
    out = addFridgeItem(out, it.name, sum.length > MENGE_MAX ? it.menge : sum, it.icon);
    if (added) out = out.map((f) => (prev.includes(f) ? f : { ...f, added })); // nur die eben geänderte Zeile
  }
  const changes = out.filter((f) => !fridge.includes(f))
    .map((after) => ({ before: fridge.find((f) => sameFridgeName(f.name, after.name)) || null, after }));
  return { fridge: out, changes };
}

/** Einräumen rückgängig; was seither im Lager geändert oder verbraucht wurde, bleibt, wie es ist. */
export function unstockFridge(fridge, changes) {
  return fridge.flatMap((f) => {
    const c = changes.find(({ after }) => after.name === f.name && after.menge === f.menge);
    if (!c) return [f];
    return c.before ? [c.before] : [];
  });
}

/** Namen, die als "vorhanden" gelten (Vorrat on + alles im Kühlschrank). */
export function getInStockNames(pantry, fridge) {
  const names = [];
  for (const p of pantry || []) if (p.on) names.push(p.name);
  for (const f of fridge || []) names.push(germanFridgeName(f.name));
  return names;
}
