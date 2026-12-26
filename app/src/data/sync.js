// sync.js — Lokal-first Abgleich IndexedDB <-> Drive für die Rezepte.
// Seit v2.15 (P1) nur noch Konfiguration: der Ablauf steckt im Sync-Kern (syncCore.js), die
// Last-Write-Wins-Regel in syncRules.js. Ablauf (01_ARCHITECTURE §5):
//  1. Start: Rezepte SOFORT aus IndexedDB (offline, instant).
//     Leere DB → gebündelter englischer Snapshot (data/rezepte.snapshot.en.json) als Erstbefüllung.
//     Unberührte deutsche Starter aus älteren Versionen werden dabei einmal englisch (#197).
//  2. Online + angemeldet: Drive im Hintergrund lesen, Last-Write-Wins über `updated`.
//  3. Speichern: erst IndexedDB (instant), dann Drive-Push (in place); offline → dirty-Flag,
//     Push beim nächsten Sync.

import * as db from "./db.js";
import * as drive from "./drive.js";
import { loadCollection } from "./migrate.js";
import { createSyncEngine } from "./syncCore.js";
import { recipeSync, RECIPE_STATUS } from "./syncRules.js";
import { sameRecipes } from "./recipeMerge.js";
import { buildStarterMap, toEnglish, toEnglishAll } from "./englishStarters.js";
import { t } from "../i18n.js";

const META_KEY = "collection";       // { version, updated, fileId, dirty, lastSync, source }
const MINTED_KEY = "recipesMinted"; // #176: hier vergebene ids (Herkunft für verlorene Bestätigung)
const PENDING_KEY = "recipesPendingBase"; // #90: Stand vor dem Drive-Schreiben (verlorene Bestätigung)
const WRITES_KEY = "recipesWrites"; // #303: Drive-Schreibvorgänge, deren Bestätigung fehlt
const BASE_KEY = "recipesBase";      // T1: letzter mit Drive geeinigter Stand (Basis für den Drei-Wege-Merge)
const BACKUP_KEY = "recipesBackup";  // T2: eine Sicherung des lokalen Stands, bevor ein Abgleich ihn ersetzt
const GERMAN_BACKUP_KEY = "recipesGermanBackup"; // #197: Stand vor der Umstellung auf Englisch, einmalig, wird nie überschrieben
const GERMAN_FILE_KEY = "recipesGermanBackupFile"; // #197: id der rezepte.json, für die die Sicherung in Drive liegt
export const GERMAN_BACKUP_FILE = "rezepte.de-backup.json";
const SNAPSHOT_URL = new URL("../../data/rezepte.snapshot.en.json", import.meta.url);
const GERMAN_SNAPSHOT_URL = new URL("../../data/rezepte.snapshot.json", import.meta.url);

