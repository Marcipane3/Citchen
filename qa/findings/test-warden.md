# Test-Warden — findings (2026-12-24T12:35:00Z)
_Build 2026-12-16-v3.0-a1 (bump for a2 not yet applied) · CACHE koch-v2-v3.0-a1-1 · tests 998/998 · HEAD 0a3333b · mode DELTA (origin/main..origin/next, release guard v3.0-a2)_

Suite green: 998 passed, 0 failed. **No new P0, no new P1.** Four coverage gaps (one P2, three P3). No behaviour that still exists lost its coverage through the tests removed in #266/#267, apart from the small item TW-42. Playwright not run (CI does).

## Field reports
FR-01 (shopping duplicates): `logic.js` and `listMerge.js` changed. Order independence of `foldSameItems` re-probed (same result for reversed input); pinned at `test-shopping-identity.js:470`. Device check still pending.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| TW-21 | empty envelope outcome | ⏳ open (low) | grep: no parse case for `{version:3,recipes:[]}` in `test-recipe-import.js`. |
| TW-22 | `sameCollection` | ✅ fixed | `test-recipe-merge.js:290` truth table. |
| TW-24 | `isSameRecipe` unnamed | ⏳ open (low) | grep count 0. |
| TW-28 | pendingBase no-write | ✅ fixed | reported fixed last pass. |
| TW-29 | `__proto__` keys in `parseMoveFile` | ✅ fixed | cases in `test-move-file.js`. |
| TW-30 | prompt builders, missing input | ✅ fixed | #252, `test-ai.js` TW-30 cases. |
| TW-31 | `GOAL_KEY` / goal boundaries | ✅ fixed (key) | `test-nutrition-goal.js:96`. |
| TW-33 | `contentEdited` / `withOwnership` | ✅ fixed | both named in tests. |
| TW-34 | `parseMinutes` hours+minutes | ✅ fixed | #211 cases in `test-derive.js`. |
| TW-35 | `enForms` -us words | ✅ fixed | `test-shopping.js:260-261`. |
| TW-36 | English `CANON` near-duplicates, first wins | ⏳ open (low) | collision list still not pinned. |
| TW-37 | `parseAmount` "1.000" / "0" | ✅ fixed | #246 cases in `test-ingredient-line.js`. |
| TW-38 | `foldSameItems` mixed ing groups | ✅ fixed | #245; `test-shopping-identity.js:470`. |
| TW-07, 08, 14, 25 | older low items | ⏳ open (low) | not re-verified (no description in recent reports). |

## New findings

### TW-39 `app/src/data/sync.js:54-57,116-135` · risk: med (P2) · evidence: E1
- **Covered today:** `test-english-starters.js` (rule level, `backupGerman` is a fake); e2e `02-language.spec.js` (happy path, one backup, second device). No node test reaches `updateStarters`, `backupGermanFile` or `loadStarters` (grep).
- **Gap:** failure and second-device branches of the one-time rewrite: recipe deleted by another tab is not recreated; `kvUpdate` or fetch failure leaves stored recipes; `loadStarters` rejection is not cached; backup skipped when another device already made it; second backup when this device knew another file id.
- **Proposed cases:** extract to pure/injected helpers `applyStarterUpdate({recipes, map, db})` and `ensureGermanBackup({saved, fileId, find, create})`, then:
  - `a recipe deleted meanwhile is not recreated`: `db.update` returns undefined -> absent from result.
  - `failed safety copy leaves recipes unchanged`: `kvUpdate` throws -> no `update` call, input returned.
  - `existing German backup is not overwritten`: old value present -> kept.
  - `saved null + file found -> no create`; `saved "other" -> create`; `create throws -> id not remembered`.
- **Guards against:** losing the only copy of the German texts.

### TW-40 `app/src/store.js:148-151` · risk: low (P3) · evidence: E1
- **Covered today:** e2e `02-language.spec.js:92` only; node `importRecipes` cases use synthetic recipes.
- **Gap:** probe: a German export of the 105 starters against the English cookbook gives `add 105` without translation and `add 0, skip 105` with it. If `loadStarters()` rejects, `.catch(() => null)` takes the first path (both files are precached in `sw.js:113-114`, so unlikely).
- **Proposed case:** `importRecipes: German starter export adds nothing` (stubbed `fetch`) -> `toAdd` 0.

### TW-41 `app/src/features/capture/parse.js:147-188` `parseBulk` / `parsePhotos` · risk: low (P3) · evidence: E1
- **Covered today:** prompts, `withBookSource`, queue rules; e2e `21-photo-batch.spec.js`. Neither function is named in a node test.
- **Proposed cases:** extract `recipesFromAnswer(json, {book})`: `{recipes:[valid, invalid]}` -> 1; single object with `name` -> 1; `{}` -> `noRecipe`; `page: 45` with book -> `p. 45` in tips. Also extract the stored-draft filter at `photos.js:25` (`validDrafts`): `[null, {name:"x"}, valid]` -> valid only.

