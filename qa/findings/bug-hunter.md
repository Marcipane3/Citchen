# Bug-Hunter — findings (2026-12-16T08:30:00Z)
_Build 2026-12-05-v2.22 · CACHE koch-v2.22-1 · tests 876/876 · HEAD af56989 · mode DELTA (origin/main..HEAD, branch release-bump/3.0-a1-r2 = origin/next)_

## Δ since origin/main
The previous guard pass covered origin/main..3e99373. New since then (8 commits): 86592dd #226 (fridge tiles store German name, BH-22),
20c0b3e #184 (cook-mode chips reconcile, BH-20), 702bc73 #175 AR-16 (`ing` master id as the same-row key), bad3f8f #227 (typed fractions/ranges,
BH-23), af56989 #228 (EN shopping tiles write `nameDe`), plus e2e-only commits (#218–#221). Working tree clean.
Changed app files, all hunted: `data/ingredientLine.js`, `data/listFile.js`, `features/cooking/{chips,cooking}.js`, `features/lager/{lager,logic}.js`,
`features/shopping/{listMerge,logic,shopping}.js`, `sw.js` (adds `chips.js` to SHELL).
Importers checked: `findSame` (`friendMerge.js:44`, `shopping.js:215,536,577`), `addOne` (`shopping.js:122`), `foldSameItems` (sync `itemMerge`),
`getItemIndex` → `addRecipesToList` (`shopping.js:151`), `germanFridgeName`/`getInStockNames` (`data/lager.js` → `shopping.js:150`).

New: P0 0 · P1 0 · P2 2 · P3 0.

## Field reports
FR-01 (Ingwer): re-probed against the new identity code (`q6.mjs`). EN "Ginger" tile + recipe line "1 Stück Ingwer 🛒" via `aggregateIngredients`
(with the master index) → `mergeItems` → **one row** (`nameDe: "Ingwer"`, `ing: "ginger"`, badge 2); `foldSameItems` keeps 1. Fridge "Ingwer" (or a
tap on the EN "Ginger" tile, now stored German) → the 🛒 line is skipped (0 items). T5/T6 hold in both languages. Still waiting for Marcel's device check.
BH-25 below is a new duplicate-row path of the FR-01 kind, but only for English **free text / friend suggestions**, not for tiles or recipes.

