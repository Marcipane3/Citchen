// previous-build.js — Holt den VORIGEN Release-Stand der App aus der Git-Historie (für den
// Update-Test): der jüngste Commit, dessen BUILD-Stempel sich vom Arbeitsstand unterscheidet.
// Bis v2.22 lag die App in v2/, seit dem Domainwechsel (v3.0-a1) in app/. Der Vorgänger wird immer
// nach app/ ausgepackt — ausgeliefert wird er unter derselben URL wie der aktuelle Stand.
// Ohne Git/Historie (z. B. flacher Klon ohne den Commit): synthetischer Vorgänger = aktueller Stand
// mit geändertem BUILD und SW-CACHE. Das prüft dann nur den Update-Mechanismus, nicht die Daten-
// Kompatibilität zum echten Vorgänger — der Test vermerkt das als Annotation.
// `{ synthetic: true }` erzwingt den synthetischen Vorgänger: so läuft der Update-Weg auch mit dem
// AKTUELLEN Service Worker als altem Worker (der echte Vorgänger hat ja den Worker des letzten
// Releases).

import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REPO_ROOT } from "./server.js";

const BUILD_RE = /BUILD\s*=\s*"([^"]+)"/;
const CACHE_RE = /const CACHE\s*=\s*"([^"]+)"/;

export function buildOf(dir) { return BUILD_RE.exec(readFileSync(join(dir, "app/src/version.js"), "utf8"))[1]; }
export function cacheOf(dir) { return CACHE_RE.exec(readFileSync(join(dir, "app/sw.js"), "utf8"))[1]; }

/** Liest der Worker nur aus seinem eigenen Cache und legt einen gelöschten nicht wieder an (ab
 *  v2.16.1)? Ältere Worker können ihren Cache nach der Aktivierung des Nachfolgers neu anlegen. */
export function atomicWorker(dir) { return /cacheName:\s*CACHE/.test(readFileSync(join(dir, "app/sw.js"), "utf8")); }

const git = (...args) => execFileSync("git", ["-C", REPO_ROOT, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

/** Ordner der App in Commit `sha`: app/ (ab v3.0-a1) oder v2/ (davor). */
function appDirAt(sha) {
  for (const d of ["app", "v2"]) {
    try { git("cat-file", "-e", `${sha}:${d}/src/version.js`); return d; } catch { /* nächster */ }
  }
  return null;
}

/** → { root, build, cache, atomic, source: "git <sha>" | "synthetic" } — root enthält app/ des Vorgängers. */
export function materializePreviousBuild({ synthetic = false } = {}) {
  const current = buildOf(REPO_ROOT);
  const root = mkdtempSync(join(tmpdir(), "koch-prev-"));
  if (!synthetic) try {
    for (const sha of git("log", "--format=%H", "-n", "30", "--", "app/src/version.js", "v2/src/version.js").split("\n").filter(Boolean)) {
      const dir = appDirAt(sha);
      const build = dir && BUILD_RE.exec(git("show", `${sha}:${dir}/src/version.js`))?.[1];
      if (!build || build === current) continue;
      execFileSync("sh", ["-c", `git -C "${REPO_ROOT}" archive --prefix=app/ ${sha}:${dir} | tar -x -C "${root}"`]);
      return { root, build, cache: cacheOf(root), atomic: atomicWorker(root), source: `git ${sha.slice(0, 7)}` };
    }
  } catch (e) { /* kein Git / flacher Klon → synthetisch */ }

  cpSync(join(REPO_ROOT, "app"), join(root, "app"), { recursive: true, filter: (p) => !p.includes(join("app", "e2e")) });
  const prevBuild = current + "-e2e-prev";
  const prevCache = cacheOf(REPO_ROOT) + "-e2e-prev";
  const vf = join(root, "app/src/version.js");
  writeFileSync(vf, readFileSync(vf, "utf8").replace(BUILD_RE, `BUILD = "${prevBuild}"`));
  const sf = join(root, "app/sw.js");
  writeFileSync(sf, readFileSync(sf, "utf8").replace(CACHE_RE, `const CACHE = "${prevCache}"`));
  return { root, build: prevBuild, cache: prevCache, atomic: atomicWorker(root), source: "synthetic" };
}
