// Tests: Same-Origin-Isolation (C-5, ADR C-20 §3). Auf citchen.de teilen sich Landing-Seite (/),
// Datenschutz (/privacy/), Weiterleitungs-Stubs (/v2/) und die App (/app/) EINEN Origin.
// Invarianten:
//  - nur die App registriert einen Service Worker (Scope /app/); Landing, Datenschutz und Stubs
//    nutzen keinen Speicher (kein Skript bzw. nur location.replace),
//  - die App behält ihre Speichernamen über den Umzug: IndexedDB "koch-v2", Cache-Präfix "koch-v2"
//    (Umbenennen würde Daten verwaisen lassen; erst mit Format 4 neu entscheiden),
//  - der Worker löscht nur Caches mit seinem eigenen Präfix (nie "alles außer CACHE"): reserviert
//    sind "kochbuch-" (v1, archiviert) und "citchen-v3".
import { test, assert, assertEqual } from "./runner.js";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..");
const root = join(app, "..");
const read = (p) => readFileSync(p, "utf8");

const sw = read(join(app, "sw.js"));
const dbSrc = read(join(app, "src/data/db.js"));

// Führt den activate-Handler eines SW-Quelltexts gegen einen Fake-Cache-Speicher aus.
async function activate(src, existing) {
  const deleted = [];
  let handler;
  const self = { addEventListener: (t, fn) => { if (t === "activate") handler = fn; }, clients: { claim: async () => {} }, registration: {} };
  const caches = { keys: async () => existing, delete: async (k) => { deleted.push(k); return true; } };
  new Function("self", "caches", "location", `${src}\n`)(self, caches, { origin: "https://x.test" });
  let p;
  handler({ waitUntil: (x) => { p = x; } });
  await p;
  return deleted;
}

test("storage names: app keeps IndexedDB 'koch-v2' and cache prefix 'koch-v2' across the move", () => {
  assertEqual(dbSrc.match(/const DB_NAME = "([^"]+)"/)[1], "koch-v2");
  const cache = sw.match(/const CACHE = "([^"]+)"/)[1];
  assert(cache.startsWith("koch-v2") && !cache.startsWith("kochbuch-") && !cache.startsWith("citchen-v3"), `Cache-Name ${cache}`);
});

test("app sw.js activate only deletes its own prefix", async () => {
  const cur = sw.match(/const CACHE = "([^"]+)"/)[1];
  const deleted = await activate(sw, [cur, "koch-v2.18-1", "kochbuch-v9", "citchen-v3.1"]);
  assert(deleted.length === 1 && deleted[0] === "koch-v2.18-1", `gelöscht: ${JSON.stringify(deleted)}`);
});

test("#239: app shortcuts stay inside the scope and open registered pages", () => {
  const m = JSON.parse(read(join(app, "manifest.webmanifest")));
  const src = read(join(app, "src/app.js")), scope = new URL(m.scope, "https://x.test/app/").href;
  assert(m.shortcuts.length === 3, "drei Schnellzugriffe");
  for (const s of m.shortcuts) {
    const url = new URL(s.url, "https://x.test/app/");
    assert(url.href.startsWith(scope) && url.pathname === "/app/", `${s.name}: ${s.url} außerhalb von ${scope}`);
    assert(src.includes(`router.register("${url.hash.replace("#/", "")}"`), `${s.name}: Route ${url.hash} gibt es nicht`);
    assert(s.name && s.short_name && s.short_name.length <= 12, `${s.name}: short_name „${s.short_name}“`);
    assert(s.icons.length && s.icons.every((i) => existsSync(join(app, i.src))), `${s.name}: Symbol fehlt`);
  }
});

test("only the app registers a service worker, scoped to /app/", () => {
  const m = JSON.parse(read(join(app, "manifest.webmanifest")));
  assert(m.scope === "./" && m.id === "./" && m.start_url === "./", "Manifest: Scope/ID/start_url relativ zu /app/");
  assert(/register\(new URL\("\.\.\/sw\.js", import\.meta\.url\)\)/.test(read(join(app, "src/app.js"))), "App registriert app/sw.js");
  for (const p of ["index.html", "privacy/index.html", "v2/index.html", "v2/add.html"]) {
    const scripts = [...read(join(root, p)).matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[0]).join("\n");
    assert(!/src=|serviceWorker|indexedDB|localStorage|sessionStorage|caches\./.test(scripts), `${p} nutzt Speicher oder einen Worker`);
  }
});