async function fetchSnapshot(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Snapshot nicht ladbar (${res.status})`);
  const { collection, report } = loadCollection(await res.json());
  if (report.errors.length) console.warn("Snapshot-Validierung:", report.errors);
  return collection;
}

let startersLoading = null;
/**
 * Die mitgelieferten Starter-Rezepte, deutsch und englisch (englishStarters.js, #197). Einmal je Start geladen;
 * ein Fehlschlag wird nicht gemerkt. Wirft, wenn eine der beiden Dateien fehlt.
 */
export function loadStarters() {
  startersLoading ||= Promise.all([fetchSnapshot(GERMAN_SNAPSHOT_URL), fetchSnapshot(SNAPSHOT_URL)])
    .then(([de, en]) => buildStarterMap(de.recipes, en.recipes))
    .catch((e) => { startersLoading = null; throw e; });
  return startersLoading;
}

/** Die Drive-Datei, wie sie vor der Umstellung war, einmal neben das Original legen. Wirft → nichts wird geschrieben. */
async function backupGermanFile(remote, fileId) {
  const saved = await db.kvGet(GERMAN_FILE_KEY, null);
  if (saved === fileId) return;
  // Ein anderes Gerät hat sie vielleicht schon gesichert. Kennt DIESES Gerät aber eine andere Datei, gehört die Sicherung zu der.
  if (saved || !(await drive.findOwnFileByName(GERMAN_BACKUP_FILE))) await drive.createFile(JSON.stringify(remote), GERMAN_BACKUP_FILE);
  await db.kvSet(GERMAN_FILE_KEY, fileId);
}

let syncWait = 5_000;
const BUSY_RETRY = 15_000;
/** Nur für Tests: wie lange (ms) ein Abgleich auf den eines anderen Fensters wartet. */
export function setSyncWaitForTest(ms) { syncWait = ms; }

/**
 * #290: Fenster gleichen nacheinander ab, nie zugleich — sonst schriebe das eine die Drive-Datei ohne das Rezept,
 * das das andere gerade hochgeladen hat, und der nächste Abgleich läse das als „auf Drive gelöscht“.
 * Hängt das andere Fenster, wird nach syncWait aufgegeben und später nochmal abgeglichen. Kurz, weil das nächste
 * Speichern in diesem Fenster so lange ansteht.
 */
async function oneWindowAtATime(fn) {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks) return fn();
  const wait = new AbortController();
  const timer = setTimeout(() => {
    wait.abort(Object.assign(new Error("Ein anderes Fenster gleicht noch ab"), { busy: true }));
    engine.schedule(BUSY_RETRY);
  }, syncWait);
  try { return await locks.request("citchen-recipe-sync", { signal: wait.signal }, () => { clearTimeout(timer); return fn(); }); }
  finally { clearTimeout(timer); }
}

const engine = createSyncEngine({
  name: "rezepte",
  metaKey: META_KEY,
  fileName: "rezepte.json",
  drive,
  kv: { get: db.kvGet, update: db.kvUpdate },
  exclusive: oneWindowAtATime,
  // Bekannte Datei-ID zuerst, dann Namenssuche (drive.findFile). Nie ein Duplikat anlegen.
  locate: async () => { const id = await drive.findFile(); return id ? { fileId: id } : null; },
  rule: recipeSync({
    store: {
      readAll: () => db.getAll("recipes"),
      getBase: () => db.kvGet(BASE_KEY, null),
      getPendingBase: () => db.kvGet(PENDING_KEY, null),
      setPendingBase: (r) => db.kvSet(PENDING_KEY, r),
      getMinted: () => db.kvGet(MINTED_KEY, []),
      getWrites: () => db.kvGet(WRITES_KEY, []),
      setWrites: (w) => db.kvSet(WRITES_KEY, w),
      settle: async (fn, base, writes) => {
        const recipes = await db.updateAll("recipes", fn, { [BASE_KEY]: base, [PENDING_KEY]: undefined, [WRITES_KEY]: writes });
        await dropConfirmedMinted(base); // bestätigt → Herkunft nicht mehr nötig
        return recipes;
      },
      backup: (r) => db.kvSet(BACKUP_KEY, { at: new Date().toISOString(), recipes: r }),
    },
    // T2: würde Drive auffällig viele Rezepte löschen → fragen statt still übernehmen.
    approveDrop: async ({ count, total }) => typeof confirm === "function" && confirm(t("sync.confirmDrop", { n: count, total })),
    onRetry: () => engine.schedule(300),
    starters: loadStarters,
    backupGerman: backupGermanFile,
  }),
});

export const onStatus = engine.onStatus;
export const getStatus = engine.getStatus;
/** fn(Ergebnis) nach jedem Abgleich, den die App selbst nachgeholt hat (nach einem Konflikt oder Warten, #293). */
export const onScheduled = engine.onScheduled;

/** Rezepte + Meta aus IndexedDB laden; leere DB wird aus dem Snapshot befüllt (`seeded: true`). */
export async function loadLocal() {
  const recipes = await db.getAll("recipes");
  const meta = await db.kvGet(META_KEY, null);
  if (recipes.length) return { recipes: await updateStarters(recipes), meta };
  try {
    const collection = await fetchSnapshot(SNAPSHOT_URL);
    // Ein zweites Fenster kann schneller gewesen sein (#290): dann gilt, was dort schon gespeichert ist.
    let seededHere = false;
    const now = await db.updateAll("recipes", (cur) => { seededHere = !cur.length; return seededHere ? collection.recipes : cur; });
    if (!seededHere) return { recipes: now, meta: await db.kvGet(META_KEY, null) };
    // Basis = Snapshot: so erkennt der erste Abgleich, was auf Drive gelöscht/geändert wurde.
    await db.kvSet(BASE_KEY, collection.recipes);
    const seeded = { version: collection.version, updated: collection.updated, fileId: null, dirty: false, lastSync: null, source: "snapshot" };
    await db.kvSet(META_KEY, seeded);
    return { recipes: collection.recipes, meta: seeded, seeded: true };
  } catch (e) {
    console.warn("Kein Snapshot ladbar:", e);
    return { recipes, meta: meta || { version: 3, updated: null, fileId: null, dirty: false, lastSync: null, source: "empty" } };
  }
}

/**
 * #197: unberührte deutsche Starter im lokalen Speicher auf Englisch umstellen. Vorher wird der Stand gesichert.
 * Jedes Rezept einzeln und atomar: bricht es ab, macht der nächste Start weiter. Kein „dirty“ — auf Drive stellt
 * der nächste Abgleich um. Geht etwas schief, startet die App mit dem gespeicherten Stand.
 */
async function updateStarters(recipes) {
  try {
    const map = await loadStarters();
    const next = toEnglishAll(recipes, map);
    if (next === recipes) return recipes;
    const backup = { at: new Date().toISOString(), recipes };
    await db.kvUpdate(GERMAN_BACKUP_KEY, (old) => old || backup, null);
    await db.kvSet(BACKUP_KEY, backup);
    const out = [];
    for (const [i, r] of next.entries()) {
      // Fehlt es inzwischen, hat ein zweiter Tab es gelöscht: nicht wieder anlegen.
      const now = r === recipes[i] ? r : await db.update("recipes", r.id, (cur) => cur && toEnglish(cur, map));
      if (now) out.push(now);
    }
    return out;
  } catch (e) {
    console.warn("Starter-Rezepte nicht umgestellt:", e);
    return recipes;
  }
}

/**
 * Abgleich mit Drive. Gibt {changed, recipes?, meta, error?} zurück; recipes = der gespeicherte Stand danach, auch wenn
 * DIESER Abgleich nichts geändert hat: ein anderes Fenster kann ihn geändert haben (#293).
 * Prüfen + Drei-Wege-Merge pro Rezept (syncRules.recipeSync, recipeMerge.js), Ablauf im Sync-Kern.
 */
export function syncWithDrive() {
  return engine.sync();
}

/** #176: ids merken, die auf DIESEM Gerät vergeben wurden (nicht: importierte oder von Drive gekommene). */
export function markMinted(ids) {
  return db.kvUpdate(MINTED_KEY, (l) => [...new Set([...l, ...ids])], []);
}

/** #176: ids, die jetzt in der bestätigten Basis stehen, aus der Herkunftsliste streichen; der Rest bleibt. */
export function dropConfirmedMinted(base) {
  const inBase = new Set(base.map((x) => x.id));
  return db.kvUpdate(MINTED_KEY, (l) => l.filter((id) => !inBase.has(id)), []);
}

/**
 * Eine Änderung speichern: change(rezepte) → neue rezepte. Läuft in der Warteschlange des Sync-Kerns
 * auf dem AKTUELLEN lokalen Stand (IndexedDB) — nie auf einer veralteten Kopie im Speicher, die einen
 * gerade zusammengeführten Drive-Stand (z. B. Claudes neues Rezept) nicht kennt. Danach ein ABGLEICH:
 * erst Drive lesen, zusammenführen, dann schreiben — nie mehr blind überschreiben (T1, DG-01).
 * Gibt {meta, recipes, changed?, error?} zurück; recipes = maßgeblicher lokaler Stand danach.
 * onStored() läuft, sobald die Änderung lokal liegt und als „dirty“ vermerkt ist, vor dem Abgleich (darf selbst nicht speichern); ein Fehler darin hält das Speichern nicht auf.
 */
export function saveChange(change, { onStored } = {}) {
  return engine.run(async ({ sync: syncNow, getMeta, patchMeta, setStatus }) => {
    const next = await db.updateAll("recipes", change); // atomar: ein zweites Fenster speichert davor oder danach (#290)
    const meta = await patchMeta({ updated: new Date().toISOString(), dirty: true });
    if (onStored) try { await onStored(); } catch (e) { console.warn("Nach dem lokalen Speichern:", e); }

    if (!(drive.isSignedIn() && engine.isOnline())) {
      setStatus(RECIPE_STATUS.savedLocal);
      return { meta, recipes: next };
    }
    const res = await syncNow({ label: RECIPE_STATUS.saving });
    // Netzfehler beim Speichern: lokal ist alles da, der nächste Abgleich holt es nach.
    if (res.error && !res.error.rejected && res.error.status !== 401) setStatus(RECIPE_STATUS.savedPending);
    return { ...res, meta: res.meta || await getMeta(), recipes: res.recipes && !sameRecipes(res.recipes, next) ? res.recipes : next };
  });
}
