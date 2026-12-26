// test-prompt-options.js — Vorgaben im Assistenten (Schwierigkeit, Zeit, …) und die Sprache der KI-Antworten.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { OPTION_GROUPS, cleanOptions, toggleOption, optionList, optionsBlock, optionMisses } from "../src/ai/promptOptions.js";
import { AI_LANGUAGES, cleanLanguage, languageName } from "../src/ai/languages.js";
import { withOptions, suggestUserPrompt, buildSystemPrompt, buildCollectionContext, appendedFixedPart, DEFAULT_INSTRUCTIONS } from "../src/ai/prompts.js";
import { buildCapturePrompt, buildBulkPrompt } from "../src/features/capture/parse.js";
import { buildMoveFile } from "../src/data/moveFile.js";
import { DICT } from "../src/i18n.js";

const ARGS = { recipes: [{ id: "r01", name: "Linsen-Dal", category: "Vegetarische Hauptgerichte", effort: "alltag", difficulty: "einfach" }], staples: ["Reis"] };

test("Vorgaben: jeder Wert hat eine Beschriftung und eine eigene Zeile im Prompt", () => {
  const seen = new Set();
  for (const g of OPTION_GROUPS) {
    assert(DICT.assistant.optGroup[g.id], "Gruppe ohne Text: " + g.id);
    for (const v of g.values) {
      assert(DICT.assistant.opt[g.id][v], `ohne Text: ${g.id}.${v}`);
      const line = optionsBlock({ [g.id]: g.multi ? [v] : v }).split("\n")[1];
      assert(line.startsWith("- ") && line.length > 10 && !/undefined|NaN/.test(line), `${g.id}.${v}: ${line}`);
      assert(!seen.has(line), "gleiche Zeile zweimal: " + line);
      seen.add(line);
    }
  }
});

test("Vorgaben: ein Wert je Gruppe, nochmal tippen nimmt ihn weg; „Also“ erlaubt mehrere", () => {
  let o = toggleOption({}, "difficulty", "easy");
  o = toggleOption(o, "difficulty", "challenging");
  assertDeepEqual(o, { difficulty: "challenging" });
  assertDeepEqual(toggleOption(o, "difficulty", "challenging"), {});
  o = toggleOption(toggleOption({}, "extras", "kids"), "extras", "onePot");
  assertDeepEqual(optionList(o), [["extras", "onePot"], ["extras", "kids"]]);
  assertDeepEqual(toggleOption(o, "extras", "kids"), { extras: ["onePot"] });
});

test("Vorgaben: Unbekanntes fällt weg, ohne Auswahl bleibt die Nachricht unverändert", () => {
  assertDeepEqual(cleanOptions({ difficulty: "x", time: 20, foo: "a", extras: ["nope"] }), {});
  for (const none of [undefined, null, {}, { extras: [] }]) assertEqual(withOptions("Hi", none), "Hi");
});

test("Vorgaben: schlagen das Koch-Profil, aber nie eine Allergie; gelten nur für diese Nachricht", () => {
  const p = withOptions("Dinner?", { difficulty: "easy", time: "20", servings: "2" });
  assert(p.startsWith("Dinner?\n\nOPTIONS FOR THIS MESSAGE"));
  for (const part of [`"difficulty":"einfach"`, "at most 20 min", `"servings":"2"`, "win over the cooking profile", "never win over an allergy", "do not apply to later messages"]) assert(p.includes(part), part);
});

test("Vorgaben: gewählte Zeit oder Schwierigkeit ersetzt den Wochentags-Satz", () => {
  assert(suggestUserPrompt({ isWeekend: false }).includes("20–30 min"));
  for (const options of [{ time: "any" }, { difficulty: "challenging" }]) {
    assert(!/20–30|quick/.test(suggestUserPrompt({ isWeekend: false, options })), JSON.stringify(options));
    assert(!/elaborate/.test(suggestUserPrompt({ isWeekend: true, options })), JSON.stringify(options));
  }
  assert(suggestUserPrompt({ isWeekend: false, options: { diet: "vegan" } }).includes("20–30 min"));
});

