// Tests: i18n.js — jeder benutzte Key hat einen Text, Interpolation, Plural, Namen der festen Werte.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { t, tn, tCat, tCuisine, tSeason, tLastCooked, tDifficulty, tDay, canonicalCuisine, canonicalSeason, DICT, forgetStoredLang, shortDate } from "../src/i18n.js";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CATEGORIES, DIFFICULTY_VALUES } from "../src/data/schema.js";

// Sammelt alle Punkt-Pfade eines verschachtelten Objekts (Blätter = Strings).
function leafKeys(obj, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") out.push(...leafKeys(v, path));
    else out.push(path);
  }
  return out;
}

// localStorage-Attrappe für Node
function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  globalThis.localStorage = {
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
  };
  return m;
}

test("E1.2 (#192): the app is English, whatever language was stored before", () => {
  for (const lang of [null, "de", "es", "da", "xx"]) {
    fakeStorage(lang ? { kochv2_lang: lang } : {});
    assertEqual(t("common.save"), "Save", String(lang));
    assertEqual(tCat("Pasta & Nudeln"), "Pasta & noodles", String(lang));
  }
});

test("E1.2 (#192): the stored language is removed once and tells that the app ran here before", () => {
  const m = fakeStorage({ kochv2_lang: "de", kochv2_theme: "dark" });
  assertEqual(forgetStoredLang(), true);
  assertDeepEqual([...m.keys()], ["kochv2_theme"], "nur der Sprach-Schlüssel ist weg");
  assertEqual(forgetStoredLang(), false, "zweiter Start");
});

test("tCat: every category has an English name; unknown values stay", () => {
  for (const c of CATEGORIES) assert(tCat(c) !== c, `Kategorie nicht übersetzt: ${c}`);
  assertEqual(tCat("Pasta & Nudeln"), "Pasta & noodles");
  assertEqual(tCat("Phantasie-Kategorie"), "Phantasie-Kategorie");
});

test("Interpolation {n} and plural", () => {
  assertEqual(t("cookbook.count_other", { n: 5 }), "5 recipes");
  assertEqual(tn("cookbook.count", 1), "1 recipe");
  assertEqual(tn("cookbook.count", 3), "3 recipes");
});

test("unknown key echoes the key", () => assertEqual(t("nope.nada"), "nope.nada"));

test("tCuisine / tSeason / tDifficulty / tDay: stored German values show in English, unknown stays", () => {
  assertDeepEqual(["Italienisch", "Asiatisch", "Middle Eastern", "Unbekannt"].map(tCuisine), ["Italian", "Asian", "Middle Eastern", "Unbekannt"]);
  assertDeepEqual(["Sommer", "Herbst", "Spätsommer", "Unbekannt"].map(tSeason), ["Summer", "Autumn", "Late summer", "Unbekannt"]);
  for (const d of DIFFICULTY_VALUES.filter(Boolean)) assert(tDifficulty(d) !== d, d);
  assertDeepEqual(["Mo", "Mi", "So", "?"].map(tDay), ["Mon", "Wed", "Sun", "?"]);
});

test("#196: canonicalCuisine / canonicalSeason turn English input into the stored value and keep the rest", () => {
  assertDeepEqual(["Italian", " italian ", "Italienisch", "Korean", "", null].map(canonicalCuisine), ["Italienisch", "Italienisch", "Italienisch", "Korean", "", ""]);
  assertDeepEqual(["Summer", "spring", "Herbst", "all year"].map(canonicalSeason), ["Sommer", "Frühling", "Herbst", "all year"]);
  // Hin und zurück: was das Formular zeigt, speichert es unverändert wieder.
  for (const f of ["rezepte.snapshot.json", "rezepte.snapshot.en.json"]) {
    for (const r of JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8")).recipes) {
      if (r.cuisine) assertEqual(canonicalCuisine(tCuisine(r.cuisine)), r.cuisine);
      if (r.season) assertEqual(canonicalSeason(tSeason(r.season)), r.season);
    }
  }
});

test("tLastCooked: German month names show in English", () => {
  assertEqual(tLastCooked("Mai 2026"), "May 2026");
  assertEqual(tLastCooked("Januar 2025"), "January 2025");
  assertEqual(tLastCooked("Dezember 2024"), "December 2024");
  assertEqual(tLastCooked("2026-05"), "2026-05");
  assertEqual(tLastCooked(null), null);
});

// P8.1 (#26): ehemals hartcodierte deutsche UI-Texte laufen über i18n.
test("P8.1: keine hartcodierten deutschen Literale mehr in den UI-Dateien", async () => {
  const fs = await import("node:fs");
  const base = new URL("../src/", import.meta.url);
  const checks = [
    ["features/assistant/assistant.js", "Speichern fehlgeschlagen"],
    ["ui/helpers.js", "Zeile hinzufügen"],
    ["features/cookbook/cookbook.js", 'title="Neues Rezept"'],
    ["features/cookbook/detail.js", 'title="Favorit"'],
    ["features/settings/aiSettings.js", 'title="Schlüssel anzeigen"'],
    ["features/cookbook/export.js", "alert(\""],
  ];
  for (const [f, lit] of checks) {
    const src = fs.readFileSync(new URL(f, base), "utf8");
    assert(!src.includes(lit), `${f} enthält noch: ${lit}`);
  }
});

test("every literal t(\"…\") key in the app exists", () => {
  const src = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
  const known = new Set(leafKeys(DICT));
  const missing = [];
  let seen = 0;
  for (const f of readdirSync(src, { recursive: true }).filter((x) => x.endsWith(".js") && !x.endsWith("i18n.js"))) {
    for (const [, key] of readFileSync(join(src, f), "utf8").matchAll(/\bt\("([\w.]+\w)"\s*[,)]/g)) {
      seen++;
      if (!known.has(key)) missing.push(`${f}: ${key}`);
    }
  }
  assert(seen > 300, "Suchmuster findet Schlüssel");
  assertEqual(missing.join("\n"), "");
});

test("#198: no text is empty, and no German is left in the interface", () => {
  const walk = (o, at = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? walk(v, `${at}${k}.`) : [[at + k, v]]));
  for (const [k, v] of walk(DICT)) {
    if (k === "shopping.friends.state.off") continue; // ohne Freundes-Link steht dort nichts
    assert(typeof v === "string" && v.trim(), k + " ist leer");
    assert(!/[äöüßÄÖÜ„]|\b(?:und|nicht|oder|Rezepte?|Einkaufsliste)\b/.test(v), `${k}: ${v}`);
  }
});

test("#198: dates are written with the month as a word", () => {
  assertEqual(shortDate("2026-12-05T12:00:00"), "5 Dec");
  assertEqual(shortDate("2026-12-05T12:00:00", true), "5 Dec 2026");
});
