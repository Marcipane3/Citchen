// Tests: Tour (#199/#200) — Schritt-Logik, Platzierung der Sprechblase, Texte in allen Sprachen.
import { test, assert, assertEqual, assertDeepEqual } from "./runner.js";
import { createTour, neighbor, progress, unionRect, bubbleBottom } from "../src/ui/tourLogic.js";
import { DICT } from "../src/i18n.js";
import { readFileSync } from "node:fs";

const at = (i, total, missing = []) => ({ ...createTour(total), i, missing: new Set(missing) });

test("#199: next, back and the end of the tour", () => {
  assertEqual(neighbor(createTour(3), 1), 0);
  assertEqual(neighbor(at(0, 3), 1), 1);
  assertEqual(neighbor(at(2, 3), 1), null);
  assertEqual(neighbor(at(2, 3), -1), 1);
  assertEqual(neighbor(at(0, 3), -1), null);
});

test("#199: a missing step is skipped in both directions and not counted", () => {
  assertEqual(neighbor(at(0, 4, [1, 2]), 1), 3);
  assertEqual(neighbor(at(3, 4, [1, 2]), -1), 0);
  assertEqual(neighbor(at(1, 3, [0]), -1), null);
  assertEqual(neighbor(at(1, 3, [2]), 1), null);
  assertDeepEqual(progress(at(0, 4)), { pos: 1, total: 4 });
  assertDeepEqual(progress(at(3, 4, [1])), { pos: 3, total: 3 });
});

test("#199: spotlight covers all targets and stays on the screen", () => {
  const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
  assertDeepEqual(unionRect([box(10, 20, 100, 60), box(10, 70, 500, 90)], 390, 844), { left: 10, top: 20, right: 390, bottom: 90 });
  assertEqual(unionRect([box(0, 0, 0, 0)], 390, 844), null);
  assertEqual(unionRect([box(10, 900, 100, 950)], 390, 844), null);
});

test("#199: the bubble sits at the thumb unless it would cover the target", () => {
  assertEqual(bubbleBottom(null, 200, 844), 14);
  assertEqual(bubbleBottom({ top: 100, bottom: 200 }, 200, 844), 14);
  assertEqual(bubbleBottom({ top: 780, bottom: 840 }, 200, 844), 844 - 780 + 14);
  assertEqual(bubbleBottom({ top: 100, bottom: 800 }, 200, 844), 844 - 14 - 200, "passt nirgends, oben verdeckt weniger");
  assertEqual(bubbleBottom({ top: 40, bottom: 700 }, 200, 844), 14, "passt nirgends, unten verdeckt weniger");
});

test("#200: every tour step has a title and at most three sentences in every language", () => {
  const src = readFileSync(new URL("../src/features/onboarding/tour-steps.js", import.meta.url), "utf8");
  const keys = [...src.matchAll(/step\("(\w+)"/g)].map((m) => m[1]);
  assertEqual(keys.length, 10);
  for (const [lang, dict] of Object.entries(DICT)) for (const k of keys) {
    const title = dict.tour[k + "T"], text = dict.tour[k + "B"];
    assert(title && title.length <= 32, `${lang}: ${k}T`);
    assert(text && text.length <= 260 && text.split(/[.!?](?:\s|$)/).filter(Boolean).length <= 3, `${lang}: ${k}B zu lang`);
  }
});
