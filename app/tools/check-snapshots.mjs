// check-snapshots.mjs — prüft die mitgelieferten Starter-Rezepte: der englische Snapshot (Startbestand) gegen den
// deutschen (nur noch Vergleich für die einmalige Umstellung, englishStarters.js). Aufruf: node app/tools/check-snapshots.mjs
// Gleiche ids in gleicher Reihenfolge, gültiges Schema, gleich viele Zutaten, Schritte und 🛒, gleiche feste Werte,
// kein deutsches Wort im englischen Text, nichts Persönliches in beiden.
import { readFileSync } from "node:fs";
import { validateRecipe } from "../src/data/schema.js";

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8")).recipes;
const de = load("rezepte.snapshot.json"), en = load("rezepte.snapshot.en.json");

// Deutsche Einheiten, Umlaute, Tipp-Wörter und Dezimalkommas haben im englischen Text nichts verloren.
const GERMAN = /\b(Min|Std|Sek|TL|EL|Liter|Prise|Stk|Bund|Zehe|Laib|Blech|Pizzen|Glas|Basis|Belag|Verwendung|Technik|Alltags-Upgrade)\b|[äöüßÄÖÜ]|\d,\d/;
const personal = (r) => !!(r.feedback || r.rating || r.cookedCount || r.lastCooked || r.favorite || (r.photos || []).length);
const text = (r) => [r.name, r.time, r.servings, r.tips, ...(r.ingredients || []), ...(r.steps || [])].filter((x) => typeof x === "string").join("\n");
const carts = (r) => ((r.ingredients || []).join(" ").match(/🛒/g) || []).length;

const problems = [];
if (en.length !== de.length) problems.push(`Anzahl: ${en.length} englisch, ${de.length} deutsch`);
en.forEach((r, i) => {
  const say = (msg) => problems.push(`${r.id}: ${msg}`);
  const base = de[i];
  const valid = validateRecipe(r);
  if (!valid.valid) say(valid.errors.join("; "));
  const german = GERMAN.exec(text(r));
  if (german) say(`deutsches Wort „${german[0]}“`);
  if (!base || base.id !== r.id) { say("steht im deutschen Snapshot nicht an derselben Stelle"); return; }
  if (personal(r) || personal(base)) say("trägt persönliche Angaben");
  for (const f of ["category", "cuisine", "season", "effort", "difficulty"]) if (r[f] !== base[f]) say(`${f} weicht ab`);
  for (const f of ["ingredients", "steps"]) if (r[f].length !== base[f].length) say(`${f}: ${r[f].length} statt ${base[f].length}`);
  if (carts(r) !== carts(base)) say(`🛒: ${carts(r)} statt ${carts(base)}`);
});

console.log(problems.length ? problems.join("\n") + `\n${problems.length} Probleme` : `${en.length} Starter-Rezepte: ALLES SAUBER ✓`);
process.exit(problems.length ? 1 : 0);
