// Tests (#290): zwei Fenster derselben App speichern gleichzeitig Rezepte. Beide teilen IndexedDB und die
// Drive-Datei, haben aber je eine eigene Warteschlange. Teil 1: der echte Weg (sync.js + db.js) gegen das
// IndexedDB-Double, jedes Fenster = ein frisch geladenes sync.js. Teil 2: die Abgleich-Regel Schritt für Schritt.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { stores } from "./fake-idb.js";
import * as db from "../src/data/db.js";
import * as drive from "../src/data/drive.js";
import { recipeSync, RECIPE_STATUS } from "../src/data/syncRules.js";
import { createSyncEngine } from "../src/data/syncCore.js";
import { withDefaults } from "../src/data/schema.js";
import { sameCollection } from "../src/data/recipeMerge.js";
import { buildStarterMap } from "../src/data/englishStarters.js";
import { addRecipe, getRecipe, setRecipes, setSaveChangeForTest } from "../src/store.js";

const recipe = (id, name, extra = {}) => withDefaults({ id, name, category: "Vegetarische Hauptgerichte", ingredients: ["1 Zutat"], steps: ["Kochen."], ...extra });
const add = (r) => (list) => [r, ...list];
const rename = (id, name) => (list) => list.map((r) => (r.id === id ? { ...r, name } : r));
const namesOf = (list) => list.map((r) => r.name).sort();
const clone = (v) => structuredClone(v);
const tick = () => new Promise((r) => setTimeout(r, 0));
const START = [recipe("r1", "Curry"), recipe("r2", "Suppe")];

/** Web Locks im Kleinen: gleicher Name → nacheinander; ein wartender Aufruf lässt sich abbrechen (signal). */
function fakeLocks() {
  const queues = new Map();
  return {
    request(name, { signal } = {}, fn) {
      const before = queues.get(name) || Promise.resolve();
      const aborted = new Promise((_, no) => signal && signal.addEventListener("abort", () => no(signal.reason)));
      aborted.catch(() => {});
      let started = false;
      const mine = Promise.race([before, aborted]).then(() => { started = true; return fn(); });
      queues.set(name, Promise.allSettled([before, mine]));
      return mine.catch((e) => { if (!started) assert(signal.aborted, "nur abgebrochen, wenn nicht begonnen"); throw e; });
    },
  };
}

let windows = 0;
const openWindow = () => import("../src/data/sync.js?window=" + ++windows);

/** Zwei Fenster, angemeldet oder nicht. box.file: rezepte.json · box.delay(method): Anfrage aufhalten (Promise) · box.answer(): Antwort auf ein Schreiben aufhalten. */
async function withWindows({ signedIn = false, locks = fakeLocks() } = {}, fn) {
  const box = { file: { version: 3, updated: "2026-12-01T10:00:00Z", recipes: clone(START) }, delay: async () => {}, answer: async () => {}, log: [] };
  const res = (body) => ({ ok: true, status: 200, json: async () => clone(body) });
  const storage = new Map(signedIn ? [["kochv2_token", JSON.stringify({ t: "test", e: Date.now() + 1e6 })]] : []);
  const fakes = {
    fetch: async (input, opts = {}) => {
      const url = new URL(input);
      if (url.protocol === "file:") return res({ version: 3, recipes: [] }); // Starter: hier ohne Bedeutung
      assertEqual(url.host, "www.googleapis.com");
      const method = opts.method || "GET";
      box.log.push(method);
      if (method === "PATCH") { await box.delay(method); box.file = JSON.parse(opts.body); await box.answer(); return res({}); }
      const seen = clone(box.file);
      await box.delay(method);
      return res(seen);
    },
    google: { accounts: { oauth2: { initTokenClient: () => ({}) } } },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) },
    navigator: { onLine: true, locks },
  };
  const before = Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const wipe = async () => { await db.clear("kv"); await db.clear("recipes"); };
  await wipe();
  try {
    for (const [k, value] of Object.entries(fakes)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
    await db.updateAll("recipes", () => clone(START));
    await db.kvSet("recipesBase", clone(START));
    await db.kvSet("collection", { updated: "2026-12-01T10:00:00Z", source: "drive", fileId: "f1", dirty: false });
    if (signedIn) await drive.initAuth({ silent: false });
    await fn({ one: await openWindow(), two: await openWindow(), box });
  } finally {
    drive.logout();
    delete stores.get("kv").onPut;
    for (const [k, d] of before) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
    await wipe();
  }
}
const local = async () => namesOf(await db.getAll("recipes"));

