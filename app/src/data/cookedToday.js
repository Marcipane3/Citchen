// cookedToday.js — welche Gerichte heute schon als gekocht zählen, egal wo es getippt wurde (Rezept, Wochenplan, Ende des
// Kochmodus). So zählt ein Kochen einmal. Nur auf diesem Gerät (kv), nur für den laufenden Tag.
import * as db from "./db.js";
import { dayString } from "./mealLog.js";

const KEY = "cookedToday";
const here = new Map(); // sofort, bevor irgendetwas gespeichert ist: Rezept-ID → { day, finished }

function put(id, entry) {
  const day = dayString(new Date());
  if (entry) here.set(id, { day, ...entry }); else here.delete(id);
  db.kvUpdate(KEY, (old) => {
    const { [id]: _, ...ids } = old?.day === day ? old.ids : {};
    return { day, ids: entry ? { ...ids, [id]: entry } : ids };
  }, null).catch(() => {});
}

/** finished: am Ende des Kochmodus gezählt. */
export const noteCooked = (id, { finished = false } = {}) => put(id, { finished });
/** Das Speichern ist gescheitert: es zählt doch nicht. */
export const forgetCooked = (id) => put(id, null);

/** → { finished } oder null, wenn das Gericht heute noch nicht zählt. */
export async function cookedToday(id) {
  const day = dayString(new Date());
  const mem = here.get(id);
  if (mem?.day === day) return mem;
  const kv = await db.kvGet(KEY, null).catch(() => null);
  return (kv?.day === day && kv.ids[id]) || null;
}