test("Vorgaben: die Kochbuch-Zeile nennt die Schwierigkeit, sonst kann das Modell sie nicht einhalten", () => {
  assertEqual(buildCollectionContext(ARGS.recipes), "r01|Linsen-Dal|Vegetarische Hauptgerichte|alltag|einfach");
});

test("optionMisses: meldet zu lang, andere Schwierigkeit, falsche Portionen — Fehlendes nicht", () => {
  const o = { time: "20", difficulty: "easy", servings: "2" };
  const r = { totalTime: 50, difficulty: "mittel", servings: "~4" };
  assertDeepEqual(optionMisses(o, r, { isNew: true }).map((m) => m.option), ["time", "difficulty", "servings"]);
  assertDeepEqual(optionMisses(o, r).map((m) => m.option), ["time", "difficulty"], "gespeicherte Rezepte rechnet die App um");
  assertDeepEqual(optionMisses(o, { totalTime: 20, difficulty: "einfach", servings: "~2" }, { isNew: true }), []);
  assertDeepEqual(optionMisses(o, { time: "", servings: "" }, { isNew: true }), []);
  for (const servings of ["1 cake (8 slices)", "2-3", "1–2", "~2"]) assertDeepEqual(optionMisses(o, { servings }, { isNew: true }), [], servings);
  assertDeepEqual(optionMisses({ time: "any" }, { totalTime: 300 }), []);
  assertDeepEqual(optionMisses({}, r, { isNew: true }), []);
});

test("Sprache: Englisch ist Standard und lässt den Prompt, wie er war", () => {
  for (const bad of [undefined, null, "", "xx", 4]) assertEqual(cleanLanguage(bad), "en");
  assertEqual(buildSystemPrompt({ ...ARGS, language: "en" }), buildSystemPrompt(ARGS));
  assert(!buildSystemPrompt(ARGS).includes("\n5. "));
});

test("Sprache: jede andere gilt für Antworten und neue Rezepte, mit und ohne eigene Vorlage", () => {
  for (const { id, name } of AI_LANGUAGES.filter((l) => l.id !== "en")) {
    const sys = buildSystemPrompt({ ...ARGS, language: id });
    assert(sys.includes(`ALWAYS answer in ${name}, short`), name);
    assert(sys.includes(`ingredients, steps, tips) in ${name} too`), name);
    assert(sys.endsWith(appendedFixedPart(id)) && sys.includes(`5. Write everything the user reads in ${name}`), name);
    // Alte eigene Vorlage mit fest eingetragenem „English“: die Regel dahinter gewinnt.
    const old = buildSystemPrompt({ ...ARGS, language: id, template: DEFAULT_INSTRUCTIONS.replaceAll("{language}", "English") });
    assert(old.endsWith(appendedFixedPart(id)) && !old.includes("ALWAYS in English"), name);
  }
});

test("Sprache: Fotos, Links, Text und Ideen folgen der Wahl; Codes und Timer-Zeiten bleiben lesbar für die App", () => {
  for (const build of [(l) => buildCapturePrompt("x", { language: l }), (l) => buildBulkPrompt({ language: l }), (l) => buildBulkPrompt({ pages: 1, language: l }), (l) => buildBulkPrompt({ generate: true, language: l })]) {
    assert(build(undefined).endsWith("- Write everything in English, also when the source is in another language."));
    assert(build("da").includes("Write everything in Danish") && build("da").includes(`"X min"`) && build("da").includes(`"tsp" and "tbsp"`));
  }
  assertEqual(languageName("de"), "German");
});

test("Sprache: zieht mit der Umzugsdatei um, unbekannte Werte nicht", () => {
  assertEqual(buildMoveFile({ aiLanguage: "da" }).data.aiLanguage, "da");
  assertEqual(buildMoveFile({ aiLanguage: "klingon" }).data.aiLanguage, undefined);
});
