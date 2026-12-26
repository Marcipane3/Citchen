// Tests: Rückfragen, Eingaben und Hinweise kommen aus ui/dialog.js, nicht vom Browser
// (prompt/confirm/alert zeigen die Web-Adresse als Titel).
import { test, assertDeepEqual } from "./runner.js";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

// Noch nicht umgestellt. Diese Liste wird nur kürzer.
const REMAINING = [
  "data/sync.js", // Rückfrage mitten im Abgleich: der Browser hält dabei alles andere an
  "features/assistant/assistant.js",
  "features/settings/aiSettings.js",
  "features/settings/move.js", // danach lädt die App neu, bis dahin darf nichts weiterlaufen
  "features/settings/settings.js",
  "features/shopping/shopping.js",
];

test("no browser pop-ups outside the files still to be moved to ui/dialog.js", () => {
  const files = readdirSync(src, { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => f.endsWith(".js") && !REMAINING.includes(f));
  const hits = files.flatMap((f) => readFileSync(join(src, f), "utf8").split("\n")
    .map((line, i) => [line.replace(/\/\/.*|^\s*\/?\*.*/, ""), i + 1])
    .filter(([line]) => /(?:^|[^\w.$]|window\.)(?:alert|confirm|prompt)\(/.test(line))
    .map(([, n]) => `${f}:${n}`));
  assertDeepEqual(hits, []);
});
