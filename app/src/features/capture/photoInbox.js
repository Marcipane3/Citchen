// photoInbox.js — Fotos, die von außerhalb der Erfassungs-Ansicht kommen: vom „+“-Formular der Startseite
// (US-09) oder über das Teilen-Menü des Handys (US-13). Beide landen gewählt in der Foto-Karte;
// gelesen wird erst auf Knopfdruck.

// Hier legt der Service Worker geteilte Fotos ab (sw.js, gleicher Name dort; test-share-target.js bindet beide).
export const SHARE_CACHE = "citchen-shared-photos";

let handed = [];

/** Gewählte Fotos für die nächste Erfassungs-Ansicht bereitlegen. */
export function handOver(files) { handed = [...handed, ...files]; }

/** Bereitgelegte Fotos abholen (einmal). */
export function takeHandedOver() {
  const files = handed;
  handed = [];
  return files;
}

/** Geteilte Fotos abholen und aus dem Zwischenspeicher löschen. Leer, wenn nichts (Lesbares) ankam. */
export async function takeShared(store = globalThis.caches) {
  if (!store) return [];
  try {
    const cache = await store.open(SHARE_CACHE);
    const index = (req) => Number(new URL(req.url).pathname.split("/").pop());
    const keys = [...await cache.keys()].sort((a, b) => index(a) - index(b));
    const files = [];
    for (const key of keys) files.push(await (await cache.match(key)).blob());
    return files;
  } catch (e) {
    console.warn("Geteilte Fotos nicht lesbar:", e);
    return [];
  } finally {
    await store.delete(SHARE_CACHE).catch(() => {});
  }
}
