// photoQueue.js — pure Regeln für die Foto-Erfassung mit vielen Seiten (Node-testbar, kein DOM).

import { TASKS } from "../../ai/models.js";
import { costOf } from "../../ai/usage.js";

export const MAX_PHOTOS = 80;

/** Fehlerarten, bei denen weitere Fotos auch scheitern würden → der Lauf hält an, der Rest bleibt gewählt. */
const STOP_KINDS = new Set(["nokey", "offline", "auth", "ratelimit", "overloaded", "credit"]);
export function stopsQueue(e) {
  return !!e && (STOP_KINDS.has(e.kind) || e.status === 403 || e.status === 404 || e.status >= 500); // kein Zugriff, Modell fehlt, Ausfall
}

/** Fotos → Rezept-Gruppen: `joined` hängt eine Seite an die davor. Das erste Foto beginnt immer eine Gruppe. */
export function groupPhotos(photos) {
  const groups = [];
  for (const p of photos) {
    if (p.joined && groups.length) groups[groups.length - 1].push(p);
    else groups.push([p]);
  }
  return groups;
}

/** Nach einem Teil-Lauf bleiben ganze Gruppen übrig; die erste Seite darf nie an nichts hängen. */
export function remainingPhotos(groups, doneCount, failed = []) {
  const rest = [...failed, ...groups.slice(doneCount)];
  return rest.flatMap((g) => g.map((p, i) => ({ ...p, joined: i > 0 })));
}

// Grobe Mittelwerte: Buchseite mit 1568 px Kantenlänge, Prompt, ein Rezept als Antwort (inkl. Denken).
const TOKENS_PER_PAGE = 2500, TOKENS_PROMPT = 900, TOKENS_ANSWER = 1500;

/** Geschätzte Kosten in US-$ für diese Gruppen (Anzeige vor dem Start). */
export function estimateCost(groups) {
  const pages = groups.reduce((n, g) => n + g.length, 0);
  return costOf(TASKS.capture.model, {
    in: pages * TOKENS_PER_PAGE + groups.length * TOKENS_PROMPT,
    out: groups.length * TOKENS_ANSWER, cr: 0, cw: 0, wf: 0,
  }) || 0;
}
