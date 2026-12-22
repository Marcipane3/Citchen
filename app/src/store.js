// store.js — In-Memory-Zustand + Mutations-Aktionen.
//
// `state.recipes` ist die ANZEIGE-Sicht: die gespeicherten Rezepte plus abgeleitete `items[]`. Alle Views
// lesen diese Sicht. Die GESPEICHERTE Sammlung lebt privat in `recipesDe` und ist die EINZIGE Quelle für
// Persistenz (IndexedDB/Drive) und Mutationen: was nur für die Anzeige abgeleitet ist, wird nie geschrieben.
// Der Text ist seit E2 (#196) in beiden derselbe; eine Übersetzung für die Anzeige gibt es nicht mehr.

import * as sync from "./data/sync.js";
import { makeIdFactory, withDefaults, validateRecipe, withoutBadItems, withOwnership, ORIGIN_USER } from "./data/schema.js";
import { toEnglishAll } from "./data/englishStarters.js";
import { sameCollection } from "./data/recipeMerge.js";
import { planImport } from "./data/recipeImport.js";
import { withItems } from "./data/items.js";

export const state = {
  recipes: [],      // Anzeige-Sicht — Views lesen NUR das
  meta: null,
  signedIn: false,
};

let recipesDe = [];        // wie gespeichert (Persistenz + Mutationen)
let itemIndex = null;      // Zutaten-Stamm-Index (buildIndex) — null, solange der Stamm nicht geladen ist

const listeners = new Set();
export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { for (const fn of listeners) fn(state); }

// items[] (R3.2) wird nur für die Anzeige-Sicht abgeleitet: recipesDe, Speicher und Drive bleiben unberührt,
// ein Start macht die Sammlung also nie „dirty“ und löst keinen Drive-Schreibvorgang aus.
function recomputeView() {
  state.recipes = itemIndex ? recipesDe.map((r) => withItems(r, itemIndex)) : recipesDe;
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
  recipesDe = recipes;
  if (meta) state.meta = meta;
  recomputeView();
  emit();
}

export function setSignedIn(v) { state.signedIn = v; emit(); }

/**
 * Ergebnis eines Hintergrund-Abgleichs übernehmen (Start, Anmelden, zurück in die App, Einstellungen).
 * Steht noch eine eigene Speicherung aus, bringt DIESE den maßgeblichen Stand — dann nichts tun,
 * sonst flackert eine gerade gemachte Änderung kurz weg.
 */
export function applySynced(res) {
  if (!res) return;
  if (res.meta) state.meta = res.meta;
  if (res.changed && res.recipes && pendingSaves === 0) setRecipes(res.recipes, res.meta);
}

/** Anzeige-Rezept (mit abgeleiteten `items`) per id. */
export function getRecipe(id) { return state.recipes.find((r) => r.id === id); }

/** Alle Rezepte, wie sie gespeichert sind (Kopie der Liste) — für Exporte und zum Bearbeiten, nie state.recipes. */
export function getRecipesDe() { return recipesDe.slice(); }
export function getRecipeDe(id) { return recipesDe.find((r) => r.id === id); }

/**
 * Persistiert eine ÄNDERUNG an der gespeicherten Sammlung (v2.15.1): change(rezepte) wird in
 * der Sync-Warteschlange auf den aktuellen lokalen Stand angewendet, dann mit Drive abgeglichen.
 * Der Speicher wurde vorher schon optimistisch geändert; sobald keine Speicherung mehr aussteht,
 * übernimmt er den maßgeblichen Stand (inkl. dessen, was Drive mitbrachte, z. B. Claudes Rezept).
 */
let pendingSaves = 0;
let saveChange = (change) => sync.saveChange(change);
/** Nur für Tests: Speicher-Warteschlange durch einen Fake ersetzen (null = echte). */
export function setSaveChangeForTest(fn) { saveChange = fn || ((change) => sync.saveChange(change)); }
async function persist(change) {
  pendingSaves++;
  let res;
  try { res = await saveChange(change); }
  finally { pendingSaves--; }
  state.meta = { ...(state.meta || {}), ...res.meta };
  if (pendingSaves === 0 && res.recipes && !sameCollection(res.recipes, recipesDe)) {
    recipesDe = res.recipes;
    recomputeView();
    emit();
  }
}

/**
 * Einzelnes Rezept ändern: fn(recipe) mutiert eine Kopie des GESPEICHERTEN Objekts;
 * danach speichern. Das Bearbeiten-Formular öffnet deshalb getRecipeDe(id), nie die Anzeige-Sicht.
 */
export async function updateRecipe(id, fn) {
  const idx = recipesDe.findIndex((r) => r.id === id);
  if (idx < 0) throw new Error("Recipe not found: " + id);
  // origin/forkedFrom setzt nie fn(), nur die Regel (#72, R6.1 #142): Inhalt eines Grundrezepts geändert →
  // eigene Version. Ein kaputter Wert (null, Zahl …) fällt weg, sonst scheiterte jede Bearbeitung.
  const edit = (r) => {
    const c = { ...withoutBadItems(r) };
    fn(c);
    return withOwnership(r, c);
  };
  const copy = withoutBadItems(edit(recipesDe[idx]));
  const v = validateRecipe(copy);
  if (!v.valid) throw new Error("Invalid recipe:\n" + v.errors.join("\n"));
  recipesDe = recipesDe.map((r, i) => (i === idx ? copy : r));
  recomputeView();
  emit();
  await persist((list) => list.map((r) => (r.id === id ? edit(r) : r)));
  return getRecipe(id) || copy;
}

/**
 * Neues Rezept (vorn einfügen, v1-Verhalten). Gibt das Rezept mit ID zurück.
 * Stempelt immer `origin: "user"` — Formular, Erfassung und Assistent laufen alle hier durch (#72).
 */
export async function addRecipe(fields) {
  const nextId = makeIdFactory(recipesDe.map((r) => r.id));
  const recipe = withDefaults({ id: nextId(), lastCooked: "", ...fields, origin: ORIGIN_USER });
  delete recipe.forkedFrom; // neu angelegt = keine Version eines Grundrezepts (#142)
  const v = validateRecipe(recipe);
  if (!v.valid) throw new Error("Invalid recipe:\n" + v.errors.join("\n"));
  recipesDe = [recipe, ...recipesDe];
  recomputeView();
  emit();
  // #176: Herkunft merken (verlorene Drive-Bestätigung). Best effort: ohne IndexedDB nie das Speichern verhindern.
  await Promise.resolve().then(() => sync.markMinted([recipe.id])).catch(() => {});
  await persist((list) => [recipe, ...list.filter((r) => r.id !== recipe.id)]);
  return recipe;
}

export async function deleteRecipe(id) {
  recipesDe = recipesDe.filter((r) => r.id !== id);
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
  let plan = planImport(incoming, recipesDe);
  if (!plan.toAdd.length) return plan;
  let shown = plan.toAdd; // was der Bildschirm gerade zeigt (Identität, nicht ID)
  const swapShown = (next) => {
    const old = new Set(shown);
    recipesDe = [...next, ...recipesDe.filter((r) => !old.has(r))];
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
    recipesDe = recipesDe.filter((r) => !old.has(r));
    recomputeView();
    emit();
    throw e;
  }
  return plan;
}
