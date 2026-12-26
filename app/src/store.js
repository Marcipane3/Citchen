// store.js — In-Memory-Zustand + Mutations-Aktionen.
//
// `state.recipes` ist die ANZEIGE-Sicht: die gespeicherten Rezepte plus abgeleitete `items[]`. Alle Views
// lesen diese Sicht. Die GESPEICHERTE Sammlung lebt privat in `stored` und ist die EINZIGE Quelle für
// Persistenz (IndexedDB/Drive) und Mutationen: was nur für die Anzeige abgeleitet ist, wird nie geschrieben.

import * as sync from "./data/sync.js";
import { makeIdFactory, withDefaults, validateRecipe, withoutBadItems, withOwnership, ORIGIN_USER } from "./data/schema.js";
import { toEnglishAll } from "./data/englishStarters.js";
import { sameCollection, sameRecipes } from "./data/recipeMerge.js";
import { planImport } from "./data/recipeImport.js";
import { withItems } from "./data/items.js";

export const state = {
  recipes: [],      // Anzeige-Sicht — Views lesen NUR das
  meta: null,
  signedIn: false,
};

let stored = [];           // wie gespeichert (Persistenz + Mutationen)
let itemIndex = null;      // Zutaten-Stamm-Index (buildIndex) — null, solange der Stamm nicht geladen ist

const listeners = new Set();
export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { for (const fn of listeners) fn(state); }

// items[] (R3.2) wird nur für die Anzeige-Sicht abgeleitet: stored, Speicher und Drive bleiben unberührt,
// ein Start macht die Sammlung also nie „dirty“ und löst keinen Drive-Schreibvorgang aus.
function recomputeView() {
  state.recipes = itemIndex ? stored.map((r) => withItems(r, itemIndex)) : stored;
}

/** Zutaten-Stamm-Index setzen (nach dem Laden der Stamm-Datei) und die Sicht neu ableiten. */
export function setItemIndex(index) {
  itemIndex = index || null;
  recomputeView();
  emit();
}

/** Aktueller Zutaten-Stamm-Index (oder null, solange er nicht geladen ist). */
export function getItemIndex() { return itemIndex; }

export function setRecipes(recipes, meta) {
  stored = recipes;
  if (meta) state.meta = meta;
  recomputeView();
  emit();
}

export function setSignedIn(v) { state.signedIn = v; emit(); }

/**
 * Ergebnis eines Hintergrund-Abgleichs übernehmen (Start, Anmelden, zurück in die App, Einstellungen).
 * Steht noch eine eigene Speicherung aus, bringt DIESE den maßgeblichen Stand — dann nichts tun,
 * sonst flackert eine gerade gemachte Änderung kurz weg. Verglichen wird auch ohne `changed`: vielleicht hat ein
 * anderes Fenster geholt, was dieses noch nicht zeigt (#293).
 */
export function applySynced(res) {
  if (!res) return;
  if (res.meta) state.meta = res.meta;
  if (res.recipes && pendingSaves === 0 && (res.changed || !sameRecipes(res.recipes, stored))) setRecipes(res.recipes, res.meta);
}

/** Anzeige-Rezept (mit abgeleiteten `items`) per id. */
export function getRecipe(id) { return state.recipes.find((r) => r.id === id); }

/** Alle Rezepte, wie sie gespeichert sind (Kopie der Liste) — für Exporte und zum Bearbeiten, nie state.recipes. */
export function getStoredRecipes() { return stored.slice(); }
export function getStoredRecipe(id) { return stored.find((r) => r.id === id); }

/**
 * Persistiert eine ÄNDERUNG an der gespeicherten Sammlung (v2.15.1): change(rezepte) wird in
 * der Sync-Warteschlange auf den aktuellen lokalen Stand angewendet, dann mit Drive abgeglichen.
 * Der Speicher wurde vorher schon optimistisch geändert; sobald keine Speicherung mehr aussteht,
 * übernimmt er den maßgeblichen Stand (inkl. dessen, was Drive mitbrachte, z. B. Claudes Rezept).
 */
let pendingSaves = 0;
let saveChange = (change, opts) => sync.saveChange(change, opts);
/** Nur für Tests: Speicher-Warteschlange durch einen Fake ersetzen (null = echte). */
export function setSaveChangeForTest(fn) { saveChange = fn || ((change, opts) => sync.saveChange(change, opts)); }
async function persist(change, { before, ...opts } = {}) {
  pendingSaves++;
  let res;
  try {
    if (before) await before(); // zählt schon als ausstehend: der Bildschirm zeigt die Änderung bereits
    res = await saveChange(change, opts);
  }
  finally { pendingSaves--; }
  state.meta = { ...(state.meta || {}), ...res.meta };
  if (pendingSaves === 0 && res.recipes && !sameCollection(res.recipes, stored)) {
    stored = res.recipes;
    recomputeView();
    emit();
  }
}

