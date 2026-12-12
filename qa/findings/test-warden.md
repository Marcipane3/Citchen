# Test-Warden — findings (2026-12-12T00:00:00Z)
_Build 2026-12-05-v2.22 (see `app/src/version.js`) · CACHE per `app/sw.js` · tests 844/844 · HEAD 3e99373 · mode DELTA_

Suite green: 844 passed, 0 failed. **No new P0, no new P1, no new P2.** Two P3 items.
Note: `origin/main..HEAD` shows every `app/` file as added, because `v2/` was moved to `app/`. For a real delta I compared `59fbb3e:v2/src` against `HEAD:app/src` (the base of my last report). Real logic changes: `data/catalog.js` (English names, `enForms`, `catName`, `sectionLabel`, `catTiles`), `features/shopping/logic.js` (English forms in `CANON`, `formatListAsText(items, lang)`), `features/lager/logic.js` (`pantryLabel`, `pantryCatLabel`), new `ui/ingredientRows.js` (`rowFromLine`, `lineFromRow`, `suggest`, `ingName`). New tests: `test-catalog-en.js`, `test-ingredient-rows.js`, `test-sync-core.js` (+2), `test-move-file.js`, `test-csp.js`, `test-site.js`.

## Field reports
None open touch these modules.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| TW-28 | pendingBase no-write case | ✅ fixed | `test-sync-core.js` now has "#90: Schreiben ohne Bestätigung, dann Abgleich ohne Schreiben → pendingBase unverändert ..." and the partner-recipe case. |
| TW-33 | `contentEdited` / `withOwnership` unnamed | ⏳ open (low) | `schema.js` unchanged; grep count still 0 in `app/tests`. |
| TW-34 | `parseMinutes("1 h 30 Min")` -> 30 | ⏳ open (low) | `derive.js` unchanged. |
| TW-21 | empty envelope outcome | ⏳ open (med) | `recipeImport.js` unchanged. |
| TW-22, 24, 25, 29, 30, 31, 07, 08, 14 | low items | ⏳ open (low) | modules not in this diff. |

## New findings

### TW-35 `app/src/data/catalog.js` `enForms` · risk: low (P3) · evidence: E1
- **Covered today:** indirectly through `test-catalog-en.js` ("matching accepts both languages", "adding onions while Zwiebeln is open ..."). The name `enForms` appears in no test.
- **Gap:** probe output: `enForms("Hummus")` -> `["hummus","hummu"]`, `enForms("Couscous")` -> `["couscous","couscou"]`, `enForms("Asparagus")` -> `["asparagus","asparagu"]`. The singular rule only excludes `-ss`, so `-us` words get a junk form. Harmless today (whole-word match, so "hummu" never occurs in real text), but `shopping/logic.js:115` also registers these in `CANON`, so a typed "hummu" would key to Hummus. `"Peas"` (4 chars) correctly stays plural.
- **Proposed cases:**
  - `enForms("Onions (red)")` -> `["onions","onion"]`.
  - `enForms("Rice")`, `("Oats")` -> one form; `("")`, `(undefined)`, `("Ox")` -> `[]`.
  - `enForms("Couscous")` / `("Hummus")` -> no truncated form (fails today; fix: skip `-us`/`-is`).
- **Guards against:** wrong English singular forms leaking into `sameKey`. Effort S.

### TW-36 `app/src/features/shopping/logic.js:112-116` English `CANON` entries · risk: low (P3) · evidence: E1
- **Covered today:** `test-catalog-en.js:36-37` pins only `onions`/`Onion` = `Zwiebeln`.
- **Gap:** probe (`sameKey`): `"Apples"` = `"Äpfel"` (same), but `"apple"` -> `äpfel` while `"Apfel"` -> `apfel` (differ); `"soy sauce"` -> `sojasauce` while `"Sojasoße"` -> `sojasoße` (differ); `"pasta"` = `"Pasta"` but differs from `"Nudeln (Fusilli)"`. Cause: the catalog holds near-duplicate German entries ("Äpfel"/"Apfel", "Sojasauce"/"Sojasoße", "Mais"/"Mais (Dose)"), and the English form maps to the first. Result: a user adding "apple" and a recipe line "1 Apfel" get two rows. Pre-existing in German ("Äpfel" vs "Apfel" differ already), so no regression, only an unpinned trap.
- **Proposed cases:** `sameKey("corn") === sameKey("Mais (Dose)")` (passes today, pins first-wins); `sameKey("Tomatoes") === sameKey("Tomaten")`; a test that lists every EN collision from the catalog (`apples`, `apple`, `pasta`, `corn`, `soy sauce`) so a new catalog entry cannot silently re-point a key.
- **Guards against:** duplicate shopping rows across languages. Fix direction: merge duplicate catalog entries or add a German alias in `CANON`. Effort S.

