# Bug-Hunter — findings (2026-12-05T08:26:27Z)
_Build 2026-12-02-v2.21 · CACHE koch-v2.21-1 · tests 818/818 · HEAD 59fbb3e · mode DELTA (origin/main..HEAD, release candidate v2.22)_

## Δ since origin/main
Commits: a27a6b0 (#142 own version of a base recipe), 21ed5d9 (#165 nutrition chips), c1cf565 (#183 BH-19), 63860e6 (#176 lost-ack by id
provenance), 59fbb3e (#193 EN starter recipes). Working tree clean. Changed and hunted: `ai/parse.js`, `data/derive.js`, `data/moveFile.js`,
`data/recipeMerge.js`, `data/schema.js`, `data/sync.js`, `data/syncRules.js`, `features/cookbook/{cookbook,detail,filter}.js`,
`features/cooking/cooking.js`, `i18n.js`, `store.js`, `tools/nutrition-outliers.mjs`, `data/rezepte.snapshot.en.json`.
Importers checked: every `updateRecipe(` caller (`detail.js:103/111/129/143/158/214`, `form.js:120`, `cookbook.js:91`, `assistant.js:310`),
every `addRecipe(` caller (`assistant.js:379/396`, `capture.js:269`, `form.js:124`), every `parseMinutes`/`getTotalMinutes` caller,
`filterRecipes`/`availableChips` callers (only `cookbook.js`), `baseLang.localizeRecipes` (no `origin` dependency).
`check-snapshots.mjs`: "ALLES SAUBER".

New: P0 0 · P1 0 · P2 1 · P3 0.

## Field reports
FR-01 (Ingwer): no shopping-list code changed in this range (`features/shopping/*`, `listSync.js`, `listMerge.js`, `friendMerge.js`,
`friendInbox.js` untouched; `derive.js` change is `parseMinutes`/`formatTime` only, not `parseIngredient`). Status unchanged: waiting for
Marcel's device check.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| BH-01 | Offline edit silently dropped by LWW | ✅ fixed | 9019e8c (v2.7), unchanged |
| BH-02 | Match "Nochmal" shows recipes you already matched | ⏳ still open | `features/match/match.js:120` still shuffles all `state.recipes`; `:91` filters. P3 · E2 · S |
| BH-03 | Pager / scaler stops running step timers | ✅ fixed | e9b2b9b (#64), unchanged |
| BH-04 … BH-11 | Shopping identity / merge / horizon | ✅ fixed | 41e5ea0 / 2eab1bb, unchanged |
| BH-12 | Whole-cookbook import doubles the base recipes | ✅ fixed | 2b27980, unchanged |
| BH-13 | Import accepts any `version` | ✅ fixed | 6dd0c52, unchanged |
| BH-14 | Assistant `schemaFail` shows raw German validator text | ⏳ still open | `assistant.js:219`, `:262`. P3 · E2 · S |
| BH-15 | Export: no download fallback | ✅ fixed | 653dcb9, unchanged |
| BH-16 | Lost Drive ack + later edit → fork | ✅ fixed | #90; #176 (63860e6) extends it for ids minted on this device |
| BH-17 | Lost ack drops another device's ♥/rating/cooked/photo | ✅ fixed | 4e1913b (#130), `ownWrite` unchanged |
| BH-18 | After the move, own rows labelled "from another device" | ✅ fixed | cc249fd (#174), unchanged |
| BH-19 | `nutrition-outliers` marks every recipe "no number" | ✅ fixed | c1cf565 (#183). Re-run: `105 recipes · 1 none · 0 approx · 13 outliers` (was 105 none) |
| BH-20 | Cook-mode timer chips rebuilt every second; tap can be lost | ⏳ still open | `cooking.js:119` `sig` still contains `m:ss`, `:122` `replaceChildren`. P3 · E2 · S |

## New findings

### BH-21 [P2] Step timer reads "2 Hähnchenbrüste" / "2 Hälften" as 2 hours · confidence: high · evidence: E1
- **Where:** `v2/src/data/derive.js:16` (new hour regex `(\d+)\s*(?:…)?(?:Std|hours?|hrs?|h)(?![a-z])` with `/i`) →
  `v2/src/features/cooking/cooking.js:212` (list mode) and `:222` (pager) put the result into `data-mins` → `:153` a tap with `data-mins`
  starts the countdown directly, no prompt.
- **What breaks:** a German step that names a count followed by a word starting with H + umlaut, and has no "Min"/"Std" in it
  (e.g. "2 Hähnchenbrüste salzen und pfeffern", "Paprika in 2 Hälften schneiden", "3 Hühnerschenkel …") gets a "⏱ 120′" / "180′" step timer.
  Tapping it starts a 2-hour countdown. The `__t15/__quick/__t60` time chips are affected the same way if the `time` field has such text
  (unlikely). Danish "2 hånd…" likewise.
- **Why:** `/i` makes `h` match `H`, and the negative lookahead `(?![a-z])` only blocks ASCII letters, so `ä/ö/ü/å/ø` after the H pass.
  Before this change only "Std" was matched, so German text was safe.
- **Proof:** probe `p3.mjs` (scratchpad):
  ```
  "2 Hähnchenbrüste anbraten" 120
  "3 Hühnerschenkel" 180
  "1,5 h" 300            (same as the old "1,5 Std" behaviour, not new)
  "4 Handvoll" null · "200 g Hähnchen" null · "2 hours" 120
  ```
  Current snapshots: 0 German/ES/DA steps change value; 7 EN lines change, all correctly (e.g. "4–6 hrs" → 360). So the bug is latent for
  the shipped base recipes but hits user recipes, Drive edits and AI-written recipes in German.
- **Fix:** make `h` case-sensitive and require a word end in Unicode terms, e.g. split into `/(\d+)\s*(?:[–\-]\s*(\d+)\s*)?(?:Std|[Hh]ours?|hrs?)(?![\p{L}])/iu`
  plus a separate lowercase-only `/…\s*h(?![\p{L}])/u`; or simply `(?![\p{L}])` with the `u` flag and no `/i` on the bare `h`.
- **Regression test:** `test-derive.js` "parseMinutes: German words starting with H are not hours": `"2 Hähnchenbrüste salzen"` → null,
  `"Paprika in 2 Hälften schneiden"` → null, `"3 Hühnerschenkel"` → null; still `"2 h"` → 120, `"2 hrs"` → 120.
- **Effort:** S

## Checked and refuted
- **#142 `withOwnership` flips a base recipe to "your version" on a save without changes:** refuted (E1, probe `p1.mjs`). Simulated the edit
  form round trip (`form.js:99-114`: input values lose line breaks, selects fall back to the first option, list editors trim and drop empties)
  over all 105 snapshot recipes + seed: 0 flips. ♥, rating, cooked (`detail.js:214`), photos, feedback, `tags: []` → no flip.
  Toggling `toTry`, changing `image` or a nonzero `prepTime` does flip; `toTry`/`image` are content in `recipeMerge.NOT_CONTENT` too, so this is
  consistent with the spec ("♥, Bewertung, Notiz, Fotos, Koch-Daten und items sind kein Inhalt"). → ux-curator if "to try" should count as personal.
- **Forked base recipe loses its edits under the language overlay:** refuted (E2). `baseLang.localizeRecipes` (`baseLang.js:76-93`) keeps every field
  that differs from the German snapshot (`edited`), independent of `origin`.
- **#176 `minted` turns two independent recipes with the same id into one (field-merge instead of fork):** refuted (E2). Ids are
  `"r" + Date.now()` (`schema.js:189-199`), so two devices minting the same id is a same-millisecond event; imported recipes are deliberately not
  marked (`store.js` `importRecipes`), so a file imported on two devices still forks. `markMinted` runs before `persist`
  (`store.js:158`), so any sync that sees the recipe in local IDB also sees it in `recipesMinted`.
- **Old-format `pendingBase` (plain recipes) breaks after the update:** refuted (E2). `recipeMerge.js:147` maps plain entries to `{recipe, minted:false}`.
  (A downgrade to v2.21 would read the new `{recipe, minted}` entries as id-less and fall back to the twin fork: duplicate, no loss; not reported.)
- **Nutrition chips show/filter wrongly before the ingredient master is loaded:** refuted (E1/E2). `estimateNutrition(r, null)` → null →
  `nutritionChips` → [] → chips simply absent; with the master: `__light` 63, `__lowcarb` 11, `__protein` 4 recipes, no NaN; `filterRecipes`
  without `estOf` returns 0 for a nutrition chip instead of throwing.
- **Recipes created before #72 (no `origin`) become "forkedFrom" themselves after an edit:** true but harmless: they were already treated as base
  (`isUserRecipe` false); the only visible effect is the assistant refusal text switching from `notUser` to `forkedBase` (both refuse).

## Verified clean
- i18n: `chip.protein/light/lowcarb`, `cooking.countdownMin`, `assistant.deleteRefused.forkedBase` resolve in de/en/es/da (E1, `p4.mjs`).
- `recipesMinted` is listed in `moveFile.EXCLUDED` as `sync`; `dropConfirmedMinted` runs in `setBase` (`sync.js:74`); covered by `test-minted.js`.
- `formatTime` is display-only (`cookbook.js:63`, `detail.js:56`), output escaped; stored `time` untouched.
- `coerceDelete` forkedBase refusal reaches `assistant.js:289/301` through the dict.
- Suite 818/818 green; `check-snapshots.mjs` clean.

## Definition drift
The agent file names `decideSync.js` as the recipe-sync decision point; recipe sync runs through `syncCore.js` + `syncRules.js` +
`recipeMerge.js`.

## Cross-lens notes
- → test-warden: `test-derive.js:206-210` pins only the positive English cases of the new hour regex; add the negative German cases from BH-21.
- → ux-curator: an in-place "own version" (#142) is not visible anywhere in the UI (`forkedFrom` is never read outside `ai/parse.js`), and ticking
  "Zu probieren" in the form is enough to make a base recipe "yours".

## Summary
P0 0 · P1 0 · P2 1 (BH-21) · P3 0 new. Still open: BH-02 (P3), BH-14 (P3), BH-20 (P3). BH-19 ✅ fixed by #183.
**No new P0/P1.** Most valuable item: BH-21. The new hour parser reads "2 Hähnchenbrüste" as 2 hours, so the step timer offers 120 minutes and
starts it with one tap. It is latent in the shipped snapshots but will hit German user recipes. One-line regex fix.
