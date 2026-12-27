// syncRules.js — P1: die austauschbaren Merge-Regeln für den Sync-Kern (syncCore.js).
// Jede Regel beschreibt nur, WIE lokal und Drive zusammengeführt werden; Finden/Anlegen/Lesen/
// Schreiben/Status/Warteschlange macht der Kern. Lokaler Speicher wird hineingereicht (testbar).
//
//  recipeSync → rezepte.json   (v2.15.1: prüfen + Drei-Wege-Merge pro Rezept, recipeMerge.js)
//  itemMerge  → einkaufsliste.json (pro Artikel; Tombstones; schreibt nur bei Änderung, CR-02;
//                v2.15.2: Datei prüfen (T10), Altbestand ohne id (T4), Aufräum-Horizont (T7))

import { toFileString } from "./migrate.js";
import { makeIdFactory } from "./schema.js";
import { decideSync } from "./decideSync.js";
import { inspectRemote, mergeRecipes, sameCollection, sameRecipes, suspiciousDrop, RemoteRejected } from "./recipeMerge.js";
import { toEnglish, toEnglishAll, alignBase } from "./englishStarters.js";
import { inspectList } from "./listFile.js";
import { mergeList, sameItems, syncStep, pruneTombstones, dropBeyondHorizon } from "../features/shopping/listMerge.js";

/* ============================================================
   Rezepte: Drei-Wege-Merge gegen die Basis (T1) + Eingangsprüfung (T2)
   Status sind (wie bisher) fertige Texte — die Views zeigen sie direkt an.
   ============================================================ */

export const RECIPE_STATUS = Object.freeze({
  syncing: "Connecting to Drive…",
  synced: "Synced ✓",
  saving: "Saving…",
  savedLocal: "Saved on this device",
  savedPending: "Saved on this device — sync pending",
  noBackup: "Could not save the safety copy in Drive — nothing was changed there",
  rejected: "Drive file is damaged — kept the data on this device",
  auth: "Sign-in expired",
  offline: "Offline — data on this device",
});

/**
 * store = {
 *   readAll() → recipes[]
 *   getBase() → recipes[] | null — letzter mit Drive geeinigter Stand
 *   getPendingBase?() · setPendingBase?(entries) — #90: Stand VOR dem Drive-Schreiben (settle räumt ihn weg);
 *     Einträge { recipe, minted } (#176) · getMinted?() → ids, die auf diesem Gerät vergeben wurden
 *   getWrites?() · setWrites?(writes) — #303: unbestätigte Drive-Schreibvorgänge (siehe openWrites unten)
 *   settle(fn, base, writes) → recipes[] — atomar lesen + fn + ersetzen (#290: zweites
 *     Fenster) und dabei Basis und offene Schreibvorgänge setzen: alles oder nichts (#293)
 *   backup(recipes) — eine Sicherung des lokalen Stands vor dem Ersetzen
 * }
 * approveDrop({ count, total }) → bool — Rückfrage, bevor auffällig viele Rezepte lokal verschwinden
 * onRetry() — lokal wurde während des Abgleichs gespeichert → gleich nochmal abgleichen
 * starters() → Map (englishStarters.buildStarterMap): unberührte deutsche Starter werden vor dem Merge auf allen
 *   Seiten englisch (#197). Wirft es, wird nichts geschrieben. · backupGerman(remote, fileId) — sichert die
 *   Drive-Datei einmal, bevor der erste umgestellte Stand geschrieben wird; wirft es, bleibt die Datei, wie sie ist.
 */
