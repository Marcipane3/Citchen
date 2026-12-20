// Tests: data/recipeMerge.js (v2.15.1, Epic T1/T2) — reine Funktionen, die Spezifikation der
// sicheren Rezept-Synchronisation: Drei-Wege-Merge pro Rezept + Prüfung eingehender Drive-Dateien.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { mergeRecipes, inspectRemote, sameRecipe, sameCollection, sameContent, suspiciousDrop, RemoteRejected } from "../src/data/recipeMerge.js";
import { planImport } from "../src/data/recipeImport.js";

const r = (id, name, extra = {}) => ({ id, name, category: "Vegetarische Hauptgerichte", ...extra });
const names = (list) => list.map((x) => x.name);
const ids = (list) => list.map((x) => x.id);

/* ---------- Drei-Wege-Merge ---------- */

test("merge: nur Drive geändert → Drive-Stand", () => {
  const base = [r("a", "A")], local = [r("a", "A")], remote = [r("a", "A von Claude")];
  assertDeepEqual(names(mergeRecipes({ base, local, remote }).merged), ["A von Claude"]);
});

test("merge: nur lokal geändert → lokaler Stand", () => {
  const base = [r("a", "A")], local = [r("a", "A lokal")], remote = [r("a", "A")];
  assertDeepEqual(names(mergeRecipes({ base, local, remote }).merged), ["A lokal"]);
});

test("merge: beide geändert → pro Feld; bei demselben Feld gewinnt lokal; als Konflikt gemeldet", () => {
  const base = [r("a", "A", { rating: 0, time: "10 Min" })];
  const local = [r("a", "A", { rating: 5, time: "15 Min" })];
  const remote = [r("a", "A neu", { rating: 0, time: "20 Min" })];
  const { merged, conflicts } = mergeRecipes({ base, local, remote });
  assertDeepEqual(merged[0], r("a", "A neu", { rating: 5, time: "15 Min" }));
  assertDeepEqual(conflicts, ["a"]);
});

test("merge: Feld lokal entfernt bleibt entfernt; auf Drive hinzugefügtes Feld kommt dazu", () => {
  const base = [r("a", "A", { feedback: "zu salzig" })];
  const local = [r("a", "A", { rating: 3 })];                         // feedback geleert (gelöscht) + rating neu
  const remote = [r("a", "A", { feedback: "zu salzig", nutrition: "520 kcal" })];
  const m = mergeRecipes({ base, local, remote }).merged[0];
  assertEqual(m.feedback, undefined);
  assertEqual(m.rating, 3);
  assertEqual(m.nutrition, "520 kcal");
});

test("merge: neue Rezepte beider Seiten bleiben; neue lokale vorn, dann Drive-Reihenfolge", () => {
  const base = [r("a", "A")];
  const local = [r("l", "Lokal neu"), r("a", "A")];
  const remote = [r("c", "Claude neu"), r("a", "A")];
  assertDeepEqual(ids(mergeRecipes({ base, local, remote }).merged), ["l", "c", "a"]);
});

test("merge: auf Drive gelöscht + lokal unverändert → gelöscht (und gemeldet)", () => {
  const base = [r("a", "A"), r("b", "B")], local = [r("a", "A"), r("b", "B")], remote = [r("a", "A")];
  const out = mergeRecipes({ base, local, remote });
  assertDeepEqual(ids(out.merged), ["a"]);
  assertDeepEqual(out.removedRemotely, ["b"]);
});

test("merge: auf Drive gelöscht, aber lokal bearbeitet → bleibt (Bearbeiten schlägt Löschen)", () => {
  const base = [r("b", "B")], local = [r("b", "B lokal")], remote = [];
  assertDeepEqual(names(mergeRecipes({ base, local, remote }).merged), ["B lokal"]);
});

