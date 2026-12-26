// photoStore.js — gewählte, noch nicht gelesene Fotos auf dem Gerät sichern (#281). Teilt man ein Foto in die App,
// lädt Android sie neu; auch beim Fotografieren kann das Handy sie beenden. Ein eigener Cache, weil die Fotos groß
// sind: je Foto ein Eintrag, dazu je Fenster eine Liste (Reihenfolge, Verbindungen, Buchtitel). Ein Fenster ändert nur,
// was in seiner Liste steht; die Listen geschlossener Fenster übernimmt das nächste, das startet (#282).

import { WINDOW_ID, otherWindows, exclusive } from "../../data/windows.js";

export const PICKED_CACHE = "citchen-picked-photos"; // nicht „koch-v2…“: das löscht der Service Worker beim Update
const DIR = "./picked-photo/";
const LIST = "list"; // „list-<Fenster>“
const pathOf = (id) => DIR + encodeURIComponent(id);
const listOf = (owner) => `${DIR}${LIST}-${owner}`;
const nameOf = (url) => url.split("/").pop();
const namesIn = async (cache) => (await cache.keys()).map((req) => nameOf(req.url));

async function readList(cache, path) {
  const hit = await cache.match(path);
  return hit ? hit.json() : { book: "", photos: [] };
}
const writeList = (cache, owner, value) => cache.put(listOf(owner), new Response(JSON.stringify(value)));

let chain = Promise.resolve();
const inTurn = (fn) => {
  const p = chain.then(() => exclusive("picked-photos", fn));
  chain = p.catch(() => {});
  return p;
};

/** Stand sichern: { book, photos: [{ id, file, joined, failed? }] }. Nacheinander; ein Fehler (z. B. Speicher voll) kostet nur die Sicherung. */
export function savePicked({ book = "", photos }, store = globalThis.caches, owner = WINDOW_ID) {
  if (!store) return Promise.resolve();
  const items = photos.map(({ id, file, joined, failed }) => ({ id, file, joined: !!joined, failed: !!failed }));
  return inTurn(async () => {
    if (!items.length && !(await store.has(PICKED_CACHE))) return;
    const cache = await store.open(PICKED_CACHE);
    // Erst Platz machen, dann ablegen, zuletzt die Liste: ist der Speicher voll, fehlt höchstens das neue Foto,
    // und ein schon gelesenes kommt nie zurück (man würde es noch einmal bezahlen).
    const wanted = new Set(items.map((p) => p.id));
    for (const p of (await readList(cache, listOf(owner))).photos) if (!wanted.has(p.id)) await cache.delete(pathOf(p.id));
    if (!items.length) {
      await cache.delete(listOf(owner));
      if (!(await cache.keys()).length) await store.delete(PICKED_CACHE);
      return;
    }
    const have = new Set(await namesIn(cache));
    const kept = [];
    for (const { file, ...p } of items) {
      try {
        if (!have.has(nameOf(pathOf(p.id)))) await cache.put(pathOf(p.id), new Response(file, { headers: { "content-type": file.type } }));
        kept.push(p);
      } catch (e) { console.warn("Foto nicht gesichert:", e); }
    }
    await writeList(cache, owner, { book, photos: kept });
  }).catch((e) => console.warn("Fotos nicht gesichert:", e));
}

/** Gesicherte Fotos geschlossener Fenster übernehmen; { book: "", photos: [] }, wenn es keine gibt. */
export async function loadPicked(store = globalThis.caches, owner = WINDOW_ID, others = otherWindows) {
  const found = { book: "", photos: [] };
  if (!store) return found;
  await inTurn(async () => {
    if (!(await store.has(PICKED_CACHE))) return;
    const cache = await store.open(PICKED_CACHE);
    const open = await others();
    const names = await namesIn(cache);
    const isList = (n) => n === LIST || n.startsWith(LIST + "-");
    const free = names.filter((n) => isList(n) && !open.has(n.slice(LIST.length + 1)));
    for (const name of free) {
      const { book, photos } = await readList(cache, DIR + name);
      found.book ||= String(book || "");
      for (const p of photos) {
        const hit = await cache.match(pathOf(p.id));
        if (hit) found.photos.push({ ...p, file: await hit.blob() });
      }
    }
    if (found.photos.length) await writeList(cache, owner, { book: found.book, photos: found.photos.map(({ file, ...p }) => p) });
    for (const name of free) if (DIR + name !== listOf(owner)) await cache.delete(DIR + name);
    // Fotos ohne Liste: abgebrochen beim Sichern. Nur aufräumen, wenn kein anderes Fenster gerade daran sein kann.
    const mine = new Set(found.photos.map((p) => nameOf(pathOf(p.id))));
    if (!open.size) for (const n of names) if (!isList(n) && !mine.has(n)) await cache.delete(DIR + n);
  }).catch((e) => console.warn("Gesicherte Fotos nicht lesbar:", e));
  return found;
}
