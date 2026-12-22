// tourLogic.js — Schritt-Logik und Platzierung der Tour (#199). Rein (kein DOM), damit Node-Tests sie prüfen können.

export const createTour = (total) => ({ total, i: -1, missing: new Set() });

/** Nächster zeigbarer Schritt in Richtung dir (1 | -1); null = es gibt keinen mehr. */
export function neighbor(tour, dir) {
  for (let i = tour.i + dir; i >= 0 && i < tour.total; i += dir) if (!tour.missing.has(i)) return i;
  return null;
}

/** Anzeige „3 / 8“: Schritte, deren Element fehlt, zählen nicht mit. */
export function progress(tour) {
  let pos = 0, total = 0;
  for (let i = 0; i < tour.total; i++) {
    if (tour.missing.has(i)) continue;
    total++;
    if (i <= tour.i) pos++;
  }
  return { pos, total };
}

/** Kleinstes Rechteck um alle Rechtecke, auf den Bildschirm begrenzt; null = nichts davon ist zu sehen. */
export function unionRect(rects, vw, vh) {
  const r = rects.filter((x) => x.width > 0 && x.height > 0);
  if (!r.length) return null;
  const left = Math.max(0, Math.min(...r.map((x) => x.left))), top = Math.max(0, Math.min(...r.map((x) => x.top)));
  const right = Math.min(vw, Math.max(...r.map((x) => x.right))), bottom = Math.min(vh, Math.max(...r.map((x) => x.bottom)));
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

/**
 * Abstand der Sprechblase vom unteren Rand. Standard ist ganz unten (Daumen); verdeckt sie dort das Element,
 * sitzt sie direkt darüber. Passt beides nicht (kleines Handy), dann dort, wo sie weniger verdeckt: unten oder oben.
 */
export function bubbleBottom(rect, bubbleHeight, vh, gap = 14) {
  if (!rect || vh - rect.bottom >= bubbleHeight + 2 * gap) return gap;
  if (rect.top >= bubbleHeight + 2 * gap) return vh - rect.top + gap;
  const hiddenBelow = rect.bottom - (vh - gap - bubbleHeight), hiddenAbove = gap + bubbleHeight - rect.top;
  return hiddenAbove < hiddenBelow ? vh - gap - bubbleHeight : gap;
}