## Coverage map (changed modules, exports named in tests)
| Module | Exports | Untested by name |
|---|---|---|
| `data/catalog.js` | 12 | `enForms` (indirect only) |
| `shopping/logic.js` | 23 | none new; `formatListAsText(lang)` pinned (`test-catalog-en.js`) |
| `lager/logic.js` new | `pantryLabel`, `pantryCatLabel` | none (test-catalog-en.js:50-56) |
| `ui/ingredientRows.js` | `ingName`, `rowFromLine`, `lineFromRow`, `suggest`, `makeIngredientEditor` | `ingName` (indirect through `lineFromRow`); editor is DOM, intentionally untested |

## Checked and refuted
- Does `suggest` crash with an unloaded index? No: `!index || !index.byId` returns `[]`, pinned in `test-ingredient-rows.js`.
- `lineFromRow` rewriting a picked ingredient to German only when the name equals the display name: pinned ("saved line is German for an English pick").
- Round trip of untouched lines over all snapshot recipes: pinned.
- `catTiles` dedupes "Apple"/"Apples" display names: pinned.

## Verified clean
`syncCore` pendingBase cases (#90), `moveFile` EXCLUDED inventory, `pantryLabel` fallbacks, `sectionLabel` fallback for unknown aisles, `formatListAsText` English headers.

## Definition drift
Agent file says `v2/`; app code is now `app/` (`v2/` holds only `index.html`/`add.html`). Suite path is `app/tests/run.js`.

## If you add three tests, add these
1. TW-36: pin the English `sameKey` collision list (first-wins) and `Tomatoes = Tomaten`.
2. TW-35: `enForms` cases incl. the `-us` words.
3. TW-33: direct `contentEdited` / `withOwnership` cases (carried).

## Already well-covered
English catalog/pantry display, ingredient row round trips, sync-core pendingBase lifecycle (#90).

## Summary
P0 0 · P1 0 · P2 0 · P3 2 new (TW-35, TW-36). TW-28 fixed. Carried: TW-21 (med), TW-33, TW-34 and the low items. Most valuable: TW-36.

---
## Earlier report (2026-12-05, kept for history)
# Test-Warden — findings (2026-12-05T00:00:00Z)
_Build 2026-12-02-v2.21 (bump not yet applied) · CACHE koch-v2.21-1 · tests 818/818 · HEAD 59fbb3e · mode DELTA (origin/main..HEAD, release candidate v2.22)_

Suite green: 818 passed, 0 failed. **No new P0/P1/P2.** Pure logic changed in `schema.js` (`contentEdited`, `withOwnership`), `recipeMerge.js` + `syncRules.js` + `sync.js` (#176 minted provenance), `derive.js` (`formatTime`, `parseMinutes` hours), `filter.js` (`nutritionChips`), `ai/parse.js` (`coerceDelete` forkedBase). All ship with tests in the same diff (test-schema, test-minted, test-recipe-merge, test-derive, test-filter, test-ai, test-canonical).

## Field reports
No open report touches the changed modules.

## New findings

### TW-33 `v2/src/data/schema.js` `contentEdited` / `withOwnership` · risk: low · evidence: E1
- **Covered today:** only indirectly through `store.updateRecipe` (`test-canonical.js:141`, `test-ai.js:952-968`, `test-schema.js` additions). Neither export name appears in any test (grep count 0).
- **Gap:** Probe results (all correct): personal-only change -> not edited; whitespace-only -> not edited; user recipe stays `origin:"user"` without gaining `forkedFrom`; a stray `forkedFrom` without `origin` is re-minted as a fork. Undocumented behaviour to pin: reordering `tags` counts as an edit (-> a base recipe becomes the user's version), and an object value with different key order counts as an edit (`JSON.stringify`).
- **Proposed cases:**
  - `contentEdited: favorite/rating/note/photos/items change only -> false`.
  - `contentEdited: "" / false / [] / null / missing are equal; whitespace ignored`.
  - `contentEdited: tags reordered -> true` (pins current behaviour, or flips it deliberately).
  - `withOwnership: before.origin "x" (foreign string) + content edit -> origin stays "x", no forkedFrom`.
  - `withOwnership: before.origin = 7 (broken) -> origin deleted, then rule applies`.
- **Guards against:** a silent change to the #142 fork rule that would make a plain save of a base recipe fork it.

### TW-34 `v2/src/data/derive.js` `parseMinutes` · risk: low · evidence: E1
- **Covered today:** `test-derive.js:206` (h, hr, hour(s)).
- **Gap:** Probe: `"1 h 30 Min"` -> 30 (the Min branch wins, the hour part is dropped); `"3 Stunden"` -> null; `"4 hamburgers"` and `"10 hot"` -> null (the `(?![a-z])` guard works). Only the last two are pinned.
- **Proposed cases:** `parseMinutes("4 hamburgers") === null`; `parseMinutes("1 h 30 Min")` documents 30 (or fixes to 90); `parseMinutes("3 Stunden")` documents null.
- **Guards against:** a wrong total time and a wrong time chip for mixed hour and minute strings. Fix direction: sum the hour and minute parts. Effort S.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| TW-21 | empty envelope outcome (BH-14) | ⏳ open (med) | not re-verified, `recipeImport.js` unchanged |
| TW-22, 24, 25, 28, 29, 30, 31, 07, 08, 14 | low items | ⏳ open (low) | modules not in this diff (`parseMoveFile`, `prompts`, `nutritionGoal`, pendingBase no-write case). TW-28 is partly addressed by the #176 tests in `test-minted.js`, but the no-write case is still not named. |
| TW-32 | (2026-12-02 pass) | carried | no change |

## Checked and refuted
- `nutritionChips` boundaries: 500 kcal -> no `__light`, 499 -> yes; protein 25 -> yes, 24.9 -> no; carbs 20 -> yes, 20.1 -> no; `per:"piece"` and empty `perServing` -> none. Correct, and named in test-filter.
- `markMinted`, `dropConfirmedMinted`, `coerceDelete` `forkedBase` and `formatTime` all have tests.
- `recipesMinted` is registered in `EXCLUDED` (`moveFile.js`), and the inventory test passes.
- `mergeRecipes` accepts the legacy pendingBase shape (plain recipe) and the new `{recipe, minted}` shape (`recipeMerge.js:146`). `test-recipe-merge.js` adds cases.

## Verified clean
`syncRules`, `recipeMerge` and `ai/parse` changes are covered. `filter` nutrition chips are covered.

## Definition drift
None.

## If you add three tests, add these
1. TW-33: direct `contentEdited` / `withOwnership` unit cases (foreign origin string, tags reorder, broken origin).
2. TW-34: `parseMinutes("1 h 30 Min")` and `"3 Stunden"` pins.
3. TW-28: a lost ack followed by a no-write sync leaves pendingBase unchanged.

## Already well-covered
#176 minted provenance, #142 fork rule via the store, nutrition chips, `coerceDelete`.

## Summary
P0 0 · P1 0 · P2 0 · P3 2 new (TW-33, TW-34). Carried: TW-21 (med) and the low items. Most valuable: TW-33.

---
## Earlier report (2026-12-02, kept for history)
# Test-Warden — findings (2026-12-02T00:00:00Z)
_Build 2026-11-28-v2.20 · CACHE koch-v2.20-1 · tests 779/779 · HEAD 9e9d5be · mode DELTA (origin/main..HEAD, release candidate v2.21)_

Suite green: 779 passed, 0 failed (718 at the last pass). **No new P0/P1.** The diff added `ingredientLine.js` (compose/split), `nutrition.js`, `unmatchedLines` (R5.1), `unmatchedNoteHtml` (R5.2), `moveFile` EXCLUDED/nutritionGoal/deviceId (#174) and `timers.tap/active` (#178). Each has tests in the same diff.

## Field reports
FR-01 is fixed in code, and the shopping modules are not in this diff. No open report touches the changed modules.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| TW-20 | `mergeRecipes` twin keeps remote personal fields | ✅ fixed | e39acc6 (#149). `test-recipe-merge.js:166` pins that the twin keeps the local favorite and rating. |
| TW-21 | empty envelope outcome (BH-14) | ⏳ open (med) | Not re-verified. `recipeImport.js` is unchanged since the last pass. |
| TW-22 | `sameCollection` unpinned | ⏳ open (low) | Still named in only one test file. |
| TW-24 | `isSameRecipe` not named in tests | ⏳ open (low) | grep count is 0. |
| TW-28 | pendingBase lifecycle after a no-write sync | ⏳ open (low) | #136 added tests at `test-recipe-merge.js:321-347` (fork cases). The stale-pendingBase-without-write case is still not named. |
| TW-29 | `parseMoveFile` `__proto__` keys | ⏳ open (low) | No test uses those keys. |
| TW-30 | `shopMarkerRule` / `leftoverUserPrompt` / `generateUserPrompt` / `elaborateUserPrompt` untested | ⏳ open (low) | grep count is still 0 for all four. |
| TW-25, TW-07, TW-08, TW-14 | older low items | ⏳ open (low) | Not touched in this diff. |

## New findings (previous pass)

### TW-31 `v2/src/data/nutritionGoal.js` constants and `data/settings.js` `getStaples`, theme helpers · risk: low · evidence: E1
- **Covered today:** `test-nutrition-goal.js` M1 cases cover `cleanGoal` and the `get/set/resetNutritionGoal` round trip. `GOAL_KEY`, `DEFAULT_PRESET`, `KCAL_RANGE` and `PROTEIN_RANGE` are not named in any test. They are only used indirectly.
- **Gap:** The probe shows `cleanGoal` is correct on every edge I tried:
  - `null`, `[]` and `"x"` → defaults.
  - `"2000"` → 2000, and `" 50 "` → 50.
  - 2000.5, 6001, `true` and `NaN` → null.
  - 800 is accepted. The `__proto__` and `constructor` presets → balanced.
  Missing pins: the upper boundaries (6000 and 400 accepted, 6001 and 401 rejected), the lower boundaries (799 and 9 rejected), and a pin that `GOAL_KEY` stays `"nutritionGoal"`. Renaming the key would silently orphan stored goals.
- **Proposed cases:**
  - `cleanGoal: 6000/400 ok, 6001/401 → null, 799/9 → null`.
  - `GOAL_KEY === "nutritionGoal"` (storage-name contract).
- **Guards against:** a boundary regression, or a silent loss of a user's stored goal.

## Checked and refuted (this pass)
- `timers.tap` and `active`: tests at `test-cook-timers.js:124-139` pin stopped, cleared, idle and the ordering. No gap.
- `unmatchedNoteHtml` / `unmatchedLines` have tests in `test-capture.js` and `test-items-relink.js`.
- `moveFile` `fillOnly` and `deviceId` are pinned at `test-move-file.js:241-265`. The EXCLUDED inventory test guards new storage keys.
- `composeLine` / `splitLineParts` have a 30-line round trip over the base snapshot.

## Checked and refuted (earlier)
- `cleanGoal` rejects non-integer, boolean and NaN input and prototype-named presets (probe above).
- `searchIngredients` guards an empty or non-string query and `limit <= 0`. It escapes regex metacharacters, and ties are ordered deterministically by rank, length and id. Tests at `test-ingredient-match.js:385-400` cover this.
- `GOAL_PRESETS` and the DE/EN/ES/DA wording are pinned by M1 tests.

## Verified clean
Coverage of the changed pure modules, counted as exports named in at least one test file:
- `moveFile` 13/13, `items` 2/2, `syncRules` 3/3, `filter` 12/12, `ai/parse` 13/13.
- `ingredientMatch` 4/4. `recipeMerge` 7/7, with the TW-22 caveat.
- `recipeImport` 4/5, because `isSameRecipe` is not named (TW-24).
- `ai/prompts` 14/18 (TW-30). `nutritionGoal` 2/6 named (TW-31).
- `settings` 8/14: `resetProfile`, `getStaples` and the theme helpers are not named. They sit on IndexedDB/DOM and are low value.

## Definition drift
None. `BUILD` and `CACHE` still read 2.19 because release-prep has not applied the bump.

## If you add three tests, add these
1. TW-28: a lost ack followed by a no-write sync leaves pendingBase unchanged.
2. TW-29: `parseMoveFile` drops `__proto__` and `constructor` keys.
3. TW-31: `cleanGoal` boundaries plus the `GOAL_KEY` contract.

## Already well-covered
`moveFile`, `ai/parse`, `filter`, `syncRules`/`items` (#112, #114), `recipeMerge` twin and pendingBase fork cases, `searchIngredients` and `cleanGoal` basics.

## Summary
P0 0 · P1 0 · P2 0 · P3 4 (TW-28, TW-29, TW-30, TW-31 are all low-risk). Carried over: TW-21 (med), TW-22 and TW-24. The suite is green and coverage of the new code is good. The most valuable item is TW-28, the sync-path lost-ack case.

**Update 2026-12-02 (DELTA, v2.21 candidate):** 779/779 green. New this pass: 0 P0, 0 P1, 0 P2, 1 P3 (TW-32). Carried open: TW-21 (med) and the low items TW-22, 24, 25, 28, 29, 30, 31, 07, 08, 14. The changed modules (`ingredientLine`, `nutrition`, `timers`, `moveFile`, `unmatchedLines`) ship with tests.
