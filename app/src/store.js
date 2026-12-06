// store.js — In-Memory-Zustand + Mutations-Aktionen.
//
// SPRACH-ARCHITEKTUR (B2/B3): `state.recipes` ist die ANZEIGE-Sicht — ggf. mit
// übersetzten Basis-Rezepten überlagert. Alle Views lesen diese Sicht. Die
// KANONISCHE deutsche Sammlung lebt privat in `recipesDe` und ist die EINZIGE
// Quelle für Persistenz (IndexedDB/Drive) und Mutationen. Übersetzter Inhalt wird
// damit NIE nach Drive geschrieben (Drive-Datei bleibt deutsch, geteilt mit v1 +
// Projekt-Claude). Sprachneutrale Mutationen (favorite/rating/cookedCount/feedback)
// treffen das deutsche Objekt und überleben das Overlay sauber.

import * as sync from "./data/sync.js";
import { makeIdFactory, withDefaults, validateRecipe, withoutBadItems, withOwnership, ORIGIN_USER } from "./data/schema.js";
import { buildLangMap, localizeRecipes } from "./data/baseLang.js";
import { sameCollection } from "./data/recipeMerge.js";
import { planImport } from "./data/recipeImport.js";
import { withItems } from "./data/items.js";

export const state = {
  recipes: [],      // Anzeige-Sicht (lokalisiert) — Views lesen NUR das
  meta: null,
  signedIn: false,
};

let recipesDe = [];        // kanonisch deutsch (Persistenz + Mutationen)
let langMap = new Map();   // id → übersetzte Inhaltsfelder (leer = Deutsch)
let itemIndex = null;      // Zutaten-Stamm-Index (buildIndex) — null, solange der Stamm nicht geladen ist

const listeners = new Set();
export function onState(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit() { for (const fn of listeners) fn(state); }

// items[] (R3.2) wird nur für die Anzeige-Sicht abgeleitet: recipesDe, Speicher und Drive bleiben unberührt,
// ein Start macht die Sammlung also nie „dirty“ und löst keinen Drive-Schreibvorgang aus.
function recomputeView() {
  const base = itemIndex ? recipesDe.map((r) => withItems(r, itemIndex)) : recipesDe;
  state.recipes = localizeRecipes(base, langMap);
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

/**
 * Sprach-Overlay setzen/wechseln: lädt den gebündelten Sprach-Snapshot, baut die
 * id→Übersetzung-Map und rendert die Anzeige-Sicht neu. Reine Anzeige — schreibt
 * NICHTS nach IndexedDB/Drive. de/fehlende Datei → deutsche Sicht.
 */
export async function applyLanguageOverlay(lang) {
  const langRecipes = await sync.fetchLangRecipes(lang);
  // Mit den deutschen Originalen: im Deutschen bearbeitete Felder zeigen die Bearbeitung, nicht die alte Übersetzung.
  langMap = langRecipes ? buildLangMap(langRecipes, await sync.fetchBaseRecipesDe()) : new Map();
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

/** Wird dieses Rezept gerade übersetzt angezeigt? (Basis-Rezept + Nicht-Deutsch-UI) — T3 */
export function isTranslated(id) { return langMap.has(id); }

/** Anzeige-Rezept (lokalisiert) per id. */
export function getRecipe(id) { return state.recipes.find((r) => r.id === id); }

/**
 * KANONISCH DEUTSCHES Rezept per id. Für Logik, die gegen deutsche Konstanten
 * matcht (Einkaufs-Katalog/Gänge/Icons, Vorrats-Abgleich) — die Zutaten-Texte
 * müssen deutsch sein, sonst greift das Matching nicht. Anzeige bleibt lokalisiert.
 */
/** Alle Rezepte KANONISCH deutsch (Kopie der Liste) — für ausgehende Exporte, nie state.recipes. */
export function getRecipesDe() { return recipesDe.slice(); }
export function getRecipeDe(id) { return recipesDe.find((r) => r.id === id); }

/**
 * Persistiert eine ÄNDERUNG an der kanonisch deutschen Sammlung (v2.15.1): change(rezepte) wird in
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
 * Einzelnes Rezept ändern: fn(recipe) mutiert eine Kopie des DEUTSCHEN Objekts;
 * danach speichern. Inhalte kommen nur aus dem deutschen Original: das Bearbeiten-Formular
 * öffnet seit v2.15.1 getRecipeDe(id), nie die Übersetzung (T3, DG-02).
 */
export async function updateRecipe(id, fn) {
  const idx = recipesDe.findIndex((r) => r.id === id);
  if (idx < 0) throw new Error("Rezept nicht gefunden: " + id);
  // origin/forkedFrom setzt nie fn(), nur die Regel (#72, R6.1 #142): Inhalt eines Grundrezepts geändert →
  // eigene Version. Ein kaputter Wert (null, Zahl …) fällt weg, sonst scheiterte jede Bearbeitung.
  const edit = (r) => {
    const c = { ...withoutBadItems(r) };
    fn(c);
    return withOwnership(r, c);
  };
  const copy = withoutBadItems(edit(recipesDe[idx]));
  const v = validateRecipe(copy);
  if (!v.valid) throw new Error("Ungültiges Rezept:\n" + v.errors.join("\n"));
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
  if (!v.valid) throw new Error("Ungültiges Rezept:\n" + v.errors.join("\n"));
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
export async function importRecipes(incoming) {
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
