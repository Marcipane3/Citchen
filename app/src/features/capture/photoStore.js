// photoStore.js — gewählte, noch nicht gelesene Fotos auf dem Gerät sichern (#281). Teilt man ein Foto in die App,
// lädt Android sie neu; auch beim Fotografieren kann das Handy sie beenden. Ein eigener Cache, weil die Fotos groß
// sind: je Foto ein Eintrag, dazu die Liste (Reihenfolge, Verbindungen, Buchtitel). 

export const PICKED_CACHE = "citchen-picked-photos"; // nicht „koch-v2…“: das löscht der Service Worker beim Update
const LIST = "./picked-photo/list";
const pathOf = (id) => `./picked-photo/${encodeURIComponent(id)}`;
const nameOf = (url) => url.split("/").pop();

let chain = Promise.resolve();

/** Stand sichern: { book, photos: [{ id, file, joined, failed? }] }. Nacheinander; ein Fehler (z. B. Speicher voll) kostet nur die Sicherung. */
export function savePicked({ book = "", photos }, store = globalThis.caches) {
  if (!store) return chain;
  const items = photos.map(({ id, file, joined, failed }) => ({ id, file, joined: !!joined, failed: !!failed }));
  chain = chain.then(async () => {
    if (!items.length) { await store.delete(PICKED_CACHE); return; }
    const cache = await store.open(PICKED_CACHE);
    // Erst Platz machen, dann ablegen, zuletzt die Liste: ist der Speicher voll, fehlt höchstens das neue Foto,
    // und ein schon gelesenes kommt nie zurück (man würde es noch einmal bezahlen).
    const wanted = new Set(items.map((p) => nameOf(pathOf(p.id))));
    const have = new Set();
    for (const req of await cache.keys()) {
      const name = nameOf(req.url);
      if (wanted.has(name)) have.add(name);
      else if (name !== nameOf(LIST)) await cache.delete(req);
    }
    const kept = [];
    for (const { file, ...p } of items) {
      try {
        if (!have.has(nameOf(pathOf(p.id)))) await cache.put(pathOf(p.id), new Response(file, { headers: { "content-type": file.type } }));
        kept.push(p);
      } catch (e) { console.warn("Foto nicht gesichert:", e); }
    }
    await cache.put(LIST, new Response(JSON.stringify({ book, photos: kept })));
  }).catch((e) => console.warn("Fotos nicht gesichert:", e));
  return chain;
}

/** Gesicherten Stand lesen, ohne ihn zu löschen; { book: "", photos: [] }, wenn es keinen gibt. */
export async function loadPicked(store = globalThis.caches) {
  const none = { book: "", photos: [] };
  if (!store) return none;
  try {
    await chain;
    if (!(await store.has(PICKED_CACHE))) return none;
    const cache = await store.open(PICKED_CACHE);
    const list = await cache.match(LIST);
    if (!list) return none;
    const { book, photos } = await list.json();
    const out = [];
    for (const p of photos) {
      const hit = await cache.match(pathOf(p.id));
      if (hit) out.push({ ...p, file: await hit.blob() });
    }
    return { book: String(book || ""), photos: out };
  } catch (e) {
    console.warn("Gesicherte Fotos nicht lesbar:", e);
    return none;
  }
}