export function recipeSync({ store, approveDrop = async () => false, onRetry = () => {}, starters = async () => null, backupGerman = async () => {} }) {
  const S = RECIPE_STATUS;
  const getWrites = async () => (store.getWrites && await store.getWrites()) || [];
  const addWrite = async (w) => {
    try { if (store.setWrites) await store.setWrites([...await getWrites(), w].slice(-MAX_WRITES)); }
    catch (e) { console.warn("Drive-Schreibvorgang nicht gemerkt:", e); } // Speicher voll: gerade dann soll Drive die Änderung bekommen
  };
  return {
    initialStatus: "",
    syncing: S.syncing,
    signedOut: undefined, // ohne Anmeldung bleibt die Statuszeile, wie sie ist
    readLocal: () => store.readAll(),
    errorStatus: (e) => (e && e.status === 401 ? S.auth
      : e && (e.rejected || e.name === "SyntaxError") ? S.rejected
        : e && e.backupFailed ? S.noBackup
          : e && e.busy ? S.savedPending // #290: ein anderes Fenster gleicht noch ab
            : S.offline),

    // Echter Erstlauf dieses Kontos: lokale Daten (meist der Snapshot) hochladen.
    create: async ({ local, meta, now, currentMeta }) => {
      await addWrite({ updated: now, base: local, next: local, forked: [] });
      return {
        content: toFileString({ updated: now, recipes: local }),
        apply: async () => {
          const recipes = await store.settle((cur) => cur, local, openWrites(await getWrites(), [now]));
          const again = !sameStamp(await currentMeta(), meta); // #290: ein zweites Fenster hat inzwischen gespeichert
          return { meta: settle(meta, now, { updated: now }), status: again ? S.savedPending : S.synced, result: { recipes }, after: again ? onRetry : undefined };
        },
      };
    },

    merge: async ({ local: stored, remote, meta, now, currentMeta }) => {
      // T2: kaputte Dateien gar nicht erst übernehmen (wirft RemoteRejected → lokale Daten bleiben).
      const { collection, notes } = inspectRemote(remote);
      if (notes.length) console.warn("Drive-Datei repariert:", notes);

      // #197: dieselbe Umstellung auf beiden Seiten, dann erst vergleichen — sonst gälte sie als Bearbeitung.
      const map = await starters();
      const drive = toEnglishAll(collection.recipes, map);
      // #303: Ist die Datei ein eigener Schreibvorgang, dessen Bestätigung fehlte (Antwort verloren oder verspätet
      // ausgeführt)? Dann gilt der Stand, von dem er ausging, als Basis, nicht der zuletzt bestätigte.
      const own = collection.updated ? (await getWrites()).find((w) => w.updated === collection.updated && !outdated(w)) : undefined;
      const local = renameForks(toEnglishAll(stored, map), own ? own.forked : []);

      // T1: Basis bestimmen. Seit v2.15.1 gespeichert; davor (Umstieg) aus dem Zustand ableiten.
      let base = own ? own.base : await store.getBase();
      const hadBase = !!base;
      let forked = own ? own.forked : [];
      let prefer = "remote";
      let merged;
      if (!base && meta.source !== "drive" && !meta.dirty) {
        merged = drive;                               // nie abgeglichen, nichts geändert → Drive übernehmen
      } else {
        if (!base && meta.source === "drive" && !meta.dirty) base = local; // sauber = zuletzt geeinigt
        if (!base && meta.dirty) {
          // Ungespeicherte Änderung ohne bekannte Basis: Vereinigung, Konflikte nach der alten Regel.
          const old = decideSync({ hasRemote: true, localUpdated: meta.updated || "", remoteUpdated: collection.updated || "", dirty: true, source: meta.source });
          prefer = old === "push" ? "local" : "remote";
        }
        const pendingBase = ((store.getPendingBase && await store.getPendingBase()) || [])
          .map((e) => (e && e.recipe ? { ...e, recipe: toEnglish(e.recipe, map) } : toEnglish(e, map)));
        const out = mergeRecipes({ base: alignBase(base, local, drive, map), local, remote: drive, prefer, pendingBase });
        merged = out.merged;
        forked = [...forked, ...out.forked];
        if (out.conflicts.length) console.info("Beidseitig geändert, feldweise zusammengeführt:", out.conflicts);
        if (out.forked.length) console.info("Gleiche id, anderes Rezept — lokales Rezept bekommt eine neue id:", out.forked);
        // T2: Drive-Datei würde viele Rezepte löschen → erst fragen, sonst nichts übernehmen.
        if (base && suspiciousDrop(out.removedRemotely.length, base.length)
          && !(await approveDrop({ count: out.removedRemotely.length, total: base.length }))) {
          throw new RemoteRejected("bigDrop", `${out.removedRemotely.length} von ${base.length} Rezepten fehlen auf Drive`);
        }
      }

      const write = notes.length > 0 || !sameCollection(merged, collection.recipes);
      // #90: vor dem Schreiben merken; geht die Antwort verloren, erkennt der nächste Abgleich die eigene Datei.
      // Nur lokal entstandene, auf Drive noch fehlende Rezepte (keine Fork-Kopien, keine Drive-Stände): Drive-Neuzugänge (Partner) dürfen hier nicht stehen, sonst würde ein
      // verlorener Schreibvorgang sie später als "lokal gelöscht" lesen und von Drive entfernen.
      if (write && store.setPendingBase) {
        const localIds = new Set(local.map((r) => r.id)), remoteIds = new Set(collection.recipes.map((r) => r.id));
        const minted = new Set(store.getMinted ? await store.getMinted() : []);
        await store.setPendingBase(merged.filter((r) => localIds.has(r.id) && !remoteIds.has(r.id)).map((recipe) => ({ recipe, minted: minted.has(recipe.id) })));
      }
      if (write) await addWrite({ updated: now, base: renameForks(local, forked), next: merged, forked });
      return {
        write: write ? toFileString({ updated: now, recipes: merged }) : null,
        beforeWrite: drive !== collection.recipes ? async (fileId) => {
          try { await backupGerman(remote, fileId); } catch (e) {
            if (e && e.status) e.backupFailed = true; // Drive hat abgelehnt (voll, gesperrt); ohne Status war es das Netz
            throw e;
          }
        } : undefined,
        apply: async () => {
          // Ohne Basis ist nicht zu erkennen, ob ein Rezept, das Drive fehlt, neu ist. Hat ein zweites Fenster
          // kurz vor dem Lesen gespeichert (#290: nur sein Zeitstempel kam danach), lokal nichts ersetzen, gleich nochmal.
          // Was es erst nach dem Lesen geändert hat, ist genau bekannt und wird unten zusammengeführt.
          if (!hadBase && !sameStamp(await currentMeta(), meta) && sameCollection(await store.readAll(), stored)) {
            return { meta: settle(meta, now, {}, true), status: S.savedPending, after: onRetry };
          }
          // T2: eine Sicherung des vorherigen Stands. Nur bei echten Änderungen: der Speicher sortiert nach id, Drive nicht,
          // und die Reihenfolge allein überschriebe sonst bei jedem Abgleich die letzte brauchbare Sicherung (#293).
          if (!sameRecipes(merged, stored)) await store.backup(stored);
          // #290: Hat ein zweites Fenster seit dem Lesen gespeichert, bleibt seine Änderung: Drei-Wege-Merge
          // gegen den Stand, den dieser Abgleich gelesen hatte.
          // Die Basis (= so steht es jetzt auf Drive) im selben Schritt: stünde sie allein da, läse der nächste Abgleich
          // neue Drive-Rezepte als „lokal gelöscht“; fehlte sie, gälte der übernommene Drive-Stand als eigene Änderung
          // und schlüge eine spätere des Partners (#293).
          let moved = false;
          const final = await store.settle((cur) => {
            moved = !sameCollection(cur, stored);
            if (moved) {
              // Beide Seiten so weit bringen, wie `merged` schon ist: neue ids (#49) und englische Starter (#197).
              const before = renameForks(local, forked), mine = renameForks(toEnglishAll(cur, map), forked, [...stored, ...merged]);
              return mergeRecipes({ base: alignBase(before, mine, merged, map), local: mine, remote: merged }).merged;
            }
            return sameRecipes(merged, cur) ? cur : merged;
          }, merged, openWrites(await getWrites(), [now, collection.updated], own));
          const again = moved || !sameStamp(await currentMeta(), meta);
          return {
            meta: settle(meta, now, { version: collection.version, updated: write ? now : (collection.updated || now) }, moved),
            status: again ? S.savedPending : S.synced,
            result: { changed: !sameRecipes(final, stored), recipes: final },
            after: again ? onRetry : undefined,
          };
        },
      };
    },
  };
}

