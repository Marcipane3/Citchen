// Tests: R4.2 ingredientLine.js — composeLine / splitLineParts (Editor-Zeile ⇄ deutsche Zutaten-Zeile).
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { composeLine, splitLineParts } from "../src/data/ingredientLine.js";
import { UNITS } from "../src/data/units.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const R = JSON.parse(readFileSync(join(__dirname, "..", "data", "rezepte.snapshot.json"), "utf8")).recipes;

test("composeLine amount+unit+name", () => {
  assertEqual(composeLine({ amount: 2, unit: "tbsp", name: "Olivenöl" }), "2 EL Olivenöl");
  assertEqual(composeLine({ amount: "1,5", unit: "kg", name: "Mehl" }), "1,5kg Mehl");
  assertEqual(composeLine({ amount: 1.5, name: "Zwiebeln" }), "1 ½ Zwiebeln");
  assertEqual(composeLine({ amount: 1, unit: "EL", name: "Honig", group: "Teig" }), "Teig: 1 EL Honig");
});

test("composeLine name only", () => {
  assertEqual(composeLine({ name: "Salz" }), "Salz");
  assertEqual(composeLine({ amount: null, unit: "", name: " Pfeffer " }), "Pfeffer");
});

test("composeLine range", () => {
  assertEqual(composeLine({ amount: 2, amountMax: 3, unit: "tbsp", name: "Öl" }), "2–3 EL Öl");
});

test("composeLine buy marker last", () => {
  assertEqual(composeLine({ amount: 1, unit: "can", name: "Kichererbsen", buy: true }), "1 Dose Kichererbsen 🛒");
  assertEqual(composeLine({ name: "Vanille", buy: true, optional: true }), "Vanille optional 🛒");
});

test("composeLine empty input", () => {
  for (const x of [undefined, null, {}, { amount: undefined, unit: null, name: undefined }, { amount: NaN }, "x"]) {
    const out = composeLine(x);
    assertEqual(out, "", JSON.stringify(x));
  }
  const partial = composeLine({ amount: 2, unit: "tbsp" });
  assert(!/undefined|\[object/.test(partial), partial);
  assert(!/undefined|\[object/.test(composeLine({ amount: 2, name: undefined, buy: true })));
});

test("every composed unit is a UNITS id or its German label", () => {
  const labels = new Set(Object.values(UNITS).map((u) => u.names.de));
  for (const id of Object.keys(UNITS)) {
    const line = composeLine({ amount: 2, unit: id, name: "X" });
    const m = line.match(/^2\s?(.+) X$/);
    assert(m && labels.has(m[1]), `${id} → ${line}`);
  }
});

test("free text survives unchanged", () => {
  for (const line of ["Salz nach Geschmack", "Teig: 300g Mehl, 1 Ei, Salz", "2 Daumen Ingwer", "1 Pck. Backpulver", "Pfeffer, Salz, Öl"]) {
    const s = splitLineParts(line);
    assertDeepEqual(s, { free: line }, line);
    assertEqual(composeLine(s), line);
  }
});

test("splitLineParts is the inverse of composeLine", () => {
  const x = { amount: 2, amountMax: 3, unit: "tbsp", name: "Olivenöl", group: null, optional: false, buy: true };
  assertDeepEqual(splitLineParts(composeLine(x)), x);
  const y = splitLineParts("400g Mehl");
  assertEqual(y.amount, 400); assertEqual(y.unit, "g"); assertEqual(y.name, "Mehl");
  assertEqual(splitLineParts("Salz").name, "Salz");
});

test("round trip over 30 lines of the base snapshot", () => {
  const lines = R.flatMap((r) => r.ingredients || []).filter((l) => typeof l === "string");
  assert(lines.length >= 30, "genug Zeilen");
  let split = 0;
  for (const line of lines) {
    const s = splitLineParts(line);
    assertEqual(composeLine(s), line, line);
    if (!("free" in s)) split++;
  }
  assert(split >= 30, "mindestens 30 Zeilen zerlegbar, war " + split);
});

test("composeLine reads fraction amounts \"1/2\" and \"1 1/2\"", () => {
  assertEqual(composeLine({ amount: "1/2", unit: "tbsp", name: "Öl" }), "½ EL Öl");
  assertEqual(composeLine({ amount: "1 1/2", name: "Zwiebeln" }), "1 ½ Zwiebeln");
  assertEqual(composeLine({ amount: "3/4", unit: "kg", name: "Mehl" }), "0,75kg Mehl");
});

test("composeLine reads unicode fractions", () => {
  assertEqual(composeLine({ amount: "½", unit: "tbsp", name: "Öl" }), "½ EL Öl");
  assertEqual(composeLine({ amount: "1 ½", name: "Zwiebeln" }), "1 ½ Zwiebeln");
  assertEqual(composeLine({ amount: "1½", name: "Zwiebeln" }), "1 ½ Zwiebeln");
});

test("composeLine keeps non-numeric amount text verbatim", () => {
  assertEqual(composeLine({ amount: "2-3", unit: "tbsp", name: "Öl" }), "2-3 EL Öl");
  assertEqual(composeLine({ amount: "ca. 2", unit: "tbsp", name: "Öl" }), "ca. 2 EL Öl");
  assertEqual(composeLine({ amount: "2x", name: "Eier" }), "2x Eier");
  assertEqual(composeLine({ amount: "1/0", name: "Eier" }), "1/0 Eier");
  assertEqual(composeLine({ amount: "2-3", amountMax: 5, name: "Eier" }), "2-3 Eier");
});

test("composeLine plain numbers and empty amounts unchanged", () => {
  assertEqual(composeLine({ amount: "1,3", name: "Mehl" }), "1,3 Mehl");
  assertEqual(composeLine({ amount: "1.5", name: "Mehl" }), "1 ½ Mehl");
  assertEqual(composeLine({ amount: "", name: "Salz" }), "Salz");
  assertEqual(composeLine({ amount: null, name: "Salz" }), "Salz");
  assertEqual(composeLine({ amount: "  ", name: "Salz" }), "Salz");
});

test("#246: composeLine reads 1.000 g / ml as thousand, keeps decimals elsewhere", () => {
  assertEqual(composeLine({ amount: "1.000", unit: "g", name: "Mehl" }), "1000g Mehl");
  assertEqual(composeLine({ amount: "1,000", unit: "ml", name: "Milch" }), "1000ml Milch");
  assertEqual(composeLine({ amount: "1.500", unit: "kg", name: "Kartoffeln" }), "1,5kg Kartoffeln");
  assertEqual(composeLine({ amount: "0.125", unit: "g", name: "Safran" }), "0,13g Safran");
  assertEqual(composeLine({ amount: "1.5", unit: "g", name: "Salz" }), "1,5g Salz");
});

test("#246: a typed 0 is kept, not dropped", () => {
  assertEqual(composeLine({ amount: "0", unit: "g", name: "Mehl" }), "0 g Mehl");
});

test("#237: English lines keep their wording in the editor", () => {
  for (const line of ["2 tbsp sugar", "1 pinch of salt", "Dough: 1 packet yeast 🛒", "1 cup flour"]) {
    const parts = splitLineParts(line);
    assertEqual(parts.free, undefined, line);
    assertEqual(composeLine(parts), line);
  }
});

test("#237: a German plural unit stays free text as before", () => {
  assertDeepEqual(splitLineParts("2 Scheiben Brot"), { free: "2 Scheiben Brot" });
  assertDeepEqual(splitLineParts("1/2 cup flour"), { free: "1/2 cup flour" });
});
