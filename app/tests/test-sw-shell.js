// Tests: erzeugte Dateilisten (tools/gen-shell.mjs). Invarianten:
//  - SHELL in sw.js nennt jede Datei, die die App offline braucht (sonst 404 bei frischer Offline-Installation
//    und die App startet nicht) und keine, die es nicht gibt (addAll schlägt sonst ganz fehl),
//  - index.html lädt genau die Module vor, die app.js beim Start importiert (sonst wird der Start wieder langsam).
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, sep } from "node:path";
import { generate, shellFiles, startModules, staticImports } from "../tools/gen-shell.mjs";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(app, f), "utf8");
const shell = [.../const SHELL = \[([\s\S]*?)\];/.exec(read("sw.js"))[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

function listJsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? listJsFiles(p) : e.name.endsWith(".js") ? [p] : [];
  });
}

test("generated lists in sw.js and index.html are up to date", () => {
  const stale = generate().filter((f) => f.before !== f.after).map((f) => f.name);
  assertEqual(stale.join(", "), "", "veraltet → node app/tools/gen-shell.mjs ausführen");
});

test("sw.js SHELL listet jedes Modul unter src/ (Offline-Vollständigkeit)", () => {
  const src = listJsFiles(join(app, "src")).map((abs) => "./" + relative(app, abs).split(sep).join("/"));
  assert(src.length > 0, "keine src-Module gefunden — Pfad falsch?");
  assertEqual(src.filter((f) => !shell.includes(f)).join("\n"), "", "fehlen im SHELL");
});

test("sw.js SHELL: every entry exists, none twice, friends page and dev files stay out", () => {
  assertEqual(shell.filter((f) => !existsSync(join(app, f))).join("\n"), "", "gibt es nicht");
  assertEqual(new Set(shell).size, shell.length, "doppelte Einträge");
  assertEqual(shell.filter((f) => /add\.html|sw\.js|^\.\/(tests|tools|e2e|docs)\//.test(f)).join("\n"), "", "gehört nicht hinein");
});

test("index.html preloads the starter recipes from the address sync.js fetches", () => {
  const url = /const SNAPSHOT_URL = new URL\("\.\.\/\.\.\/([^"]+)"/.exec(read("src/data/sync.js"))[1];
  assert(read("index.html").includes(`<link rel="preload" as="fetch" crossorigin="anonymous" href="${url}" />`), url);
});

test("gen-shell: finds every way to import statically, and no dynamic import or text", () => {
  assertDeepEqual(staticImports([
    'import * as a from "./a.js";',
    "import {\n  b,\n  c,\n} from '../b.js';",
    'import "./side-effect.js";',
    'export { d } from "./d.js";',
    'export * from "./e.js";',
    'const x = import("./lazy.js");',
    '  import("./lazy2.js").then((m) => m);',
    'export const PATH = "./no.js";',
    'export function f() { return "./no2.js"; }',
    '// import y from "./comment.js";',
  ].join("\n")), ["./a.js", "../b.js", "./side-effect.js", "./d.js", "./e.js"]);
});

test("gen-shell: a new module lands in both lists, a lazy one only offline, an unknown folder is an error", () => {
  const dir = mkdtempSync(join(tmpdir(), "shell-"));
  try {
    for (const d of ["src/ui", "styles", "data"]) mkdirSync(join(dir, d), { recursive: true });
    writeFileSync(join(dir, "index.html"), "");
    writeFileSync(join(dir, "src/app.js"), 'import "./ui/new.js";\nimport("./lazy.js");\n');
    writeFileSync(join(dir, "src/ui/new.js"), 'import "../app.js";\n'); // Kreis: darf nicht hängen bleiben
    writeFileSync(join(dir, "src/lazy.js"), "");
    assertDeepEqual(startModules(dir), ["src/app.js", "src/ui/new.js"]);
    assertDeepEqual(shellFiles(dir), ["./", "./index.html", "./src/app.js", "./src/lazy.js", "./src/ui/new.js"]);
    mkdirSync(join(dir, "fonts"));
    let error = "";
    try { shellFiles(dir); } catch (e) { error = e.message; }
    assert(error.includes("fonts"), "unbekannter Ordner fällt nicht auf");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
