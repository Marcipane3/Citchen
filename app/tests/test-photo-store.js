// Tests: gewählte Fotos überstehen ein Neuladen (#281) — Reihenfolge, Verbindungen, Aufräumen, voller Speicher.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { savePicked, loadPicked, PICKED_CACHE } from "../src/features/capture/photoStore.js";

const BASE = "https://citchen.de/app/";
function fakeStore({ failPut = () => false } = {}) {
  const all = new Map();
  const url = (k) => new URL(typeof k === "string" ? k : k.url, BASE).href;
  return {
    all, puts: [],
    async has(n) { return all.has(n); },
    async delete(n) { return all.delete(n); },
    async open(n) {
      if (!all.has(n)) all.set(n, new Map());
      const c = all.get(n), self = this;
      return {
        async put(k, res) { if (failPut(k)) throw new Error("quota"); self.puts.push(k); c.set(url(k), res); },
        async match(k) { const r = c.get(url(k)); return r && r.clone(); },
        async keys() { return [...c.keys()].map((u) => ({ url: u })); },
        async delete(k) { return c.delete(url(k)); },
      };
    },
  };
}
const p = (id, more = {}) => ({ id, file: new Blob([id], { type: "image/png" }), thumb: "blob:x", joined: false, ...more });
const shape = async (s) => ({ book: s.book, photos: await Promise.all(s.photos.map(async (x) => [x.id, await x.file.text(), x.joined, x.failed])) });

test("#281 photo store: order, joins, failed mark and book title come back", async () => {
  const store = fakeStore();
  await savePicked({ book: "Simple", photos: [p("b"), p("a", { joined: true }), p("c", { failed: true })] }, store);
  assertDeepEqual(await shape(await loadPicked(store)), { book: "Simple", photos: [["b", "b", false, false], ["a", "a", true, false], ["c", "c", false, true]] });
});

test("#281 photo store: a photo is written once, removed ones go, none left = nothing on the device", async () => {
  const store = fakeStore();
  const a = p("a"), b = p("b");
  await savePicked({ photos: [a, b] }, store);
  await savePicked({ photos: [b] }, store);
  assertEqual(store.puts.filter((k) => k.endsWith("/b")).length, 1);
  assertEqual(store.all.get(PICKED_CACHE).size, 2, "Liste + ein Foto");
  await savePicked({ photos: [] }, store);
  assertEqual(store.all.has(PICKED_CACHE), false);
  assertDeepEqual(await loadPicked(store), { book: "", photos: [] });
});

test("#281 photo store: a full phone keeps the last complete state and later saves still work", async () => {
  let full = false;
  const store = fakeStore({ failPut: () => full });
  await savePicked({ photos: [p("a")] }, store);
  full = true;
  await savePicked({ photos: [p("a"), p("b")] }, store);
  assertDeepEqual((await loadPicked(store)).photos.map((x) => x.id), ["a"]);
  full = false;
  await savePicked({ photos: [p("c")] }, store);
  assertDeepEqual((await loadPicked(store)).photos.map((x) => x.id), ["c"]);
});

test("#281 photo store: full while a stack is read: read pages never come back, what fits stays", async () => {
  const store = fakeStore({ failPut: (k) => k.endsWith("/p4") });
  const [p1, p2, p3, p4] = ["p1", "p2", "p3", "p4"].map((x) => p(x));
  await savePicked({ photos: [p1, p2, p3, p4] }, store);
  await savePicked({ photos: [p3, p4] }, store);
  assertDeepEqual((await loadPicked(store)).photos.map((x) => x.id), ["p3"]);
});

test("#281 photo store: the service worker's update cleanup does not touch it", () => {
  assert(!PICKED_CACHE.startsWith("koch-v2"));
});

const ids = (s) => s.photos.map((x) => x.id);
const none = async () => new Set();

