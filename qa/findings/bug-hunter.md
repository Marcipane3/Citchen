# Bug-Hunter — findings (2026-12-12T00:00:00Z)
_Build 2026-12-05-v2.22 · CACHE koch-v2.22-1 · tests 844/844 · HEAD 3e99373 · mode DELTA (origin/main..HEAD, branch release-bump/3.0-a1 = origin/next)_

## Δ since origin/main
15 commits (a492e3e domain switch v2/ → app/ + CSP, 9c2c02c privacy page, d2abd6a pendingBase tests, 53de8e5 #163 ingredient rows,
23e6840 #194 EN catalog/aisles/staples, 3e99373 #218 e2e EN). Working tree clean. Most of `app/` is a pure rename (R100). Files with real
content changes, all hunted: `data/catalog.js`, `features/shopping/{logic,shopping}.js`, `features/lager/{logic,lager}.js`,
`ui/ingredientRows.js` (new), `features/cookbook/form.js`, `ui/sheet.js`, `app/index.html` + `app/add.html` (CSP), `v2/index.html` +
`v2/add.html` (redirect stubs), comment-only changes in `drive.js`, `ingredients.js`, `moveFile.js`.
Importers checked: `catName`/`catTiles`/`sectionLabel` (only `shopping.js`, `lager.js`, `logic.js`), `makeIngredientEditor` (only `form.js:87`),
`getInStock` → `addRecipesToList` (`shopping.js:150`) and `settings.getStaples` (`settings.js:81`).

New: P0 0 · P1 1 · P2 1 · P3 1.

## Field reports
FR-01 (Ingwer): the list identity code changed only additively (`logic.js:111-117` maps English catalog names onto the German `sameKey`).
Probe: an EN "Ginger" tile row plus the recipe line "1 Stück Ingwer 🛒" via `aggregateIngredients` → `mergeItems` gives one row (`Ginger/2`),
no duplicate. But BH-22 below reopens the "Lager beats 🛒" half of the FR-01 fix (T6) for the English app: a ginger in the fridge no longer
keeps "Ingwer" off the list. Status otherwise unchanged: waiting for Marcel's device check.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| BH-01 | Offline edit silently dropped by LWW | ✅ fixed | 9019e8c (v2.7), unchanged |
| BH-02 | Match "Nochmal" shows recipes you already matched | ⏳ still open | `app/src/features/match/match.js:120` still shuffles all `state.recipes`; `:91` filters. P3 · E2 · S |
| BH-03 | Pager / scaler stops running step timers | ✅ fixed | e9b2b9b (#64), unchanged |
| BH-04 … BH-11 | Shopping identity / merge / horizon | ✅ fixed | 41e5ea0 / 2eab1bb; but see BH-22 (T6 in English) |
| BH-12 | Whole-cookbook import doubles the base recipes | ✅ fixed | 2b27980, unchanged |
| BH-13 | Import accepts any `version` | ✅ fixed | 6dd0c52, unchanged |
| BH-14 | Assistant `schemaFail` shows raw German validator text | ⏳ still open | `app/src/features/assistant/assistant.js:219`, `:262`. P3 · E2 · S |
| BH-15 | Export: no download fallback | ✅ fixed | 653dcb9, unchanged |
| BH-16 | Lost Drive ack + later edit → fork | ✅ fixed | #90 / #176, unchanged |
| BH-17 | Lost ack drops another device's ♥/rating/cooked/photo | ✅ fixed | 4e1913b (#130), unchanged |
| BH-18 | After the move, own rows labelled "from another device" | ✅ fixed | cc249fd (#174), unchanged |
| BH-19 | `nutrition-outliers` marks every recipe "no number" | ✅ fixed | c1cf565 (#183), unchanged |
| BH-20 | Cook-mode timer chips rebuilt every second; tap can be lost | ⏳ still open | `app/src/features/cooking/cooking.js:119` `sig` still contains `m:ss`, `:122` `replaceChildren`. P3 · E2 · S |
| BH-21 | Step timer reads "2 Hähnchenbrüste" as 2 hours | ⏳ still open | `app/src/data/derive.js:16` unchanged (`/i` + `(?![a-z])`). P2 · E1 · S |

## New findings

### BH-22 [P1] English app: a fridge item from the Lager catalog no longer keeps the recipe ingredient off the list · confidence: high · evidence: E1
- **Where:** `app/src/features/lager/lager.js:162-164` (tile `data-name` = `catName(it, "en")`, e.g. "Ginger") → `lager.js:175`
  `addFridgeItem(fridge, b.dataset.name, …)` stores the English name → `app/src/data/lager.js:23-25` `getInStock` → `getInStockNames`
  (`features/lager/logic.js:107-111`) → `shopping.js:150` `addRecipesToList` → `aggregateIngredients` (`shopping/logic.js:255`) →
  `needsBuying` (`logic.js:72`) → `inStockMatch` (`logic.js:58-61`) compares the stock name word by word against the German recipe line.
  The same English name also goes into `settings.getStaples` (`settings.js:81-83`), which `matchesStaples` checks by substring (`logic.js:33-38`).
- **What breaks:** in the English app (the default for every new install, so everyone on the new `citchen.de` origin, which starts empty),
  tap "Ginger" in Lager → Catalog, then open a base recipe with "1 Stück Ingwer 🛒" → "Add to list": Ingwer is put on the list anyway.
  Before #194 the tile stored "Ingwer" and T6 ("Lager beats 🛒", part of the FR-01 fix) skipped it. Same for every catalog tile whose English
  name differs (Onions/Zwiebeln, Garlic/Knoblauch, Milk/Milch, …), and for recipes without markers via the staples path.
- **Why:** #194 made the Lager catalog store the *display* name, while recipe lines (base recipes, moved recipes, the German AI fridge scan at
  `lager.js:212-214`) stay German. The pantry chips were deliberately kept German (`logic.js:21-22` comment, `pantryLabel` for display only),
  the fridge tiles were not. `inStockMatch` has no English→German bridge (unlike `sameKey`, which got one at `shopping/logic.js:111-117`).
- **Proof:** probe `p1.mjs` (scratchpad):
  ```
  needsBuying 1 Stück Ingwer 🛒 [ 'Ginger' ] true     <- EN tile in fridge: still bought
  needsBuying 1 Stück Ingwer 🛒 [ 'Ingwer' ] false    <- DE tile (pre-#194 behaviour)
  needsBuying 2 Zwiebeln 🛒 [ 'Onions' ] true
  fridge [ 'Ingwer', 'Ginger' ]                        <- see BH-24
  ```
- **Fix:** either store the German catalog name for fridge tiles (`data-name="${esc(it.name)}"`, show `catName` only), like the pantry chips;
  or make `inStockMatch` also try the German twin of a catalog name (reuse the `CANON`/`sameKey` bridge). The first is smaller and matches
  the German AI scan output.
- **Regression test:** `test-catalog-en.js` "fridge tile in English still beats 🛒": fridge gets the name a tile tap stores in `en` for
  `Ingwer` → `needsBuying("1 Stück Ingwer 🛒", { recipeUsesMarkers: true, inStock: getInStockNames([], fridge) })` → `false`.
- **Effort:** S

### BH-23 [P2] Recipe form: "1/2", "½" or "2-3" typed into the new amount field is saved wrong or dropped · confidence: high · evidence: E1
- **Where:** `app/src/ui/ingredientRows.js:59` (amount `<input inputmode="decimal">`, free text) → `:31-37` `lineFromRow` →
  `app/src/data/ingredientLine.js:10-15` `toNumber` (`parseFloat` after `,`→`.`) → `:39-48` `composeLine`.
- **What breaks:** adding or editing an ingredient in structured mode (the default for new rows):
  amount "1/2" + TL + Salz is saved as **"1 TL Salz"** (double the amount); "1 1/2" → "1 TL Salz"; "2-3" or "2–3" → "2 TL Salz" (range lost);
  "½" or "ca. 2" → "TL Salz" (amount silently dropped). No warning; the row looks right until the recipe is reopened. Desktop keyboards and many
  Android keyboards offer "/" and "-" in this field; German recipes write "1/2 Zitrone" a lot.
- **Why:** `parseFloat` stops at the first non-number character and returns the prefix; `toNumber` returns `null` for "½". Ranges are only
  kept through `row.keep.amountMax` from an existing line, never parsed from what the user types.
- **Proof:** probe `p3.mjs` (scratchpad), `lineFromRow({amount, unit:"TL", name:"Salz"})`:
  ```
  "1/2" -> "1 TL Salz"   "½" -> "TL Salz"   "2-3" -> "2 TL Salz"   "2–3" -> "2 TL Salz"
  "1 1/2" -> "1 TL Salz" "ca. 2" -> "TL Salz"   "1,5" -> "1 ½ TL Salz" (ok)
  ```
  Round trip without edits is clean: 3356 snapshot lines (de/en/es/da), 680 shown as free text, 0 changed (probe `p2.mjs`).
- **Fix:** parse the amount field with the same rules as `parseIngredient` (fractions, "½", ranges into `amountMax`); if it still doesn't parse,
  keep the row as free text (`amount + " " + unit + " " + name`) instead of dropping the number.
- **Regression test:** `test-ingredient-rows.js` "lineFromRow: typed fractions and ranges": amount "1/2" → "½ TL Salz", "2-3" → "2–3 TL Salz",
  "½" → "½ TL Salz"; an unparsable amount ("ca. 2") → line contains "ca. 2".
- **Effort:** S

### BH-24 [P3] Lager: tapping "Ginger" while "Ingwer" is in the fridge adds a second fridge row · confidence: high · evidence: E1
- **Where:** `app/src/features/lager/lager.js:163` (`has = inFridge(shown) || inFridge(it.name)` → tile shows ✓) → `:175` `addFridgeItem`
  with the English name → `features/lager/logic.js:84` matches by exact normalized name only.
- **What breaks:** a German-era fridge item "Ingwer" shows the ✓ on the English "Ginger" tile; tapping it appends "Ginger" as a separate row.
- **Proof:** probe `p1.mjs`: `addFridgeItem([{name:"Ingwer"}], "Ginger")` → `[ 'Ingwer', 'Ginger' ]`.
- **Fix:** falls away with BH-22's first option (store `it.name`).
- **Regression test:** covered by the BH-22 test plus "tile tap on an item already in the fridge keeps one row".
- **Effort:** S

## Checked and refuted
- **EN names break catalog matching of German recipe lines (`ingMatchCat` English whole-word index):** refuted (E1). Old vs new `ingMatchCat`
  over all 839 German snapshot lines: 0 section changes.
- **EN form collides with a different German item in `CANON` (`shopping/logic.js:111-117`, first hit wins):** refuted (E1). Only 4 catalog items
  get a different key through their English name: Apfel→äpfel and Sojasoße→sojasauce (deliberate, the tiles are deduped by `catTiles`),
  Nudeln (Fusilli)→pasta (the "Pasta (fusilli)" tile merges into a Pasta row; harmless), and Vollkornbrot (see Verified clean note).
- **EN tile row and German recipe line make two rows:** refuted (E1, `p4.mjs`): "Ginger" row + `aggregateIngredients(["1 Stück Ingwer 🛒"])` →
  `mergeItems` → one row.
- **Ingredient editor rewrites existing lines on a save without changes (would flip base recipes to "own version", #142):** refuted (E1,
  `p2.mjs`): 0 of 3356 lines change; whitespace-only differences are trimmed as before.
- **Sheet Escape change (`sheet.js:47-50`) traps the sheet open:** refuted (E2). It only skips Escape while the focused element has
  `aria-expanded="true"`; `ingredientRows.js:74/77` reset it on close and blur. The only other `aria-expanded` element is capture's
  "unmatched" toggle (`capture.js:230`), which is not inside a sheet.
- **CSP blocks something the app uses:** refuted (E2). No inline handlers or inline scripts in `app/index.html`; `add.html`'s one inline
  script is pinned by hash and `test-csp.js:91-96` checks it; Google GIS/picker/Drive/Anthropic/Supabase hosts listed; `img-src https: blob: data:`.
  Only the developer Supabase switch (`supabase.js:16`, `localStorage koch.supabase`) would be blocked by `connect-src`; dev-only, not reported.
- **Old installed v2 PWA stays on the cached old app after the move (old `v2/sw.js` is gone, update check hits GitHub's 301):** known and
  decided in `docs/v3/adr/ADR-HOSTING-url-layout.md:56,221-223` (export window before the switch, no stub); not a code defect.

## Verified clean
- Ingredient editor round trip (`rowFromLine`/`lineFromRow`) on every snapshot line in all four languages; picked suggestions save the German
  master name (`ingredientRows.js:34-35`).
- `formatListAsText(items, lang)` and the aisle labels are display-only; stored `cat` stays the German section name.
- Redirect stubs `v2/index.html` / `v2/add.html` keep `?query` and `#hash` (friends-link token).
- Suite 844/844 green.
- Note, P3-level and not filed: "Whole-grain bread" (EN of Vollkornbrot) gets a key with a hyphen (`sameKey` keeps "-", `enForms` drops it),
  so an EN-tile row and a "Vollkornbrot" row do not merge; one catalog item, cosmetic.

## Definition drift
The agent file still uses `v2/` paths (app now in `app/`), names `decideSync.js` (recipe sync is `syncCore.js` + `syncRules.js` +
`recipeMerge.js`), and points field-report probes at `rezepte.json` in the repo root (gone; use `app/data/rezepte.snapshot.json`).

## Cross-lens notes
- → test-warden: `test-catalog-en.js` covers staples staying German but has no fridge-tile case (BH-22); `test-ingredient-rows.js` has no typed
  fraction/range case (BH-23); BH-21's negative German cases are still missing in `test-derive.js`.
- → data-guardian: #194 stores English item names in the shopping list and fridge (intended per the issue for the list). Recipes stay German until
  E2, so every name comparison between list/Lager and recipe lines needs a language bridge; `inStockMatch` has none.

## Summary
P0 0 · P1 1 (BH-22) · P2 1 (BH-23) · P3 1 (BH-24) new. Still open: BH-21 (P2), BH-02, BH-14, BH-20 (P3).
**One new P1, no new P0.** Most valuable item: BH-22. In the English app (the default on the new domain), a fridge item added from the Lager
catalog is stored in English and no longer stops the German recipe ingredient from going onto the list, which undoes part of the FR-01 (Ingwer)
fix. One-line fix in `lager.js`: store the German catalog name and show the English one.