/* ---------- 1. Speichern in zwei Fenstern ---------- */

test("#290: two windows save a new recipe at the same moment → both are stored", async () => {
  await withWindows({}, async ({ one, two }) => {
    await Promise.all([one.saveChange(add(recipe("r3", "Lasagne"))), two.saveChange(add(recipe("r4", "Ramen")))]);
    assertDeepEqual(await local(), ["Curry", "Lasagne", "Ramen", "Suppe"]);
  });
});

test("#290: an edit in one window and a delete in the other, at the same moment → both count", async () => {
  await withWindows({}, async ({ one, two }) => {
    await Promise.all([one.saveChange(rename("r1", "Curry scharf")), two.saveChange((l) => l.filter((r) => r.id !== "r2"))]);
    assertDeepEqual(await local(), ["Curry scharf"]);
  });
});

test("#290: both windows gave the new recipe the same id (same millisecond) → both are stored, each with its own id", async () => {
  await withWindows({}, async ({ one, two }) => {
    setRecipes(clone(START));
    let theirs;
    // Das andere Fenster speichert unter genau dieser id, bevor dieses hier an der Reihe ist.
    setSaveChangeForTest(async (change, opts) => {
      const id = (await db.kvGet("recipesMinted"))[0];
      await two.saveChange(add(theirs = recipe(id, "Ramen")));
      return one.saveChange(change, opts);
    });
    try {
      const mine = await addRecipe({ name: "Lasagne", category: "Vegetarische Hauptgerichte", ingredients: ["1 Zutat"], steps: ["Kochen."] });
      assertDeepEqual(await local(), ["Curry", "Lasagne", "Ramen", "Suppe"]);
      assert(mine.id !== theirs.id, "eigene id");
      assertEqual(getRecipe(mine.id).name, "Lasagne");
      assertEqual(getRecipe(theirs.id).name, "Ramen");
      assert((await db.kvGet("recipesMinted")).includes(mine.id), "Herkunft auch für die neue id gemerkt");
    } finally { setSaveChangeForTest(null); setRecipes([]); }
  });
});

test("#290: a change that fails or yields a recipe without an id leaves every recipe in place", async () => {
  await withWindows({}, async ({ one }) => {
    for (const bad of [() => { throw new Error("kaputt"); }, (l) => [...l.slice(1), { name: "ohne id" }], () => undefined]) {
      let error = null;
      await one.saveChange(bad).catch((e) => { error = e; });
      assert(error, "der Fehler kommt an");
      assertDeepEqual(await local(), ["Curry", "Suppe"]);
    }
    assertEqual((await db.kvGet("collection")).dirty, false, "nichts gespeichert = nichts vorgemerkt");
  });
});

test("#290: both windows signed in, saving at the same moment → both recipes on the device and on Drive", async () => {
  await withWindows({ signedIn: true }, async ({ one, two, box }) => {
    // Fenster 2 speichert, während der Schreibvorgang von Fenster 1 noch unterwegs ist. Ohne Absprache käme der
    // erste nach dem zweiten an und nähme ihm auf Drive sein Rezept; Fenster 2 hielte es trotzdem für hochgeladen,
    // und der nächste Abgleich läse es als „auf Drive gelöscht“.
    let second = null, writes = 0, arrived, held = false;
    const secondWrite = new Promise((r) => { arrived = r; });
    box.delay = async (m) => {
      if (m !== "PATCH") return;
      if (++writes > 1) return arrived();
      second = two.saveChange(add(recipe("r4", "Ramen")));
      await Promise.race([secondWrite.then(tick), new Promise((r) => setTimeout(r, 200))]);
    };
    const first = one.saveChange(add(recipe("r3", "Lasagne")));
    box.answer = async () => { if (writes === 2 && !held) { held = true; await first; } };
    await first; await second;
    box.answer = async () => {};
    await one.syncWithDrive(); await two.syncWithDrive();
    const want = ["Curry", "Lasagne", "Ramen", "Suppe"];
    assertDeepEqual(await local(), want);
    assertDeepEqual(namesOf(box.file.recipes), want);
    assertEqual((await db.kvGet("collection")).dirty, false);
  });
});

