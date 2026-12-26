// Tests (#276, TW-39 + TW-40): die einmalige Umstellung der Starter-Rezepte auf Englisch, so wie sync.js sie
// verdrahtet — gegen ein IndexedDB-Double und eine gefälschte Drive hinter fetch. Es geht um die Wege, auf denen
// etwas schiefgeht: der deutsche Stand darf nie verloren gehen. Die Regeln selbst prüft test-english-starters.js.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { stores } from "./fake-idb.js";
import { readFileSync } from "node:fs";
import * as db from "../src/data/db.js";
import * as drive from "../src/data/drive.js";
import { withDefaults } from "../src/data/schema.js";
import { toFileString } from "../src/data/migrate.js";
import { parseImportFile } from "../src/data/recipeImport.js";
import { importRecipes, setRecipes, setSaveChangeForTest } from "../src/store.js";

const FILES = { de: "rezepte.snapshot.json", en: "rezepte.snapshot.en.json" };
const text = (f) => readFileSync(new URL("../data/" + f, import.meta.url), "utf8");
const all = (f) => JSON.parse(text(f)).recipes.map((r) => withDefaults(r));
const DE = all(FILES.de), EN = all(FILES.en);
const de = (id) => structuredClone(DE.find((r) => r.id === id));
const en = (id) => EN.find((r) => r.id === id);
const A = "r01", B = "r1749400093000";
const OWN = { ...withDefaults({ id: "r1799999999999", name: "Omas Knödel", category: "Deutsche Hausmannskost", ingredients: ["500g Mehl"], steps: ["Kneten."] }), origin: "user" };
const BACKUP_NAME = "rezepte.de-backup.json";

/** Neuer App-Start: sync.js frisch geladen (die Starter werden je Start nur einmal geholt), Speicher bleibt. */
let starts = 0;
const start = () => import("../src/data/sync.js?start=" + ++starts);

/**
 * Ein Gerät mit diesen Rezepten. box.missing: Starter-Dateien, die gerade nicht ladbar sind · box.files: Drive
 * (id → { name, json }) · box.log: was auf Drive passiert ist · box.full: Drive nimmt keine neue Datei an.
 */
async function withDevice(recipes, fn) {
  const box = { missing: new Set(), files: new Map(), log: [], full: false, fetched: 0 };
  const res = (status, body) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
  async function fakeFetch(input, opts = {}) {
    const url = new URL(input), method = opts.method || "GET";
    if (url.protocol === "file:") {
      box.fetched++;
      const f = url.pathname.split("/").pop();
      return box.missing.has(f) ? res(404) : res(200, JSON.parse(text(f)));
    }
    assertEqual(url.host, "www.googleapis.com");
    const id = url.pathname.split("/files/")[1];
    if (method === "POST") {
      if (box.full) return res(507);
      const { name } = JSON.parse(await opts.body.get("metadata").text());
      box.files.set("new" + box.files.size, { name, json: JSON.parse(await opts.body.get("file").text()) });
      box.log.push("create " + name);
      return res(200, { id: "new" });
    }
    if (method === "PATCH") { box.files.get(id).json = JSON.parse(opts.body); box.log.push("write " + id); return res(200, {}); }
    if (id) return res(200, box.files.get(id).json);
    const name = url.searchParams.get("q").match(/name='([^']+)'/)[1];
    box.log.push("search " + name);
    return res(200, { files: [...box.files].filter(([, f]) => f.name === name).map(([fileId]) => ({ id: fileId, name })) });
  }
  const storage = new Map([["kochv2_token", JSON.stringify({ t: "test", e: Date.now() + 1e6 })]]);
  const fakes = {
    fetch: fakeFetch,
    google: { accounts: { oauth2: { initTokenClient: () => ({}) } } },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) },
  };
  const before = Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const wipe = async () => { await db.clear("kv"); await db.clear("recipes"); };
  await wipe();
  try {
    for (const [k, value] of Object.entries(fakes)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
    await db.updateAll("recipes", () => recipes);
    await fn(box);
  } finally {
    drive.logout();
    delete stores.get("kv").onPut;
    for (const [k, d] of before) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
    await wipe();
  }
}
const namesOf = (list) => list.map((r) => r.name).sort();
const storedNames = async () => namesOf(await db.getAll("recipes"));
const sorted = (...names) => names.sort();

