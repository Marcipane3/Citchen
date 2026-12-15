# Data-Guardian — findings (2026-12-12T00:00Z)
_Build 2026-12-05-v2.22 · CACHE koch-v2.22-1 · tests 844/844 · HEAD 3e99373 (`release-bump/3.0-a1` = `origin/next`) · mode DELTA (`git diff -M origin/main..HEAD`: v2→app move + domain switch a492e3e, #163/#223 recipe form rows, #194/#224 English catalog/aisles/pantry, #218/#225 e2e)_

How I tested: node probes in the session scratchpad (outside the repo) importing the real `app/src/ui/ingredientRows.js`, `data/ingredientLine.js`, `data/units.js`, `data/catalog.js`, `features/shopping/{logic,listMerge}.js`, `features/lager/logic.js`, run against `app/data/rezepte.snapshot.json` (105 recipes, 839 ingredient lines). No Drive, Supabase or Anthropic call. No repo file written except this report.

## Delta in my lens
- **Move v2/ → app/:** rename-aware diff shows `app/src/data/*` byte-identical except `catalog.js` (+240, EN names) and comment-only edits in `drive.js`, `ingredients.js`, `moveFile.js`. `db.js`, `sync*.js`, `listSync.js`, `listMerge.js`, `friendMerge.js`, `friendInbox.js`, `schema.js`, `migrate.js`, `recipeMerge.js`, `recipeImport.js` unchanged.
- **#163** replaces the ingredient list editor with `makeIngredientEditor` (`app/src/ui/ingredientRows.js:51-142`, wired at `features/cookbook/form.js:87`). Output is still `string[]` of German lines via `composeLine`.
- **#194** adds `en` names to catalog items/sections (`data/catalog.js:67-259`), EN tiles in shopping (`shopping.js:549-561`) and the fridge catalog (`lager.js:160-176`), EN search forms in `ingMatchCat` and `CANON` (`shopping/logic.js:111-117`), pantry display labels (`lager/logic.js:21-41`).
- **Storage-name isolation:** `DB_NAME = "koch-v2"` (`db.js:8`), cache prefix `koch-v2` (`sw.js:21`, own-prefix cleanup `sw.js:124-125`), enforced by `app/tests/test-origin-isolation.js`. Language is carried by the move file (`moveFile.js:194`), so migrated users keep `de` (`i18n.js:34-39`); new installs default to `en` (`i18n.js:23-27`).

## Field reports
FR-01 (shopping list duplicates/ghosts): the delta touches it only through #194. Tile adds in English are folded with German rows by `sameKey` for 133/137 catalog items (E1). The gaps are DG-27. No change to ids, tombstones, LWW or the friends inbox, so DG-23 (P3) is still the only known ghost-item path.

## Status of previous findings
| ID | Title | Status | Note |
|----|-------|--------|------|
| DG-01…DG-19, DG-22, DG-24 | (see earlier reports) | ✅ fixed | Code paths unchanged by this delta. |
| DG-20 | Import writes unchecked `items` sub-fields | ⏳ still open, P3 | `app/src/data/recipeImport.js:43-58` unchanged. |
| DG-23 | Move import drops `listMeta.syncedFile`, T7 prune horizon skipped once | ⏳ still open, P3 | `moveFile.js:105-112` still returns `{fileId, ownFileId, linked}`. `syncRules.js:171` reads `syncedFile`. This matters more now: the domain switch makes every user go through the move import. |
| DG-25 | Saving a stale edit form reverts a Drive edit and marks the recipe forked | ⏳ still open, P2 | `form.js:100-121` still passes the whole field snapshot to `updateRecipe` (`store.js:125-141`). #163 does not make it worse: a no-op save is still a no-op (839/839 lines round-trip, see below). |

## New findings

### DG-26 [P1] In English, fridge tiles store English names, so food in the fridge still goes on the shopping list · confidence: high · evidence: E1+E2
- **Asset at risk:** the fridge store (local, carried by the move file). It now holds non-German names, and the T6 stock deduction ("in stock → not on the list") that depends on them stops working.
- **Where:** `app/src/features/lager/lager.js:162-164` (`data-name="${esc(shown)}"`, `shown = catName(it, lang)`) → `lager.js:175` `addFridgeItem(fridge, b.dataset.name, …)` → `lager/logic.js:107-111` `getInStockNames` → `data/lager.js:23-25` → `shopping.js:150` → `shopping/logic.js:70-72` `needsBuying` → `inStockMatch` (`logic.js:58-62`). The matching is German word forms only, with no EN bridge.
- **How it corrupts:**
  1. New installs default to English.
  2. The user taps "Onions" in Lager → Fridge. `{name:"Onions"}` is stored.
  3. They add a recipe with "2 Zwiebeln" to the list. The onions are put on the list anyway.
  4. A user who switches DE→EN and taps the same tile gets a second fridge row ("Zwiebeln" + "Onions"), because `addFridgeItem` dedupes on the raw name.
  This is a regression from #194: before it, tiles always stored the German `it.name`. The pantry was done right on purpose (`lager/logic.js:21-23`: "Gespeichert bleibt der deutsche Name, damit getInStockNames() weiter deutsche Rezeptzeilen trifft"). The fridge path does the opposite.
- **Proof (E1):** fridge `Onions`/`Garlic`/`Milk`/`Eggs`/`Tomatoes` vs lines `2 Zwiebeln`/`2 Zehen Knoblauch`/`200 ml Milch`/`3 Eier`/`400 g Tomaten` → `needsBuying: true` for all five. Control: fridge `Zwiebeln` → `false`. `addFridgeItem([{name:"Zwiebeln"}], "Onions").length` → `2`.
- **Guard (not applied):** store `it.name` (German) in `data-name` for fridge tiles and show `catName` only as the label (the same pattern as `pantryLabel`). Map the fridge list's display through `catName` too. Test: in EN, tap the "Onions" tile; expect `getInStockNames` to include "Zwiebeln" and `needsBuying("2 Zwiebeln")` to be false. Effort S.
- **Confirm on a device:** set the language to English → Lager → Fridge → tap Onions → open a recipe with Zwiebeln → add it to the list → onions appear.

### DG-27 [P2] English shopping tiles write translated `name` without `nameDe`; two catalog items fold wrongly or not at all · confidence: high · evidence: E1+E2
- **Asset at risk:** `einkaufsliste.json` (shared with a partner). Canonical-German rule and the `SCHEMA.md` list contract (`SCHEMA.md:319`: `nameDe` = German key "wenn `name` übersetzt ist").
- **Where:** `app/src/features/shopping/shopping.js:554,561` (`catItemHTML(catName(it, lang), …)`) → `shopping.js:578` `shopAdd(b.dataset.name, …)` → `shopping.js:119-125` (`addOne` with `{name, cat, icon}`, no `nameDe`). Identity bridge: `shopping/logic.js:111-117` (EN forms into `CANON`, built with `enForms`, `catalog.js:277`) vs `sameKey` (`logic.js:123-126`, built with `baseName`).
- **How it corrupts:**
  1. An English device writes `{name:"Onions"}` into the shared file. A German partner then sees English rows.
  2. Identity is held only by the `CANON` bridge, which works for 133/137 items. Two items break it:
     - **"Whole-grain bread" never folds with "Vollkornbrot".** `enForms` turns `-` into a space, but `sameKey` keeps it, so the keys are `whole-grain bread` vs `vollkornbrot`. Two devices adding it give two live rows, forever: a FR-01-type duplicate.
     - **"Pasta (fusilli)" folds into "Pasta".** `baseName` drops the bracket. In German, "Nudeln (Fusilli)" and "Pasta" stay separate rows, so the merge behaves differently by language.
  3. Which name survives a cross-language fold depends on the smaller id (`listMerge.js:113`), so a German row can be replaced by its English twin.
- **Proof (E1):** `foldSameItems([Onions, Zwiebeln])` → one live row `Onions×2` (the bridge works). `sameKey("Whole-grain bread")` = `whole-grain bread`, `sameKey("Vollkornbrot")` = `vollkornbrot`. `foldSameItems` leaves 2 live rows, and `findSame([Vollkornbrot], "Whole-grain bread")` → false. `foldSameItems([Pasta (fusilli), Pasta])` → 1 live row. German baseline `[Nudeln (Fusilli), Pasta]` → 2 rows. Catalog sweep: EN≠DE key for `Apfel→Apples` (resolves to `Äpfel`, harmless), `Nudeln (Fusilli)`, `Sojasoße→Soy sauce` (resolves to `Sojasauce`, a separate German item already), `Vollkornbrot`.
- **Guard (not applied):** have tiles pass the German `it.name` as `name` (or as `nameDe`, as `aggregateIngredients` does for recipes) and show `catName` only as the label. Then nothing translated is stored, and identity no longer depends on `CANON`. If English stays stored, normalise `sameKey`/`CANON` with the same `wordsOf` rule, and add a test that `sameKey(it.en) === sameKey(it.name)` for every catalog item. That test fails today on 4 items. Effort S.

### DG-28 [P2] The amount field silently drops or truncates what the user typed · confidence: high · evidence: E1
- **Asset at risk:** recipe `ingredients[]` in `rezepte.json` (user-entered content).
- **Where:** `app/src/ui/ingredientRows.js:92` (raw text kept) → `:36` `composeLine` → `app/src/data/ingredientLine.js:10-15` `toNumber` (`parseFloat`; invalid → `null` → amount omitted, `:39-45`).
- **How it corrupts:** the user types an amount in the new Amount field and saves. There is no validation message.
  - `1/2` → `1`
  - `2-3` / `2–3` → `2` (the range is lost)
  - `1.000` → `1`
  - `½`, `ca. 2`, `abc`, `0` → amount dropped entirely (`"g Zwiebel"`, `"TL Zwiebel"`, `"Zwiebel"`)
  The mangled line is what gets persisted and synced. The detail view shows it afterwards, so the loss is visible but not flagged. Existing lines are safe: they round-trip exactly, and an existing range keeps its hidden `amountMax` unless the new amount exceeds it.
- **Proof (E1):** probe table of `lineFromRow({amount:a, unit:u, name:"Zwiebel"})` for 13 inputs × 3 units, including `"1/2"/- → "1 Zwiebel"`, `"½"/g → "g Zwiebel"`, `"2–3"/TL → "2 TL Zwiebel"`. `test-ingredient-rows.js` (5 tests) has no invalid-amount case.
- **Guard (not applied):** if the amount does not parse completely (accept `½ ¼ ¾`, `a/b`, `a–b` → `amountMax`), keep the row as free text `"<amount> <unit> <name>"` or block Save with a field error. Never drop the input. Test: `"1/2"`, `"2-3"`, `"½"` either round-trip or are kept verbatim. Effort S.

## Checked and refuted
- **The new row editor rewrites unchanged lines, so every form save silently forks base recipes (DG-25 amplified)** (E1): refuted. 839/839 snapshot lines give `lineFromRow(rowFromLine(l)) === l` in both `de` and `en` (169 stay free text). `splitLineParts` only splits when compose(split) is identical (`ingredientLine.js:57-68`). All 18 unit ids round-trip through the select.
- **Type-ahead writes the English ingredient name into `recipesDe`** (E1): refuted for picks. `lineFromRow` maps a picked EN name back to `names.de` (`ingredientRows.js:34-35`): `2 onion` (picked) → `2 Zwiebel`. A typed, unpicked EN name stays English. That is user free text, exactly as with the old list editor, so it is not a regression.
- **The domain switch orphans local data through renamed storage** (E2): refuted. The DB name and cache prefix are unchanged and test-enforced. The new origin starting empty is the known, documented R13 path, covered by the move file. The language is carried, so migrated users are not flipped to English.
- **The `v2/add.html` stub loses the friends-link token** (E2): refuted. `location.replace("../app/add.html" + location.search + location.hash)` (`v2/add.html:11`) keeps the hash, and the token never reaches a server.
- **Recipe "2 Zwiebeln" merged into an English "Onions" row loses the amount** (E1): the result `Onions|amount undefined|qty 3` is identical to the German baseline `Zwiebeln|undefined|3`. This is the existing `mergeQuantity` rule, not new.
- **Pantry stores English** (E1): refuted. `pantryLabel` is display only, and `getInStockNames(DEFAULT_PANTRY)` stays German (tested).

## Invariants verified clean
- **Round-trip fixed point:** the recipe schema, merge and sync code is unchanged since the last full probe (105 recipes, 0 diffs). The new form layer is identity on all 839 existing lines.
- **Canonical German (recipes):** no new persist path. The form still writes through `updateRecipe`/`addRecipe` on `recipesDe`.
- **List merge, tombstones, ids, friends inbox, Supabase:** byte-identical after the move (rename similarity 100%).
- **Storage isolation:** `koch-v2` DB and cache prefix, and own-prefix-only cache deletion (`sw.js:124-125`).

## Definition drift
- The agent file names `v2/…` paths, `decideSync.js` as the sync engine and a repo-root `rezepte.json`. The tree has `app/…`, `syncCore`/`syncRules`/`recipeMerge`, and `app/data/rezepte.snapshot.json`. `rezepte.seed.json` and the v1 root app were removed in a492e3e.

## Cross-lens notes
- → test-warden: missing tests for `sameKey(it.en) === sameKey(it.name)` over the whole catalog (DG-27), fridge tiles storing German (DG-26), and invalid amounts in the row editor (DG-28).
- → ux-curator: tiles in DE show singular stem names after a pick (`2 Zwiebel`). This is grammar only.

## Summary
- P0: 0 · P1: 1 new (DG-26) · P2: 2 new (DG-27, DG-28) + 1 carried (DG-25) · P3: 2 carried (DG-20, DG-23).
- Most valuable item: DG-26. Fridge tiles must store the German name, as the pantry already does. Otherwise English users' stock deduction silently stops working.

## Verdict
**Trustworthy, no P0.** `rezepte.json`, list sync and the friends inbox are unchanged and intact. #194 reintroduced translated names into stored local and list data (DG-26 P1, DG-27 P2), and the new amount field can silently mangle input (DG-28 P2). All three are S-sized fixes.