test("#290: the other window's sync hangs → the save is stored at once and ends as “sync pending”", async () => {
  await withWindows({ signedIn: true }, async ({ one, two, box }) => {
    let release;
    const hang = new Promise((r) => { release = r; });
    box.delay = () => hang;
    two.setSyncWaitForTest(20);
    const stuck = one.syncWithDrive();
    for (let i = 0; i < 10; i++) await tick();
    const requests = box.log.length;
    assert(requests > 0, "der erste Abgleich ist unterwegs");
    await Promise.race([two.saveChange(add(recipe("r3", "Lasagne"))), new Promise((r) => setTimeout(r, 500))]);
    assertDeepEqual(await local(), ["Curry", "Lasagne", "Suppe"]);
    assertEqual(two.getStatus(), RECIPE_STATUS.savedPending);
    assertEqual((await db.kvGet("collection")).dirty, true);
    await two.syncWithDrive();
    assertEqual(two.getStatus(), RECIPE_STATUS.savedPending, "auch ein Abgleich von Hand meldet nicht „offline“");
    assertEqual(box.log.length, requests, "nicht am laufenden Abgleich vorbei");
    release(); await stuck;
    await two.syncWithDrive();
    assertDeepEqual(namesOf(box.file.recipes), ["Curry", "Lasagne", "Suppe"]);
  });
});

test("#290: a browser without Web Locks still syncs", async () => {
  await withWindows({ signedIn: true, locks: undefined }, async ({ one, box }) => {
    await one.saveChange(add(recipe("r3", "Lasagne")));
    assertEqual(one.getStatus(), RECIPE_STATUS.synced);
    assertDeepEqual(namesOf(box.file.recipes), ["Curry", "Lasagne", "Suppe"]);
  });
});

test("#290: first start in two windows: a recipe saved in one is not replaced by the starter recipes of the other", async () => {
  await withWindows({}, async ({ one, two }) => {
    await db.clear("recipes"); await db.kvDel("collection"); await db.kvDel("recipesBase");
    const realFetch = globalThis.fetch;
    const starters = [recipe("s1", "Starter")];
    let release;
    const slow = new Promise((r) => { release = r; });
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ version: 3, recipes: clone(starters) }) });
    await one.loadLocal();
    // Fenster 2 hatte den leeren Speicher schon gelesen und lädt noch die Starter.
    const realGetAll = stores.get("recipes").rows;
    const saved = [...realGetAll]; realGetAll.clear();
    globalThis.fetch = async () => { await slow; return { ok: true, status: 200, json: async () => ({ version: 3, recipes: clone(starters) }) }; };
    const second = two.loadLocal();
    for (let i = 0; i < 5; i++) await tick();
    for (const [k, v] of saved) realGetAll.set(k, v);
    await one.saveChange(add(recipe("r3", "Lasagne")));
    release();
    const got = await second;
    globalThis.fetch = realFetch;
    assertDeepEqual(await local(), ["Lasagne", "Starter"]);
    assertDeepEqual(namesOf(got.recipes), ["Lasagne", "Starter"]);
    assertEqual(got.meta.dirty, true, "die Änderung bleibt vorgemerkt");
    assertEqual((await db.kvGet("collection")).dirty, true);
  });
});

/* ---------- 2. Abgleich, während das andere Fenster speichert ---------- */