test("merge: lokal gelöscht + Drive unverändert → bleibt gelöscht; Drive geändert → kommt zurück", () => {
  const base = [r("a", "A"), r("b", "B")];
  assertDeepEqual(ids(mergeRecipes({ base, local: [r("a", "A")], remote: base }).merged), ["a"]);
  assertDeepEqual(ids(mergeRecipes({ base, local: [r("a", "A")], remote: [r("a", "A"), r("b", "B neu")] }).merged), ["a", "b"]);
});

test("merge ohne Basis: Vereinigung (nichts wird gelöscht); Unterschiede nach `prefer`", () => {
  const local = [r("a", "A lokal"), r("l", "nur lokal")], remote = [r("a", "A Drive"), r("c", "nur Drive")];
  const viaRemote = mergeRecipes({ base: null, local, remote, prefer: "remote" }).merged;
  assertDeepEqual(names(viaRemote).sort(), ["A Drive", "nur Drive", "nur lokal"]);
  const viaLocal = mergeRecipes({ base: null, local, remote, prefer: "local" }).merged;
  assertDeepEqual(names(viaLocal).sort(), ["A lokal", "nur Drive", "nur lokal"]);
});

/* ---------- #49 (DG-15): gleiche id, zwei verschiedene Rezepte ---------- */

test("#49: id lokal neu UND auf Drive neu, anderer Inhalt → beide Rezepte bleiben, das lokale bekommt eine frische id", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Importiert vom Freund", { tips: "x" }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Vom anderen Gerät")];
  const out = mergeRecipes({ base, local, remote, now: () => 5000 });
  assertDeepEqual(names(out.merged).sort(), ["A", "Importiert vom Freund", "Vom anderen Gerät"]);
  assertEqual(out.merged.find((x) => x.id === "n1").name, "Vom anderen Gerät", "Drive behält die id");
  const copy = out.merged.find((x) => x.name === "Importiert vom Freund");
  assertEqual(copy.id, "r5000");
  assertEqual(copy.tips, "x", "Inhalt des lokalen Rezepts bleibt");
  assertDeepEqual(out.forked, [{ from: "n1", to: "r5000", name: "Importiert vom Freund" }]);
  assertEqual(new Set(ids(out.merged)).size, 3, "ids eindeutig");
  assertEqual(out.merged[0].id, "r5000", "lokal neues Rezept steht vorn");
  assertEqual(local[0].id, "n1", "Eingabe nicht verändert");
});

test("#49: frische id weicht allen bekannten ids aus (Basis, lokal, Drive)", () => {
  const out = mergeRecipes({
    base: [r("r5000", "Basis")], local: [r("n1", "Lokal"), r("r5000", "Basis"), r("r5001", "Lokal 2")],
    remote: [r("r5000", "Basis"), r("n1", "Drive"), r("r5002", "Drive 2")], now: () => 5000,
  });
  assertEqual(out.forked.length, 1);
  assertEqual(out.forked[0].to, "r5003");
  assertEqual(new Set(ids(out.merged)).size, out.merged.length);
});

test("#49: gleiche id, gleicher Inhalt, nur persönliche Felder anders → dasselbe Rezept, keine Kopie", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Importiert", { favorite: true, rating: 4 }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Importiert", { cookedCount: 2 })];
  const out = mergeRecipes({ base, local, remote });
  assertEqual(out.merged.length, 2);
  assertDeepEqual(out.forked, []);
  assertEqual(out.merged.find((x) => x.id === "n1").cookedCount, 2, "wie bisher: Drive-Stand");
});

test("origin (#72): sameContent ignoriert origin, aber nicht den Inhalt", () => {
  assert(sameContent(r("a", "A"), r("a", "A", { origin: "user" })), "nur origin anders → gleicher Inhalt");
  assert(sameContent(r("a", "A", { origin: "user" }), r("a", "A", { origin: "shared" })), "andere origin-Werte → gleicher Inhalt");
  assert(!sameContent(r("a", "A", { origin: "user" }), r("a", "B", { origin: "user" })), "anderer Name bleibt anderer Inhalt");
});

