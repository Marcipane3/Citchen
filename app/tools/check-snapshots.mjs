// check-snapshots.mjs — Validiert die generierten Sprach-Snapshots gegen die
// deutsche Basis. Aufruf: node app/tools/check-snapshots.mjs [da,es,en]
// Prüft: gleiche Anzahl+id+Reihenfolge, Schema-Gültigkeit (category-Enum!),
// Array-Längen + 🛒-Marker erhalten, wie viele Rezepte tatsächlich übersetzt sind.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { validateRecipe } from "../src/data/schema.js";
import { checkTranslation } from "../src/data/baseLang.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA = join(__dirname, "..", "data");
const LANGS = (process.argv[2] ? process.argv[2].split(",") : ["da", "es", "en"]).map((s) => s.trim());

// Deutsche Einheiten/Umlaute/Tipp-Wörter und Dezimalkommas, die im englischen Snapshot nichts verloren haben:
// er ist der gespeicherte Text der Starter-Rezepte (E2, #196). category bleibt kanonisch deutsch.
const GERMAN_EN = /\b(Min|Std|Sek|TL|EL|Liter|Prise|Stk|Bund|Zehe|Laib|Blech|Pizzen|Glas|Basis|Belag|Verwendung|Technik|Alltags-Upgrade)\b|[äöüßÄÖÜ]|\d,\d/;
// Persönliches gehört nicht in die ausgelieferten Rezepte.
const personal = (r) => !!(r.feedback || r.rating || r.cookedCount || r.lastCooked || r.favorite || (r.photos || []).length);
const englishText = (r) => [r.name, r.time, r.servings, r.feedback, r.tips, ...(r.ingredients || []), ...(r.steps || [])].filter((x) => typeof x === "string").join("\n");

const base = JSON.parse(readFileSync(join(DATA, "rezepte.snapshot.json"), "utf8"));
const baseById = new Map(base.recipes.map((r) => [r.id, r]));
console.log(`Basis: ${base.recipes.length} Rezepte\n`);

let totalProblems = 0;
for (const lang of LANGS) {
  const file = join(DATA, `rezepte.snapshot.${lang}.json`);
  if (!existsSync(file)) { console.log(`✗ ${lang}: Datei fehlt`); totalProblems++; continue; }
  const snap = JSON.parse(readFileSync(file, "utf8"));
  const probs = [];
  let germanLeft = 0, translated = 0, fellBack = 0, schemaBad = 0, warned = 0;

  if (snap.recipes.length !== base.recipes.length) probs.push(`Anzahl ${snap.recipes.length}≠${base.recipes.length}`);

  for (let i = 0; i < snap.recipes.length; i++) {
    const r = snap.recipes[i];
    const b = baseById.get(r.id);
    if (!b) { probs.push(`unbekannte id ${r.id}`); continue; }
    if (base.recipes[i] && base.recipes[i].id !== r.id) probs.push(`Reihenfolge bei #${i}: ${r.id}≠${base.recipes[i].id}`);

    const v = validateRecipe(r);
    if (!v.valid) { schemaBad++; if (schemaBad <= 3) probs.push(`${r.id} Schema: ${v.errors.join("; ")}`); }
    if (lang === "en") {
      const bad = GERMAN_EN.exec(englishText(r));
      if (bad) { germanLeft++; if (germanLeft <= 5) probs.push(`${r.id} deutsches Token im EN-Snapshot: "${bad[0]}"`); }
    }
    if (lang === "en" && personal(r)) probs.push(`${r.id} trägt persönliche Angaben`);
    if (b.category !== r.category) probs.push(`${r.id} category geändert: ${r.category}`);

    const warns = checkTranslation(b, { name: r.name, ingredients: r.ingredients, steps: r.steps, tips: r.tips });
    if (warns.length) { warned++; if (warned <= 5) probs.push(`${r.id} ⚠ ${warns.join(", ")}`); }

    if (r.name !== b.name) translated++; else fellBack++;
  }

  const ok = probs.length === 0 && schemaBad === 0 && germanLeft === 0;
  console.log(`${ok ? "✓" : "✗"} ${lang}: ${translated} übersetzt, ${fellBack} deutsch geblieben, ${schemaBad} Schema-Fehler, ${warned} Marker/Längen-Warnungen`);
  for (const p of probs.slice(0, 12)) console.log(`    · ${p}`);
  // Stichprobe r01
  const s = snap.recipes.find((r) => r.id === "r01");
  if (s) console.log(`    r01 → "${s.name}" | Zutat[1]: "${s.ingredients[1]}" | tips: "${(s.tips || "").slice(0, 70)}…"`);
  totalProblems += probs.length + schemaBad;
  console.log("");
}

console.log(totalProblems === 0 ? "ALLES SAUBER ✓" : `${totalProblems} Probleme — siehe oben`);
process.exit(totalProblems === 0 ? 0 : 1);