## Status of previous findings
| ID | Title | Status | Note |
|---|---|---|---|
| BH-01 | Offline edit silently dropped by LWW | ✅ fixed | 9019e8c (v2.7), unchanged |
| BH-02 | Match "Nochmal" shows recipes you already matched | ⏳ still open | `app/src/features/match/match.js:120` shuffles all `state.recipes`; `:91` filters. P3 · E2 · S |
| BH-03 | Pager / scaler stops running step timers | ✅ fixed | e9b2b9b (#64), unchanged |
| BH-04 … BH-11 | Shopping identity / merge / horizon | ✅ fixed | 41e5ea0 / 2eab1bb; re-probed with AR-16 (see FR-01) |
| BH-12 | Whole-cookbook import doubles the base recipes | ✅ fixed | 2b27980, unchanged |
| BH-13 | Import accepts any `version` | ✅ fixed | 6dd0c52, unchanged |
| BH-14 | Assistant `schemaFail` shows raw German validator text | ⏳ still open | `app/src/features/assistant/assistant.js:219`, `:262`. P3 · E2 · S |
| BH-15 | Export: no download fallback | ✅ fixed | 653dcb9, unchanged |
| BH-16 | Lost Drive ack + later edit → fork | ✅ fixed | #90 / #176, unchanged |
| BH-17 | Lost ack drops another device's ♥/rating/cooked/photo | ✅ fixed | 4e1913b (#130), unchanged |
| BH-18 | After the move, own rows labelled "from another device" | ✅ fixed | cc249fd (#174), unchanged |
| BH-19 | `nutrition-outliers` marks every recipe "no number" | ✅ fixed | c1cf565 (#183), unchanged |
| BH-20 | Cook-mode timer chips rebuilt every second; tap can be lost | ✅ fixed | 20c0b3e (#184): `features/cooking/chips.js` reconciles by key, `cooking.js:124` keeps `<button>`s; click delegated on the box (`cooking.js:270`) |
| BH-21 | Step timer reads "2 Hähnchenbrüste" as 2 hours | ⏳ still open | `app/src/data/derive.js:16` unchanged. P2 · E1 · S |
| BH-22 | EN fridge tile no longer keeps the recipe ingredient off the list | ✅ fixed | 86592dd (#226): `lager.js:163` stores `it.name`; `lager/logic.js:82-87` `germanFridgeName`, `:133` used in `getInStockNames` |
| BH-23 | Typed "1/2", "½", "2-3" saved wrong or dropped | ✅ fixed | bad3f8f (#227): `ingredientLine.js:17-38`. Probe `q5.mjs`: "1/2"→"½ TL Salz", "2-3"→"2-3 TL Salz", "ca. 2"→"ca. 2 TL Salz" |
| BH-24 | "Ginger" tap with "Ingwer" in fridge adds a second row | ✅ fixed | 86592dd: `addFridgeItem` dedups via `sameFridgeName` (`lager/logic.js:103-107`) |

## New findings

### BH-25 [P2] English app: free text or a friend suggestion for an item already on the list from a recipe makes a second row · confidence: high · evidence: E1
- **Where:** `app/src/features/shopping/logic.js:137` (`byName` now compares only `x.nameDe` when a row has one, #228) ← `shopping.js:215-216`
  (free text: `findSame(live(), v)` / `shopAdd(v, …)` without `nameDe`) and `friendMerge.js:44` (`findSame(out, name)`); not healed by
  `listMerge.js:107-121` (`foldSameItems` folds an `ing`-less row only into an `ing` group whose member has the same `sameKey(nameDe || name)`).
- **What breaks:** English app, "Add to list" on a recipe with "2 Süßkartoffeln 🛒" → row "2 sweet potatoes" (`nameDe: "Süßkartoffeln"`). Then type
  "sweet potatoes" in the free-text field (or a friend in the English app suggests it) → a second row "sweet potatoes" instead of 3 on the first.
  Before #228 the display name also matched (`sameKey(x.name) === k`). Affects every recipe ingredient whose English name is not a catalog `en`
  form (probe: 92 distinct names across the base recipes, e.g. sweet potatoes, chickpeas, garlic cloves, ripe bananas, piece of ginger).
- **Why:** #228 dropped the display-name match on purpose so EN tiles that collapse to one key ("Pasta" vs "Pasta (fusilli)") stay separate.
  That is right for tile taps (they now carry `nameDe`), but free text and friend items have no German name, so their only bridge to a translated
  recipe row was that display-name match.
- **Proof:** `q3.mjs` (scratchpad): old vs new `findSame` over the EN display rows of all base recipes → 92 names lost. Flow:
  ```
  after free-text: [ '2 sweet potatoes', 'sweet potatoes' ]  fold: [ '2 sweet potatoes', 'sweet potatoes' ]
  ```
- **Fix:** in `findSame`, keep the `nameDe`-only rule when the caller passes a German name (tiles, recipes), but for free text/friend input
  (no `nameDe` given) also accept `sameKey(x.name) === k`; e.g. a third parameter / option `{ display: true }` from `shopping.js:215` and `friendMerge.js:44`.
- **Regression test:** `test-shopping-identity.js` "#228: English free text joins the translated recipe row": recipe row `{name:"sweet potatoes",
  nameDe:"Süßkartoffeln", amount:2}` → `addOne(items, {name:"sweet potatoes"})` → 1 live row; and the existing "Pasta"/"Nudeln (Fusilli)" tile test still gives 2.
- **Effort:** S

### BH-26 [P2] AR-16: "passierte Tomaten" and "Tomaten" now become one list row (passata vanishes into tomatoes) · confidence: high · evidence: E1
- **Where:** `app/src/features/shopping/logic.js:280-281` (`ingOf(name, index)` → key `"ing:" + ing`) → `logic.js:144-148` `ingOf` →
  `data/ingredientMatch.js:76-85` `findName` (unanchored: the longest known name *anywhere* in the line, so "passierte Tomaten" → `tomato`);
  same id then joins rows in `mergeItems` (`logic.js:321`, `findSame` by `ing` first) and in `foldSameItems` (`listMerge.js:107`).
- **What breaks:** add two recipes (or one recipe) with "400 g passierte Tomaten 🛒" and "3 Tomaten 🛒" → one row **"400g + 3 passierte Tomaten"**
  (or "3 + 400g Tomaten" when added one after another). The shopper buys either no passata or no fresh tomatoes. Same for "getrocknete Tomaten"
  → `tomato`, "Puderzucker + Zitronensaft" → `powdered-sugar`, and any "<adjective> <master name>" the master file does not list as its own item.
  `test-shopping-identity.js:68` still asserts `sameKey("passierte Tomaten") !== sameKey("Tomaten")`, but the list no longer uses `sameKey` when the
  index matches. The base recipes contain no such pair (27 `ing` groups with >1 distinct name, all harmless: "rote Zwiebeln"/"Zwiebeln",
  "reife Bananen"/"Bananen" …), so it needs own/captured recipes, where "passierte Tomaten" is common in German cooking. P1 if Marcel's Drive cookbook has one.
- **Why:** `matchLine` was built for nutrition (where "passierte Tomaten ≈ tomato" is a good estimate); AR-16 reuses it as a shopping identity, where a
  qualifier word changes the product.
- **Proof:** `q1.mjs` / `q2.mjs` (scratchpad), real `app/data/ingredients.json` index:
  ```
  passierte Tomaten -> tomato     getrocknete Tomaten -> tomato     gehackte Tomaten -> tomatoes-canned
  with index: [ '400g + 3 passierte Tomaten' ]
  no index  : [ '400g passierte Tomaten', '3 Tomaten' ]
  sequential: [ '3 + 400g Tomaten' ]
  ```
- **Fix:** use the `ing` key only when the matched name covers the whole head of the line (anchored and to the end, ignoring notes after a comma/bracket),
  otherwise fall back to `sameKey`; or require `sameKey` agreement in addition to the `ing`. Optionally add "passierte Tomaten" to the master file.
- **Regression test:** `test-shopping-identity.js` "AR-16: a qualifier word keeps its own row": `aggregateIngredients([{ingredients:["400 g passierte Tomaten 🛒"]},
  {ingredients:["3 Tomaten 🛒"]}], {index})` → 2 items; "rote Zwiebeln" + "Zwiebeln" may stay 1 (document the chosen rule).
- **Effort:** S–M

## Checked and refuted
- **`germanFridgeName` renames a German tile to another item** (first `en` hit wins): refuted (E1, `q4.mjs`). Only "Apples"→"Äpfel" and "Soy sauce"→"Sojasauce"
  differ from their tile, both deliberate twins; no German name equals another item's English name ("Pasta" stays "Pasta").
- **`foldSameItems` with `ing` is non-deterministic across devices / ping-pongs:** refuted (E2). Groups sorted (`listMerge.js:113`), smallest key wins,
  survivor's `ing` is the smallest of the folded ones (`:127-130`); a folded group has one row, so the next sync does nothing.
- **Old builds choke on the new `ing` field:** refuted (E2). Additive; `sanitizeItem` only drops a non-string/over-long `ing` (`listFile.js:58`).
- **`ingOf` crashes before the master file loads:** refuted (E2). `getItemIndex()` is `null` until `app.js:79`; `ingOf` returns `undefined`, the key falls back to `sameKey`.
- **Chip reconcile loses the click handler or order:** refuted (E2). Handler delegated on `.timer-chips` (`cooking.js:270`); `reconcileChips` re-inserts in list order.
- **Typed amount "0" dropped silently** (`ingredientLine.js:28-38`): true but meaningless input; not filed.

## Verified clean
- Tile taps in EN and DE give one row for every catalog item (`#228` tests, re-probed); badge uses the same `nameDe || name` rule as `shopAdd`.
- `chips.js` is in `SHELL` (`app/sw.js:69`). Suite 876/876 green.

## Definition drift
Agent file still uses `v2/` paths (app is in `app/`), names `decideSync.js` (recipe sync is `syncCore.js` + `syncRules.js` + `recipeMerge.js`), and points
probes at `rezepte.json` in the repo root (use `app/data/rezepte.snapshot.json`). Branch is a release bump but `BUILD`/`CACHE` still read v2.22 (release-captain's lens).

## Cross-lens notes
- → test-warden: no test for free text / friend item joining a translated recipe row (BH-25); no "qualifier keeps its own row" test with the index (BH-26);
  BH-21's negative German cases still missing in `test-derive.js`.
- → data-guardian: AR-16 makes the nutrition matcher a list identity; `ing` is now persisted in `einkaufsliste.json` rows (additive).

## Summary
P0 0 · P1 0 · P2 2 (BH-25, BH-26) · P3 0 new. Fixed since last pass: BH-20, BH-22, BH-23, BH-24. Still open: BH-21 (P2), BH-02, BH-14 (P3).
**No new P0/P1.** Most valuable item: BH-26. Since AR-16, "passierte Tomaten" and "Tomaten" from your own recipes end up as one shopping row,
so one of the two doesn't get bought. Small fix in the list key rule.
