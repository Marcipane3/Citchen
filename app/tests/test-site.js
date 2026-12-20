// Tests: Website-Gerüst nach dem Domainwechsel (v3.0-a1, ADR C-20 §1–2).
//  - v2/ enthält NUR die Weiterleitungs-Stubs (die App liegt in app/),
//  - die Stubs leiten auf den gleichen Pfad unter /app/ weiter und behalten ?query und #hash
//    (der Freunde-Link-Schlüssel steht im Hash),
//  - die Landing-Seite verlinkt App und Datenschutz, die Datenschutzseite nennt jeden externen Dienst.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");

/** Führt das Inline-Skript eines Stubs mit einer Fake-location aus → Ziel-URL. */
function redirectOf(file, href) {
  const src = /<script>([\s\S]*?)<\/script>/.exec(read(file))[1];
  const u = new URL(href);
  let target = null;
  const location = { href, search: u.search, hash: u.hash, replace: (to) => { target = new URL(to, href).href; } };
  new Function("location", src)(location);
  return target;
}

test("site: v2/ holds only the redirect stubs", () => {
  assertDeepEqual(readdirSync(join(root, "v2")).sort(), ["add.html", "index.html"]);
});

test("site: /v2/ stub redirects to /app/ and keeps the route", () => {
  assertEqual(redirectOf("v2/index.html", "https://citchen.de/v2/"), "https://citchen.de/app/");
  assertEqual(redirectOf("v2/index.html", "https://citchen.de/v2/index.html"), "https://citchen.de/app/");
  assertEqual(redirectOf("v2/index.html", "https://citchen.de/v2/#/shopping"), "https://citchen.de/app/#/shopping");
  assertEqual(redirectOf("v2/index.html", "https://next.citchen.de/v2/?x=1#/cook/r01"), "https://next.citchen.de/app/?x=1#/cook/r01");
});

test("site: friends-link stub keeps the token in the hash", () => {
  const token = "29039ea7d02793687df74994b15c652b";
  assertEqual(redirectOf("v2/add.html", `https://citchen.de/v2/add.html#k=${token}`), `https://citchen.de/app/add.html#k=${token}`);
});

test("site: stubs are not indexed and work without the app", () => {
  for (const f of ["v2/index.html", "v2/add.html"]) {
    const html = read(f);
    assert(/<meta name="robots" content="noindex"/.test(html), `${f}: noindex fehlt`);
    assert(/<a href="\.\.\/app\//.test(html), `${f}: Link-Fallback fehlt`);
    assert(!/<script[^>]+src=/.test(html) && !/<link/.test(html), `${f}: lädt Ressourcen`);
  }
});

test("site: landing page links the app and the privacy policy", () => {
  const html = read("index.html");
  assert(/<html lang="en">/.test(html), "Landing-Seite ist englisch");
  assert(/href="app\/"/.test(html), "Link zur App fehlt");
  assert(/href="privacy\/"/.test(html), "Link zum Datenschutz fehlt");
});

test("site: privacy policy names every service the app talks to", () => {
  const html = read("privacy/index.html");
  for (const name of ["GitHub", "Google Drive", "drive.file", "Google Fonts", "Anthropic", "Supabase", 'id="contact"']) {
    assert(html.includes(name), `Datenschutz erwähnt ${name} nicht`);
  }
});
