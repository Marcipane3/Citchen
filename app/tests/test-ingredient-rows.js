// Tests: R4.3 ingredientRows.js — Zeilen-Zustand ⇄ Zeile, Vorschläge (pur, ohne DOM).
import { test, assert, assertEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rowFromLine, lineFromRow, pairFromRow, suggest } from "../src/ui/ingredientRows.js";
import { buildIndex, bilingualIndex, matchLine } from "../src/data/ingredientMatch.js";

const dir = dirname(fileURLToPath(import.meta.url));
const R = ["rezepte.snapshot.json", "rezepte.snapshot.en.json"].flatMap((f) => JSON.parse(readFileSync(join(dir, "..", "data", f), "utf8")).recipes);
const master = JSON.parse(readFileSync(join(dir, "..", "data", "ingredients.json"), "utf8"));
const index = buildIndex(master);

test("rowFromLine: Zeile mit Menge/Einheit/Name wird zerlegt, Freitext bleibt Freitext", () => {
  const r = rowFromLine("2 EL Olivenöl");
  assert(!r.free); assertEqual(r.amount, "2"); assertEqual(r.unit, "tbsp"); assertEqual(r.name, "Olivenöl");
  const f = rowFromLine("Salz, Pfeffer nach Geschmack");
  assert(f.free); assertEqual(f.text, "Salz, Pfeffer nach Geschmack");
});

test("unberührte Zeilen aller Snapshot-Rezepte bleiben unverändert (Vorbelegung → Speichern)", () => {
  for (const rec of R) for (const line of rec.ingredients || []) {
    assertEqual(lineFromRow(rowFromLine(line)), line, `Zeile verändert: ${line}`);
  }
});

test("saved line is the English name for a pick", () => {
  const rec = master.ingredients.find((x) => x.names.en !== x.names.de);
  assert(rec, "kein Stamm-Eintrag mit abweichendem englischen Namen");
  const en = suggest(index, rec.names.en, "en").find((x) => x.id === rec.id);
  assert(en, "Vorschlag nicht gefunden");
  const row = { free: false, amount: "2", unit: "tbsp", name: rec.names.en, keep: {}, pick: rec.id };
  assertEqual(lineFromRow(row), `2 tbsp ${rec.names.en}`);
});

test("a line picked in the editor is found again under the same ingredient (#196)", () => {
  const both = bilingualIndex(index, buildIndex(master, "en"));
  for (const id of ["olive-oil", "bell-pepper", "paprika-powder", "sweet-potato", "scallion", "garlic"]) {
    const rec = index.byId.get(id);
    if (!rec) continue;
    const line = lineFromRow({ free: false, amount: "2", unit: id === "paprika-powder" ? "tsp" : "", name: rec.names.en, keep: {}, pick: id });
    assertEqual(matchLine(line, both)[0]?.ing, id, line);
  }
});

test("suggest: höchstens 6, leer ohne Stamm oder ohne Eingabe", () => {
  assert(suggest(index, "a", "de").length <= 6);
  assertEqual(suggest(null, "mehl", "de").length, 0);
  assertEqual(suggest(index, "", "de").length, 0);
});

test("lineFromRow: Freitext unverändert; Mengenbereich/optional bleiben erhalten", () => {
  assertEqual(lineFromRow({ free: true, text: " Salz nach Geschmack " }), "Salz nach Geschmack");
  assertEqual(lineFromRow(rowFromLine("2–3 EL Öl")), "2–3 EL Öl");
});

test("editor row keeps amounts it cannot parse", () => {
  const mk = (amount) => ({ free: false, amount, unit: "tbsp", name: "Öl", keep: {}, pick: null });
  assertEqual(lineFromRow(mk("1/2")), "½ tbsp Öl");
  assertEqual(lineFromRow(mk("2-3")), "2-3 tbsp Öl");
  assertEqual(lineFromRow(mk("½")), "½ tbsp Öl");
  assertEqual(lineFromRow(mk("ca. 2")), "ca. 2 tbsp Öl");
});

test("editor returns line and picked ing", () => {
  const rec = master.ingredients.find((x) => x.names.en !== x.names.de);
  const row = { free: false, amount: "2", unit: "tbsp", name: rec.names.en, keep: {}, pick: rec.id };
  assertEqual(JSON.stringify(pairFromRow(row, "en", index.byId)), JSON.stringify({ line: `2 tbsp ${rec.names.en}`, ing: rec.id }));
  assertEqual(pairFromRow({ ...row, name: rec.names.en + "x" }, "en", index.byId).ing, null, "Name geändert → keine Wahl");
  assertEqual(pairFromRow({ ...row, pick: null }, "en", index.byId).ing, null, "ohne Wahl");
  assertEqual(pairFromRow({ free: true, text: "Salz" }, "en", index.byId).ing, null, "Freitext");
});