/**
 * #303: Vor jedem Schreiben auf Drive wird { updated, base, next, forked } gemerkt: Stempel und Inhalt (next) der
 * Datei und der lokale Stand, von dem sie ausging (base, eigene Zwillinge schon mit neuer id). Bestätigt oder
 * wieder gelesen → weg. Die übrigen bleiben, denn Drive kann sie auch später noch ausführen (settled). Der lokale Stand
 * enthält ab jetzt auch, was sie von Drive übernommen hatten → ihre Basis ist die Datei selbst. Ausnahme: gelesen wurde
 * ein älterer eigener Schreibvorgang (own); was ein neuerer vom Partner mitbrachte, fehlt hier dann noch.
 * Eine Stunde später führt Drive nichts mehr aus: steht die Datei dann wieder da, hat jemand sie dort wiederhergestellt.
 */
const MAX_WRITES = 5;
const outdated = (w) => !!w.settled && Date.now() - Date.parse(w.updated) > 3_600_000;
const openWrites = (writes, done, own) => writes.filter((w) => !done.includes(w.updated) && !outdated(w))
  .map((w) => (own && w.updated > own.updated && !w.settled && !w.forked.length ? w : { ...w, base: w.next, forked: [], settled: true }));

/** Eigene Zwillinge (#49) auf ihre neue id umstellen. Hat ein anderes Rezept diese id inzwischen, bekommt es eine freie. */
function renameForks(list, forked, others = []) {
  if (!forked.length) return list;
  const to = new Map(forked.map((f) => [f.from, f.to])), taken = new Set(to.values());
  const nextId = makeIdFactory([...list, ...others].map((r) => r.id));
  // Schon umgestellt (die alte id gibt es hier nicht mehr) → die neue gehört dem Zwilling.
  const has = new Set(list.map((r) => r.id)), clash = new Set(forked.filter((f) => has.has(f.from) && has.has(f.to)).map((f) => f.to));
  return list.map((r) => (to.has(r.id) ? { ...r, id: to.get(r.id) } : taken.has(r.id) && clash.has(r.id) ? { ...r, id: nextId() } : r));
}

