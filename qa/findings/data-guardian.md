# Data-Guardian — findings (2026-12-05T08:26Z)
_Build 2026-12-02-v2.21 (release candidate v2.22 on `release-bump/2.22`; the bump is not in the tree yet) · CACHE koch-v2.21-1 · tests 818/818 · HEAD 59fbb3e · mode DELTA (`origin/main..HEAD`: #142/#190, #165/#189, #183/#205, #176/#188, #193/#207)_

How I tested: I wrote node probes in the session scratchpad, outside the repo. They imported the real `schema.js`, `recipeMerge.js`, `migrate.js`, `recipeImport.js` and `derive.js`, and ran against `v2/data/rezepte.snapshot.json` (105 recipes). Nothing called Drive, Supabase or Anthropic. I wrote no repo file except this report.

## Delta in my lens
- **#142 ownership (R6.1).** New field `forkedFrom` is in `RECIPE_FIELDS` (`schema.js:34`) and is string-checked (`schema.js:116`). `contentEdited` and `withOwnership` are at `schema.js:63-97`. `updateRecipe` now runs `withOwnership` at `store.js:130-133`, and the same edit is replayed on the IndexedDB copy at `store.js:145`. `addRecipe` deletes `forkedFrom` at `store.js:152`. In the merge, `forkedFrom` is `NOT_CONTENT`, like `origin` (`recipeMerge.js:75`). The assistant can't set it (`ai/parse.js:127`) and won't delete a forked recipe (`ai/parse.js:255`).
- **#176 lost-ack by provenance.** `markMinted` and `dropConfirmedMinted` are at `sync.js:124-132`. Pending-base entries are now `{recipe, minted}` (`syncRules.js:96-100`). The minted branch is at `recipeMerge.js:156`. The old pending-base format is still read (`recipeMerge.js:146`). `recipesMinted` is excluded from the move file as `sync` (`moveFile.js:215`).
- **#189, #193, #205 and the time display.** `formatTime` and the wider `parseMinutes` regex (`derive.js:16-25`) are display and filter only, and nothing persists their result. The nutrition chips (`cookbook.js:39`, `estOf`) are in memory only. #193 only touches the EN display snapshot.
- Unchanged: `syncCore.js`, `listSync.js`, `migrate.js`, `recipeImport.js`, `friendInbox.js`, `features/shopping/*`, `supabase/`.

## Field reports
FR-01 (the shopping list) is not touched by this delta: no change in the list merge, tombstones, item ids or the friend inbox. DG-23 (P3) is still the only known ghost-item path.

## Status of previous findings
| ID | Title | Status | Note |
|----|-------|--------|------|
| DG-01…DG-19, DG-22, DG-24 | (see earlier reports) | ✅ fixed | Code paths unchanged, or only extended (`recipeMerge.js:83-90` `ownWrite`, `:110-113` lastCooked). |
| DG-20 | Import writes unchecked `items` sub-fields | ⏳ still open, P3 | `recipeImport.js:43-58` `cleanItems` checks only `text`, string length and `ing`. `unit`, `amount`, `g` and the rest pass unchecked. Nothing renders them raw. |
| DG-23 | Move import drops `listMeta.syncedFile`, so the T7 prune horizon is skipped once | ⏳ still open, P3 | `shoppingLink` at `moveFile.js:105-112` still returns only `{fileId, ownFileId, linked}`. `syncRules.js:171` reads `syncedFile`. |

## New findings

### DG-25 [P2] Saving a stale edit form reverts a Drive edit, and now also turns the recipe into "your version" · confidence: high · evidence: E1+E2
- **Asset at risk:** recipe content in `rezepte.json` (an edit from a partner device or from project Claude), plus the new `origin`/`forkedFrom` ownership.
- **Where:** `v2/src/features/cookbook/form.js:96-120` (the whole content snapshot from the open form) → `v2/src/store.js:129-133` (`edit` = `fn` + `withOwnership`) → `v2/src/store.js:145` (replayed on the current IndexedDB copy) → `v2/src/data/schema.js:89-97`.
- **How it corrupts:**
  1. The user opens "Edit" on a base recipe.
  2. While the form is open, a sync brings in a content edit made somewhere else (Claude adds a step).
  3. The user presses Save without changing anything.
  4. `Object.assign(x, fields)` writes back the content the form showed when it opened, which drops the new step. `withOwnership` then sees a content difference against the IndexedDB copy and stamps `origin:"user"` and `forkedFrom`.
  5. That result counts as a local change, so the three-way merge pushes it to Drive. The other side's edit is gone without trace, and the recipe now counts as the user's own version (the assistant won't delete it).
  The overwrite part existed before this delta. The ownership flip is new in #142.
- **Proof (E1):** `withOwnership(idb_with_new_step, Object.assign({...idb}, staleFormFields))` gives `{"steps":["kochen"],"origin":"user","forkedFrom":"r01"}`. The new step is lost and the recipe is marked as forked. With non-stale data, 105/105 snapshot recipes saved unchanged through simulated form fields give **0** spurious forks, so the rule itself is correct.
- **Guard (not applied):** apply only the fields the user actually changed. Diff `fields` against the German recipe the form opened with, and pass only that diff to `updateRecipe`. Then a no-op save is a no-op and a partial edit merges per field. Test: open the form, change the store copy, save unchanged, and expect the store copy kept and no `origin`. Effort S.

## Checked and refuted
- **#142 forks a base recipe when only personal fields change** (E1): refuted. Rating, ♥, cooked count, lastCooked, feedback, photos and `items` changed on all 105 recipes give 0 forks.
- **A no-op form save forks a recipe** (`season:""` or `mealPrep:false` written into a recipe that lacks the field) (E1): refuted. 0/105, because `editValue` treats empty and missing as equal. No snapshot recipe has CRLF in `tips` or a newline in an `<input>` field, and every `category`, `effort` and `difficulty` value is a form option.
- **`fn` can set `origin`/`forkedFrom` itself** (E1): refuted. Without a content change, both are dropped (`[null,null]`). `origin:"shared"` is kept and gets no `forkedFrom`. `origin:null` is treated as a base recipe and forked correctly.
- **`forkedFrom` breaks the merge** (E1): refuted.
  - One side forks while the other changes only the rating: field merge keeps the fork and the rating.
  - Both sides fork: converges.
  - A twin with only a `forkedFrom` difference: no copy is made (it is `NOT_CONTENT`).
  - Weaker spot: if an external writer drops `forkedFrom`/`origin` while editing, the recipe goes back to being a base recipe. That is the same contract as `origin` (SCHEMA rule 13). It is not a regression.
- **#176 the minted branch loses an independent recipe with the same id** (E1/E2): refuted in practice. Ids are `r<ms>` (`schema.js:189-199`), so two devices collide only within the same millisecond. Minted ids come only from `addRecipe`. Imports, forks and Drive arrivals are not minted, so they keep the content-compare and fork path from #90. Probes:
  - Minted, with a partner edit on Drive: Drive's edit is taken, no fork.
  - Not minted, or old pending format: forks as before.
  - Both sides edited: three-way field merge, conflict logged.
  - Drive is missing the recipe: the local one is kept.
  - A legacy pending entry with an unknown field `recipe`: no crash, it falls back to forking.
- **Minted list leaks across the move file, or blocks a save** (E2): refuted. It is `EXCLUDED` as `sync`, and `markMinted` is best effort with a `catch` (`store.js:159`).
- **`forkedFrom` with markup is rendered** (grep): refuted. No module renders `forkedFrom`. Import keeps the string as SCHEMA says. A non-string `forkedFrom` rejects the recipe on import, and Drive reads keep it as-is (`inspectRemote` doesn't type-check), the same as `origin`.
- **`formatTime` or the new `parseMinutes` values are written back** (grep): refuted. All callers display, filter, plan or start timers.

## Invariants verified clean
- **Round-trip fixed point (E1):** 105 recipes, `inspectRemote` gives 0 notes, and `toFileString` followed by `inspectRemote` gives `sameCollection` true. `forkedFrom`, `origin` and an unknown `futureX` survive Drive reads.
- **Canonical German:** this delta adds no persist path. `updateRecipe` still edits `recipesDe`, the form opens `getRecipeDe` (`detail.js:204`), and the new readers of `state.recipes` (nutrition chips, `formatTime`) only display.
- **Contract:** the `SCHEMA.md` changes for `forkedFrom` (field table, rule 13, the ownership section, the import table) match `schema.js`, `store.js`, `recipeMerge.js`, `recipeImport.js` and `ai/parse.js`. `version` stays 3, and the change is additive.

## Definition drift
- The agent file names `decideSync.js` and a repo-root `rezepte.json`. The engine is `syncCore`/`syncRules`/`recipeMerge` (`decideSync` survives only as the no-base fallback), and the in-repo copy is `v2/data/rezepte.snapshot.json`.

## Cross-lens notes
- → test-warden: DG-23 (move import plus the T7 horizon) is still untested. A stale-form test for DG-25 is also missing.
- → bug-hunter: `parseMinutes("Ca. 1h 30")` now returns 60, where it returned null before (it drops the 30). This affects display and planning only.

## Summary
- P0: 0 · P1: 0 · P2: 1 new (DG-25) · P3: 2 open (DG-20, DG-23), carried over.
- Most valuable item: DG-25. Save only the form fields that changed, so a no-op save can't revert a partner's or Claude's edit, or mark the recipe as forked.

## Verdict
**Trustworthy for v2.22:** round trips are exact, canonical German holds, and #142 and #176 behave correctly in every merge probe. The one new risk (DG-25) needs a form left open while a sync lands. It is not a blocker.
