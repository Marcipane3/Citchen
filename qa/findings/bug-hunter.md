# Bug-Hunter — findings (2026-12-02T00:00:00Z)
_Build 2026-11-28-v2.20 · CACHE koch-v2.20-1 · tests 779/779 · HEAD 9e9d5be · mode DELTA (origin/main..HEAD, release candidate v2.21)_

## Δ since origin/main
`git diff origin/main..HEAD -- v2/src v2/sw.js`; the working tree is clean. Changed and hunted: `ai/prompts.js` (#156 `goalBlock`),
`data/ingredientLine.js` (new, #162, no UI caller yet), `data/items.js` (#169 `unmatchedLines`), `data/moveFile.js` (#174
nutritionGoal + deviceId + `EXCLUDED`), `data/nutrition.js` (new, #124), `data/nutritionGoal.js` (#151 `goalRangeErrors`),
`data/recipeMerge.js` (#150), `features/assistant/assistant.js`, `features/capture/{capture,parse}.js` (#170),
`features/cookbook/{cookbook,detail}.js` (#126 kcal), `features/cooking/{cooking,timers}.js` (#177/#178 chips, tap),
`features/settings/settings.js`, `i18n.js`, `store.js` (`getItemIndex`), `sw.js` (SHELL), plus `tools/nutrition-outliers.mjs` (#125).
Importers checked: `app.js:77-79` (loads the ingredient master, then `setItemIndex`), `store.js:33-36` (`recomputeView` → `withItems`),
`baseLang.js:75-90` (`localizeRecipes` keeps `items`, leaves `servings` alone).

New: P0 0 · P1 0 · P2 1 · P3 1.

## Field reports
FR-01 (Ingwer): no shopping-list code changed in this range (`features/shopping/*`, `listSync.js`, `listMerge.js`, `friendMerge.js`,
`friendInbox.js`, `derive.js` untouched). Status unchanged: waiting for Marcel's device check.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| BH-01 | Offline edit silently dropped by LWW | ✅ fixed | 9019e8c (v2.7), unchanged |
| BH-02 | Match "Nochmal" shows recipes you already matched | ⏳ still open | `features/match/match.js:120` still shuffles all `state.recipes`; `:91` filters. P3 · E2 · S |
| BH-03 | Pager / scaler stops running step timers | ✅ fixed | e9b2b9b (#64); still holds with #178 (`timers.js` state outside the DOM) |
| BH-04 … BH-11 | Shopping identity / merge / horizon | ✅ fixed | 41e5ea0 / 2eab1bb, unchanged |
| BH-12 | Whole-cookbook import doubles the base recipes | ✅ fixed | 2b27980, unchanged |
| BH-13 | Import accepts any `version` | ✅ fixed | 6dd0c52, unchanged |
| BH-14 | Assistant `schemaFail` shows raw German validator text | ⏳ still open (narrowed) | `assistant.js:219`, `:262`; `ai/parse.js:146` "Unbekanntes Rezept". P3 · E2 · S |
| BH-15 | Export: no download fallback | ✅ fixed | 653dcb9, unchanged |
| BH-16 | Lost Drive ack + later edit → fork | ✅ fixed | #90, unchanged |
| BH-17 | Lost ack drops another device's ♥/rating/cooked/photo | ✅ fixed | 4e1913b (#130), unchanged |
| BH-18 | After the move, own shopping rows labelled "from another device" | ✅ fixed | cc249fd (#174): `moveFile.js:191` + `:214` carry `deviceId`. Remaining gap by design (`fillOnly`, `:248`): if the new address already made its own id (shopping tab opened before the import, `listSync.js:32-36`), the old id is not adopted and the old rows still show as foreign. Pinned by test "#174 imported deviceId does not replace an existing one". Not re-opened |

## New findings

### BH-19 [P2] `nutrition-outliers` tool marks every real recipe as "no number" · confidence: high · evidence: E1
- **Where:** `v2/tools/nutrition-outliers.mjs:52-53` → `:24` `estimateNutrition(r, index)` → `v2/src/data/nutrition.js:295` (`!recipe.items.length` → null).
- **What breaks:** `node v2/tools/nutrition-outliers.mjs` (the #125 plausibility check) reports `105 recipes · 105 none · 0 approx · 105 outliers`
  and exits 0. The person checking kcal plausibility gets a list of all recipes with "no number" and no real outlier.
- **Why:** the snapshot (`rezepte.snapshot.json`) has no `items[]` (0 of 105). The app derives them at runtime
  (`store.js:34` `withItems(r, itemIndex)`); the tool passes the raw recipes and never calls `withItems`.
  `test-nutrition-tool.js:12` builds fixtures that already carry `items`, so the suite does not see it.
- **Proof:** probe `p1.mjs` (scratchpad):
  ```
  tool raw:      105 recipes · 105 none · 0 approx · 105 outliers
  tool w/ items: 105 recipes · 1 none · 0 approx · 13 outliers
  cards with kcal 93 / 105 NaN 0
  ```
  With items, the only real kcal outlier is "Gurkensalat mit Buttermilch 43.5 kcal/serving < 100"; the other 12 are unparseable
  servings ("1 Laib", "1 Blech", "2 Pizzen", "1 Glas").
- **Fix:** in `findOutliers` (or `main`), map recipes through `withItems(r, index)` from `data/items.js` before estimating.
- **Regression test:** "outliers: recipes without items[] are linked against the master first": recipe `{servings:"2", ingredients:["200 g Mehl"]}`
  without `items` + master with Mehl → not "no number", kcal > 0.
- **Effort:** S

### BH-20 [P3] Cook-mode timer chips are rebuilt every second; a tap can be lost · confidence: med · evidence: E2 (+E3 browser behaviour)
- **Where:** `features/cooking/cooking.js:141-146` `tick` (every 250 ms) → `:100-109` `refreshTimers` → `:113-128` `refreshChips`:
  `sig` holds the remaining `m:ss`, so it changes every second and `box.replaceChildren(...)` creates new `<button>` nodes; `:265-268` delegated click handler.
- **What breaks:** while any timer runs, tapping a chip (jump to step / dismiss a fired timer) sometimes does nothing. If the pointerdown hits
  the old chip and the 1-second rebuild removes it before pointerup, the browser gives no `click` on a `[data-chip]` element
  (target is gone or is the container), so `closest("[data-chip]")` is null. With a ~100 ms tap that is roughly 1 tap in 10.
  The step buttons are not affected (they only change `textContent`).
- **Why:** the whole chip list is rebuilt when only the label text changed.
- **Proof:** traced path above. How to confirm: Chromium device, start two step timers, tap a chip repeatedly near the second boundary.
- **Fix:** rebuild only when the set of steps or their fired state changes; otherwise update each chip's `textContent` in place.
- **Regression test:** e2e "timer chip node survives a tick": start a timer on step 2, read the chip element, wait 1.2 s, the same element
  is still connected and its text changed.
- **Effort:** S

## Checked and refuted
- **kcal never shows because `state.recipes` has no `items`, or translated recipes lose them:** refuted (E1/E2). `recomputeView`
  (`store.js:33-36`) runs `withItems` before `localizeRecipes`, which spreads `{...r}` and only overlays text fields (`baseLang.js:80-88`).
  Probe: 93/105 snapshot recipes show a kcal value, no NaN. `servings` is not translated in en/es/da, so `parseServings` sees German.
- **`goalBlock` throws or emits an empty block on junk goals:** refuted (E1). `null`, `undefined`, `"x"` → `""`; bogus preset → balanced;
  `" 2000 "` → 2000; a custom template with `{profile}` gets the goal block, one without `{profile}` gets no goal (the existing
  missing-variables warning covers this).
- **`goalRangeErrors` lets a value through that `cleanGoal` then silently drops:** refuted (E1). `"2000,5"`, `"1e3"`, `"7000"`, `"abc"` → flagged;
  blank → not flagged and stored as null. Fixes the earlier cross-lens note (silent clear).
- **Timer tap on a fired timer restarts it / chip in pager shows the current step:** refuted (E2). `timers.tap` returns `"cleared"` → no restart
  (`cooking.js:150`); pager filters `i === cur` (`:117`); `chipSig` is reset in `wire()` and the new box has no `data-ready`, so every `paint()` repaints.
- **Unmatched-lines note writes into the recipe:** refuted (E2). `unmatchedLines` (`items.js:164-170`) only reads; output goes through `esc()`
  (`parse.js:488-489`); without a loaded master it returns `[]`. After "Bearbeiten" the row is re-rendered and `wireUnmatched(fresh)` re-wires it.
- **#150 `fillPersonalGaps` copies a local `""` lastCooked over Drive:** refuted (E2). `recipeMerge.js:110-113` skips `ld[k] === ""`; Drive `""` counts as empty.
- **moveFile `nutritionGoal` import of a hostile value:** refuted (E2). `check: goal` runs `cleanGoal` on import and export (`moveFile.js:188`).

## Verified clean
- i18n: all new literal keys (`detail.nut.*`, `cooking.chipJump`, `capture.unmatchedNote(1)`, `settings.goalKcalRange/ProteinRange`) resolve in de/en/es/da (E1, probe `p3.mjs`).
- SHELL contains `data/nutrition.js` and `data/ingredientLine.js`; suite green 779/779.
- `ingredientLine.js`: no UI caller yet; round-trip pinned by `test-ingredient-line.js` over 30 snapshot lines.

## Definition drift
The agent file names `decideSync.js` as the recipe-sync decision point; recipe sync runs through `syncCore.js` + `syncRules.js` +
`recipeMerge.js` (`decideSync` only as fallback without a base).

## Cross-lens notes
- → ux-curator: `.timer-chips` has `aria-live="polite"` and its text changes every second while a timer runs (`cooking.js:248`), so screen readers announce the countdown non-stop.
- → test-warden: `test-nutrition-tool.js` fixtures already carry `items`, which hides BH-19; add a case over the real snapshot without `items`.

## Summary
P0 0 · P1 0 · P2 1 (BH-19) · P3 1 (BH-20) new. Still open: BH-02 (P3), BH-14 (P3). BH-18 ✅ fixed by #174.
**No new P0/P1.** Most valuable item: BH-19. The kcal outlier tool is blind on real data (105/105 "no number"), so the #125 plausibility check has never run on the real recipes.
