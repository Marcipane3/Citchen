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
import { addRecipe, applySynced, getRecipe, onState, setRecipes, setSaveChangeForTest, state } from "../src/store.js";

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
  const res = (body) => new Response(JSON.stringify(body));
  const storage = new Map(signedIn ? [["kochv2_token", JSON.stringify({ t: "test", e: Date.now() + 1e6 })]] : []);
  const answer = async (input, opts) => {
    const url = new URL(input);
    if (url.protocol === "file:") return res({ version: 3, recipes: [] }); // Starter: hier ohne Bedeutung
    assertEqual(url.host, "www.googleapis.com");
    const method = opts.method || "GET";
    box.log.push(method);
    if (method === "PATCH") { await box.delay(method); box.file = JSON.parse(opts.body); await box.answer(); return res({}); }
    const seen = clone(box.file);
    await box.delay(method);
    return res(seen);
  };
  // Ein Fenster plant Abgleiche für später. Am Ende ist es zu: sonst liefe so einer mitten im nächsten Test.
  const realTimeout = globalThis.setTimeout, timers = [];
  const fakes = {
    setTimeout: (...args) => { const id = realTimeout(...args); timers.push(id); return id; },
    fetch: (input, opts = {}) => Promise.race([answer(input, opts), new Promise((_, no) => opts.signal?.addEventListener("abort", () => no(opts.signal.reason)))]),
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
    timers.forEach(clearTimeout);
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
        settle: async (fn, base) => { await step("update"); st.recipes = clone(fn(clone(st.recipes))); st.base = clone(base); st.pending = null; return clone(st.recipes); },
        getBase: async () => clone(st.base),
        getPendingBase: async () => clone(st.pending), setPendingBase: async (r) => { st.pending = clone(r); },
        backup: async (r) => { st.backup = clone(r); },
      },
      onRetry: () => { retries++; },
      starters: async () => starters,
    }),
  });
  return { st, file, other, engine, meta: () => meta, retries: () => retries, names: () => namesOf(st.recipes), driveNames: () => namesOf(file.recipes) };
}

