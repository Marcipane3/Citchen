// recipeMerge.js — v2.15.1 (Epic T): sichere Rezept-Synchronisation, reine Funktionen (kein I/O).
//
// T1 — Drei-Wege-Merge pro Rezept statt „ganze Datei überschreiben“:
//   Jedes Gerät merkt sich die BASIS = der Stand, auf den es sich zuletzt mit Drive geeinigt hat.
//   Beim Abgleich (und damit bei jedem Speichern) wird pro Rezept-id verglichen:
//     nur lokal geändert → lokal · nur auf Drive geändert (Claude, v1, anderes Gerät) → Drive ·
//     beide geändert → pro Feld zusammenführen (lokale Feldänderung gewinnt bei Gleichstand).
//   Neu hinzugefügte Rezepte beider Seiten bleiben; gelöscht wird nur, was die andere Seite
//   unverändert gelassen hat (Bearbeiten schlägt Löschen).
// T2 — Kaputte Drive-Dateien nie übernehmen:
//   inspectRemote() lehnt Dateien ohne Rezept-Liste / in neuerem Format ab und rettet einzelne
//   kaputte Einträge (fehlende oder doppelte id → neue id, null → verworfen), statt den lokalen
//   Bestand zu leeren.

import { SCHEMA_VERSION, PERSONAL_FIELDS, withDefaults, makeIdFactory, envelopeProblem } from "./schema.js";

/** Fehler, bei dem die Drive-Datei NICHT übernommen werden darf (lokal bleibt alles). */
export class RemoteRejected extends Error {
  constructor(code, detail = "") { super(detail || code); this.code = code; this.rejected = true; }
}

/* ---------- T2: eingehende Datei prüfen ---------- */

/**
 * Prüft eine geparste rezepte.json, BEVOR irgendetwas lokal ersetzt wird.
 * → { collection: {version, updated, recipes}, notes: [string] } oder wirft RemoteRejected:
 *   "notObject"   — null, Zahl, Array …
 *   "noRecipes"   — kein `recipes`-Array (z. B. {} oder falscher Schlüssel)
 *   "newerFormat" — version > SCHEMA_VERSION (diese App versteht das Format nicht; nie überschreiben)
 * Einzelne kaputte Rezepte werden gerettet und in `notes` gemeldet, nie stillschweigend verloren.
 */
export function inspectRemote(json, { now = Date.now } = {}) {
  const problem = envelopeProblem(json);
  if (problem) throw new RemoteRejected(problem, problem === "newerFormat" ? `version ${json.version}` : "");

  const notes = [];
  const valid = json.recipes.filter((r) => r && typeof r === "object" && !Array.isArray(r));
  if (valid.length !== json.recipes.length) notes.push(`${json.recipes.length - valid.length} leere Einträge verworfen`);

  const seen = new Set();
  const nextId = makeIdFactory(valid.map((r) => r.id).filter((id) => typeof id === "string"), now);
  const recipes = valid.map((r) => {
    let id = typeof r.id === "string" && r.id.trim() ? r.id : null;
    if (!id) { id = nextId(); notes.push(`Rezept „${r.name || "?"}“ ohne id → ${id}`); }
    else if (seen.has(id)) { const fresh = nextId(); notes.push(`doppelte id ${id} („${r.name || "?"}“) → ${fresh}`); id = fresh; }
    seen.add(id);
    return withDefaults({ ...r, id });
  });

  return {
    collection: {
      version: typeof json.version === "number" ? json.version : SCHEMA_VERSION,
      updated: typeof json.updated === "string" ? json.updated : null,
      recipes,
    },
    notes,
  };
}

/* ---------- T1: Drei-Wege-Merge ---------- */

