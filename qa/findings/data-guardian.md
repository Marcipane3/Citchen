# Data-Guardian — findings (2026-12-24T12:45Z)
_Build 2026-12-16-v3.0-a1 (not bumped yet) · CACHE koch-v2-v3.0-a1-1 (not bumped yet) · tests 998/998 · HEAD 0a3333b (= `origin/next`) · mode DELTA (`origin/main..origin/next`, main = 502b2b8)_

How I tested: node probes in `/tmp/dg/`, on copies of both app versions (`origin/main` = old phone, `origin/next` = new phone). The real `store.js`, `sync.js`, `listSync.js`, `syncCore.js`, `syncRules.js` ran unmodified. Only `db.js` and `drive.js` were replaced by in-memory fakes, so IndexedDB transactions and real Drive replies were not exercised. No Drive, Supabase or Anthropic call. No repo file written except this report.
Limit: the real `rezepte.json` is not in the repo. Input shapes were the shipped starters (105), the pre-clean-up starter file from `a492e3e` with real rating, note and cook data (105 of 105 convert), and `rezepte.seed.json` (its one recipe, an older `r01` text, does not match and stays as written). How many of Marcel's own starters still match word for word is unknown.

## Field reports
FR-01 (duplicates/ghosts): no new ghost path. 80 random runs with one new and one old phone on one shared list: 0 diverged, 0 write loops, 0 rows with the same name twice.

## One-time English update (#266/#267): results
| Question | Result (E1 unless noted) |
|---|---|
| Rating, note, ♥, photos, cook data, unknown future field | Unchanged. Only `name/ingredients/steps/tips/time/servings` differ; order and ids are the same. |
| Edited starter, own recipe | Byte-identical before and after. |
| Order of writes | `create rezepte.de-backup.json`, then `write rezepte.json`. Backup content = the file as read. |
| Backup refused (507) | Drive file byte-identical, own status text. A deletion and a rating made meanwhile stay pending and arrive after recovery. Until then this phone syncs no recipes at all. |
| Starter files not loadable | Nothing converted, nothing written. The next start recovers. |
| Second run, second new phone, old phone afterwards | No further writes, nobody turns it back to German. |
| Two new phones at the same moment | Two backup files, both German; same end result. |
| Lost Drive reply on the converting write | No duplicate, no loss. |
| Fresh new install on a German Drive file; fresh old install on an English one | Correct, deletions respected. |
| Importing an old German export | 0 recipes added. |
| Random runs (60 × 45 actions, old phones updating midway) | No own recipe lost or doubled, no single edit lost, all devices equal at the end. Only the two effects below (returning deletion, DG-33). |

### The returning deleted starter
All conditions must hold:
1. The deletion is made on a phone still running the **old** version.
2. A new-version phone on the same Google account has already written the English text to Drive.
3. The old phone has not synced since then: deleted offline, signed out, or the app stayed open in the foreground.
4. The starter was untouched German text.

Why: the old phone compares Drive (English) with its last agreed state (German), sees "changed on Drive", and edit beats delete (`recipeMerge.js:174-175`, same rule in the old version). The recipe is back on the old phone in that same sync, in English. **At most once per old phone and recipe by this route:** the sync stores the English text as the agreed state, so the second deletion sticks everywhere (E1, also with two old phones). Several starters deleted offline all return (4 of 4).
It does not return when the deletion is made on a new phone, when the old phone synced first, or when the phone deleted offline and was updated before syncing.
Separate, normal rule: a rating or edit pending on another phone also beats a deletion. That was so before this release and is not limited to once.

## Status of previous findings
| ID | Title | Status | Note |
|----|-------|--------|------|
| DG-01…DG-19, DG-22, DG-24, DG-26…DG-28 | (see earlier reports) | ✅ fixed | Not re-probed one by one; nothing in this delta reopens them. |
| DG-20 | Import writes unchecked `items` sub-fields | ⏳ still open, P3 | `recipeImport.js:43-58` checks text, length and `ing`, not the number fields. |
| DG-23 | Move import drops `listMeta.syncedFile` | ⏳ still open, P3 | `moveFile.js` never carries `syncedFile`; `syncRules.js:188` needs it. |
| DG-25 | Stale edit form reverts a Drive edit | ✅ fixed (dff3818) | E2: `form.js` saves only `changedFields(opened, fields)`. |
| DG-29 | Compound lines folded into one ingredient | ✅ fixed (dff3818), P3 residual | E1: "Puderzucker + Zitronensaft" and "Zucker oder Honig" stay own rows. Residual: starter 100 g + "Sauerteig-Discard" 50 g → 150 g starter; "Zartbitterschokolade" + "Schokostückchen" → 300 g (shared aliases in `ingredients.json`). An old phone still folds the old way until it updates. |
| DG-30 | Same name, different `ing` never folds | ✅ fixed (dff3818) | E1: 1 row, ×2. |
| DG-31 | Typed shown name adds a second row | ✅ fixed (dff3818) | E1: typed and friend item → 1 row, ×2. |
| DG-32 | "1.000" g read as 1 | ✅ fixed (dff3818) | E1: `1000g Mehl`. |