### TW-42 `app/tests/test-canonical.js` "form save without changes never forks a base recipe" · risk: low (P3) · evidence: E1
- **Gap:** the sweep now reads only `rezepte.snapshot.en.json`; edited German starters and German own recipes are still in users' data. Probe: cuisine/season round trip over the German snapshot changes 0 of 105, so nothing is broken today.
- **Proposed case:** run the same sweep over both snapshot files.

## Checked and refuted
- `alignBase` with `pendingBase` now `[]` instead of `null` (`syncRules.js:90`): empty map, same outcome.
- English stock matching probe: coconut milk, peanut butter, brown sugar, spring onions, rice flour, sesame oil, bell pepper, ginger beer are not swallowed by Milch, Butter, Zucker, Zwiebel, Mehl/Reis, Öl, Pfeffer, Ingwer.
- Removed tests for language switching, `baseLang` overlay, localized-export guard, comma decimals: the behaviour was removed or intentionally changed. The "30 lines" round trip is replaced by all lines of both snapshots.

## Verified clean
`englishStarters`, `ingredientLine`, `ingredientMatch`, `items`, `syncRules`, `moveFile`, `friendMerge`, `cooknow`, `photoQueue`, `tourLogic`, `ai/{prompts,parse,errorText}`: every export named in a test (except `MAX_PHOTOS`).

## Definition drift
Agent file says DOM/view files are intentionally untested; `app/e2e/` now covers many of them.

## If you add three tests, add these
1. TW-39 deleted-meanwhile and failed-safety-copy cases.
2. TW-39 `ensureGermanBackup` branches.
3. TW-40 German export import.

## Already well-covered
Starter rewrite and three-way merge alignment (#197), English shopping lines and staples (#257, #264), ingredient master (#259), cook-now card, tour logic.

## Summary
P0 0 · P1 0 · P2 1 (TW-39) · P3 3 (TW-40, TW-41, TW-42). Most valuable: TW-39.

---
## Earlier report (2026-12-16, kept for history)
# Test-Warden — findings (2026-12-16T00:00:00Z)
_Build see `app/src/version.js` · CACHE per `app/sw.js` · tests 876/876 · HEAD af56989 · mode DELTA (real delta 3e99373..HEAD)_

Suite green: 876 passed, 0 failed. **No new P0, no new P1.** One new P3 (TW-37), one new P2 note (TW-38).
Logic changed since last report: `ingredientLine.js` (parseAmount, verbatim amounts), `shopping/logic.js` (`ing` identity: `findSame`, `ingOf`, `addOne nameDe`), `shopping/listMerge.js` (`foldSameItems` ing groups), `lager/logic.js` (`germanFridgeName`, `fridgeLabel`, `sameFridgeName`), `listFile.js` (`ing` sanitize), new `cooking/chips.js` (`reconcileChips`). New/extended tests: `test-cook-chips.js`, `test-shopping-identity.js` (+171), `test-lager.js`, `test-ingredient-line.js`, `test-list-file.js`. These changes are well pinned.

## Field reports
None open touch these modules.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| TW-28 | pendingBase no-write case | ✅ fixed | `test-sync-core.js` now has "#90: Schreiben ohne Bestätigung, dann Abgleich ohne Schreiben → pendingBase unverändert ..." and the partner-recipe case. |
| TW-33 | `contentEdited` / `withOwnership` unnamed | ⏳ open (low) | `schema.js` unchanged; grep count still 0 in `app/tests`. |
| TW-34 | `parseMinutes("1 h 30 Min")` -> 30 | ⏳ open (low) | `derive.js` unchanged. |
| TW-21 | empty envelope outcome | ⏳ open (med) | `recipeImport.js` unchanged. |
| TW-35, TW-36 | enForms `-us` junk form; English CANON near-duplicates | ⏳ open (low) | `catalog.js` unchanged; `sameKey` gained a punctuation-normalised lookup (`logic.js:126`), does not affect these. |
| TW-22, 24, 25, 29, 30, 31, 07, 08, 14 | low items | ⏳ open (low) | modules not in this diff. |

## New findings

### TW-37 `app/src/data/ingredientLine.js` `parseAmount` · risk: low (P3) · evidence: E1
- **Gap:** probe `composeLine({amount:"1.000",unit:"g",name:"Mehl"})` -> `1g Mehl` (PLAIN regex treats the dot as decimal; German thousands "1.000" means 1000). Same as the old `parseFloat`, so no regression. Also `"0"` -> `g Mehl` (amount dropped, no verbatim). Unpinned.
- **Proposed cases:** pin the chosen behaviour for `"1.000"` and `"0"`; `"1/0"` -> verbatim `1/0` (passes today).

### TW-38 `shopping/listMerge.js:107-122` `foldSameItems` · risk: low (P2 trap) · evidence: E1
- **Gap:** probe: rows `a(ing i1, Tomaten)`, `b(ing i2, Tomaten)` stay separate (intended); an ing-less `c(Tomaten)` folds into `i1` (smallest key), tombstoning c. Deterministic, but no test pins the two-ing-groups-plus-nameonly case, so a later change to the tie-break would silently change which row wins on both devices (sync divergence risk).
- **Proposed case:** `foldSameItems([a,b,c])` -> c deleted, a.qty summed, b untouched; run twice with input order reversed -> same result.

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