/** Stabiler Vergleich (Schlüsselreihenfolge egal). */
export function sameRecipe(a, b) { return stable(a) === stable(b); }
function stable(v) {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

/**
 * Gleicher Rezept-INHALT: persönliche Felder (♥, Bewertung, Fotos …), `origin` und fehlende Standardwerte
 * zählen nicht. `origin` (#72) ist kein persönliches Feld (der Export behält es), aber auch kein Inhalt:
 * ein importiertes Rezept mit "user" ist dasselbe wie sein Zwilling ohne Feld auf Drive.
 */
const NOT_CONTENT = new Set([...PERSONAL_FIELDS, "origin", "forkedFrom", "items"]); // forkedFrom: wie origin (#142) · items: abgeleitet (R3.2)
function contentOnly(r) {
  const full = withDefaults(r), out = {};
  for (const k of Object.keys(full)) if (!NOT_CONTENT.has(k)) out[k] = full[k];
  return out;
}
/** #130: Basis = Drive-Inhalt, aber persönliche Felder (♥, Bewertung …) wie in unserem gemerkten Stand —
 *  so gehen Änderungen eines anderen Geräts daran nicht still verloren (lokal gewinnt nur, was lokal neu ist). */
function ownWrite(p, r) {
  const b = { ...r }, dflt = withDefaults({});
  for (const k of PERSONAL_FIELDS) {
    if (k in p) b[k] = p[k];
    else if (k in b && stable(b[k]) !== stable(dflt[k])) delete b[k]; // fehlt bei uns = Standardwert
  }
  return b;
}
export function sameContent(a, b) { return stable(contentOnly(a)) === stable(contentOnly(b)); }

/** Feldweise: was lokal gegenüber der Basis geändert wurde, gewinnt; sonst der Drive-Stand. */
function mergeFields(base, local, remote) {
  const out = {};
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const localChanged = !sameRecipe(local[k], base[k]);
    const v = localChanged ? local[k] : remote[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** #91: gleicher Inhalt, Drive gewinnt — aber persönliche Felder, die Drive leer (= Standardwert) hat und lokal
 *  gesetzt sind (♥, Bewertung …), bleiben erhalten. Wo beide einen Wert haben, gilt Drive. */
function fillPersonalGaps(r, l) {
  const rd = withDefaults(r), ld = withDefaults(l), dflt = withDefaults({});
  const out = { ...r };
  for (const k of PERSONAL_FIELDS) {
    // #150: Drive-lastCooked "" = kein Wert (withDefaults kennt dafür keinen Standard)
    const emptyStr = k === "lastCooked" && rd[k] === "";
    const empty = rd[k] === undefined || emptyStr || stable(rd[k]) === stable(dflt[k]);
    if (empty && ld[k] !== undefined && ld[k] !== "" && stable(ld[k]) !== stable(dflt[k])) out[k] = l[k] !== undefined ? l[k] : ld[k];
  }
  return out;
}

const byId = (list) => new Map((list || []).map((r) => [r.id, r]));
export const sameCollection = (a, b) => a.length === b.length && a.every((r, i) => b[i] && r.id === b[i].id && sameRecipe(r, b[i]));
/** Dieselben Rezepte, Reihenfolge egal: der lokale Speicher sortiert nach id, der Bildschirm nicht (#293). */
export function sameRecipes(a, b) {
  const B = byId(b);
  return a.length === b.length && a.every((r) => B.has(r.id) && sameRecipe(r, B.get(r.id)));
}

/**
 * base   — letzter gemeinsamer Stand mit Drive (null = unbekannt, z. B. vor v2.15.1)
 * local  — lokale Sammlung · remote — geprüfte Drive-Sammlung (inspectRemote)
 * prefer — nur ohne Basis: wer bei Unterschieden gewinnt ("local" | "remote")
 * pendingBase — optional (#90): der Stand, den der letzte Abgleich VOR dem Drive-Schreiben gemerkt hat. Ging die
 *   Antwort von Drive verloren, kennt die Basis neue Rezepte nicht; steht ein solches auf Drive mit demselben
 *   Inhalt wie in pendingBase, ist es unser eigener Schreibvorgang → pendingBase gilt für diese id als Basis
 *   (kein Fork, spätere Änderungen werden normal gemergt). Weicht Drive von pendingBase ab, ist ein Partner-Edit
 *   nicht von einem unabhängigen Zwilling zu unterscheiden (auch wenn unser Schreiben nie ankam) → Fork wie
 *   bisher (Duplikat statt Datenverlust). #176: Eintrag { recipe, minted:true } = id wurde auf DIESEM Gerät
 *   vergeben (Herkunft statt Inhaltsvergleich) → Drive-Abweichung = Partner-Edit, kein Fork.
 * → { merged, removedRemotely: [ids lokal gelöscht, weil Drive sie löschte], conflicts: [ids beidseitig geändert],
 *     forked: [{from, to, name}] }
 *
 * forked (#49, DG-15): Beide Seiten haben UNABHÄNGIG ein Rezept mit derselben id angelegt (die Basis kennt
 * die id nicht), aber mit anderem Inhalt — typisch: eine importierte Datei, deren id auf Drive schon ein
 * anderes Gerät vergeben hat. Früher gewann still eine Seite. Jetzt bleibt das Drive-Rezept unter der id,
 * das lokale bekommt eine frische id. Unterscheiden sich nur persönliche Felder, ist es dasselbe Rezept.
 *
 * Reihenfolge: neue lokale Rezepte vorn (App fügt vorn ein), danach die Drive-Reihenfolge,
 * dann übrige lokale. Ohne Basis wird nichts gelöscht (Vereinigung) — kein Datenverlust beim Umstieg.
 */
export function mergeRecipes({ base, local, remote, prefer = "remote", pendingBase = null, now = Date.now }) {
  const B = base ? byId(base) : null, L = byId(local), R = byId(remote);
  // pendingBase-Einträge: Rezept (ältere Builds) oder { recipe, minted } (#176)
  const P = B && pendingBase ? new Map(pendingBase.map((e) => (e && e.recipe ? [e.recipe.id, e] : [e && e.id, { recipe: e, minted: false }]))) : null;
  const merged = new Map();
  const removedRemotely = [], conflicts = [], twins = [];

  const decide = (id) => {
    let b = B ? B.get(id) : undefined;
    const l = L.get(id), r = R.get(id);
    if (B && !b && P && P.has(id)) {                  // #90: verlorene Bestätigung
      const { recipe: p, minted } = P.get(id);
      if (r && sameContent(p, r)) b = ownWrite(p, r);     // Drive hat genau unseren Schreibvorgang
      else if (r && minted) b = p;                        // #176: auf diesem Gerät vergebene id → Drive-Abweichung ist ein Partner-Edit, p ist die Basis
    }
    if (l && r) {
      if (sameRecipe(l, r)) return l;
      if (B && !b && !sameContent(l, r)) { twins.push(l); return r; } // zwei verschiedene Rezepte, eine id
      if (!B || !b) return prefer === "local" ? l : sameContent(l, r) ? fillPersonalGaps(r, l) : r;
      if (sameRecipe(l, b)) return r;                 // nur Drive geändert
      if (sameRecipe(r, b)) return l;                 // nur lokal geändert
      conflicts.push(id);
      return mergeFields(b, l, r);                    // beide geändert → pro Feld
    }
    if (l) {                                          // fehlt auf Drive
      if (!B || !b) return l;                         // lokal neu (oder ohne Basis: behalten)
      if (sameRecipe(l, b)) { removedRemotely.push(id); return null; } // auf Drive gelöscht
      return l;                                       // lokal geändert schlägt Löschen
    }
    if (r) {                                          // fehlt lokal
      if (!B || !b) return r;                         // auf Drive neu (Claude, v1, anderes Gerät)
      if (sameRecipe(r, b)) return null;              // lokal gelöscht → bleibt gelöscht
      return r;                                       // auf Drive geändert schlägt Löschen
    }
    return null;
  };

  const order = [
    ...(local || []).filter((r) => !R.has(r.id) && !(B && B.has(r.id))).map((r) => r.id),
    ...(remote || []).map((r) => r.id),
    ...(local || []).map((r) => r.id),
  ];
  for (const id of order) {
    if (merged.has(id)) continue;
    const v = decide(id);
    merged.set(id, v);
  }
  const out = [...merged.values()].filter(Boolean);
  const forked = [];
  if (twins.length) {
    const nextId = makeIdFactory([...(base || []), ...(local || []), ...(remote || [])].map((r) => r.id), now);
    const copies = twins.map((l) => {
      const id = nextId();
      forked.push({ from: l.id, to: id, name: l.name });
      return { ...l, id };
    });
    out.unshift(...copies);                           // wie jedes lokal neue Rezept: vorn
  }
  return { merged: out, removedRemotely, conflicts, forked };
}

/**
 * T2: Würde der Merge auffällig viele Rezepte lokal löschen (Drive-Datei verstümmelt?), muss
 * vorher gefragt werden. Schwelle (Marcel 2026-10-26): ab 5 Rezepten ODER ab 20 % der Basis —
 * bei 105 Rezepten fragt die App also schon ab 5, nicht erst ab 22.
 */
export function suspiciousDrop(removedCount, baseCount) {
  return removedCount >= 5 || (baseCount > 0 && removedCount > 0 && removedCount / baseCount >= 0.2);
}