const sameStamp = (a, b) => (a.updated || "") === (b.updated || "");
/** Meta nach dem Abgleich. Hat inzwischen ein zweites Fenster gespeichert (#290), bleiben dessen Zeit und „dirty“ stehen. */
const settle = (before, now, patch, moved = false) => (cur) => (moved || !sameStamp(cur, before)
  ? { dirty: true, lastSync: now, source: "drive" }
  : { ...patch, dirty: false, lastSync: now, source: "drive" });

/* ============================================================
   Einkaufsliste: Merge pro Artikel (Union, neuestes `updated` gewinnt, Tombstones)
   Status als Code — die UI übersetzt ihn (i18n). "local" = nicht angemeldet.
   ============================================================ */

/**
 * store = { readAll() → items[] (inkl. Tombstones), write(items, now),
 *           update?(fn, now) → items — atomar lesen + fn + schreiben (AR-10; ohne: readAll + write) }
 * onMerged(items, { before }) — nach einem Abgleich, der lokal etwas geändert hat (before = Stand davor)
 * onDirty() — Abgleich hat nicht alles untergebracht (lokal währenddessen getippt) → später nochmal.
 *
 * Status-Codes: synced · syncing · local · offline · auth · notFound · error ·
 *   rejected (v2.15.2, T10: Datei hat eine unbekannte Form → lokal behalten, nichts überschrieben)
 */