test("origin (#72): mergeRecipes — ein lokaler Zwilling, der sich von Drive nur in origin unterscheidet, ist dasselbe Rezept", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Importiert", { origin: "user" }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Importiert")];
  const out = mergeRecipes({ base, local, remote, now: () => 5000 });
  assertEqual(out.merged.length, 2, "keine Kopie");
  assertDeepEqual(out.forked, []);
  assertEqual(new Set(ids(out.merged)).size, 2);
});

test("origin (#72): Backup importieren, danach anmelden — Drive kennt das Rezept ohne origin → keine Doppelung", () => {
  const base = [r("r-old", "Alt")];
  const backup = [r("r-claude-1", "Von Claude")];
  const { toAdd } = planImport(backup, base);
  assertEqual(toAdd[0].origin, "user", "Import stempelt");
  const local = [...toAdd, ...base];
  const remote = [r("r-claude-1", "Von Claude"), r("r-old", "Alt")];
  const out = mergeRecipes({ base, local, remote, now: () => 1700000000000 });
  assertDeepEqual(ids(out.merged).sort(), ["r-claude-1", "r-old"]);
  assertDeepEqual(out.forked, []);
});

test("mergeRecipes twin: same content, local-only personal fields", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Zwilling", { favorite: true, rating: 4 }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Zwilling")];
  const out = mergeRecipes({ base, local, remote });
  const t = out.merged.find((x) => x.id === "n1");
  assertEqual(out.merged.length, 2);
  assertDeepEqual(out.forked, []);
  assertEqual(t.favorite, true, "lokales ♥ bleibt");
  assertEqual(t.rating, 4, "lokale Bewertung bleibt");
  assert(!sameCollection(out.merged, remote), "Merge weicht von Drive ab → wird zurückgeschrieben");
});

test("mergeRecipes twin: beide Seiten haben ♥/Bewertung → Drive gewinnt", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Zwilling", { favorite: true, rating: 4 }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Zwilling", { favorite: true, rating: 2 })];
  const t = mergeRecipes({ base, local, remote }).merged.find((x) => x.id === "n1");
  assertEqual(t.rating, 2);
  assertEqual(t.favorite, true);
});

test("mergeRecipes twin: Drive hat ♥/Bewertung, lokal nichts → Drive-Wert bleibt", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Zwilling"), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Zwilling", { favorite: true, rating: 5 })];
  const t = mergeRecipes({ base, local, remote }).merged.find((x) => x.id === "n1");
  assertEqual(t.rating, 5);
  assertEqual(t.favorite, true);
});

test("#91: Drive-lastCooked \"\" gilt als leer, lokales Datum bleibt", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Zwilling", { lastCooked: "12. November 2026", cookedCount: 3 }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Zwilling", { lastCooked: "" })];
  const t = mergeRecipes({ base, local, remote }).merged.find((x) => x.id === "n1");
  assertEqual(t.lastCooked, "12. November 2026");
  assertEqual(t.cookedCount, 3);
});

test("#91: beide Seiten haben lastCooked → Drive gewinnt", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Zwilling", { lastCooked: "12. November 2026" }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Zwilling", { lastCooked: "1. Dezember 2026" })];
  const t = mergeRecipes({ base, local, remote }).merged.find((x) => x.id === "n1");
  assertEqual(t.lastCooked, "1. Dezember 2026");
});

test("#91: lastCooked auf beiden Seiten leer oder fehlend → bleibt leer, kein \"undefined\"", () => {
  for (const lc of ["", undefined]) {
    const base = [r("a", "A")];
    const local = [r("n1", "Zwilling", lc === undefined ? {} : { lastCooked: lc }), r("a", "A")];
    const remote = [r("a", "A"), r("n1", "Zwilling", { lastCooked: "" })];
    const t = mergeRecipes({ base, local, remote }).merged.find((x) => x.id === "n1");
    assert(!t.lastCooked, "leer");
    assert(String(t.lastCooked) !== "undefined");
  }
});

