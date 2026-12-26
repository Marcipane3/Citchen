// Tests: Foto über das Teilen-Menü (US-13) und App-Name. Manifest, Service Worker und App müssen zusammenpassen:
// Adresse, Feldname und Zwischenspeicher stehen an drei Stellen (sw.js kann keine Module laden).
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { MAX_PHOTOS } from "../src/features/capture/photoQueue.js";
import { SHARE_CACHE, takeShared, handOver, takeHandedOver } from "../src/features/capture/photoInbox.js";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const manifest = JSON.parse(read("manifest.webmanifest"));
const target = manifest.share_target;
const SW_URL = "https://citchen.de/app/sw.js";

/** Cache-Speicher im Arbeitsspeicher; `full` = beim n-ten Foto ist kein Platz mehr. */
function fakeCaches({ full = Infinity } = {}) {
  const all = new Map();
  return {
    all,
    async open(name) {
      if (!all.has(name)) all.set(name, new Map());
      const c = all.get(name);
      return {
        async put(path, res) { if (c.size >= full) throw new Error("quota"); c.set(new URL(path, SW_URL).href, res); },
        async keys() { return [...c.keys()].map((url) => ({ url })); },
        async match(req) { return c.get(req.url); },
      };
    },
    async delete(name) { return all.delete(name); },
  };
}

/** sw.js mit gefälschter Umgebung laden und eine Anfrage hineingeben → Antwort oder undefined (nicht übernommen). */
async function post(url, form, caches) {
  const on = {};
  const self = { location: new URL(SW_URL), addEventListener: (type, fn) => { on[type] = fn; } };
  runInNewContext(read("sw.js"), { self, location: self.location, caches, URL, Response, fetch: () => { throw new Error("Netz"); } });
  let answer;
  on.fetch({ request: { method: "POST", url, formData: async () => form }, respondWith: (p) => { answer = p; } });
  return answer;
}

const SHARE_URL = new URL(target.action, "https://citchen.de/app/manifest.webmanifest").href;
function shared(...files) {
  const form = new FormData();
  for (const [text, type] of files) form.append(target.params.files[0].name, new File([text], "x", { type }));
  return form;
}
const texts = (blobs) => Promise.all(blobs.map((b) => b.text()));

test("name: the installed app is called Citchen, in English, and stays the same app", () => {
  assertEqual(manifest.name, "Citchen");
  assertEqual(manifest.short_name, "Citchen");
  assertEqual(manifest.id, "./", "eine neue id wäre für das Handy eine zweite App");
  assert(!/[äöüß]|Rezept/i.test(manifest.description), manifest.description);
  assert(read("index.html").includes("<title>Citchen</title>"));
});

test("share: photos sent to the manifest address reach the app in order, once", async () => {
  assertEqual(target.method, "POST");
  assertEqual(target.enctype, "multipart/form-data");
  assertDeepEqual(target.params.files[0].accept, ["image/*"]);
  const caches = fakeCaches();
  const many = Array.from({ length: 12 }, (_, i) => ["p" + i, "image/jpeg"]);
  const res = await post(SHARE_URL, shared(...many), caches);
  assertEqual(res.status, 303);
  assertEqual(res.headers.get("location"), "https://citchen.de/app/#/capture/shared");
  assertDeepEqual(await texts(await takeShared(caches)), many.map(([text]) => text));
  assertEqual(caches.all.has(SHARE_CACHE), false, "Fotos bleiben nicht liegen");
  assertDeepEqual(await takeShared(caches), []);
});

test("share: only images are kept, and a new share replaces one that was never opened", async () => {
  const caches = fakeCaches();
  await post(SHARE_URL, shared(["alt", "image/png"], ["alt2", "image/png"]), caches);
  await post(SHARE_URL, shared(["<script>", "text/html"], ["neu", "image/png"]), caches);
  assertDeepEqual(await texts(await takeShared(caches)), ["neu"]);
});

test("share: a huge batch is cut in the worker, one above the limit so the app can say so", async () => {
  const caches = fakeCaches();
  await post(SHARE_URL, shared(...Array.from({ length: 200 }, () => ["x", "image/png"])), caches);
  assertEqual((await takeShared(caches)).length, MAX_PHOTOS + 1);
});

test("share: when the phone is full nothing half-stored is left, and the app still opens", async () => {
  const caches = fakeCaches({ full: 1 });
  const res = await post(SHARE_URL, shared(["a", "image/png"], ["b", "image/png"]), caches);
  assertEqual(res.status, 303);
  assertDeepEqual(await takeShared(caches), []);
});

test("share: the worker leaves every other POST alone and never deletes the shared photos on update", async () => {
  assertEqual(await post("https://citchen.de/app/other", shared(), fakeCaches()), undefined);
  assertEqual(await post("https://example.com/app/share-photo", shared(), fakeCaches()), undefined);
  assert(!SHARE_CACHE.startsWith("koch-v2"), "die Aktivierung löscht alles mit koch-v2…");
});

test("photos picked on the start page are handed over once", () => {
  handOver(["a", "b"]);
  handOver(["c"]);
  assertDeepEqual(takeHandedOver(), ["a", "b", "c"]);
  assertDeepEqual(takeHandedOver(), []);
});