/**
 * Einzelnes Rezept ändern: fn(recipe) mutiert eine Kopie des GESPEICHERTEN Objekts;
 * danach speichern (onStored wie bei addRecipe). Das Bearbeiten-Formular öffnet deshalb getStoredRecipe(id), nie die Anzeige-Sicht.
 */
export async function updateRecipe(id, fn, { onStored } = {}) {
  const idx = stored.findIndex((r) => r.id === id);
  if (idx < 0) throw new Error("Recipe not found: " + id);
  // origin/forkedFrom setzt nie fn(), nur die Regel (#72, R6.1 #142): Inhalt eines Grundrezepts geändert →
  // eigene Version. Ein kaputter Wert (null, Zahl …) fällt weg, sonst scheiterte jede Bearbeitung.
  const edit = (r) => {
    const c = { ...withoutBadItems(r) };
    fn(c);
    return withOwnership(r, c);
  };
  const copy = withoutBadItems(edit(stored[idx]));
  const v = validateRecipe(copy);
  if (!v.valid) throw new Error("Invalid recipe:\n" + v.errors.join("\n"));
  stored = stored.map((r, i) => (i === idx ? copy : r));
  recomputeView();
  emit();
  await persist((list) => list.map((r) => (r.id === id ? edit(r) : r)), { onStored });
  return getRecipe(id) || copy;
}

/**
 * Neues Rezept (vorn einfügen, v1-Verhalten). Gibt das Rezept mit ID zurück.
 * Stempelt immer `origin: "user"` — Formular, Erfassung und Assistent laufen alle hier durch (#72).
 * onStored(): sobald es lokal gespeichert ist, noch vor dem Drive-Abgleich (#275).
 */
export async function addRecipe(fields, { onStored } = {}) {
  const nextId = makeIdFactory(stored.map((r) => r.id));
  const recipe = withDefaults({ id: nextId(), lastCooked: "", ...fields, origin: ORIGIN_USER });
  delete recipe.forkedFrom; // neu angelegt = keine Version eines Grundrezepts (#142)
  const v = validateRecipe(recipe);
  if (!v.valid) throw new Error("Invalid recipe:\n" + v.errors.join("\n"));
  stored = [recipe, ...stored];
  recomputeView();
  emit();
  // #176: Herkunft merken (verlorene Drive-Bestätigung). Best effort: ohne IndexedDB nie das Speichern verhindern.
  const before = () => Promise.resolve().then(() => sync.markMinted([recipe.id])).catch(() => {});
  await persist((list) => {
    if (list.some((r) => r.id === recipe.id)) {
      // #290: ein zweites Fenster hat in derselben Millisekunde dieselbe id vergeben → neue id, nie sein Rezept ersetzen.
      recipe.id = makeIdFactory([...list, ...stored].map((r) => r.id))();
      Promise.resolve().then(() => sync.markMinted([recipe.id])).catch(() => {});
      recomputeView();
      emit();
    }
    return [recipe, ...list];
  }, { onStored, before });
  return recipe;
}

export async function deleteRecipe(id) {
  stored = stored.filter((r) => r.id !== id);
  recomputeView();
  emit();
  await persist((list) => list.filter((r) => r.id !== id));
}

/**
 * Import-Datei (G2.3): alle Rezepte in EINER Speicherung. Geplant wird zweimal — optimistisch gegen den
 * Speicher und dann in der Warteschlange gegen den aktuellen lokalen Stand, damit eine ID-Kollision, die
 * erst dazwischen entsteht, nie ein Rezept überschreibt. Gibt den maßgeblichen Plan zurück.
 */
export async function importRecipes(file) {
  // #197: eine ältere Export-Datei bringt deutsche Starter mit; sie zählen als die englischen, die schon da sind.
  const incoming = toEnglishAll(file, await sync.loadStarters().catch(() => null));
  let plan = planImport(incoming, stored);
  if (!plan.toAdd.length) return plan;
  let shown = plan.toAdd; // was der Bildschirm gerade zeigt (Identität, nicht ID)
  const swapShown = (next) => {
    const old = new Set(shown);
    stored = [...next, ...stored.filter((r) => !old.has(r))];
    shown = next;
    recomputeView();
    emit();
  };
  swapShown(plan.toAdd);
  try {
    await persist((list) => {
      const queued = planImport(incoming, list);
      // Hat die Warteschlange andere IDs vergeben, sofort anzeigen — sonst trifft eine Bearbeitung
      // in der Wartezeit per ID das andere, bereits vorhandene Rezept.
      if (queued.toAdd.some((r, i) => r.id !== shown[i]?.id) || queued.toAdd.length !== shown.length) swapShown(queued.toAdd);
      plan = queued;
      return [...plan.toAdd, ...list];
    });
  } catch (e) {
    // Speichern fehlgeschlagen: die nur angezeigten Rezepte wieder entfernen.
    const old = new Set(shown);
    stored = stored.filter((r) => !old.has(r));
    recomputeView();
    emit();
    throw e;
  }
  return plan;
}