test("mergeRecipes twin: anderer Inhalt bleibt Fork (Lücken füllen gilt nur bei gleichem Inhalt)", () => {
  const base = [r("a", "A")];
  const local = [r("n1", "Lokal", { favorite: true, rating: 4 }), r("a", "A")];
  const remote = [r("a", "A"), r("n1", "Drive")];
  const out = mergeRecipes({ base, local, remote });
  assertEqual(out.forked.length, 1);
  assert(!out.merged.find((x) => x.id === "n1").rating, "Drive-Rezept unverändert");
});

test("#49: ohne Basis bleibt die alte Regel (Umstieg: sonst verdoppelten sich alle geänderten Rezepte)", () => {
  const out = mergeRecipes({ base: null, local: [r("a", "A lokal")], remote: [r("a", "A Drive")] });
  assertEqual(out.merged.length, 1);
  assertDeepEqual(out.forked, []);
});

test("#49: bekannte id (in der Basis) wird nie verdoppelt — beidseitig geändert bleibt feldweises Zusammenführen", () => {
  const base = [r("a", "A", { tips: "t" })];
  const out = mergeRecipes({ base, local: [r("a", "A lokal", { tips: "t" })], remote: [r("a", "A", { tips: "Drive" })] });
  assertEqual(out.merged.length, 1);
  assertDeepEqual(out.forked, []);
  assertDeepEqual(out.conflicts, ["a"]);
});

test("merge: identische Seiten → unverändert, keine Konflikte", () => {
  const list = [r("a", "A"), r("b", "B")];
  const out = mergeRecipes({ base: list, local: list, remote: list });
  assertDeepEqual(out.merged, list);
  assertDeepEqual([out.conflicts, out.removedRemotely], [[], []]);
});

test("sameRecipe: Schlüsselreihenfolge egal, Werte nicht", () => {
  assert(sameRecipe({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 }));
  assert(!sameRecipe({ a: 1 }, { a: 2 }));
  assert(!sameRecipe({ a: [1, 2] }, { a: [2, 1] }));
});

/* ---------- Eingangsprüfung ---------- */

const rejects = (json, code) => {
  try { inspectRemote(json); } catch (e) { assert(e instanceof RemoteRejected, "falscher Fehlertyp"); assertEqual(e.code, code); return; }
  throw new Error("nicht abgelehnt: " + JSON.stringify(json));
};

test("inspectRemote: lehnt Nicht-Objekte, fehlende Rezeptliste und neueres Format ab", () => {
  rejects(null, "notObject");
  rejects([], "notObject");
  rejects("text", "notObject");
  rejects({}, "noRecipes");
  rejects({ version: 3, recipes: null }, "noRecipes");
  rejects({ version: 3, Rezepte: [] }, "noRecipes");
  rejects({ version: 4, recipes: [] }, "newerFormat");
});

test("inspectRemote: leere Liste ist gültig (Löschen wird dann über den Merge + Rückfrage geregelt)", () => {
  const { collection, notes } = inspectRemote({ version: 3, recipes: [] });
  assertDeepEqual([collection.recipes, notes], [[], []]);
});

test("inspectRemote: rettet Einträge statt sie zu verlieren — fehlende id, doppelte id, null", () => {
  const { collection, notes } = inspectRemote({
    version: 3, updated: "2026-10-19T10:00:00.000Z",
    recipes: [r("a", "A"), null, { name: "ohne id", category: "Vegetarische Hauptgerichte" }, r("a", "doppelt")],
  }, { now: () => 1000 });
  assertDeepEqual(names(collection.recipes), ["A", "ohne id", "doppelt"]);
  assertEqual(new Set(ids(collection.recipes)).size, 3, "ids eindeutig");
  assertEqual(collection.recipes[0].id, "a", "die erste behält ihre id");
  assertEqual(notes.length, 3);
  assertEqual(collection.updated, "2026-10-19T10:00:00.000Z");
});