test("#282 photo store: two open windows never touch each other's photos", async () => {
  const store = fakeStore();
  await savePicked({ book: "A", photos: [p("a1"), p("a2")] }, store, "A");
  assertDeepEqual(ids(await loadPicked(store, "B", async () => new Set(["A"]))), [], "A ist noch offen");
  await savePicked({ photos: [p("b1")] }, store, "B");
  await savePicked({ photos: [] }, store, "B");
  const next = await loadPicked(store, "C", none); // beide geschlossen
  assertDeepEqual(ids(next), ["a1", "a2"]);
  assertEqual(next.book, "A");
});

test("#282 photo store: a closed window's photos go to one window only, and then belong to it", async () => {
  const store = fakeStore();
  await savePicked({ photos: [p("a1")] }, store, "A");
  await savePicked({ photos: [p("b1")] }, store, "B");
  const c = await loadPicked(store, "C", none);
  assertDeepEqual(ids(c).sort(), ["a1", "b1"]);
  assertDeepEqual(ids(await loadPicked(store, "D", async () => new Set(["C"]))), []);
  await savePicked({ photos: c.photos.filter((x) => x.id === "b1") }, store, "C");
  assertDeepEqual(ids(await loadPicked(store, "E", none)), ["b1"]);
});

test("#282 photo store: the single list of the version before is still read; leftovers without a list go", async () => {
  const store = fakeStore();
  const cache = await store.open(PICKED_CACHE);
  await cache.put("./picked-photo/x", new Response("x"));
  await cache.put("./picked-photo/orphan", new Response("o"));
  await cache.put("./picked-photo/list", new Response(JSON.stringify({ book: "Alt", photos: [{ id: "x", joined: false, failed: false }] })));
  assertDeepEqual(ids(await loadPicked(store, "A", none)), ["x"]);
  assertEqual(await cache.match("./picked-photo/orphan"), undefined);
  assertEqual(await cache.match("./picked-photo/list"), undefined);
});

test("#282 photo store: storage full while taking over: a page read since then never comes back", async () => {
  let full = false;
  const store = fakeStore({ failPut: () => full });
  await savePicked({ photos: [p("a1"), p("a2")] }, store, "A");
  full = true;
  const b = await loadPicked(store, "B", none);
  assertDeepEqual(ids(b), ["a1", "a2"]);
  await savePicked({ photos: b.photos.slice(1) }, store, "B"); // a1 gelesen
  assertDeepEqual(ids(await loadPicked(store, "C", none)), ["a2"]);
  await savePicked({ photos: [] }, store, "C");
  assertDeepEqual(ids(await loadPicked(store, "D", none)), []);
});

test("#282 photo store: closed at any step of taking over: every photo is there once", async () => {
  for (let stop = 0; stop < 6; stop++) {
    const store = fakeStore();
    await savePicked({ photos: [p("a1"), p("a2")] }, store, "A");
    let steps = 0, dead = false;
    const open = store.open.bind(store);
    store.open = async (n) => {
      const c = await open(n), kill = (fn) => async (...a) => { if (dead || steps++ >= stop) { dead = true; throw new Error("beendet"); } return fn(...a); };
      return { ...c, put: kill(c.put), delete: kill(c.delete) };
    };
    await loadPicked(store, "B" + stop, none);
    store.open = open;
    assertDeepEqual(ids(await loadPicked(store, "C" + stop, none)), ["a1", "a2"], `nach Schritt ${stop}`);
  }
});

test("#282 photo store: one unreadable list does not block the others", async () => {
  const store = fakeStore();
  await (await store.open(PICKED_CACHE)).put("./picked-photo/list-X", new Response("{kaputt"));
  await savePicked({ photos: [p("a1")] }, store, "A");
  assertDeepEqual(ids(await loadPicked(store, "B", none)), ["a1"]);
  assertEqual(await (await store.open(PICKED_CACHE)).match("./picked-photo/list-X"), undefined);
});
