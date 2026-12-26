// draftStore.js — gelesene, noch nicht gespeicherte Foto-Entwürfe (kv "captureDrafts"). Die Liste im Speicher gehört
// dem Fenster; geschrieben wird nie die ganze Liste, sondern nur, was HIER dazukam, sich änderte oder wegfiel, in einer
// Transaktion auf dem gespeicherten Stand (#282: zwei offene Fenster überschrieben sich gegenseitig).

import * as db from "../../data/db.js";
import { newId } from "../../data/windows.js";

const DRAFTS_KEY = "captureDrafts";
const ID = Symbol("draft"); // wandert bei {...entwurf} mit, landet aber nie in JSON, IndexedDB oder Drive
/** Kennung eines Entwurfs; bleibt gleich, wenn er bearbeitet wird. Vergeben beim ersten sync(). */
export const draftId = (r) => r[ID];
const usable = (r) => r && r.name && Array.isArray(r.ingredients) && Array.isArray(r.steps);

/** kv: { update(key, fn, fallback) } atomar · onRemote(): ein anderes Fenster hat die Liste geändert · tell(): den anderen Bescheid geben. */
export function createDraftStore({ update = db.kvUpdate, onRemote = () => {}, tell = () => {} } = {}) {
  const list = [];         // dasselbe Array für alle Aufrufer; sie ändern es und rufen dann sync()
  let known = new Map();   // id → JSON, wie zuletzt gespeichert gesehen
  let chain = Promise.resolve();

  async function run() {
    for (const r of list) r[ID] ||= newId();
    const mine = new Map(list.map((r) => [r[ID], JSON.stringify(r)]));
    const removed = [...known.keys()].filter((id) => !mine.has(id));
    const changed = [...mine].filter(([id, json]) => known.get(id) !== json);
    const stored = await update(DRAFTS_KEY, (old) => {
      // Einträge ohne Kennung stammen aus Versionen bis v3.0-a2.
      const out = (Array.isArray(old) ? old : []).filter(usable).map((r) => (r._draft ? r : { ...r, _draft: newId() }))
        .filter((r) => !removed.includes(r._draft));
      for (const [id, json] of changed) {
        const at = out.findIndex((r) => r._draft === id), next = { ...JSON.parse(json), _draft: id };
        if (at >= 0) out[at] = next;
        else if (!known.has(id)) out.push(next); // sonst hat ihn ein anderes Fenster gespeichert oder verworfen
      }
      return out;
    }, []);

    const before = known;
    known = new Map();
    let remote = false;
    for (const { _draft: id, ...recipe } of stored) {
      const json = JSON.stringify(recipe);
      known.set(id, json);
      const at = list.findIndex((r) => r[ID] === id);
      if (at < 0) {
        if (!mine.has(id)) { recipe[ID] = id; list.push(recipe); remote = true; } // sonst inzwischen hier entfernt
      } else if (json !== mine.get(id) && JSON.stringify(list[at]) === mine.get(id)) {
        // Dort bearbeitet. Dasselbe Objekt behalten: Haken der Prüfliste und ein offenes Formular hängen daran.
        for (const k of Object.keys(list[at])) delete list[at][k];
        Object.assign(list[at], recipe);
        remote = true;
      }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const id = list[i][ID];
      if (id && before.has(id) && !known.has(id)) { list.splice(i, 1); remote = true; }
    }
    if (removed.length || changed.length) tell();
    if (remote) onRemote();
  }

  /** Eigene Änderungen speichern und die der anderen Fenster übernehmen. → true; false = nicht gespeichert (z. B. Handy
   *  voll), die Liste bleibt dann nur im Speicher und der nächste Aufruf versucht es wieder. */
  function sync() {
    chain = chain.then(run).then(() => true, (e) => { console.warn("Entwürfe nicht gesichert:", e); return false; });
    return chain;
  }

  return { list, sync };
}