test("inspectRemote: ergänzt v1-Defaults wie loadCollection (rating, favorite …)", () => {
  const { collection } = inspectRemote({ version: 3, recipes: [r("a", "A")] });
  assertEqual(collection.recipes[0].rating, 0);
  assertEqual(collection.recipes[0].favorite, false);
});

test("suspiciousDrop: ab 5 Rezepten oder ab 20 % fragen (Marcel 2026-10-26)", () => {
  assert(!suspiciousDrop(0, 105));
  assert(!suspiciousDrop(1, 105));
  assert(!suspiciousDrop(4, 105));
  assert(suspiciousDrop(5, 105));           // früher erst ab 22 von 105
  assert(suspiciousDrop(20, 105));
  assert(suspiciousDrop(65, 105));          // Probe aus DG-03: 105 → 40
  assert(suspiciousDrop(105, 105));
  assert(!suspiciousDrop(1, 10));           // 10 %
  assert(suspiciousDrop(2, 10));            // 20 %
  assert(suspiciousDrop(3, 10));
  assert(!suspiciousDrop(0, 0));
});

/* ---------- sameCollection: Wahrheitstabelle (entscheidet, ob Sync schreibt; TW-22) ---------- */
// Charakterisierung des heutigen Verhaltens: reihenfolge-sensitiv, vergleicht ALLE Felder inkl. persönlicher.

test("sameCollection: gleiche Listen → true (fängt: Vergleich komplett auf false)", () => {
  assert(sameCollection([r("a", "A"), r("b", "B")], [r("a", "A"), r("b", "B")]));
});

test("sameCollection: beide leer → true", () => {
  assert(sameCollection([], []));
});

test("sameCollection: unterschiedliche Länge → false (fängt: Längenprüfung entfernt, a ⊂ b)", () => {
  assert(!sameCollection([r("a", "A")], [r("a", "A"), r("b", "B")]));
  assert(!sameCollection([r("a", "A"), r("b", "B")], [r("a", "A")]));
});

test("sameCollection: gleiche ids in anderer Reihenfolge → false (dokumentiert: reihenfolge-sensitiv)", () => {
  assert(!sameCollection([r("a", "A"), r("b", "B")], [r("b", "B"), r("a", "A")]));
});

test("sameCollection: gleiche id, anderer Inhalt → false (fängt: sameRecipe-Prüfung entfernt)", () => {
  assert(!sameCollection([r("a", "A")], [r("a", "Anders")]));
});

test("sameCollection: gleiche id, nur persönliches Feld anders → false (sameRecipe vergleicht alles)", () => {
  assert(!sameCollection([{ ...r("a", "A"), favorite: false }], [{ ...r("a", "A"), favorite: true }]));
});

test("sameCollection: gleicher Inhalt, andere Schlüsselreihenfolge → true", () => {
  const x = r("a", "A");
  const y = Object.fromEntries(Object.entries(x).reverse());
  assert(sameCollection([x], [y]));
});

test("sameCollection: andere id bei gleichem Inhalt → false (id-Prüfung ist redundant: sameRecipe vergleicht die id mit)", () => {
  assert(!sameCollection([{ ...r("a", "A") }], [{ ...r("a", "A"), id: "z" }]));
});

test("sameCollection: undefined-Slot / kürzere zweite Liste → false", () => {
  assert(!sameCollection([r("a", "A")], [undefined]));
  assert(!sameCollection([r("a", "A"), r("b", "B")], [r("a", "A")]));
  assert(!sameCollection([r("a", "A")], []));
});

test("items: abgeleitet, zählt nicht als Inhalt (zwei Geräte, nur items verschieden → dasselbe Rezept) (#107)", () => {
  const a = r("a", "A", { items: [{ text: "Salz", buy: false, optional: false }] }), b = r("a", "A");
  assert(sameContent(a, b));
});

/* ---------- #90: verlorene Drive-Bestätigung (pendingBase) ---------- */