/* ---------- auf dem Gerät (loadLocal → updateStarters) ---------- */

test("TW-39: on start the untouched starters turn English, after a copy of the German recipes", async () => {
  await withDevice([de(A), de(B), OWN], async () => {
    const { recipes } = await (await start()).loadLocal();
    assertDeepEqual(namesOf(recipes), sorted(en(A).name, en(B).name, OWN.name));
    assertDeepEqual(await storedNames(), namesOf(recipes), "gespeichert = angezeigt");
    assertDeepEqual(namesOf((await db.kvGet("recipesGermanBackup")).recipes), sorted(de(A).name, de(B).name, OWN.name));
  });
});

test("TW-39: a starter deleted in another tab during the update is not created again", async () => {
  await withDevice([de(A), de(B)], async () => {
    // Der andere Tab löscht, sobald die Sicherung geschrieben wird: nach dem Lesen, vor dem Umstellen.
    stores.get("kv").onPut = (row) => { if (row.key === "recipesGermanBackup") stores.get("recipes").rows.delete(A); };
    const { recipes } = await (await start()).loadLocal();
    assertDeepEqual(namesOf(recipes), [en(B).name]);
    assertDeepEqual(await storedNames(), [en(B).name]);
  });
});

test("TW-39: when the safety copy cannot be stored, the recipes stay German; the next start tries again", async () => {
  await withDevice([de(A), OWN], async () => {
    stores.get("kv").onPut = () => { throw new Error("quota"); };
    const german = sorted(de(A).name, OWN.name);
    assertDeepEqual(namesOf((await (await start()).loadLocal()).recipes), german);
    assertDeepEqual(await storedNames(), german);
    delete stores.get("kv").onPut;
    await (await start()).loadLocal();
    assertDeepEqual(await storedNames(), sorted(en(A).name, OWN.name));
  });
});

test("TW-39: an existing copy of the German recipes is never overwritten", async () => {
  await withDevice([de(A)], async () => {
    const first = { at: "2026-12-22T10:00:00Z", recipes: [de(A), de(B)] };
    await db.kvSet("recipesGermanBackup", first);
    await (await start()).loadLocal();
    assertDeepEqual(await storedNames(), [en(A).name], "umgestellt wird trotzdem");
    assertDeepEqual(await db.kvGet("recipesGermanBackup"), first);
  });
});

test("TW-39: one of the two starter files missing → nothing changes, and the failure is not remembered", async () => {
  for (const f of Object.values(FILES)) {
    await withDevice([de(A)], async (box) => {
      box.missing.add(f);
      const sync = await start();
      assertDeepEqual(namesOf((await sync.loadLocal()).recipes), [de(A).name], f);
      assertDeepEqual(await storedNames(), [de(A).name], f);
      assertEqual(await db.kvGet("recipesGermanBackup", null), null, "keine Sicherung ohne Umstellung");
      box.missing.clear();
      assertEqual((await sync.loadStarters()).size, DE.length, "derselbe Start lädt sie beim nächsten Mal");
      const n = box.fetched;
      await sync.loadStarters();
      assertEqual(box.fetched, n, "geladen → kein zweites Mal holen");
    });
  }
});

/* ---------- auf Drive (syncWithDrive → backupGermanFile) ---------- */

