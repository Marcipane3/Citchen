# Data-Guardian — findings (2026-12-16T00:00Z)
_Build 2026-12-05-v2.22 · CACHE koch-v2.22-1 · tests 876/876 · HEAD af56989 (`release-bump/3.0-a1-r2` = `origin/next`) · mode DELTA (`git diff -M origin/main..HEAD`; new since the last guard pass 3e99373: #226/#231 fridge German, #175/#235 AR-16 `ing` same-row key, #227/#240 amount parsing, #228/#241 tile `nameDe`, #184/#232 cook chips, e2e EN #233/#234/#238)_

How I tested: node probes in the session scratchpad (outside the repo) importing the real `app/src/features/shopping/{logic,listMerge,friendMerge}.js`, `features/lager/logic.js`, `data/{ingredientLine,listFile,catalog,ingredientMatch}.js`, `ui/ingredientRows.js`, run against `app/data/rezepte.snapshot.json` and `app/data/ingredients.json`. No Drive, Supabase or Anthropic call. No repo file written except this report.

## Delta in my lens
- `data/listFile.js:57-58`: new optional list field `ing` (string ≤ 80). It is additive. The old build on `main` keeps unknown fields (`sanitizeItem` comment "Unbekannte Felder bleiben erhalten"), so mixed versions do not strip it.
- `SCHEMA.md:322,341-343` documents `ing` and the fold rule. The contract matches the code.
- `shopping/logic.js:130-148`: `findSame(items, name, ing)` and `ingOf` (exactly one matcher hit). `aggregateIngredients` keys on `ing:` first (`logic.js:280-281`). `listMerge.js:107-131`: the fold groups by `ing`, rows without `ing` join an `ing` group by name, and the survivor inherits the smallest `ing`.
- #228: tiles pass `name` (shown) plus `nameDe` (German) (`shopping.js:119-123,554,561,577-578`; `logic.js:208-219`). `findSame` now matches by `nameDe` only when it is present (`logic.js:137`).
- #226: fridge tiles store `it.name` (`lager.js:163`), `germanFridgeName`/`fridgeLabel`/`sameFridgeName` (`lager/logic.js:81-118`), `getInStockNames` maps old English rows (`lager/logic.js:130-135`).
- #227: `parseAmount` + `verbatimAmount` (`data/ingredientLine.js:10-38,60,70-71`).

## Field reports
FR-01 (duplicates/ghosts): AR-16 folds more rows (150 → 111 rows when all 105 snapshot recipes go on the list together, E1). That reduces FR-01-type duplicates, but it adds two new identity edges: DG-29 (too-eager fold) and DG-30 (same name but different `ing` never folds). #228 removes the Vollkornbrot duplicate. No change to tombstones, LWW or the friends inbox, so DG-23 (P3) is still the only known ghost path.

## Status of previous findings
| ID | Title | Status | Note |
|----|-------|--------|------|
| DG-01…DG-19, DG-22, DG-24 | (see earlier reports) | ✅ fixed | Code paths unchanged. |
| DG-20 | Import writes unchecked `items` sub-fields | ⏳ still open, P3 | `recipeImport.js` unchanged. |
| DG-23 | Move import drops `listMeta.syncedFile` | ⏳ still open, P3 | `moveFile.js` unchanged in this delta. |
| DG-25 | Stale edit form reverts a Drive edit and forks the recipe | ⏳ still open, P2 | `form.js` unchanged in this delta. |
| DG-26 | English fridge tiles store English names | ✅ fixed (86592dd) | E1: `addFridgeItem([], "Onions")` → `{name:"Zwiebeln"}`. `needsBuying("2 Zwiebeln", inStock)` → `false`. Old English row + "Zwiebeln" → 1 row, migrated to German. No catalog `en` equals another item's German name (0 collisions), so `germanFridgeName` cannot rename a German entry. |
| DG-27 | English tiles write translated `name` without `nameDe` | ✅ fixed (af56989) | E1: EN "Whole-grain bread" + DE "Vollkornbrot" via `addOne` → 1 row `Whole-grain bread/Vollkornbrot ×2`. Legacy EN-only rows fold too (`sameKey` now also tries the punctuation-normalised form, `logic.js:126`). "Pasta (fusilli)/Nudeln (Fusilli)" + "Pasta" → 2 rows, the same as German. Remaining `sameKey(en)≠sameKey(de)`: Apfel→Äpfel and Sojasoße→Sojasauce. These are harmless sibling German items, and tiles now use `nameDe`. |
| DG-28 | Amount field drops or truncates input | ✅ fixed (bad3f8f), one P3 residual (DG-32) | E1: `1/2`→`½`/`0,5g`, `2-3`/`2–3`/`ca. 2`/`abc` kept verbatim, `1 ½`→`1,5g`. Residual: `1.000` → `1`. |

## New findings

### DG-29 [P2] AR-16 folds compound and alternative lines into one ingredient; "Puderzucker + Zitronensaft" loses the lemon juice · confidence: high · evidence: E1
- **Asset at risk:** `einkaufsliste.json` content (shared with the partner). Persisted through `foldSameItems` too.
- **Where:** `app/src/features/shopping/logic.js:144-147` (`ingOf`: one matcher hit is enough, even if the line names two things) → `logic.js:280-281` (key `ing:`) and `listMerge.js:107` (fold by `ing`). The survivor keeps the first row's name.
- **How it corrupts:** two recipes on the list, one with "50 g Puderzucker" and one with "2 EL Puderzucker + Zitronensaft". Before AR-16 these were 2 rows. Now there is 1 row, "Puderzucker 50 g + 2 EL", and Zitronensaft disappears from the list. The same mechanism also gives:
  - "aktiver Sauerteig-Starter 100 g" + "Sauerteig-Discard 50 g" → "aktiver Sauerteig-Starter 150 g"
  - "Zartbitterschokolade" + "Schokostückchen" summed to 300 g
  - "X oder Y" alternatives (Zucker oder Honig, Apfel oder Banane, Rosmarin oder Paprikapulver, Mandeln oder Schokostückchen) collapse into X
  The alternatives are arguably acceptable. Silently dropping a second ingredient is not.
- **Proof (E1):** `aggregateIngredients([r1:"50 g Puderzucker", r2:"2 EL Puderzucker + Zitronensaft"])`: old → `Puderzucker 50g || Puderzucker + Zitronensaft 2EL`. With the index → `Puderzucker#powdered-sugar 50g +[{2,EL}]`. Snapshot-wide: 27 of 97 `ing` ids collect more than one distinct name, and 39 former row labels vanish. Most of these are correct (Ei/Eier, Knoblauchzehe/n, Aubergine/n).
- **Guard (not applied):** only set `ing` when the base name contains no second ingredient (no `+`, ` und `, ` oder `, `/`), or when the matched span covers the whole base name. Test: `"Puderzucker + Zitronensaft"` gets no `ing` and stays its own row. Effort S.

### DG-30 [P3] Same name but different `ing` never folds: a permanent duplicate across app versions · confidence: med · evidence: E1
- **Asset at risk:** `einkaufsliste.json` (FR-01 class).
- **Where:** `app/src/features/shopping/listMerge.js:107,113-121`. Rows that carry an `ing` group only by `ing`, and name equality is used only for rows without `ing`.
- **How it corrupts:** two devices with different `ingredients.json` versions (an SW cache lag, or a master entry added that changes the unique match for a name) each add the same recipe offline. The file then holds `Brot#bread` and `Brot#bread-v2`. The fold leaves 2 live "Brot" rows forever. Before AR-16 the name alone would have folded them. `mergeItems` on one device is fine (it falls back to the live name match, `logic.js:139-140`). Only the cross-device fold is affected. Ids in the master have been stable so far (0 removed since the first batch), so this is latent.
- **Proof (E1):** `foldSameItems([{id:a,name:Brot,ing:bread},{id:b,name:Brot,ing:bread-v2}])` → 2 live rows.
- **Guard (not applied):** union groups when either `ing` or `sameKey(nameDe||name)` matches (a union-find over both keys). Test: the case above folds into 1. Effort S.

### DG-31 [P3] English app: typing (or a friend sending) the shown name of a non-catalog recipe row adds a second row · confidence: high · evidence: E1
- **Asset at risk:** `einkaufsliste.json`.
- **Where:** `app/src/features/shopping/logic.js:137`. #228 narrowed `byName` to `nameDe` when present. `main` also matched `sameKey(x.name)` (`origin/main:v2/src/features/shopping/logic.js:125`).
- **How it corrupts:** the list has the recipe row `{name:"smoked paprika", nameDe:"geräuchertes Paprikapulver"}`. The user types "smoked paprika", or a friend sends it via `add.html`. The result is 2 rows that both display "smoked paprika" and never fold (`sameKey` differs). Catalog items are fine because `CANON` bridges them (chickpeas, coconut milk: 1 row).
- **Proof (E1):** `addOne(items,{name:"smoked paprika"})` → 2 live rows. `applyFriendItems` → 2 live rows. Same probe on `chickpeas`/`coconut milk`/`feta` → 1.
- **Guard (not applied):** for an untranslated incoming name (no `nameDe`), also match `sameKey(x.name)`. Keep `nameDe`-only matching for tile adds that carry `nameDe`. Effort S.

### DG-32 [P3] Amount "1.000" is still read as 1 (DG-28 residual) · confidence: high · evidence: E1
- **Asset at risk:** recipe `ingredients[]` in `rezepte.json`.
- **Where:** `app/src/data/ingredientLine.js:12` (`PLAIN = /^\d+(?:[.,]\d+)?$/`), then `parseFloat("1.000")` at `:22`.
- **How it corrupts:** a German user types "1.000" with g (thousands separator) and the line is saved as `1g Mehl`, 1000× too small, with no message. Rare, because most people write "1000" or "1 kg".
- **Proof (E1):** `composeLine({amount:"1.000",unit:"g",name:"Zwiebel"})` → `"1g Zwiebel"`.
- **Guard (not applied):** treat `^\d{1,3}(\.\d{3})+$` as thousands, or keep it verbatim. Effort S.

## Checked and refuted
- **`ing` is stripped or mangled on the Drive round trip** (E1): refuted. `sanitizeItem` keeps `ing:"garlic"` and drops non-strings and values over 80 characters. `mergeList` carries it. The old `main` build keeps unknown fields.
- **The new fold is not idempotent, or depends on the device** (E1): refuted. Fold(fold(x)) = fold(x) on a mixed `ing`/no-`ing` case. Grouping uses only stored fields, never the local index.
- **The editor rewrites existing lines after #227** (E1): refuted. 1678/1678 snapshot lines (de+en) give `lineFromRow(rowFromLine(l)) === l`.
- **`germanFridgeName` renames a German fridge entry to another item** (E1): refuted. No catalog `en` equals another item's German name. Duplicate `en` only for Äpfel/Apfel and Sojasauce/Sojasoße. Those resolve to the first German sibling, which is harmless.
- **Tile rows now store English as `name`, violating canonical German** (E2): refuted. `nameDe` carries the German key per `SCHEMA.md:319`, the same pattern as recipe rows.

## Invariants verified clean
- Recipe schema, merge, sync, `db.js`, `syncCore`/`syncRules`, `friendInbox`, Supabase: unchanged since the last full probe. No new persist path for recipes.
- List contract drift: `SCHEMA.md` describes `ing` and the fold rule as the code implements them.
- Fridge/pantry store German. T6 deduction works in EN.

## Definition drift
- The agent file still names `v2/…` paths, `decideSync.js` and a repo-root `rezepte.json`. The tree has `app/…`, `syncCore`/`syncRules`, and `app/data/rezepte.snapshot.json`.

## Cross-lens notes
- → test-warden: there is no test that a compound line ("A + B") keeps its own row (DG-29), that same name with different `ing` folds (DG-30), that an EN free-text add folds with a translated non-catalog row (DG-31), or for `"1.000"` (DG-32).

## Summary
New: P0 0 · P1 0 · P2 1 (DG-29) · P3 3 (DG-30, DG-31, DG-32). DG-26, DG-27 and DG-28 are verified fixed (DG-28 with the residual filed as DG-32). Most valuable: DG-29, because AR-16 silently drops the second ingredient of compound lines from the shopping list.

## Verdict
Trustworthy for release. There is no data-loss path in recipes or sync, and the new list identity has only edge-case mis-folds (DG-29 P2).
