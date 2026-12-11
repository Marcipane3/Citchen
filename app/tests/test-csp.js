// Tests: Content-Security-Policy (v3.0-a1, ADR C-20 §5, QA AR-05). GitHub Pages sendet keine Header,
// deshalb steht die Policy als <meta> in app/index.html und app/add.html. Invarianten:
//  - jeder Host, den drive.js / ai/client.js / supabase.js aufrufen oder als Skript laden, ist erlaubt,
//  - kein 'unsafe-inline' / 'unsafe-eval' für Skripte, kein Platzhalter-Host (*), object-src 'none',
//  - das Inline-Skript von add.html ist genau per sha256 erlaubt (Hash passt zum aktuellen Text),
//  - Landing- und Datenschutzseite laden gar kein Skript.
import { test, assert, assertEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..");
const root = join(app, "..");
const read = (p) => readFileSync(p, "utf8");

/** Policy aus dem <meta http-equiv> einer Seite → { directive: [quellen…] }. */
function cspOf(html) {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
  if (!m) return null;
  const out = {};
  for (const part of m[1].split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name] = sources;
  }
  return out;
}

/** Ursprünge aller https-Literale einer Quelldatei (ohne Kommentarzeilen). */
function originsIn(src) {
  const code = src.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
  return [...new Set([...code.matchAll(/https:\/\/[a-z0-9.-]+\.[a-z]{2,}/g)].map((m) => m[0]))];
}

const allows = (csp, directive, origin) => (csp[directive] || csp["default-src"] || []).includes(origin);

const appHtml = read(join(app, "index.html"));
const addHtml = read(join(app, "add.html"));
const appCsp = cspOf(appHtml);
const addCsp = cspOf(addHtml);

test("csp: app and friends page carry a policy before any stylesheet or script", () => {
  for (const [name, html, csp] of [["index.html", appHtml, appCsp], ["add.html", addHtml, addCsp]]) {
    assert(csp, `${name}: keine CSP`);
    const at = html.indexOf("Content-Security-Policy");
    for (const tag of ["<link rel=\"stylesheet\"", "<script", "<style"]) {
      const i = html.indexOf(tag);
      assert(i < 0 || at < i, `${name}: CSP muss vor ${tag} stehen`);
    }
  }
});

test("csp: no inline/eval script, no wildcard host, no plugins", () => {
  for (const [name, csp] of [["index.html", appCsp], ["add.html", addCsp]]) {
    const scripts = csp["script-src"] || [];
    assert(!scripts.includes("'unsafe-inline'") && !scripts.includes("'unsafe-eval'"), `${name}: script-src zu weit: ${scripts.join(" ")}`);
    for (const [d, sources] of Object.entries(csp)) {
      assert(!sources.some((s) => s === "*" || s.includes("*.")), `${name}: Platzhalter in ${d}`);
    }
    assertEqual((csp["object-src"] || []).join(" "), "'none'", `${name}: object-src`);
    assertEqual((csp["base-uri"] || []).join(" "), "'self'", `${name}: base-uri`);
  }
});

test("csp: every host the app calls is allowed (drive.js, ai/client.js, supabase.js)", () => {
  const drive = read(join(app, "src/data/drive.js"));
  const ai = read(join(app, "src/ai/client.js"));
  const supa = read(join(app, "src/data/supabase.js"));
  // Skripte, die drive.js per <script src> nachlädt
  const loaded = [...drive.matchAll(/\.src = "(https:\/\/[^/"]+)/g)].map((m) => m[1]);
  assert(loaded.length === 2, `erwartet 2 nachgeladene Google-Skripte, gefunden ${loaded.length}`);
  for (const o of loaded) assert(allows(appCsp, "script-src", o), `script-src fehlt ${o}`);
  // REST-Aufrufe
  for (const o of originsIn(drive).filter((o) => !loaded.includes(o))) assert(allows(appCsp, "connect-src", o), `connect-src fehlt ${o} (drive.js)`);
  for (const o of originsIn(ai)) assert(allows(appCsp, "connect-src", o), `connect-src fehlt ${o} (ai/client.js)`);
  const prod = /url:\s*"(https:\/\/[a-z0-9]+\.supabase\.co)"/.exec(supa)?.[1];
  assert(prod, "Prod-URL in supabase.js nicht gefunden");
  assert(allows(appCsp, "connect-src", prod), `connect-src (App) fehlt ${prod}`);
  assert(allows(addCsp, "connect-src", prod), `connect-src (add.html) fehlt ${prod}`);
});

test("csp: fonts and sign-in frames are allowed", () => {
  assert(allows(appCsp, "style-src", "https://fonts.googleapis.com"), "style-src Fonts");
  assert(allows(appCsp, "font-src", "https://fonts.gstatic.com"), "font-src Fonts");
  assert(allows(appCsp, "frame-src", "https://accounts.google.com"), "frame-src Google-Anmeldung");
  assert(allows(appCsp, "frame-src", "https://docs.google.com"), "frame-src Drive-Picker");
  assert(allows(appCsp, "worker-src", "'self'"), "worker-src für den Service Worker");
});

test("csp: add.html inline script is allowed by exactly its current sha256", () => {
  const scripts = [...addHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assertEqual(scripts.length, 1, "add.html: genau ein Inline-Skript");
  const hash = `'sha256-${createHash("sha256").update(scripts[0], "utf8").digest("base64")}'`;
  assert((addCsp["script-src"] || []).includes(hash), `add.html: Inline-Skript geändert → in der CSP ${hash} eintragen`);
  assert(!/<script(?![^>]*\bsrc=)[^>]*>/.test(appHtml.replace(/<script type="module" src="[^"]+"><\/script>/, "")), "index.html: kein Inline-Skript");
});

test("csp: landing page and privacy policy load no script and nothing from third parties", () => {
  for (const p of ["index.html", "privacy/index.html"]) {
    const html = read(join(root, p));
    assert(!/<script/i.test(html), `${p}: enthält ein Skript`);
    const csp = cspOf(html);
    assert(csp && csp["default-src"]?.join(" ") === "'none'", `${p}: default-src 'none' erwartet`);
    assert(!/<link[^>]+href="https?:/i.test(html), `${p}: lädt eine fremde Ressource`);
  }
});