/** Ein Abgleich mit Haken: `at[Schritt]` läuft einmal kurz vor diesem Zugriff = das andere Fenster. */
function syncing(remote, at = {}, { local = START, base = local, source = "drive", fileId = "f1", starters } = {}) {
  const st = { recipes: clone(local), base: clone(base), pending: null, backup: null, order: [] };
  const file = { recipes: clone(remote) };
  let meta = { updated: "m0", source, fileId, dirty: false };
  let retries = 0;
  const step = async (name) => { st.order.push(name); const fn = at[name]; delete at[name]; if (fn) await fn(); };
  const other = {
    store(change) { st.recipes = change(clone(st.recipes)); },
    mark() { meta = { ...meta, updated: "m-other", dirty: true }; },
    save(change) { this.store(change); this.mark(); },
  };
  const engine = createSyncEngine({
    name: "rezepte", metaKey: "collection", fileName: "rezepte.json", online: () => true, locate: async () => null,
    drive: {
      isSignedIn: () => true,
      readFile: async () => { await step("read"); return { version: 3, updated: "d", recipes: clone(file.recipes) }; },
      createFile: async (s) => { await step("write"); file.recipes = JSON.parse(s).recipes; return "f1"; },
      updateFile: async (_id, s) => { await step("write"); file.recipes = JSON.parse(s).recipes; },
    },
    kv: { get: async () => clone(meta), update: async (_k, fn) => { await step("meta"); meta = fn(clone(meta)); return clone(meta); } },
    rule: recipeSync({
      store: {
        readAll: async () => { await step("local"); return clone(st.recipes); },
        update: async (fn) => { await step("update"); st.recipes = clone(fn(clone(st.recipes))); return clone(st.recipes); },
        getBase: async () => clone(st.base), setBase: async (r) => { await step("base"); st.base = clone(r); st.pending = null; },
        getPendingBase: async () => clone(st.pending), setPendingBase: async (r) => { st.pending = clone(r); },
        backup: async (r) => { st.backup = clone(r); },
      },
      onRetry: () => { retries++; },
      starters: async () => starters,
    }),
  });
  return { st, file, other, engine, meta: () => meta, retries: () => retries, names: () => namesOf(st.recipes), driveNames: () => namesOf(file.recipes) };
}

for (const [when, how] of [["read", "save"], ["update", "save"], ["update", "store"], ["base", "save"], ["meta", "save"]]) {
  test(`#290: the other window saves while a sync brings a recipe from Drive (before “${when}”, ${how}) → both stay, here and on Drive`, async () => {
    const at = {};
    const s = syncing([...START, recipe("d1", "Partner-Pizza")], at);
    at[when] = () => s.other[how](add(recipe("r3", "Lasagne")));
    await s.engine.sync();
    const want = ["Curry", "Lasagne", "Partner-Pizza", "Suppe"];
    assertDeepEqual(s.names(), want, "auf dem Gerät");
    assertEqual(s.meta().dirty, true, "die fremde Änderung bleibt vorgemerkt");
    await s.engine.sync();
    assertDeepEqual(s.names(), want, "auf dem Gerät nach dem nächsten Abgleich");
    assertDeepEqual(s.driveNames(), want, "auf Drive");
    assertEqual(s.meta().dirty, false);
  });
}

test("#290: the other window saved during the sync → it is synced again soon, and the view gets both recipes", async () => {
  const at = {};
  const s = syncing([...START, recipe("d1", "Partner-Pizza")], at);
  at.update = () => s.other.save(add(recipe("r3", "Lasagne")));
  const res = await s.engine.sync();
  assertEqual(s.retries(), 1);
  assertEqual(s.engine.getStatus(), RECIPE_STATUS.savedPending);
  assertEqual(res.changed, true);
  assertDeepEqual(namesOf(res.recipes), ["Curry", "Lasagne", "Partner-Pizza", "Suppe"]);
});

