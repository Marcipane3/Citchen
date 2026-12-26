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