for (const [when, how] of [["read", "save"], ["update", "save"], ["update", "store"], ["meta", "save"]]) {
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

for (const [store, isLast] of [["kv", (row) => row.key === "recipesBase"], ["recipes", (r) => r.id === "r2"]]) {
  test(`#290/#293: the app is closed while a sync stores what Drive brought (at “${store}”) → the partner's next edit wins, and the new recipe stays`, async () => {
    await withWindows({ signedIn: true }, async ({ one, box }) => {
      const partner = (tips) => { box.file = { ...box.file, recipes: [{ ...START[0], tips }, START[1], recipe("d1", "Partner-Pizza")] }; };
      partner("älter");
      stores.get(store).onPut = (row) => { if (isLast(row)) throw new Error("App geschlossen"); };
      assert((await one.syncWithDrive()).error, "abgebrochen");
      delete stores.get(store).onPut;
      partner("neuer");
      await one.syncWithDrive();
      for (const list of [await db.getAll("recipes"), box.file.recipes, await db.kvGet("recipesBase")]) {
        assertDeepEqual(namesOf(list), ["Curry", "Partner-Pizza", "Suppe"]);
        assertEqual(list.find((r) => r.id === "r1").tips, "neuer");
      }
    });
  });
}

/* ---------- 3. Hängende Anfragen, und was das andere Fenster geholt hat (#293) ---------- */

const later = (ms) => new Promise((r) => setTimeout(r, ms));
async function withStall(ms, fn) {
  drive.setStallForTest(ms);
  try { await fn(); } finally { drive.setStallForTest(60_000); }
}

for (const method of ["GET", "PATCH"]) {
  test(`#293: a Drive request hangs (${method}) → it is given up, and the other window's save reaches Drive`, async () => {
    await withWindows({ signedIn: true }, async ({ one, two, box }) => withStall(200, async () => {
      let hung = false;
      box.delay = async (m) => { if (m === method && !hung) { hung = true; await new Promise(() => {}); } };
      const stuck = one.saveChange(add(recipe("r3", "Lasagne")));
      while (!hung) await tick();
      await Promise.race([two.saveChange(add(recipe("r4", "Ramen"))), later(3000)]);
      assertEqual(two.getStatus(), RECIPE_STATUS.synced);
      assertDeepEqual(namesOf(box.file.recipes), ["Curry", "Lasagne", "Ramen", "Suppe"]);
      await stuck;
      assertEqual(one.getStatus(), RECIPE_STATUS.savedPending);
    }));
  });
}

test("#293: the download stops halfway → given up; a slow one that keeps moving is not", async () => {
  await withWindows({ signedIn: true }, async () => withStall(250, async () => {
    const parts = ['{"a":', "1,", '"b":', '"ü"', "}"].map((x) => new TextEncoder().encode(x));
    const download = (stopAfter) => {
      globalThis.fetch = async (_url, { signal }) => new Response(new ReadableStream({
        async start(c) {
          signal.addEventListener("abort", () => c.error(signal.reason));
          for (const p of parts.slice(0, stopAfter)) { await later(70); c.enqueue(p); }
          if (stopAfter === undefined) c.close();
        },
      }));
      return drive.readFile("f1");
    };
    assertDeepEqual(await download(), { a: 1, b: "ü" }, "zusammen länger als die Frist");
    for (const parts of [0, 2]) {
      const e = await Promise.race([download(parts).catch((x) => x), later(1000)]);
      assertEqual(e?.status, 0, `nach ${parts} Teilen`);
    }
  }));
});

test("#293: a large upload gets more time than a small one", async () => {
  await withWindows({ signedIn: true }, async () => withStall(20, async () => {
    globalThis.fetch = (_url, { signal }) => new Promise((ok, no) => { signal.addEventListener("abort", () => no(signal.reason)); setTimeout(() => ok(new Response("{}")), 120); });
    const tried = (size) => drive.updateFile("f1", "x".repeat(size)).then(() => "ok", () => "aufgegeben");
    assertEqual(await tried(10), "aufgegeben");
    assertEqual(await tried(5000), "ok");
  }));
});

test("#293: looking up the recipe file hangs → no second file is created", async () => {
  await withWindows({ signedIn: true }, async ({ one, box }) => withStall(20, async () => {
    await db.kvUpdate("collection", (m) => ({ ...m, fileId: null }));
    const answer = globalThis.fetch;
    globalThis.fetch = (url, opts) => (String(url).includes(drive.KNOWN_FILE_ID)
      ? new Promise((_, no) => opts.signal.addEventListener("abort", () => no(opts.signal.reason)))
      : String(url).includes("?q=") ? Promise.resolve(new Response('{"files":[]}')) : answer(url, opts));
    assert((await one.syncWithDrive()).error);
    assert(!box.log.includes("POST"), "nichts angelegt");
  }));
});

test("#293: both windows sync at once → both show what Drive brought", async () => {
  await withWindows({ signedIn: true }, async ({ one, two, box }) => {
    box.file.recipes.push(recipe("d1", "Partner-Pizza"));
    setRecipes(clone(START)); // so sieht jedes Fenster vorher aus
    const [first, second] = await Promise.all([one.syncWithDrive(), two.syncWithDrive()]);
    assertEqual(first.changed, true); assertEqual(second.changed, false);
    applySynced(second);
    assertDeepEqual(namesOf(state.recipes), ["Curry", "Partner-Pizza", "Suppe"]);
    setRecipes([]);
  });
});

test("#293: a sync the app starts by itself after a conflict passes its result on", async () => {
  await withWindows({ signedIn: true }, async ({ one, two, box }) => {
    let once = true, got;
    const passed = new Promise((r) => one.onScheduled((res) => { got = res; r(); }));
    // Fenster 2 speichert (ohne eigenen Abgleich), während Fenster 1 liest.
    box.delay = async () => {
      if (!once) return;
      once = false;
      await db.updateAll("recipes", add(recipe("r4", "Ramen")));
      await db.kvUpdate("collection", (m) => ({ ...m, updated: new Date().toISOString(), dirty: true }));
    };
    await one.syncWithDrive();
    await Promise.race([passed, later(2000)]);
    assertDeepEqual(namesOf(got.recipes), ["Curry", "Ramen", "Suppe"]);
    assertEqual(two.getStatus(), "", "nur im Fenster, das abgeglichen hat");
  });
});

test("#293: a sync that changes nothing, with Drive in another order → no redraw, and the last safety copy stays", async () => {
  await withWindows({ signedIn: true }, async ({ one, box }) => {
    box.file.recipes.reverse();
    await db.kvSet("recipesBackup", { recipes: ["vorher"] });
    assertEqual((await one.syncWithDrive()).changed, false);
    assertDeepEqual(await db.kvGet("recipesBackup"), { recipes: ["vorher"] });
    box.file.recipes[0].tips = "neu";
    assertEqual((await one.syncWithDrive()).changed, true);
    assertDeepEqual(namesOf((await db.kvGet("recipesBackup")).recipes), ["Curry", "Suppe"]);
  });
});

test("#293: a photo may take as long as it needs", async () => {
  await withWindows({ signedIn: true }, async () => withStall(10, async () => {
    globalThis.fetch = (_url, { signal }) => new Promise((ok, no) => { signal.addEventListener("abort", () => no(signal.reason)); setTimeout(() => ok(new Response('{"id":"p1"}')), 60); });
    assertEqual(await drive.uploadImage(new Blob(["x"]), "foto.jpg"), "p1");
    assert((await drive.imageUrl("p1")).startsWith("blob:"));
  }));
});

test("#293: a sync result that shows nothing new does not redraw, whatever its order", () => {
  setRecipes(clone(START));
  let drawn = 0;
  const off = onState(() => { drawn++; });
  applySynced({ changed: false, recipes: clone(START).reverse(), meta: {} });
  assertEqual(drawn, 0);
  applySynced({ changed: false, recipes: [{ ...START[1], tips: "neu" }, START[0]], meta: {} });
  assertEqual(drawn, 1);
  off(); setRecipes([]);
});

test("#293: a sync ends just as a new recipe is being added → the recipe does not vanish from the screen", async () => {
  await withWindows({}, async ({ one }) => {
    setRecipes(clone(START));
    setSaveChangeForTest((change, opts) => one.saveChange(change, opts));
    try {
      const adding = addRecipe({ name: "Lasagne", category: "Vegetarische Hauptgerichte", ingredients: ["1 Zutat"], steps: ["Kochen."] });
      applySynced({ changed: false, recipes: clone(START), meta: {} });
      assertDeepEqual(namesOf(state.recipes), ["Curry", "Lasagne", "Suppe"]);
      await adding;
      assertDeepEqual(namesOf(state.recipes), ["Curry", "Lasagne", "Suppe"]);
    } finally { setSaveChangeForTest(null); setRecipes([]); }
  });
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

/* ---------- 4. Drive bestätigt ein Schreiben nie oder führt es erst später aus (#303) ---------- */

const patch = (id, fields) => (list) => list.map((r) => (r.id === id ? { ...r, ...fields } : r));
const without = (id) => (list) => list.filter((r) => r.id !== id);
const EIGHT = [...START, ...["a", "b", "c", "d", "e", "f"].map((x) => recipe("s-" + x, "Rezept " + x))];
/** Ein angemeldetes Fenster mit acht Rezepten. lose(fn): Drive speichert, die Antwort geht verloren. late(fn): kein
 *  Schreiben kommt an → Funktion, die das erste davon nachträglich ausführt. partner(änderung): schreibt direkt auf Drive. */
async function withDrive(fn) {
  await withWindows({ signedIn: true }, async ({ one, two, box }) => {
    await db.updateAll("recipes", () => clone(EIGHT));
    await db.kvSet("recipesBase", clone(EIGHT));
    box.file.recipes = clone(EIGHT);
    const lost = async () => { throw new TypeError("Failed to fetch"); };
    const lose = async (run) => { box.answer = lost; await run(); box.answer = async () => {}; };
    const late = async (run) => {
      const real = globalThis.fetch;
      let body;
      globalThis.fetch = (url, opts = {}) => { if (opts.method !== "PATCH") return real(url, opts); body ??= opts.body; return lost(); };
      await run();
      globalThis.fetch = real;
      assert(body, "es wurde geschrieben");
      return () => { box.file = JSON.parse(body); };
    };
    const partner = (change) => { box.file = { ...box.file, updated: new Date().toISOString(), recipes: change(clone(box.file.recipes)) }; };
    /** Nach zwei Abgleichen: hier und auf Drive genau diese Rezepte; gibt sie zurück. */
    const settled = async (...names) => {
      await one.syncWithDrive(); await one.syncWithDrive();
      const here = await db.getAll("recipes");
      for (const list of [here, box.file.recipes]) assertDeepEqual(namesOf(list), names.sort());
      assertEqual((await db.kvGet("collection")).dirty, false);
      return here;
    };
    await fn({ one, two, box, lose, late, partner, settled });
  });
}
const REST = EIGHT.slice(2).map((r) => r.name);
const get = (list, id) => list.find((r) => r.id === id);

test("#303: Drive carries out a given-up save late → recipes and edits saved since then stay", async () => {
  await withDrive(async ({ one, two, late, settled }) => {
    const arrive = await late(() => one.saveChange(patch("r1", { favorite: true })));
    await two.saveChange(add(recipe("r3", "Lasagne")));
    await two.saveChange((l) => patch("r2", { name: "Suppe neu" })(without("s-a")(l)));
    arrive();
    const list = await settled("Curry", "Suppe neu", "Lasagne", ...REST.filter((n) => n !== "Rezept a"));
    assertEqual(get(list, "r1").favorite, true);
  });
});

test("#303: … also what the partner had added, and what was deleted here since then", async () => {
  await withDrive(async ({ one, late, partner, settled }) => {
    partner((l) => [recipe("p1", "Partner 1"), recipe("p2", "Partner 2"), ...patch("s-b", { tips: "Partner" })(l)]);
    const arrive = await late(() => one.saveChange(patch("r1", { favorite: true })));
    await one.syncWithDrive();
    await one.saveChange(without("p2"));
    arrive();
    const list = await settled("Curry", "Suppe", "Partner 1", ...REST);
    assertEqual(get(list, "s-b").tips, "Partner");
  });
});

test("#303: the answer to a save is lost → taking the edit back, or deleting the recipe, is not undone", async () => {
  await withDrive(async ({ one, lose, settled }) => {
    await lose(() => one.saveChange((l) => patch("r1", { favorite: true })(patch("r2", { tips: "x" })(l))));
    await one.saveChange((l) => patch("r1", { favorite: false })(without("r2")(l)));
    assertEqual(get(await settled("Curry", ...REST), "r1").favorite, false);
  });
});

test("#303: the answer is lost in a save that also brought the partner's changes → they stay", async () => {
  await withDrive(async ({ one, lose, partner, settled }) => {
    partner((l) => [recipe("p1", "Partner 1"), ...patch("r2", { tips: "Partner" })(without("s-a")(l))]);
    await lose(() => one.saveChange(patch("r1", { favorite: true })));
    await one.saveChange(patch("r1", { favorite: false }));
    const list = await settled("Curry", "Suppe", "Partner 1", ...REST.filter((n) => n !== "Rezept a"));
    assertEqual(get(list, "r2").tips, "Partner");
    assertEqual(get(list, "r1").favorite, false);
  });
});

for (const [what, change, names] of [["edited", rename("r3", "Lasagne neu"), ["Lasagne neu"]], ["deleted", without("r3"), []]]) {
  test(`#303: the answer to the very first upload is lost, then a recipe is ${what} → no copy, nothing comes back`, async () => {
    await withDrive(async ({ one, box, settled }) => {
      await db.kvSet("collection", { source: "snapshot", dirty: false, fileId: null });
      const real = globalThis.fetch;
      let file = null;
      globalThis.fetch = async (url, opts = {}) => {
        if (opts.method === "POST") { file = box.file = JSON.parse(await opts.body.get("file").text()); throw new TypeError("Failed to fetch"); }
        if (String(url).includes(drive.KNOWN_FILE_ID)) return new Response("{}", { status: 404 });
        if (String(url).includes("?q=")) return new Response(JSON.stringify({ files: file ? [{ id: "f1" }] : [] }));
        return real(url, opts);
      };
      await one.saveChange(add(recipe("r3", "Lasagne")));
      assert(file, "hochgeladen");
      await one.saveChange(change);
      await settled("Curry", "Suppe", ...REST, ...names);
      globalThis.fetch = real;
    });
  });
}

for (const [what, change, mine] of [["left alone", (l) => l, ["Meins"]], ["edited", (l) => l.map((r) => (r.name === "Meins" ? { ...r, name: "Meins neu" } : r)), ["Meins neu"]], ["deleted", (l) => l.filter((r) => r.name !== "Meins"), []]]) {
  for (const how of ["lose", "late"]) {
    test(`#303: two recipes share an id (#49), the save is unconfirmed (${how}), ours is then ${what} → each exists once`, async () => {
      await withDrive(async ({ one, settled, partner, ...d }) => {
        partner(add(TWINS.partner));
        const arrive = await d[how](() => one.saveChange(add(TWINS.mine)));
        if (arrive) await one.syncWithDrive();
        await one.saveChange(change);
        if (arrive) arrive();
        const list = await settled("Curry", "Suppe", "Partner", ...REST, ...mine);
        assertDeepEqual(list.find((r) => r.name === "Partner").ingredients, ["partner"]);
      });
    });
  }
}

test("#303: … also after a second lost answer", async () => {
  await withDrive(async ({ one, lose, partner, settled }) => {
    partner(add(TWINS.partner));
    await lose(() => one.saveChange(add(TWINS.mine)));
    await lose(() => one.saveChange((l) => l.map((r) => (r.name === "Meins" ? { ...r, tips: "x" } : r))));
    await one.saveChange((l) => l.filter((r) => r.name !== "Meins"));
    await settled("Curry", "Suppe", "Partner", ...REST);
  });
});

test("#303: someone restores one of our old, never confirmed files in Drive days later → it is kept", async () => {
  await withDrive(async ({ one, box, lose, partner, settled }) => {
    await lose(() => one.saveChange(patch("r1", { tips: "x" })));
    const old = clone(box.file);
    partner(without("s-a"));
    await one.syncWithDrive();
    const real = Date.now;
    Date.now = () => real() + 2 * 86_400_000;
    try { box.file = old; await settled("Curry", "Suppe", ...REST); } finally { Date.now = real; }
  });
});

test("#303: two given-up saves arrive one after the other → the partner's edit in the second stays", async () => {
  await withDrive(async ({ one, late, partner, settled }) => {
    const first = await late(() => one.saveChange(patch("r1", { tips: "x" })));
    partner(patch("s-a", { tips: "Partner" }));
    const second = await late(() => one.saveChange(patch("r2", { tips: "y" })));
    first(); await one.syncWithDrive();
    second();
    const list = await settled("Curry", "Suppe", ...REST);
    assertDeepEqual(["r1", "r2", "s-a"].map((id) => get(list, id).tips), ["x", "y", "Partner"]);
  });
});

test("#303: the storage has no room for the record → the save still reaches Drive", async () => {
  await withDrive(async ({ one, box }) => {
    stores.get("kv").onPut = (row) => { if (row.key === "recipesWrites" && row.value.length) throw new Error("quota"); };
    await one.saveChange(add(recipe("r3", "Lasagne")));
    assert(namesOf(box.file.recipes).includes("Lasagne"));
  });
});

test("#303: confirmed saves leave no record behind; unconfirmed ones are limited", async () => {
  await withDrive(async ({ one, late }) => {
    await one.saveChange(patch("r1", { tips: "a" }));
    assertDeepEqual(await db.kvGet("recipesWrites"), []);
    await late(async () => { for (let i = 0; i < 7; i++) { await one.saveChange(patch("r1", { tips: "b" + i })); await later(2); } });
    assertEqual((await db.kvGet("recipesWrites")).length, 5);
  });
});

test("#303: the phone slept during a request → the answer that is already there still counts", async () => {
  await withWindows({ signedIn: true }, async () => withStall(30, async () => {
    const real = Date.now;
    globalThis.fetch = (_url, { signal }) => new Promise((ok, no) => { signal.addEventListener("abort", () => no(signal.reason)); setTimeout(() => ok(new Response('{"a":1}')), 45); });
    try {
      const reading = drive.readFile("f1");
      Date.now = () => real() + 600_000;
      assertDeepEqual(await reading, { a: 1 });
      // Kommt jeder Timer zu spät (gedrosselter Tab), ist trotzdem irgendwann Schluss.
      globalThis.fetch = (_url, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason)));
      let now = real();
      Date.now = () => (now += 600_000);
      const e = await Promise.race([drive.readFile("f1").catch((x) => x), later(1000)]);
      assertEqual(e?.status, 0);
    } finally { Date.now = real; }
  }));
});
