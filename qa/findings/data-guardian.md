# Data-Guardian — findings (2026-12-02T00:00Z)
_Build 2026-11-28-v2.20 (release candidate v2.21; the bump is not in the tree yet) · CACHE koch-v2.20-1 · tests 779/779 · HEAD 9e9d5be · mode DELTA (`origin/main..HEAD`: #150, #174, #162, #169, #170, #151, #124/#125/#126, #156, #177, #178)_

How I tested: I wrote node probes in the session scratchpad, outside the repo. They imported the real `recipeMerge.js`, `schema.js`, `moveFile.js`, `nutrition.js` and `items.js`. I ran them against `v2/data/rezepte.snapshot.json` (105 recipes) and `v2/data/ingredients.json`. Nothing called Drive, Supabase or Anthropic. I wrote no repo file except this report.

## Delta in my lens
- **#150 (DG-24 fix)** `v2/src/data/recipeMerge.js:110-113`. `fillPersonalGaps` now treats Drive `lastCooked:""` as empty, and it never copies a local `""`.
- **#174** `v2/src/data/moveFile.js`. New entries `nutritionGoal` (`:183`, checked by `cleanGoal`) and `deviceId` (`:191`, `fillOnly`, regex `^d-[a-z0-9]{1,40}$` at `:146`). There is a new `EXCLUDED` map (`:207-218`), and `planMoveImport` skips `fillOnly` when a value exists (`:323`).
- **#169/#170** `v2/src/data/items.js:65-71` `unmatchedLines`, and `capture/parse.js:152-157` `unmatchedNoteHtml`. Both are read-only and escape every line with `esc()`.
- **#124/#126** `v2/src/data/nutrition.js`. `estimateNutrition` is display-only and is fed `state.recipes` in `cookbook.js:46` and `detail.js:35`. It does not persist anything.
- **#162** `v2/src/data/ingredientLine.js`. It is a pure module that nothing in `v2/src` imports yet. Only tests use it.
- `v2/src/store.js:47` `getItemIndex()` is a read-only getter.
- `SCHEMA.md`: only the move-file section changed (nutritionGoal, deviceId, the excluded keys). It matches the code.
- Unchanged in this delta: `sync.js`, `syncCore.js`, `syncRules.js`, `listSync.js`, `schema.js`, `migrate.js`, `recipeImport.js`, `friendInbox.js`, `features/shopping/*`, `supabase/`.

## Field reports
FR-01 is marked fixed in code, and Marcel still has to check it on a device. Nothing in this delta touches the list merge, the friend inbox or item ids. DG-23 (P3) is still the only known path that can bring back a ghost item.

## Status of previous findings
| ID | Title | Status | Note |
|----|-------|--------|------|
| DG-01…DG-19 | (see earlier reports) | ✅ fixed | Code paths unchanged. |
| DG-20 | Import writes unchecked `items` sub-fields | ⏳ still open, P3 | `recipeImport.js` is unchanged. Nothing renders these fields raw. |
| DG-22 | Lost-ack fix overwrote another device's personal fields | ✅ fixed | Fixed in 4e1913b. `ownWrite` at `recipeMerge.js:83-90` is unchanged. |
| DG-23 | Move import drops `listMeta.syncedFile`, so the T7 prune horizon is skipped once | ⏳ still open, P3 | `shoppingLink` at `moveFile.js:105-112`. E1: exporting `{…, syncedFile}` and parsing it again gives `{"fileId":…,"ownFileId":null,"linked":true}`, so `syncedFile` is gone. `syncRules.js:169` needs it. |
| DG-24 | Twin merge treats Drive `lastCooked:""` as a value | ✅ fixed | Fixed in f4a2707 (#150), `recipeMerge.js:110-113`. E1 below. |

## New findings
None. No new P0, P1, P2 or P3.

## Checked and refuted
- **The DG-24 fix now lets a local date overwrite a real Drive date** (E1): refuted. If both sides have a date, Drive wins (`2026-10-01`). If Drive has a date and the local value is `""`, Drive's date is kept. If Drive has `""` or no field, the local date fills the gap (`"2026-11-01" 3`). The next round converges (`converge true`).
- **Two devices end up with the same `deviceId` after a move import:** this only happens if one move file is imported on a second physical device whose new address has no `deviceId` yet. `deviceId` only drives the "from another device" badge (`shopping/logic.js:368`) and the news feed (`listSync.js:140`). It is never part of merge identity, tombstones or `stampBy` precedence. The worst result is a missing cosmetic badge, not lost or duplicated data. An existing id is never replaced (E1: `fillOnly` gives `unchanged:["deviceId"]` even with `replaceExisting=true`).
- **A malformed `deviceId` or `nutritionGoal` in a move file gets into kv** (E1): refuted. `d-<x>`, `d-`, `x-1` and a 41-character id are all dropped on export. A goal of `{dailyKcal:"<script>", dailyProtein:1e9, evil:1}` becomes `{preset:"balanced", dailyKcal:null, dailyProtein:null}`.
- **Nutrition display or `unmatchedLines` mutates a recipe, or saves the localized view** (E1): refuted. A JSON snapshot of all 105 recipes is byte-identical before and after `estimateNutrition` and `unmatchedLines`. No caller writes the result back.
- **Capture "not matched" lines change what gets saved:** refuted. `capture.js:215` only renders. `addRecipe` gets the same draft as before.

## Invariants verified clean
- Round-trip fixed point (E1): 105 recipes, 0 `inspectRemote` notes. `withDefaults` is idempotent on 105/105 recipes. A base=local=remote merge returns the same collection, with 0 conflicts and 0 forks.
- Canonical German: this delta adds no persist path. The new readers of `state.recipes` (nutrition on cards and the detail page) only display.
- The move file is still a foreign channel. Every new entry goes through its check in both directions. The `EXCLUDED` map plus the test at `test-move-file.js:297` make sure that a new storage key can't be silently left out.
- `rezepte.json` stays at `version` 3. This delta changes nothing in its format.

## Definition drift
- The agent file names `decideSync.js` and a repo-root `rezepte.json`. The engine is actually `syncCore`, `syncRules` and `recipeMerge`, and the in-repo copy is `v2/data/rezepte.snapshot.json`.

## Cross-lens notes
- → test-warden: the DG-23 case (move import plus the T7 horizon) is still untested.
- → bug-hunter (carried): `removeRecipe` deletes the Drive photos before `deleteRecipe`.
- → bug-hunter: `estimateNutrition` returned no estimate for any of the 105 snapshot recipes with the raw `ingredients.json`. That may be expected, because the snapshot has no linked `items` until relink. It is display only, so it is outside my lens.

## Summary
- P0: 0 · P1: 0 · P2: 0 · P3: 2 open (DG-20, DG-23), both carried over. No new findings.
- DG-24 is fixed (E1).
- Most valuable item: DG-23. Fix it before the move export goes out to users.

## Verdict
**Trustworthy for v2.21:** round trips are exact, canonical German holds, the DG-24 fix is proven, and the move-file additions are validated in both directions. Only two old P3 edge cases remain.