test("#290: an edit and a delete from the other window during the sync are kept", async () => {
  const at = {};
  const s = syncing([{ ...START[0], tips: "Vom Partner" }, START[1]], at);
  at.update = () => s.other.save((l) => rename("r1", "Curry scharf")(l).filter((r) => r.id !== "r2"));
  await s.engine.sync(); await s.engine.sync();
  for (const list of [s.st.recipes, s.file.recipes]) {
    assertEqual(list.length, 1, "gelöscht bleibt gelöscht");
    assertEqual(list[0].name, "Curry scharf");
    assertEqual(list[0].tips, "Vom Partner");
  }
});

test("#290: nothing changed in this sync, the other window saves → its mark for the next sync is not cleared", async () => {
  const at = {};
  const s = syncing(START, at);
  at.meta = () => s.other.save(add(recipe("r3", "Lasagne")));
  await s.engine.sync();
  assertEqual(s.meta().dirty, true);
  assertEqual(s.meta().updated, "m-other");
  assertDeepEqual(s.names(), ["Curry", "Lasagne", "Suppe"]);
});

test("#290: the app is closed between the two local writes of a sync → Drive's new recipe is not deleted by the next sync", async () => {
  const at = {};
  const s = syncing([...START, recipe("d1", "Partner-Pizza")], at);
  // Es gibt zwei lokale Schreibvorgänge; nur der erste kommt noch an, egal welcher das ist.
  let done = 0;
  at.update = at.base = () => { if (++done === 2) throw new Error("App geschlossen"); };
  await s.engine.sync();
  assertEqual(done, 2);
  await s.engine.sync();
  const want = ["Curry", "Partner-Pizza", "Suppe"];
  assertDeepEqual(s.names(), want);
  assertDeepEqual(s.driveNames(), want);
  assert(sameCollection(s.st.recipes, s.st.base));
});

/* ---------- Funde der Prüfung ---------- */

for (const source of ["drive", undefined]) {
  test(`#290: no known base (source ${source}) and the other window's save lands around the start of the sync → its recipe stays`, async () => {
    const at = {};
    const many = [...START, ...["a", "b", "c", "d", "e", "f"].map((x) => recipe("r-" + x, "Rezept " + x))];
    const s = syncing(many, at, { local: many, base: null, source });
    at.local = () => s.other.store(add(recipe("r3", "Lasagne")));
    at.read = () => s.other.mark();
    await s.engine.sync();
    assert(s.names().includes("Lasagne"), "auf dem Gerät");
    assertEqual(s.retries(), 1);
    await s.engine.sync();
    for (const names of [s.names(), s.driveNames()]) { assert(names.includes("Lasagne")); assertEqual(names.length, 9); }
  });
}

test("#290: the other window saves during the very first upload → synced again soon, nothing is reported as synced", async () => {
  const at = {};
  const s = syncing([], at, { source: "snapshot", fileId: null });
  at.write = () => s.other.save(add(recipe("r3", "Lasagne")));
  await s.engine.sync();
  assertEqual(s.engine.getStatus(), RECIPE_STATUS.savedPending);
  assertEqual(s.retries(), 1);
  assertEqual(s.meta().dirty, true);
  await s.engine.sync();
  assertDeepEqual(s.driveNames(), ["Curry", "Lasagne", "Suppe"]);
});

const TWINS = { mine: recipe("n", "Meins", { ingredients: ["mein"] }), partner: recipe("n", "Partner", { ingredients: ["partner"] }) };
test("#290: two different recipes share an id (#49) and the other window edits ours → they are not mixed", async () => {
  const at = {};
  const s = syncing([...START, TWINS.partner], at, { local: [TWINS.mine, ...START], base: START });
  at.update = () => s.other.save(rename("n", "Meins geändert"));
  await s.engine.sync(); await s.engine.sync();
  for (const list of [s.st.recipes, s.file.recipes]) {
    assertDeepEqual(namesOf(list), ["Curry", "Meins geändert", "Partner", "Suppe"]);
    assertDeepEqual(list.find((r) => r.name === "Partner").ingredients, ["partner"]);
    assertDeepEqual(list.find((r) => r.name === "Meins geändert").ingredients, ["mein"]);
  }
});
test("#290: … and the other window deletes ours → only the partner's recipe stays", async () => {
  const at = {};
  const s = syncing([...START, TWINS.partner], at, { local: [TWINS.mine, ...START], base: START });
  at.update = () => s.other.save((l) => l.filter((r) => r.id !== "n"));
  await s.engine.sync(); await s.engine.sync();
  for (const list of [s.st.recipes, s.file.recipes]) assertDeepEqual(namesOf(list), ["Curry", "Partner", "Suppe"]);
});

