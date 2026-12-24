# Bug-Hunter — findings (2026-12-24T12:45:00Z)
_Build 2026-12-16-v3.0-a1 · CACHE koch-v2-v3.0-a1-1 · tests 998/998 · HEAD 0a3333b · mode DELTA (origin/main..origin/next, release guard v3.0-a2)_

## Δ since origin/main
Hunted: English-only switch + starter conversion (#266, #267), home screen (#268), tour (#260), AI settings + photo batch (#254), shopping list English lines
(#257, #264), ingredient master (#262), timer/edit form/row fixes (#256), dead code removal (#263). Probes ran in `/tmp/bh/` (not in the repo).
Playwright was not run (CI does). Known and not re-reported: filter chips of different kinds joined with OR although AND is selected.

New: P0 0 · P1 0 · P2 2 · P3 1.

## Field reports
FR-01 (Ingwer): re-probed. "1 Stück Ingwer, gerieben 🛒" + "1 piece ginger, grated 🛒" + Ginger tile → one row "3 pieces Ingwer"; `foldSameItems` keeps 1.
Fold fuzz (3000 random lists): same result in any order, second run changes nothing. Still waiting for Marcel's device check.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| BH-01, 03 … 13, 15 … 20, 22 … 24 | (see previous reports) | ✅ fixed | fixed in earlier passes; suite green, not individually re-probed |
| BH-02 | Match "Nochmal" shows already matched recipes | 🗑 obsolete | `features/match/` removed |
| BH-14 | Assistant `schemaFail` shows German validator text | ✅ fixed | messages are English (`data/schema.js:114-155`, `ai/parse.js`) |
| BH-21 | Step timer reads "2 Hähnchenbrüste" as 2 hours | ✅ fixed | whole-word units in `data/derive.js`; probe → `null` |
| BH-25 | English free text makes a second row | ✅ fixed | `typed` option (`logic.js` `findSame`, `shopping.js:216`, `friendMerge.js:44`); probe → 1 row |
| BH-26 | "passierte Tomaten" and "Tomaten" become one row | ✅ fixed | `ingOf` needs a harmless rest; probe → 2 rows. Same symptom through master aliases: BH-27 |

## New findings

### BH-27 [P2] Different products are listed as aliases in the bigger ingredient master, so the shopping list merges them · confidence: high · evidence: E1
- **Where:** `app/data/ingredients.json:150` (cod: "white fish"), `:211` (dried porcini: "dried mushrooms"), `:238` (papaya: "green papaya"), `:251` (mandarin: "clementine"),
  `:107` (risotto rice / pudding rice, in English new), `:197` ("squash"); older one of the same kind `:152` (Schmand, crème fraîche → sour cream)
  → `ingOf` → key `"ing:" + id` in `aggregateIngredients` (`features/shopping/logic.js`).
- **What breaks:** two recipes on the list, one row under the first name, the second product is not bought. Fridge/pantry too: papaya in the fridge drops "1 green papaya 🛒".
- **Why:** #262 has a `near` field for exactly this (nutrition yes, same row no), but some names went into `aliases`. For two of them the languages disagree:
  German "grüne Papaya" and "getrocknete Pilze" are `near`, English "green papaya" and "dried mushrooms" are `aliases`.
- **Proof:** `p6.mjs`, `p8.mjs`, `p10.mjs`:
  ```
  200 g papaya + 1 green papaya               => 200g + 1 papaya
  200 g dried mushrooms + 20 g dried porcini  => 220g dried mushrooms
  200 g cod + 200 g white fish                => 400g cod
  200 g risotto rice + 250 g pudding rice     => 450g risotto rice
  ```
  With the ingredient master from main (same new code) these pairs stay two rows. "Schmand + saure Sahne" merges with both masters.
- **Fix:** data only: move such names from `aliases` to `near`, in both languages.
- **Regression test:** `test-shopping-identity.js` "BH-27: near products keep their own row": each pair above → 2 items; plus `test-ingredients.js`: a German `near` name has no English twin in `aliases` (list by hand).
- **Effort:** S

### BH-28 [P2] Starter edited in English on one device and in German on another becomes a half-German, half-English recipe · confidence: high · evidence: E1
- **Where:** `app/src/data/syncRules.js` `merge` (calls `alignBase`) → `app/src/data/englishStarters.js:89-96` (`speaksEnglish(l)` turns the base English although the other side is an edited German starter) → `recipeMerge.js` field merge.
- **What breaks:** device A is updated and edits an English starter; device B (not updated yet, or edited while offline) has changed the same starter in German. After sync the recipe mixes languages,
  against the module's own rule "nie halb übersetzt". The edits themselves survive unless both sides changed the same field (then the usual rule: local wins).
- **Why:** every untouched German field on B differs from the now English base and counts as an edit.
- **Proof:** `p7.mjs`, A adds an ingredient, B adds another one:
  `name "Süßkartoffel-Curry mit Kichererbsen" · ingredients "2 sweet potatoes, diced (~2 cm)" … · steps "Reis aufsetzen." …`
- **Fix:** in that case compare each side with the starter in its own language and carry only the really edited fields onto one language.
- **Regression test:** `test-english-starters.js` "#197: English edit here, German edit there": all untouched text fields come from one language, both edits kept.
- **Effort:** M. Rare: needs an edit of the same starter on both sides around the update.

### BH-29 [P3] English compound names count as in stock because one German-spelled word matches · confidence: high · evidence: E1
- **Where:** `app/src/features/shopping/logic.js:188-193` (`covers`, whole-word branch; unknown names pass) used by `inStockMatch` / `needsBuying`; `EN_COMPOUND` covers only some endings.
- **What breaks:** "400 g lentil pasta 🛒" with Pasta in the pantry, "250 g vegan butter 🛒" with Butter, "1 can chili beans 🛒" with Chili, "250 ml avocado oil 🛒" with Avocado → not put on the list.
- **Proof:** `p8.mjs`: `needsBuying` → `false` for all of them. The first three behave the same on main (`p9.mjs`), but own recipes are now captured in English, so it is met more often. "Linsennudeln" is bought correctly.
- **Fix:** for a line without a German word, use only `matchesEnglish` (whole name), or require that the remaining words are harmless.
- **Regression test:** `test-shopping.js` "BH-29": the four lines above → `needsBuying` true; "200 g pasta 🛒" → false.
- **Effort:** S

## Checked and refuted
- **Starter conversion loses data or loops:** refuted (E1, `p3.mjs`). All 105 starters convert, second sync writes nothing, deletions stay deleted, backup runs before the first write, a fresh install against a German Drive file with 3 deletions gives 102.
- **Local rename lost when the other side is still German:** refuted (E1): "My curry" survives in both directions (only the language mix, BH-28).
- **Unclosed listeners / stale renders on the new home screen:** refuted (E2). `renderCookbook` returns its cleanup, `paintNow` drops results of a replaced card (`isConnected`).
- **Paid photo drafts lost on leaving, closing or a failed page:** refuted (E2). Drafts are stored after each group (`capture/photos.js`), saved ones leave the store one by one (`review.js`).
- **Tour leaves handlers or marks news as seen:** refuted (E2). `end()` removes all listeners; `shopping.js` skips `clearNews` during the tour.
- **Key test overwrites a working key:** refuted (E2). With a stored key only a successful test replaces it; leaving the view cancels.
- **Edit form overwrites fields synced meanwhile:** refuted (E2). Only `changedFields` are written.
- **Old move file with `matches` / `language` is rejected:** refuted (E2). `parseMoveFile` puts unknown names in `dropped` and imports the rest.

## Verified clean
- Literal `t()` / `tn()` keys all exist (only comment examples missing), relative imports resolve, no callers of removed functions.
- `composeLine(splitLineParts(x)) === x` for every starter line in both languages; time parsing incl. "1 h 30 min", "1½ hours", "2-3 Stunden".
- Prices exist for every chat and task model. `cookNow` first run 147 ms in node for 105 recipes, then cached.

## Definition drift
Agent file still names `v2/` paths, `decideSync.js` as the recipe rule, `recipesDe`, and `DICT.de` (now one English `DICT`).

## Cross-lens notes
- → release-captain: `CACHE`, `BUILD` and `APP_VERSION` are still the v3.0-a1 values (same `CACHE` as main); release prep must bump them, or installed apps keep the old files.
- → ux-curator: scaling does not adjust English units: "1 clove garlic" ×2 → "2 clove garlic", "2 cloves" ×½ → "1 cloves" (`derive.js` `scaleIngredient`; `unitLabel` already can).

## Summary
P0 0 · P1 0 · P2 2 (BH-27, BH-28) · P3 1 (BH-29). Nothing blocks the release. Most valuable: BH-27, a small data fix that stops the list from hiding products.