## New findings

### DG-33 [P2] One edit waiting on an old phone gives a half German, half English recipe · confidence: high · evidence: E1
- **Asset at risk:** `rezepte.json`, readability of an edited starter. No text the user wrote is lost.
- **Where:** old version `recipeMerge.js` `mergeFields` (field by field against the German base); `SCHEMA.md:60` says it needs edits on two devices.
- **How it corrupts:** the old phone changes one text field of a starter (for example adds an ingredient) without having synced since a new phone converted Drive. The result has the German field and English for the rest. The new version sees an edited recipe and never repairs it.
- **Proof:** ingredients edited on the old phone → name "Porridge with Apple & Cinnamon", last ingredient "1 Prise Zucker", steps in English. 14 recipes in 60 random runs, always starting from an old phone. If that phone is updated before it syncs, the recipe stays German as a whole (correct).
- **Guard (not applied):** cannot be fixed on phones already running the old version. Release note: let every phone sync once before the first one updates, then edit and delete no starter recipes on a phone until it runs the new version. Correct the sentence in `SCHEMA.md:60`. Effort S.

### DG-34 [P3] App closed while a photo draft is being saved → the draft comes back and can be saved twice · confidence: med · evidence: E1 (window) + E2 (path)
- **Asset at risk:** `rezepte.json` (duplicate recipe, no loss).
- **Where:** `app/src/features/capture/review.js:103-108`; same order for a single photo in `photos.js` `onSaved`.
- **How it corrupts:** `addRecipe` stores the recipe locally, then waits for the whole Drive sync (`store.js:132`). Only afterwards is the draft removed from `captureDrafts`. Closing the app in those seconds leaves both. Saving again gives a second recipe with a new id. The comment there promises the opposite.
- **Proof:** with a hanging Drive, `addRecipe` is unresolved while the recipe is already in the local store. The following steps are traced, not run in a browser. The "similar name" note is shown, which softens it.
- **Guard (not applied):** give each draft a stable draft id and skip it if a recipe already came from it, or remove the draft once the local write is done and before the Drive sync. Effort S.

## Checked and refuted
- **An old phone turns English back to German:** no, it takes the Drive text and writes nothing.
- **The conversion looks like a local edit and triggers conflicts or resurrects deletions between new phones:** no, `alignBase` moves the agreed state along; 0 returns from new-version deletions in the random runs.
- **Drive converted without a backup:** the converting write always passes `beforeWrite` (`syncCore.js:115`, `syncRules.js:114`).
- **`dropStaleIng` strips ids from a newer version (#262):** no, an unknown id leaves the row untouched, including its time stamp. No old ingredient id was removed (150 → 448, no duplicate ids).
- **German rows already on the list, then the English recipe added:** 184 of 216 rows join. The other 32 are mostly "or"/multi-item lines and become an extra row; nothing is dropped.

## Invariants verified clean
Round trip of unknown and personal fields · every recipe write reads Drive first · both starter files offline in `SHELL` · step counts, 🛒 marks and fixed German values identical in both starter files · mixed old/new shopping list converges · batch drafts survive stop and error, nothing saved without the button (E2) · friend item merges into the shown row.

## Definition drift
`koch-data-guardian` still describes the canonical-German rule, `recipesDe` and a repo-root `rezepte.json`; the rule is replaced (English app text, own recipes as written, fixed values German), the variable is now `stored`, and the file is not in the repo.

## Summary
P0: 0 · P1: 0 · P2: 1 (DG-33) · P3: 1 new (DG-34), 2 carried (DG-20, DG-23), 1 residual (DG-29). Most valuable: sync every phone before the first one updates, and edit or delete starters only on updated phones; that avoids both DG-33 and the returning deletion.

## Verdict
The data layer is trustworthy for v3.0-a2: no new P0/P1, and no user-written data was lost in any probe.