const GERMAN = recipe("r01", "Suppe deutsch", { ingredients: ["1 Zwiebel"], steps: ["Kochen."], tips: "Heiß" });
const ENGLISH = recipe("r01", "English soup", { ingredients: ["1 onion"], steps: ["Boil."], tips: "Hot" });
const STARTER = { local: [GERMAN, START[0]], starters: buildStarterMap([GERMAN], [ENGLISH]) };
test("#290: a German starter turns English (#197) while the other window renames it → it is never half translated", async () => {
  const at = {};
  const s = syncing(STARTER.local, at, STARTER);
  at.update = () => s.other.save(rename("r01", "Meine Suppe"));
  await s.engine.sync(); await s.engine.sync();
  for (const list of [s.st.recipes, s.file.recipes]) {
    const r = list.find((x) => x.id === "r01");
    assertDeepEqual([r.name, r.ingredients, r.steps, r.tips], ["Meine Suppe", ["1 Zwiebel"], ["Kochen."], "Heiß"]);
  }
});
test("#290: … while the other window deletes it → it stays deleted", async () => {
  const at = {};
  const s = syncing(STARTER.local, at, STARTER);
  at.update = () => s.other.save((l) => l.filter((r) => r.id !== "r01"));
  await s.engine.sync(); await s.engine.sync();
  for (const list of [s.st.recipes, s.file.recipes]) assertDeepEqual(namesOf(list), ["Curry"]);
});

test("#290: the other window imports the recipe that Drive just brought → the partner's ♥ and rating stay", async () => {
  const at = {};
  const s = syncing([...START, recipe("d1", "Pizza", { favorite: true, rating: 5 })], at);
  at.update = () => s.other.save(add(recipe("d1", "Pizza")));
  await s.engine.sync(); await s.engine.sync();
  const r = s.st.recipes.filter((x) => x.name === "Pizza");
  assertEqual(r.length, 1);
  assertDeepEqual([r[0].favorite, r[0].rating], [true, 5]);
});

test("#290: a recipe that cannot be stored (full storage) leaves every recipe in place", async () => {
  await withWindows({}, async ({ one }) => {
    stores.get("recipes").onPut = (v) => { if (v.id === "r2") throw new Error("quota"); };
    try {
      let error = null;
      await one.saveChange(add(recipe("r3", "Lasagne"))).catch((e) => { error = e; });
      assert(error, "der Fehler kommt an");
    } finally { delete stores.get("recipes").onPut; }
    assertDeepEqual(await local(), ["Curry", "Suppe"]);
  });
});

for (const source of ["drive", undefined]) {
  test(`#290: no known base (source ${source}), the other window deletes while Drive is being read → it stays deleted`, async () => {
    const at = {};
    const s = syncing([{ ...START[0], name: "Partner-Curry" }, START[1]], at, { base: null, source });
    at.read = () => s.other.save((l) => l.filter((r) => r.id !== "r2"));
    await s.engine.sync(); await s.engine.sync();
    for (const names of [s.names(), s.driveNames()]) assertDeepEqual(names, ["Partner-Curry"]);
  });
}

test("#290: the other window just used the new id that our twin (#49) gets → no recipe is lost", async () => {
  const at = {};
  const s = syncing([...START, TWINS.partner], at, { local: [TWINS.mine, ...START], base: START });
  at.update = () => s.other.save(add(recipe(s.file.recipes.find((r) => r.name === "Meins").id, "Import")));
  await s.engine.sync(); await s.engine.sync();
  for (const names of [s.names(), s.driveNames()]) assertDeepEqual(names, ["Curry", "Import", "Meins", "Partner", "Suppe"]);
});