test("#90 lost ack + later local edit does not fork", () => {
  const x1 = r("x", "X"), x2 = r("x", "X", { tips: "lokal bearbeitet" });
  const out = mergeRecipes({ base: [], local: [x2], remote: [x1], pendingBase: [x1], now: () => 5000 });
  assertDeepEqual(out.forked, []);
  assertEqual(out.merged.length, 1);
  assertEqual(out.merged[0].tips, "lokal bearbeitet");
});

test("#90: Schreiben fehlgeschlagen, fremder Zwilling mit gleicher id → Fork, beide bleiben", () => {
  const mine = r("x", "Mein Import"), theirs = r("x", "Anderes Rezept vom Partner");
  const out = mergeRecipes({ base: [], local: [mine], remote: [theirs], pendingBase: [mine], now: () => 5000 });
  assertEqual(out.forked.length, 1);
  assertDeepEqual(names(out.merged).sort(), ["Anderes Rezept vom Partner", "Mein Import"]);
});

test("#90: Partner-Rezept in pendingBase (reiner mergeRecipes-Fall) wird nicht als lokal gelöscht gewertet, wenn pendingBase nur Eigenes enthält", () => {
  const a = r("a", "A"), x = r("x", "X"), y = r("y", "Y");
  const out = mergeRecipes({ base: [a], local: [x, a], remote: [y, a], pendingBase: [x, a] });
  assertDeepEqual(names(out.merged).sort(), ["A", "X", "Y"]);
});

test("#90: lost ack, beide Seiten weichen von pendingBase ab → nicht unterscheidbar von Zwilling: Fork (kein Datenverlust)", () => {
  const out = mergeRecipes({ base: [], local: [r("x", "X", { time: "15 Min" })], remote: [r("x", "X neu")], pendingBase: [r("x", "X")], now: () => 5000 });
  assertEqual(out.forked.length, 1);
  assertEqual(out.merged.length, 2);
});

test("#90: lost ack, Drive = pendingBase, lokal geändert, Drive-Rezept bekommt Felder → pro Feld", () => {
  const x1 = r("x", "X", { time: "10 Min" });
  const out = mergeRecipes({ base: [], local: [r("x", "X", { time: "15 Min" })], remote: [x1], pendingBase: [x1], now: () => 5000 });
  assertDeepEqual(out.forked, []);
  assertEqual(out.merged[0].time, "15 Min");
});

test("#90: unabhängiger Zwilling (Drive-Inhalt ≠ pendingBase) forkt weiter", () => {
  const out = mergeRecipes({
    base: [], local: [r("x", "Lokal", { tips: "a" })], remote: [r("x", "Drive vom Partner")],
    pendingBase: [r("x", "Lokal")], now: () => 5000,
  });
  assertEqual(out.forked.length, 1);
  assertEqual(out.merged.length, 2);
});

test("#90: ohne pendingBase bleibt #49 unverändert (Fork)", () => {
  const out = mergeRecipes({ base: [], local: [r("x", "X", { tips: "b" })], remote: [r("x", "X")], now: () => 5000 });
  assertEqual(out.forked.length, 1);
});

test("#90: nach verlorener Bestätigung lokal gelöscht → bleibt gelöscht", () => {
  const x1 = r("x", "X");
  const out = mergeRecipes({ base: [], local: [], remote: [x1], pendingBase: [x1] });
  assertEqual(out.merged.length, 0);
});

test("mergeRecipes #90: lost ack + other device sets favorite → favorite kept, no fork", () => {
  const x1 = r("x", "X");
  const out = mergeRecipes({ base: [], local: [x1], remote: [r("x", "X", { favorite: true })], pendingBase: [x1], now: () => 5000 });
  assertDeepEqual(out.forked, []);
  assertEqual(out.merged.length, 1);
  assertEqual(out.merged[0].favorite, true);
});