/** Angemeldetes Gerät, dessen rezepte.json („f1“) noch deutsch ist; saved = Datei, für die es eine Sicherung kennt. */
async function withGermanDrive({ saved = null, backup = false }, fn) {
  await withDevice([de(A), OWN], async (box) => {
    const file = () => JSON.parse(toFileString({ updated: "2026-12-01T10:00:00Z", recipes: [de(A), OWN] }));
    box.files.set("f1", { name: "rezepte.json", json: file() });
    if (backup) box.files.set("b0", { name: BACKUP_NAME, json: { old: true } });
    await db.kvSet("collection", { version: 3, updated: "2026-12-01T10:00:00Z", fileId: "f1", dirty: false, source: "drive" });
    if (saved) await db.kvSet("recipesGermanBackupFile", saved);
    await drive.initAuth({ silent: false });
    assert(drive.isSignedIn(), "angemeldet");
    await fn(box, file());
  });
}
const savedFor = () => db.kvGet("recipesGermanBackupFile", null);
const search = "search " + BACKUP_NAME, create = "create " + BACKUP_NAME;

test("TW-39: the German Drive file is copied before the first write, and only once", async () => {
  await withGermanDrive({}, async (box, german) => {
    const sync = await start();
    await sync.syncWithDrive();
    assertDeepEqual(box.log, [search, create, "write f1"]);
    assertDeepEqual([...box.files.values()].find((f) => f.name === BACKUP_NAME).json, german, "Sicherung = die Datei, wie sie war");
    assertDeepEqual(namesOf(box.files.get("f1").json.recipes), sorted(en(A).name, OWN.name));
    assertEqual(await savedFor(), "f1");
    // Ein Gerät mit der alten Version schreibt noch einmal Deutsch: umstellen ja, zweite Sicherung nein.
    box.files.get("f1").json = german;
    box.log.length = 0;
    await sync.syncWithDrive();
    assertDeepEqual(box.log, ["write f1"]);
  });
});

test("TW-39: another device already made the copy → it is kept and no second one is created", async () => {
  await withGermanDrive({ backup: true }, async (box) => {
    await (await start()).syncWithDrive();
    assertDeepEqual(box.log, [search, "write f1"]);
    assertDeepEqual(box.files.get("b0").json, { old: true });
    assertEqual(await savedFor(), "f1");
  });
});

test("TW-39: the copy this device knows belongs to a different recipe file → this file gets its own", async () => {
  await withGermanDrive({ saved: "other", backup: true }, async (box, german) => {
    await (await start()).syncWithDrive();
    assertDeepEqual(box.log, [create, "write f1"]);
    assertDeepEqual(box.files.get("b0").json, { old: true }, "die andere Sicherung bleibt");
    assertDeepEqual([...box.files.values()].at(-1).json, german);
    assertEqual(await savedFor(), "f1");
  });
});

test("TW-39: Drive is full → the German file stays as it is, and the copy is tried again next time", async () => {
  await withGermanDrive({}, async (box, german) => {
    box.full = true;
    const sync = await start();
    assert((await sync.syncWithDrive()).error, "der Fehler wird gemeldet");
    assertDeepEqual(box.files.get("f1").json, german);
    assertEqual(await savedFor(), null, "nicht als gesichert vermerkt");
    box.full = false;
    box.log.length = 0;
    await sync.syncWithDrive();
    assertDeepEqual(box.log, [search, create, "write f1"]);
  });
});

/* ---------- Import ---------- */

test("TW-40: importing an export file with the German starters adds nothing but the own recipe", async () => {
  await withDevice([], async () => {
    const load = (recipes) => parseImportFile(toFileString({ updated: "2026-12-01T10:00:00Z", recipes })).recipes;
    let saves = 0;
    setRecipes(structuredClone(EN), null);
    setSaveChangeForTest(async (change) => { saves++; return { meta: {}, recipes: change(structuredClone(EN)) }; });
    try {
      const plan = await importRecipes(load(DE));
      assertDeepEqual([plan.toAdd.length, plan.skipped.length, saves], [0, DE.length, 0]);
      assertDeepEqual(namesOf((await importRecipes(load([...DE, OWN]))).toAdd), [OWN.name]);
    } finally { setSaveChangeForTest(null); setRecipes([], null); }
  });
});
