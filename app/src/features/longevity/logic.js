// logic.js — reine Logik der „Longevity Kitchen“ (ohne DOM, getestet in test-longevity.js).

export const RATINGS = ["strong", "mixed", "weak", "guideline"];

/** Rezepte eines Themas, die es im Kochbuch noch gibt, in der Reihenfolge des Themas. */
export function recipesFor(topic, recipes) {
  return topic.recipes.map((id) => recipes.find((r) => r.id === id)).filter(Boolean);
}

/** Reihenfolge einer Runde: aus der Rundennummer gemischt, also auf jedem Gerät gleich. */
function shuffled(ids, round) {
  const out = [...ids];
  let seed = round;
  const random = () => { // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Thema des Tages (Kalendertag des Geräts): Alle kommen einmal dran, bevor sich eins wiederholt. */
export function topicOfDay(ids, date) {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
  const round = Math.floor(day / ids.length);
  const order = shuffled(ids, round);
  // Nicht zweimal hintereinander dasselbe, wenn eine neue Runde beginnt.
  if (ids.length > 2 && order[0] === shuffled(ids, round - 1).at(-1)) [order[0], order[1]] = [order[1], order[0]];
  return order[day % ids.length];
}

/** Kalendertag des Geräts als YYYY-MM-DD. */
export function dayKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