export function itemMerge({ store, onMerged = () => {}, onDirty = () => {} }) {
  return {
    initialStatus: "local",
    syncing: "syncing",
    signedOut: "local",
    readLocal: () => store.readAll(),
    errorStatus: (e, { online }) =>
      e && e.status === 401 ? "auth"
        : e && (e.status === 404 || e.status === 403) ? "notFound"
          : e && (e.rejected || e.name === "SyntaxError") ? "rejected"
            : online === false ? "offline" : "error",

    // Altbestand (≤ v2.10): eigene Datei-ID noch nicht separat gemerkt.
    migrateMeta: (meta) => (meta.fileId && !meta.linked && !meta.ownFileId ? { ownFileId: meta.fileId } : null),

    create: ({ local, now }) => ({
      content: JSON.stringify({ version: 1, updated: now, items: local }),
      apply: async (fileId) => ({
        meta: { ownFileId: fileId, linked: false, dirty: false, lastSync: now, syncedFile: fileId },
        status: "synced",
        result: { items: local },
      }),
    }),

    merge: async ({ local, remote, meta, now }) => {
      // T10: Form prüfen (wirft ListRejected → lokal bleibt, Datei bleibt), Artikel reparieren;
      // T4: Artikel ohne id haben ab hier eine stabile id.
      const file = inspectList(remote);
      if (file.notes.length) console.warn("Listen-Datei repariert:", file.notes);
      // T7: Den Aufräum-Horizont der Datei nur anwenden, wenn dieses Gerät mit GENAU dieser Datei
      // schon abgeglichen hat — beim ersten Verbinden (Partner-Liste) gilt alles Lokale als neu.
      const horizon = meta.syncedFile && meta.syncedFile === meta.fileId ? file.prunedBefore : "";
      const step = syncStep(local, file.items, now, { legacy: file.legacy, horizon });
      const { merged } = step;
      const prunedBefore = step.prunedBefore > file.prunedBefore ? step.prunedBefore : file.prunedBefore;
      const write = step.writeRemote || file.notes.length > 0 || prunedBefore !== file.prunedBefore;
      return {
        // Ein Zeitstempel für Datei UND Meta (CR-02); geschrieben wird nur bei Änderung.
        write: write ? JSON.stringify({ version: 1, updated: now, ...(prunedBefore ? { prunedBefore } : {}), items: merged }) : null,
        apply: async (fileId) => {
          // Während des Roundtrips lokal getippt? → nochmal einmischen. Dieselben Regeln wie oben
          // (Horizont, Aufräumen), sonst bliebe die Liste ewig „dirty“ (T7 / AR-09: Push alle 1,2 s).
          const mergedIds = new Set(merged.map((it) => it.id));
          let latest = [];
          const combine = (cur) => { latest = cur; return pruneTombstones(mergeList(merged, dropBeyondHorizon(cur, mergedIds, horizon)), now); };
          let final;
          if (store.update) final = await store.update(combine, now); // AR-10: atomar, kein Schreiber dazwischen
          else final = combine(await store.readAll());
          const localChanged = !sameItems(local, final) || !sameItems(latest, final);
          if (!store.update && localChanged) await store.write(final, now);
          const stillDirty = !sameItems(final, merged);
          return {
            meta: { dirty: stillDirty, lastSync: now, syncedFile: fileId },
            status: "synced",
            result: { changed: localChanged, items: final },
            after: () => { if (localChanged) onMerged(final, { before: latest }); if (stillDirty) onDirty(); },
          };
        },
      };
    },
  };
}