test("mergeRecipes #90: lost ack + other device sets rating, cookedCount, photos → all kept", () => {
  const x1 = r("x", "X");
  const remote = r("x", "X", { rating: 4, cookedCount: 3, photos: ["p1"] });
  const out = mergeRecipes({ base: [], local: [x1], remote: [remote], pendingBase: [x1], now: () => 5000 });
  assertDeepEqual(out.forked, []);
  assertEqual(out.merged[0].rating, 4);
  assertEqual(out.merged[0].cookedCount, 3);
  assertDeepEqual(out.merged[0].photos, ["p1"]);
});

test("mergeRecipes #90: lost ack, local edit + other device favorite → both survive", () => {
  const x1 = r("x", "X");
  const out = mergeRecipes({ base: [], local: [r("x", "X", { tips: "lokal" })], remote: [r("x", "X", { favorite: true })], pendingBase: [x1], now: () => 5000 });
  assertDeepEqual(out.forked, []);
  assertEqual(out.merged[0].tips, "lokal");
  assertEqual(out.merged[0].favorite, true);
});

/* ---------- #176: Herkunft (minted) statt Inhaltsvergleich ---------- */

test("#176 lost ack then partner edit: one recipe, partner's name", () => {
  const mine = r("x", "X"), theirs = r("x", "X korrigiert");
  const out = mergeRecipes({ base: [], local: [mine], remote: [theirs], pendingBase: [{ recipe: mine, minted: true }], now: () => 5000 });
  assertDeepEqual(out.forked, []);
  assertEqual(out.merged.length, 1);
  assertEqual(out.merged[0].name, "X korrigiert");
});

test("#176 minted flag does not bypass the collision fork", () => {
  const mine = r("x", "Mein Import"), theirs = r("x", "Anderes Rezept vom Partner");
  const out = mergeRecipes({ base: [], local: [mine], remote: [theirs], pendingBase: [{ recipe: mine, minted: false }], now: () => 5000 });
  assertEqual(out.forked.length, 1);
  assertDeepEqual(names(out.merged).sort(), ["Anderes Rezept vom Partner", "Mein Import"]);
});

test("#176 pendingBase without minted flag keeps the content rule", () => {
  const out = mergeRecipes({ base: [], local: [r("x", "X", { time: "15 Min" })], remote: [r("x", "X neu")], pendingBase: [r("x", "X")], now: () => 5000 });
  assertEqual(out.forked.length, 1);
  assertEqual(out.merged.length, 2);
});

/* ---------- forkedFrom (R6.1, #142) ---------- */
test("forkedFrom (#142): sameContent ignoriert origin + forkedFrom, aber nicht den Inhalt", () => {
  assert(sameContent(r("a", "A"), r("a", "A", { origin: "user", forkedFrom: "a" })), "nur origin/forkedFrom anders → gleicher Inhalt");
  assert(!sameContent(r("a", "A"), r("a", "B", { origin: "user", forkedFrom: "a" })), "anderer Name bleibt anderer Inhalt");
});

test("forkedFrom (#142): mergeRecipes — Zwilling, der sich von Drive nur in origin/forkedFrom unterscheidet, ist dasselbe Rezept", () => {
  const base = [r("b", "B")];
  const local = [r("n1", "Importiert", { origin: "user", forkedFrom: "a" }), r("b", "B")];
  const remote = [r("b", "B"), r("n1", "Importiert")];
  const out = mergeRecipes({ base, local, remote, now: () => 5000 });
  assertEqual(out.merged.length, 2, "keine Kopie");
  assertDeepEqual(out.forked, []);
});

test("forkedFrom (#142): mergeRecipes — lokal zur eigenen Version gemachtes Grundrezept gewinnt mit origin + forkedFrom", () => {
  const base = [r("a", "A")];
  const remote = [r("a", "A")];
  const local = [r("a", "A meine", { origin: "user", forkedFrom: "a" })];
  const got = mergeRecipes({ base, local, remote }).merged.find((x) => x.id === "a");
  assertEqual(got.name, "A meine");
  assertEqual(got.origin, "user");
  assertEqual(got.forkedFrom, "a");
});
