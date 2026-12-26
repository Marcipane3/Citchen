# 🍳 Koch — V2 Roadmap (v2.x)

> **Scope of this file:** every release on the **v2.x line**, from today until V3 launches and v2
> becomes the 30-day fallback. Features and the foundation V3 needs ship here.
> **Not here:** domain, Play Store, onboarding tour, default photos, clean-up, anything after
> v3.0 → see **[ROADMAP-V3.md](ROADMAP-V3.md)**. What to do next → **[ROADMAP.md](ROADMAP.md)**.
>
> Owner: Marcel · Maintained by Claude Code · **Last updated: 2026-12-24** (replan with Marcel: two
> releases a week, scope freeze **15 Dec**, P6 → v3.1, M1–M3 in, E3/QW-6/QW-7 → v3.x; dates in §2) ·
> Live: **v3.0-a1** (merged 20 Dec; carried #163 #184 #175 #133 #227) · v3.0-a2 prepared 24 Dec (carries #164 #208–#211 #217 #243–#247 #259 #261).

---

## 1. The boundary rule (V2 vs V3)

An item belongs to **V2** if it can ship on today's address and architecture **and** carries over
into V3 unchanged. It belongs to **V3** if it needs the new domain, the Play build, the clean-up,
or is explicitly scheduled after v3.0 by Marcel's answers (`docs/v3/03-QUESTIONS.md`).

After the **scope freeze (15 Dec 2026, moved from 31 Dec on 2026-11-18)** the V2 list does not grow with new features: new ideas go
to `ROADMAP-V3.md` tagged v3.x. Bug fixes always go to V2 as long as v2 is the live app.

**Markers used below**
- **Pri** P0 blocks daily use · P1 high value, asked for · P2 wanted · P3 nice-to-have
- **Eff** S < ½ day · M ½–2 days · L multi-day
- **(proposed)** placed by Claude during the 2026-10-04 split; Marcel never decided it explicitly.
  Confirm or move it, then remove the marker.

---

## 2. Version plan (replanned 2026-11-18)

One release ≈ one ~1 h device checklist for Marcel; **two releases a week** (release prep Wednesday +
Saturday, Marcel's answer of 18 Nov: 4–6 h/week). Dates are targets, not promises. The gate items (★)
must land before V3 slice 1 (domain switch, **Sat 5 Dec**). After the switch these releases go live on
`citchen.de/app` and reach the closed testers at once. Cut order if December runs late: R5 → R4 →
M1–M3 move to v3.1 (R2, R3, R6, L2 are protected).

| Version | Theme | Items | Target | Status | Blocked by |
|---------|-------|-------|--------|--------|------------|
| v2.14 … v2.17 | Friends link · sync core · data safety · AI housekeeping · find recipes | see the shipped log (§5) | Oct 2026 | ✅ live | — |
| **v2.18** | Recipe export / import | G2 + ahead-of-plan pieces: Q4.1/Q4.2 (#69 #70), G3.1 (#72), Q5 (#79), R2.1/R3.1 (#61 #62), QW-2/4/8 (#63 #65 #64), P8.1/P8.2 (#26 #43) | 18 Nov | ✅ **live 18 Nov** (release PR #98) · device checklist open | — |
| — (Marcel) | ★ Sharing proof | P3 two-account test, P4 live friend test | **week of 18 Nov** | open since v2.11 — **last V2 gate items** | Picker key + partner as test user |
| **v2.20** | Assistant deletes recipes | G3.3 ✅ (#74) · G3.2 ✅ shipped in v2.19 · Q4 ✅ live in v2.18 | **Wed 25 Nov** | ✅ shipped in v2.20 (28 Nov) | — |
| **v2.19** | Assistant edits + ingredient master + structured items | G3.2 ✅ (#73) · R2.2 ✅ (#105, 113 entries; Marcel spot-checks 20) · R3.2 ✅ (#107 `items[]` re-link) · DG-19/TW-22 ✅ (#89 #92) · R2.3 (to ~150) left | **Sat 28 Nov** | ✅ release PR open 21 Nov (R2.1/R3.1 live in v2.18) | ✅ R1 accepted 10 Nov |
| **v2.21** | ★ Move to the new address | P5 move helper · (P8 ✅ in v2.18 · P6 → v3.1, Marcel 18 Nov) | **Wed 2 Dec** — must be live **before** the switch on 5 Dec | ✅ P5 move helper shipped in v2.20 (#108); #174 deviceId + nutritionGoal in the move file ✅ v2.21 (2 Dec) | — |
| *(V3)* | *Domain switch = v3.0-a1* | *`ROADMAP-V3.md` slice 1; export window for existing users 2–5 Dec* | *Sat 5 Dec* | — | P5 |
| **v2.19a** | Calories | L2 `estimateNutrition` + "≈ 520 kcal" · L3 outlier tool (R1-Q7 split) | **Wed 9 Dec** | ✅ L2.1 (#124), L2.2 (#126), L3 (#125) shipped early in v2.21 (2 Dec); BH-19 tool fix ✅ v2.22 (#183, 5 Dec) | R3 |
| **v2.19b** | Structured editor + ownership | R6 `origin`/`forkedFrom` + "reset to original" · R4 editor with ingredient picker | **Sat 12 Dec** | R4 ✅: R4.2 line model (#162) v2.21, R4.3 form rows (#163) v3.0-a1, R4.4 stored `ing` (#164) v3.0-a2 · R6.1 `origin`/`forkedFrom` fork rule ✅ v2.22 (#142, 5 Dec) | R3 |
| — | **Scope freeze** | no new v2 features after this | **Tue 15 Dec 2026** | — | — |
| **v2.19c** | Capture maps to the master | R5 + capture check on 10 real samples | **Wed 16 Dec** | in progress: R5.1 (#169) + R5.2 (#170) ✅ v2.21 | R3 |
| **v2.22** | Nutrition goal | M1 ✅ (#138, v2.20) · M3 ✅ (#156, v2.21) · M2 ✅ v2.22 (#165, 5 Dec) | **Sat 19 Dec** | ✅ shipped early in v2.22 (5 Dec) | L2 |
| v2.17b | Photo grid | F4 (a) | → open, decide in the UI session (#269); starter recipe photos dropped 26 Dec | moved | — |
| v2.x final | Last v2-named release | After 19 Dec every release is `v3.0-…` (`ROADMAP-V3.md` §3); 19 Dec – 6 Jan fixes only | Dec 2026 | — | — |

**Versioning rules:** `v2.N` per release (`BUILD` = `YYYY-MM-DD-v2.N`, SW `CACHE` = `koch-v2.N-1`);
hotfix = `v2.N.1`; test-only or doc-only work gets **no** version bump. Every release: changelog
line in `v2/src/version.js`, both roadmap files updated (see `ROADMAP.md` → update rule).

---

## 3. Open items

### Epic T — Trust & data safety *(QA fleet run 2026-10-12 — fixes in the live app, comes first)*

Source: [`qa/FLEET-REPORT.md`](qa/FLEET-REPORT.md). IDs in brackets point to `qa/findings/*.md`
(BH bug-hunter · DG data-guardian · AR architect · TW test-warden · SI simplifier · UX ux-curator ·
RC release-captain). Field report **FR-01** = Marcel's "Ingwer appears by itself" (`qa/FIELD-REPORTS.md`).
Every item ships with the regression tests named in its finding; test-warden's cases are the
acceptance tests. **Why first:** recipe sync can erase in-project Claude's edits today, and that
breaks the original requirement #3 ("Claude updates the data").

**v2.15.1 — safe recipe sync** — ✅ built 2026-10-19 (deploy = merge). *Split decided 2026-10-19:* Epic T
ships as **three** small builds instead of two — v2.15.1 recipes, v2.15.2 list data safety (no
decisions needed), v2.15.3 list identity + Lager rules (needs Marcel's two confirmations). One build
= one test session (rule 5); the recipe and list fixes touch different code and need different
phone tests.

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **T1** | ✅ **Read before every recipe write + re-sync on resume** (DG-01 = AR-07) — *v2.15.1: every save is a queued change on the current IndexedDB state + a sync (read → validate → per-recipe three-way merge against a stored base → write); `visibilitychange`/`online` → sync. Tests: `test-sync-core.js`, `test-recipe-merge.js`, e2e 08.* | Saving uploads the whole collection to Drive without reading it — still true after v2.15: `pushCollection` in `v2/src/data/syncRules.js` ("lokalen Stand blind hochladen"), called from `sync.js` `saveCollection` — and nothing re-syncs when the app returns from the background. An edit by project-Claude, v1 or the other device is erased by the next ♥/rating/edit. Fix: make the save step read → `decideSync` → write inside the v2.15 engine queue (`syncCore.js`); `visibilitychange`/`online` → sync. **Done:** probe "Claude adds a recipe, app taps ♥" keeps both; tests for the save path. | **P0** | M | v2.15.1 |
| **T2** | ✅ **Refuse broken inbound files + keep one local backup** (DG-05 = AR-06, DG-03, DG-06) — *v2.15.1: `recipeMerge.inspectRemote` refuses non-objects / no `recipes` / version > 3 (status „Drive-Datei fehlerhaft — lokale Daten behalten“, no write-back); rescues null / missing / duplicate ids; asks before a merge drops > 3 and > 20 % of recipes (v2.16.2: ≥ 5 or ≥ 20 %, Marcel 2026-10-26); one backup (`kv recipesBackup`) before local data is replaced; `db.replaceAll` is all-or-nothing.* | `{}`, `null`, `recipes` not an array, a recipe without `id`, or a duplicate id from an external writer currently wipes or shrinks the local cookbook (probe: 105 → 40) and can push that back to Drive while showing "Synchronisiert ✓". Fix: validate the whole collection before replacing local data, rescue/flag bad recipes, never pull a file that would drop recipes without asking, keep the last good copy in IndexedDB. **Done:** each malformed shape from DG-05 has a test that keeps local data and surfaces an error. | **P0** | M | v2.15.1 |
| **T3** | ✅ **Edit form writes German, never the translation** (DG-02 = AR-03, DG-10) — *v2.15.1: ✎ opens `getRecipeDe(id)` with a note in non-German UI; assistant recipe JSON is always German. Tests: `test-canonical.js` (3 cases), e2e 02 edits in Spanish.* | Editing a recipe with the UI in EN/DA/ES copies the translated text into the German Drive file (`detail.js` → `openForm(r)` with the localized recipe → `form.js` assigns every field). Assistant-generated recipes are also saved in the UI language. Fix: open the form with `getRecipeDe(id)` (or write back only changed fields); tag AI recipes with their language. **Done:** `test-canonical.js` gets an edit-in-English case. *P0 if Marcel uses a non-German UI, otherwise P1.* | P1 | S | v2.15.1 |
| **T11** | ✅ **Contract + doc fixes** (DG-11, DG-06, DG-07, RC-01) — *v2.15.1: `SCHEMA.md` sync section rewritten (merge, refusal, repair, top-level keys not kept), placeholder example id, stamp format; `sw.js` comment on `add.html`; `01_ARCHITECTURE.md` §2 + §5 refreshed.* | `SCHEMA.md` promises more safety than the code gives (fix after T1/T2); example id `r01` is a real recipe id → use a clearly fake one; document the `updated` stamp format; one comment in `v2/sw.js` that `add.html` is deliberately outside the precache. Also refresh `01_ARCHITECTURE.md` (still describes the single-file app). | P2 | S | v2.15.1 |

**v2.15.2 — shopping list data safety (T4, T7, T10)** · **v2.15.3 — identity + Lager rules (T5, T6)** — FR-01
*(T8's tests ship with the item they guard; the T1/T2 e2e cases already shipped in v2.15.1.)*

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **T4** | ✅ **Id-less list items must not multiply** (DG-04 — main cause of FR-01) — *v2.15.2: items without `id` (in the Drive file or a stale local copy) get `li-x-<hash of name + unit>` with the oldest possible stamp; the copies the old bug made (same name/unit/amount/aisle/sources, other id) are collapsed once into that row (state of the last-changed copy, the rest become tombstones so the partner gets them too); repaired file written back once. Tests: `test-list-file.js` (5 syncs → 1 row, delete sticks, Marcel's "original + 4 copies" state, 3 id-less items all kept), `test-sync-core.js` (two devices), e2e 07.* | Builds before v2.11 wrote list items without `id` to `einkaufsliste.json`. Every list sync (`listSync.loadLocalList` → `ensureItemMeta`, merge in `syncRules.itemMerge`, unchanged by v2.15) gives that item a fresh local id while the id-less original stays on Drive → **one more live row per sync**, deletes don't stick, and other id-less items are silently dropped. Fix: remote items without `id` get a deterministic id (hash of name + unit) and the file is written back once. **Done:** probe "5 syncs" stays at 1 row; delete sticks. | **P1** | S | v2.15.2 |
| **T5** | ✅ **One "same item?" rule for the whole list** (BH-05 = DG-09 = SI-04 = SI-05 = AR-08, BH-06 = UX-11, BH-07 = DG-08, BH-08, BH-10, SI-06) — *v2.15.3 (Marcel: yes): `logic.sameKey` = name without prep note („, gerieben“) and brackets, unit-agnostic, singular = plural for catalog items; `findSame` (live before tombstone) used by `shopAdd`, `mergeItems`, `applyFriendItems` and the tile badge; other units ride in the same row (`more`: „200g + 2 EL Joghurt“); after every list sync, open rows of the same item from two devices fold into the smaller id (BH-08); friend replay can't duplicate a `fr-` row (DG-12); one `addRecipesToList` for detail + planner with an in-flight guard (SI-06, BH-10); AR-10: list writes are atomic merges in IndexedDB (`db.update`). Tests: `tests/test-shopping-identity.js`, e2e 06 + 07.* | Seven places decide differently whether two rows are the same item: "Ingwer, gerieben"/Stück, "Ingwer"/Stück and the catalog tile "Ingwer" become three rows; the tile badge reads a different row than the tap writes to; adding revives a deleted twin next to a live one; the same item added on two devices stays doubled; pressing "Zutaten auf die Liste" twice doubles everything. Fix: one shared predicate with a canonical key — name without prep note, unit-agnostic, live rows before tombstones — used by `shopAdd`, `mergeItems`, `applyFriendItems` and the badge (also settles the three uncoordinated row writers, AR-10); one shared "aggregate + add" helper for detail and planner with an in-flight guard. *(proposed: a tile tap merges into an existing same-name row — Marcel confirms)* **Done:** `tests/test-shopping-identity.js` (TW-09, TW-10, `FR01.*`) green. | **P1** | M | v2.15.2 |
| **T6** | ✅ **Lager applies to 🛒 lines too** (BH-04, BH-09) — *v2.15.3 (Marcel: yes): `needsBuying` checks the Lager (pantry on + fridge) first, on whole words (no „Ei“ in „Reis“, no „Ingwer“ in „Ingwerpulver“); the always-there basics (Öl, Salz …) still only apply to unmarked lines. Two-in-one lines are split at „, <amount>“ when the list is built (`splitLine`), which covers the Gewürzkuchen line and the 29 other comma lines in the base recipes without editing recipe data. Tests: `test-shopping-identity.js`, e2e 06.* | `needsBuying` returns "buy" for every 🛒 line before checking the Lager, so in 82 of 105 recipes items marked in stock are still added (Ingwer is 🛒 in 6 recipes; ~75 % of random weekly plans contain one). Fix: an in-stock Lager item skips the line even with 🛒. *(proposed — changes the 🛒 meaning from "always buy" to "buy unless in stock"; Marcel confirms)*. Also split the merged "Nelken … Ingwerpulver" line in the Gewürzkuchen recipe (`r1749400081000`) and scan the base recipes for other two-in-one lines. | **P1** | S | v2.15.2 |
| **T7** | ✅ **Tombstone clean-up must not fight the merge** (AR-09 = TW-12 = DG-13 = BH-11) — *v2.15.2: the re-merge after the round trip is pruned too (no more endless "dirty" → push every 1.2 s); the file carries `prunedBefore`, and a device that already synced this file drops local items missing from it and older than that line (first contact with a file, e.g. linking a partner list, keeps everything). Tests: `test-list-file.js`, `test-sync-core.js`.* | After a deleted item is 30+ days old the list stays "dirty" forever and re-reads Drive every ~1.2 s while the tab is open; a device offline 30+ days brings deleted rows back. Fix: prune only after the merge result is final, and treat a missing tombstone from a long-offline device as unknown, not alive. | P2 | S | v2.15.2 |
| **T8** | ◐ **Regression tests for list + friend I/O** (TW-06…TW-14, DG-12, DG-14) — *shipped with their items: recipe cases in v2.15.1; T4/T7/T10 cases in v2.15.2 (`test-list-file.js`, list block of `test-sync-core.js`, e2e 07); identity cases TW-09, TW-10, all `FR01.*`, friend replay DG-12 and the real-recipe smoke test TW-13 in v2.15.3 (`test-shopping-identity.js`, e2e 06/07). Left (low): TW-07 `toFileString` clock, TW-08 `extractJson` edge inputs, TW-14 `friendInbox` ack order — fold into the next release that touches those files.* | Pure tests for item identity, tombstone order, friend replay (duplicate `fr-` id), `parseIngredient` on real lines; extract the testable parts of `listSync`/`friendInbox` (TW-14) so their I/O decisions are covered; prove the list sync never touches the recipe file (TW-06); two small low-risk cases (TW-07 `toFileString` clock, TW-08 `extractJson` edge inputs). Add e2e specs in `v2/e2e/` for what unit tests can't reach (TW-05, TW-14): external Drive edit + app in background + ♥ (T1), malformed `rezepte.json` (T2), repeated list syncs with a legacy id-less item (T4). | P1 | S | v2.15.2 |
| **T10** | ✅ **Escape + validate the partner list file** (AR-11, DG-14) — *v2.15.2: `v2/src/data/listFile.js` refuses non-objects / broken JSON / no `items` array / `version` > 1 (new status „unbekanntes Format — lokale Liste behalten“, no write-back) and repairs item fields (types, lengths, HTML-length icons); `esc()` on icon, qty and catalog icon; A–Z sort survives non-text names; format documented in `SCHEMA.md` → „einkaufsliste.json“. Tests: `test-list-file.js`, `test-sync-core.js`, e2e 07.* | A partner's `einkaufsliste.json` is rendered without validation, which is an HTML-injection path, and a file in an unexpected shape is silently overwritten with the local list. Fix: validate items on read, `esc()` every field, document the list format next to `SCHEMA.md`. | P1 | S | v2.15.2 |

**Follow-up to v2.15 (one sync core)**

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **T12** | ◐ **Three-way merge rule for recipes** *(QA AR-01)* — *core shipped with T1 in v2.15.1: a safe "read before write" needs a base anyway, so the per-recipe three-way rule IS the T1 fix (both-sides-offline test green). Left: reuse for the Supabase transport (V3 slice 1b).* | P1 shipped as one engine with file-level last-write-wins. The architect's point still holds: LWW plus a blind save can't keep two writers' edits. Since rules are now pluggable (`syncRules.js`), add a per-recipe three-way rule (each device compares against what it last saw on Drive) and use it for `rezepte.json`; same rule later serves the Supabase transport (V3 slice 1b). T1 is the minimal fix; T12 is the durable one. **Done:** two-device tests in `test-sync-core.js` where both sides edit different recipes offline → both edits survive. | P2 | M–L | before V3 slice 1b |

**v2.16b — shopping list clarity** *(✅ merged 26 Oct)*

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **T9** | ✅ **Show why an item is on the list + safer taps** (UX-10, UX-12, UX-13, UX-14, UX-15) — *v2.16b: origin line under every row („aus Thai-Curry“ / „aus 3 Rezepten“ → tap for names, „Wochenplan“, „von Anna“, „von anderem Gerät“ — rows now carry `by` = creating device and `plan`; a partner can't be told apart from your own second device, so the label says „anderes Gerät“); „Neu seit deinem letzten Besuch“ banner fed by friend imports and partner syncs, kept until you leave the list; one snackbar with „Rückgängig“ for tile/free-text adds („+1 → 3 Stück Ingwer“), ✕, „Erledigte entfernen“, „Alles löschen“ (undo touches only that action's rows); ✕ 14px further from +, 44px header actions; result sheet (new vs. added up, „Zur Liste“, „Rückgängig“) instead of `confirm()`; after a tile tap the page scrolls by exactly the list growth, so the tile stays under the finger (also where Safari has no scroll anchoring). Still worth the live phone check (UX-12): background-sync repaints can still shift the grid. Tests: `tests/test-shopping-ux.js`, e2e 06/07/11.* | Origin on every row ("aus 3 Rezepten", "von Anna", "Plan", "Partner"); friend/partner imports announced even when the tab is closed; "+1 → Ingwer ×3 · Rückgängig" snackbar instead of a silent badge; undo for single delete and "Erledigte löschen", ✕ moved away from +; replace the native `confirm()` after "add to list" with a summary sheet; stop the catalog grid from shifting under the finger (**live check on a phone first**, UX-12). | P2 | M | v2.16b |

### Epic P — Path to V3: foundation & proof *(gates V3 slice 1)*

From `docs/v3/02-SCOPE.md`: "Must land in v2.x before slice 1: partner-sharing proof, one sync
core, end-to-end tests."

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **P1** | ✅ **One sync core** (check C-7, US-22) — *2026-10-19, v2.15* | One engine behind recipes (file-level last-write-wins + `decideSync`) and the shopping list (item merge + tombstones). The friend inbox (I3) stays its own channel. **Done:** both instances pass the full existing suite plus new two-instance tests; no behaviour change visible to the user; e2e specs 07 + 08 green. Also fix the race P2 found: linking the partner list while a push is in flight silently loses the link. → `v2/src/data/syncCore.js` (engine: queue, single-flight, atomic meta patches, find/create/read/write, status) + `syncRules.js` (`lastWriteWins`, `itemMerge`); `sync.js` / `listSync.js` are now configuration. 20 two-device tests in `v2/tests/test-sync-core.js`. Link race fixed (known-bug test now a regression test); also: a save made during a running pull is no longer overwritten. A third file (shared weekly plan, C-28) = one more rule. | P1 | L | ✅ |
| **P2** | ✅ **End-to-end browser tests** (check C-13) — *2026-10-12* | Playwright, dev-only (nothing ships to users). Flows: first run, language switch, add/edit recipe, capture review, cooking mode, shopping list, partner sync, offline start, update from previous build; planner → shopping at lower priority. **Done:** suite runs locally with one command and is green on the current build. → `v2/e2e/` (`npm --prefix v2/e2e test`), 11 specs / 27 tests (one pins a known bug for P1), fake Google + Drive + Picker + Anthropic, no network. Found and fixed the v2.14.1 bug on its first run. | P1 | L | ✅ |
| **P3** | **Two-account sharing proof** (US-06) — *Marcel* | The I2 test with your partner, steps in `v2/docs/SHARING.md`. Needs first: Google Picker API key in `drive.js` + partner added as OAuth test user. **Done:** two real accounts, Android + iPhone, both edit offline, no item lost. | P1 | S | **week of 18 Nov** |
| **P4** | **Friends link live test** (I3) — *Marcel* | ✅ PR #8 merged 2026-10-04. Open the live app, create a link, a real friend adds an item from their phone. **Done:** item arrives with "von …" after reopening. Watch: Supabase free projects pause after ~7 days without traffic. | P1 | S | **week of 18 Nov** |
| **P5** | **"Move to the new app" helper** (US-04, risk R13) | Exports browser-only data (stock, fridge, profile, settings, **friends-link owner token**) before the domain switch; warns about unsynced edits; tells the user the AI key must be re-entered. **Done:** export on old address → import on new address restores everything except the key. **Why it can't slip (2026-11-18):** the custom domain on GitHub Pages redirects the whole old address on 5 Dec, so the export has to happen on the old address between 2 and 5 Dec. Also: redirect pages for `/v2/…` and friends' `add.html` links (with slice 1). | P1 | M | **v2.21, Wed 2 Dec** |
| **P6** | ~~**v2 reads file format 4**~~ **→ dropped, format 4 moves to v3.1** (Marcel 2026-11-18: one app on one address, no old reader left to protect; the migration itself is in `ROADMAP-V3.md` v3.1) (check C-27) — *D8 = English stored data, decided 2026-10-04* | A v2.x release that can read the new format **before** V3 writes it, so the 30-day fallback keeps working. Language-neutral category keys; German/Danish/Spanish become display translations. | — | — | v3.1 |
| **P7** | ✅ **Backend hardening** (D9; check C-30) — *v2.15b: `supabase/tests/run.sh` rebuilds a fresh Postgres from `supabase/migrations/` only and tests all 9 RPCs as `anon` (no table access, RLS on, fixed `search_path`, exactly the `fl_*` functions executable) = schema restore proven; new migration `20261026220000_p7_hardening.sql` (AR-12: 30 new lists/hour, lazy clean-up of abandoned lists, cap 500 kept); DG-12: list + applied suggestion ids in one IndexedDB transaction (`friendSeen`); app names `rate`/`capacity` honestly; secrets scan clean; dev/prod: local test DB + optional dev project per device (`localStorage["koch.supabase"]`); **decision: Free + keep-alive** (`.github/workflows/supabase-keepalive.yml`), Pro when V3 slice 1b holds data Drive can't rebuild — `docs/v3/adr/ADR-D9-supabase-backend.md`, how-to `supabase/README.md`. **Left for Marcel:** apply the migration + run the security advisor on prod (this session's Supabase connector sees a different account).* | I3 already runs on Supabase. Bring it to production standard on today's app: schema as migration files in the repo, dev/prod separation, row-level security + Supabase security advisor clean, secrets review, decision *free + keep-alive* vs *Pro $25/mo* (free pauses after 1 week, no backups), restore tested. From the QA fleet: `fl_create` is an open capacity sink — anyone can fill the 500-list cap (AR-12, add a rate limit / proof of origin); close the crash window between the local save and remembering `seen` (DG-12). **Done:** a fresh project can be rebuilt from the repo; ADR written. | P1 | M | v2.15b |
| **P8** | ✅ **English as the default interface** (D8a) — *v2.18: P8.1 (#26) + P8.2 (#43)* | New users see English first; DE/DA/ES stay selectable; existing users keep their choice. Docs/Guide copy checked; remaining hardcoded German strings in UI paths moved into i18n (QA UX-06). **Done:** first-run e2e test in English. | P1 | S | v2.21 |
| **P8.1** | ✅ **Hardcoded German UI strings into i18n (QA UX-06)** — *v2.18 (#26)* | Move the remaining hardcoded German strings in UI paths into `i18n.js`, in all 4 languages (de/en/es/da). Known spots (line numbers may have drifted — `grep` for the German text): `assistant.js` "Speichern fehlgeschlagen: …" (alert, ~237) · `export.js` the two clipboard alerts (~27, ~29) · `helpers.js` "+ Zeile hinzufügen" (~134; an `addRow` key already exists at `i18n.js:174`) · `cookbook.js` FAB `title="Neues Rezept"` (~196) · `detail.js` heart `title="Favorit"` (~39) · `settings.js` `title="anzeigen"` (~27). `planner.js:162` already uses `t("planner.needPlan")` — leave. **Accept when:** (1) none of the listed German literals remain in the `.js` files above; (2) each new key exists in all 4 languages (extend the key-parity check in `v2/tests/test-i18n.js` with the new keys); (3) with the UI set to English, those six spots render English (one assertion each, unit-level for helpers, e2e `02-language.spec.js` for the two visible tooltips if cheap); (4) German wording unchanged for German users; (5) `npm test`-equivalent (`node v2/tests/run.js`) green. **Files:** `v2/src/i18n.js`, `v2/src/features/assistant/assistant.js`, `v2/src/features/cookbook/export.js`, `v2/src/ui/helpers.js`, `v2/src/features/cookbook/cookbook.js`, `v2/src/features/cookbook/detail.js`, `v2/src/features/settings/settings.js`, `v2/tests/test-i18n.js`. No behaviour change, no data change. | P1 | S | v2.21 (can ship earlier — no dependency) |
| **P8.2** | ✅ **Switch the default language to English** — *v2.18 (#43)* | `getLang()` currently falls back to `"de"` when nothing is stored. **Open question:** P8-Q1 what "existing users keep their choice" means for users who never picked a language (see block below the table). | P1 | S | v2.21 |

### Epic R — Ingredient model & recipe ownership *(Marcel's rethink, 2026-10-05; placed in v2.x by Marcel)*

**Idea:** a recipe is a list of references to a master ingredient list (name in 4 languages, base unit, unit conversions, nutrition per 100 g), not free text. Edit a shared recipe → your own copy (`forkedFrom`); personal state (favourite, rating, cooked count, last cooked, notes, photos) is **not** part of the recipe content and never causes a copy. No backend needed for this epic; it prepares the data model for accounts and recipe sharing later (D10/D11 in `ROADMAP-V3.md`).

**Unit rule (to be fixed in R1):** every ingredient has a base unit (g · ml · piece) and its own conversion table (1 EL oil ≈ 14 g, 1 EL honey ≈ 21 g, 1 onion ≈ 80 g). A recipe line is `{ingredient, amount, unit, prep, note}`. Grams/ml are the stored truth, the display unit is kept ("1 Dose (400 g)" = 400 g, unit "can"). Explicit rules for pinch, to taste, bunch. Anything unmatched stays a free-text line without nutrition.

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **R1** | ✅ **Data-model spike + unit spec** — *accepted 2026-11-10, `docs/v3/adr/ADR-R1-ingredient-model.md`* | Written spec: ingredient record, unit table, recipe line, `origin` (base · user · shared), `forkedFrom`, personal state kept separate, how it fits file format 4 (P6) so there is **one** migration, not two. Checked against 10 real recipes incl. "double unit" cases. Verify how base recipes reach a new user's file today. **Done:** spec in `docs/v3/adr/`, Marcel signs off. | P1 | M | ✅ 10 Nov |
| **R2** | ◐ **Ingredient master** (~150 to start, per ADR R1; R2.1 with 70 entries live in v2.18; R2.2 113 entries ✅ v2.19) | `ingredients.json`: id, names DE/EN/ES/DA, base unit, conversions, per-100 g kcal/protein/carbs/fat, source (USDA/Frida, licence noted — C-18). AI-drafted, Marcel reviews. Replaces the L2 "nutrient table". | P1 | M–L | v2.19, Sat 28 Nov |
| **R3** | **Structured ingredient items, additive** | New optional `items[]` beside the existing `ingredients` strings; a matcher fills it from the strings, unmatched stay free text. `SCHEMA.md` + round-trip + canonical tests. v2 and the fallback keep working. G2 export/import carries `items`. *R3.1 matcher live in v2.18; R3.2 re-link + schema + export/import ✅ v2.19 (2026-11-21).* | P1 | M–L | v2.19, Sat 28 Nov |
| **R4** | **Recipe editor with ingredient picker** | Type-ahead over the master, amount + unit, free-text fallback always available; recipe form stays usable without picking. Cooking mode scales by amounts. | P1 | L | v2.19b, Sat 12 Dec |
| **R5** | **Capture and AI map to the master** | Photo/URL/AI recipes arrive as structured items with a "not matched" list for review; capture check re-run on 10 real samples (like Q1). | P1 | M | v2.19c, Wed 16 Dec |
| **R6** | ◐ **Ownership fields + personal-state split** | `origin` (base · user · shared) and `forkedFrom`; editing a base recipe's content creates a user copy, favourites/notes never do. Gives G3 its delete guard. | P1 | S–M | v2.19b, Sat 12 Dec |

Risk: this is the biggest data change before V3. Cut order if time runs out: R5 → R4 (free-text editor stays) → R6. R1–R3 are protected because format 4 depends on them.

### Epic Q — AI housekeeping

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| Q1 | ◐ **Capture on Sonnet 5.5 + model IDs in one config** (C-9, risk R9) — *built in v2.16: every model ID and price lives in `v2/src/ai/models.js` (a unit test fails if an ID appears anywhere else in `src/`); photo/URL capture and the fridge scan run as fixed tasks on `claude-sonnet-5-5` at effort `low`, 8,000/4,000 max tokens (thinking counts toward the limit), server-side refusal fallback on, `refusal` answers shown as such. Left: **Marcel's capture check on 10 real photos/URLs** with his key.* | Capture still runs on `claude-sonnet-4-6`. Move all model IDs to one config; switch capture to `claude-sonnet-5-5`; re-run a capture check on 10 real photos/URLs. | P1 | S | v2.16 |
| Q2 | ✅ **Prompt caching** (C-11) — *v2.16: the assistant sends its system prompt as one block with `cache_control`; byte-identical between turns (e2e 04). On Haiku 4.5 the API only caches from 4,096 tokens, i.e. a cookbook of roughly 60+ recipes — the usage view shows whether it hits ("from cache").* | Cache the assistant system prompt (profile + stock + recipe list) to cut cost per chat turn. | P2 | S | v2.16 |
| Q3 | ◐ **Measure real token usage** (C-10) — *built in v2.16: `v2/src/ai/usage.js` logs `response.usage` (incl. cache and web-fetch counts, summed over `pause_turn` rounds) per action on the device, numbers only, last 500 calls; Settings → KI → „Verbrauch (dieses Gerät)“ shows per action calls, Ø tokens in/out, cache share and ≈ US$, with „Als JSON kopieren“. Left: after ~2 weeks of use Marcel copies the JSON to Claude, who replaces the estimates in V3 report chapter 07.* | Log `response.usage` per action locally; replace the estimates in the V3 report. Also the data source for the v3.x spend display. | P2 | S | v2.16 |
| Q5 | ✅ **Chat on the 5.5 generation** — *v2.18 (#79)* | Found while building Q1–Q2: Haiku 5.5 costs $0.10/$0.50 per million tokens vs $1/$5 for Haiku 4.5 (the chat default) and caches from 512 tokens instead of 4,096, so Q2 would hit for every cookbook size. Sonnet 5.5 ($2/$10) would replace Sonnet 4.6 ($3/$15) as the stronger option. Needs an explicit effort level per model and a short quality check of assistant answers. **Done:** both options in `models.js`, assistant answers checked on 10 real questions. | **P1** | S | ✅ v2.18 |
| **Q4** | ✅ **Editable assistant instructions** (A11 = b) — *v2.18 (Q4.1 #69, Q4.2 #70)* | Settings screen where the user edits the assistant's instructions; variables (e.g. `{profile}`, `{stock}`, `{recipes}`, `{language}`) are filled in at send time. "Reset to default" button; default text shipped with the app; guard against removing the variables silently. **Done:** edited instructions persist and change assistant behaviour; reset restores default. | P1 | M | v2.20 |

### Epic F — Discovery *(Marcel's main pain: "finding recipes is the hardest part")*

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **F4** | **Easier recipe finding** (US-17, G7 ✅ all wanted) | (a) photo grid · (b) sort by recently cooked / most cooked / newest · (c) favourites first (filter or pre-sort) · (d) filter chips: vegetarian, time, category · (e) search always visible at the top, **also over ingredients** · (f) "to try" list. Photo grid ships with a fallback tile for recipes without a photo; it gets better with V3 default photos (slice 7). If v2.17 is too big: (b)(c)(d)(e) first, (a)(f) as v2.17b. **v2.17 (27 Oct, Marcel's cut):** (b)+(c) sort menu ✅ · (d) time chips ≤ 15/30/60 ✅, category chips existed, **vegetarian skipped** (only 2 of 105 base recipes have fish; revisit with R2) · (e) search was already sticky + over ingredients; now multi-word, also tips, accent/ß-insensitive ✅ · (f) „🆕 Probieren“ chip already existed ✅ · **(a) photo grid → v2.17b** (no recipe has a photo yet). „Last cooked“ stays month-level (no `cookedAt` field). | P1 | M–L | v2.17 ✅ · (a) v2.17b |
| F1 | **Generate many dishes to taste** *(proposed: close as done)* | Already covered by C1 bulk "✨ KI-Ideen" + C3 profile-aware generation (v2.13): one ask → many drafts → batch review → save. Close unless Marcel wants more. | — | — | — |

### Epic G — Recipe file & sharing recipes

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| **G2** | ✅ **Recipe export / import** — *live in v2.18; follow-ups #53 #84 #89* (US-07, check C-23) | Share button asks: "for import into the app" (lossless file) or "readable for others" (Markdown). Recipient imports; recipe appears in their cookbook. Works without Drive on either side; import validated against `SCHEMA.md`; an id clash never overwrites. Also settles **S2** (mixed-language Markdown export) and old quick win #7 (one-recipe share). | P1 | M | v2.18 |
| **G2.1** | **Import core (pure, no UI)** *(status=ready)* | New pure module `v2/src/data/recipeImport.js`: `parseImportFile(text)` → `{recipes, errors}` and `planImport(incoming, existing)` → `{toAdd, skipped, renamed}`. **File shape = the `rezepte.json` shape** `{version, updated, recipes[]}` (`SCHEMA_VERSION` 3), so the same file is also valid for G2.2. **Accept when (unit tests in new `v2/tests/test-recipe-import.js`, registered in `run.js`):** (1) invalid JSON, a non-object, a missing `recipes` array or a wrong `version` type → `errors` non-empty, nothing to add. (2) Each recipe goes through `validateRecipe`; invalid ones are listed with their index and reason and skipped, valid ones in the same file still import. (3) `photos` is always dropped on import (Drive file IDs are useless to another account — `SCHEMA.md` §Bilder); `image` URL and all other fields are kept. (4) Id clash with an existing recipe **never overwrites**: the incoming recipe gets a fresh id via `makeIdFactory(existingIds)` and is reported in `renamed`. (5) Duplicate ids inside the file are handled the same way. (6) Importing the same file twice adds the recipes twice, each with fresh ids (no silent merge — duplicates are the user's call). (7) Input recipes are not mutated; `withDefaults` applied. **Files:** new `v2/src/data/recipeImport.js`, new `v2/tests/test-recipe-import.js`, `v2/tests/run.js`; read-only use of `schema.js`. No UI, no store change, no SW change beyond adding the module to the shell list (`test-sw-shell.js` enforces it). | P1 | S | v2.18 |
| **G2.2** | **Lossless export file (single recipe or whole cookbook)** *(status=planned — G2-Q1, Q2 answered, refine to ready when the buffer has room)* | Builds on G2.1's file shape; adds the "for import into the app" action. **Open questions for Marcel (details in the block below this table):** G2-Q1 personal fields, G2-Q2 file name/extension. | P1 | S–M | v2.18 |
| **G2.3** | **Import UI** *(status=planned, after G2.1 + G2.2)* | File picker (`<input type=file>`), result sheet "N imported · M skipped (reason) · K got a new id", recipes appear in the cookbook, works signed-out and offline. Uses G2.1; saves through `store.js`. Will be refined to ready once G2.1 is merged. | P1 | S–M | v2.18 |
| **G2.4** | **Readable Markdown share for one recipe + S2** *(status=planned — G2-Q3 answered: Markdown is always English)* | Share button on the recipe detail asks "for import into the app" / "readable for others"; readable = Markdown of that one recipe (reuses/extends `exportMarkdown`, replaces the hardcoded German alerts in `export.js`). **Open question:** G2-Q3 language of the Markdown (S2). | P1 | S | v2.18 |
| **G3** | **Assistant creates, updates and deletes recipes** *(status=planned — questions answered 2026-10-27)* (writes structured `items` once R3 exists) (US-26, E6 ✅) | The in-app assistant can add and change recipes; **every change is shown for confirmation**. It may delete **only recipes the user created**, never the default base recipes (guard on the recipe's origin; tested). Replaces the old "project-Claude edits `rezepte.json`" contract. *G3.1 `origin` live in v2.18; G3.2 #73 ✅ v2.19 (2026-11-21); G3.3 #74 left.* | P1 | S–M | v2.20, Wed 25 Nov |

### Epic L — Calories & nutrition *(v2.x first, per Marcel)*

**Design choice for L1.** Nothing in `rezepte.json` holds nutrition today.

| Source | How it works | Cost / offline | Accuracy | Verdict |
|--------|--------------|----------------|----------|---------|
| **(a) Bundled nutrient table** | ~300 common ingredients per 100 g from **USDA FoodData Central** (CC0) or Denmark's **Frida** (DTU, attribution). `parseIngredient()` gives amount + unit → grams → sum → per serving. | Free, offline, no key | Good for whole foods; weak on vague amounts | **Recommended core** |
| (b) AI estimate (BYOK) | Claude estimates kcal + macros per serving; cached on the recipe. | Key + network | Plausible, unverified | Fallback → **L4, v3.x** |
| (c) Live API | USDA FDC / Open Food Facts per ingredient. | Online, rate limits | Same as (a) | Skip |

**Schema impact:** optional, additive per-serving fields `kcal`, `protein`, `carbs`, `fat` +
`nutritionSource: "table" | "ai" | "manual"` (or one flat `nutrition` string). `SCHEMA.md` update.

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| L1 | ✅ **Decide the nutrition model** | **Resolved by R2 (ADR R1, R1-Q5/Q6):** the ingredient master carries nutrition per 100 g, so (a) bundled data is the core; (b) AI estimate stays a v3.x fallback. Marcel confirms. | P1 | S | v2.19 |
| L2 | **Offline calorie calculator** | Built on R2/R3: master + unit→gram table + pure `estimateNutrition(recipe)` with tests. "≈ 520 kcal / Portion" on cards + detail; "≈" when < 80 % of weight matched, no number below 50 % (R1-Q6). | P1 | M | v2.19a, Wed 9 Dec |
| L3 | **Plausibility check** | One-off Node tool runs L2 over all base recipes and lists outliers for manual review. | P1 | S | v2.19a, Wed 9 Dec |

*L4 (AI fallback) and L5 (scale with portions / planner totals) → `ROADMAP-V3.md`, v3.x.*

### Epic M — Fitness & diet preferences *(Marcel 2026-11-18: M1–M3 in, v2.22; needs L2 numbers)*

| # | Item | Detail & acceptance | Pri | Eff | Target |
|---|------|---------------------|-----|-----|--------|
| M1 | **Nutrition goal in the cook profile** | Preset (Ausgewogen · High Protein · Low Carb · Low Fat · High Fat/Keto · Kalorienbewusst) + optional daily kcal/protein target. Local only. | P2 | S | v2.22, Sat 19 Dec |
| M2 | ✅ **Macro filter chips** *(v2.22, #165)* | "💪 ≥ 25 g Protein", "🪶 < 500 kcal", "🥑 Low Carb", derived in memory from L2, never written to Drive. | P2 | S | v2.22, Sat 19 Dec |
| M3 | **Goal-aware AI** | The goal flows into the assistant system prompt (already reads the profile). | P2 | S | v2.22, Sat 19 Dec |

Guardrail: no medical claims, no weight-loss plans. *M4 (planner), M5 (protein-boost tips) → v3.x.*

### Small-wins backlog *(settled 2026-11-18)*

| # | Item | Where |
|---|------|-------|
| QW-2 · QW-4 · QW-8 | Servings memory · duplicate guard on capture · step timers keep running | ✅ live in v2.18 (#63 #65 #64) |
| E3 | Photo-based partial removal from the shopping list | → `ROADMAP-V3.md` v3.x (Marcel 18 Nov) |
| QW-6 | Planned day → "cooked" | → `ROADMAP-V3.md` v3.x |
| QW-7 | Slimmer shopping header (QA UX-17) | → `ROADMAP-V3.md` v3.x |

### Dropped

| # | Item | Why |
|---|------|-----|
| F3 | Match "gold" / compare | Cook match is never used and is removed in V3 (`docs/v3`, decision F8). |
| QA BH-02 | Match "Nochmal" shows already-matched recipes | Same reason: cook match is removed in V3 (F8). Won't fix. |

---

### Questions from refinement *(2026-10-27 — all answered the same day; the refiner promotes the items to ready as the buffer frees up)*

| ID | Item | Question | Suggested default |
|----|------|----------|-------------------|
| **G2-Q1** | G2.2 | Which fields go into the "for import into the app" file? | ✅ **Answered 2026-10-27: as suggested.** Recipe content (name, category, times, servings, ingredients, steps, tips, tags, effort/difficulty, cuisine, season, `image` URL). **Left out:** `photos` (Drive IDs), `feedback` (your note to Claude), `favorite`, `rating`, `cookedCount`, `lastCooked` (personal). |
| **G2-Q2** | G2.2 | File name and extension? | ✅ **Answered 2026-10-27: as suggested.** `<recipe-name>.citchen.json` for one recipe, `citchen-rezepte-YYYY-MM-DD.json` for the whole cookbook; share via `navigator.share` with files, fall back to a download. |
| **G2-Q3** | G2.4 | In which language is the readable Markdown (S2: today it mixes German headings with the displayed text)? | ✅ **Answered 2026-10-27: English** (Markdown is always English, regardless of UI language; rest as suggested). Was: The language currently shown in the UI, headings and recipe text alike (translated recipes export their translation; untranslated stay German). |
| **G3-Q1** | G3 | How does the app know a recipe is a "default base recipe" vs "user-created"? There is no origin field in `SCHEMA.md` today. | ✅ **Answered 2026-10-27: as suggested.** Add an optional `origin` string (`"user"` / absent = base) to the schema; the assistant may delete only `origin: "user"`; recipes saved through the app's form, capture or assistant get `origin: "user"`. Existing recipes without the field count as base (safe side: not deletable by the assistant). |
| **G3-Q2** | G3 | Does "update" also apply to base recipes? | ✅ **Answered 2026-10-27: as suggested.** Yes, with the confirmation step; only delete is restricted. |
| **Q4-Q1** | Q4 | Which part of the instructions is editable? The system prompt also holds the JSON output rules the app parses (`prompts.js` rules 2–3); a user edit there could break every answer. | ✅ **Answered 2026-10-27: as suggested.** Only the persona/style/rules part is editable; the JSON output contract stays fixed in code and is appended after the user's text. |
| **Q4-Q2** | Q4 | Which variables? | ✅ **Answered 2026-10-27: as suggested.** `{profile}`, `{stock}` (staples), `{fridge}`, `{recipes}`, `{language}` — one each per existing prompt block. Saving without one of them shows a warning that names the missing variable and offers "add back" or "save anyway". |
| **P8-Q1** | P8.2 | Users who never picked a language have nothing stored and see German today. After the switch they would suddenly see English. Keep them on German? | ✅ **Answered 2026-10-27: as suggested.** Yes: if the cookbook already has recipes or any app data exists, store `de` once on first load of the new version; only truly new installs get English. |

## 4. Ground rules for every v2.x release

- `rezepte.json` stays **flat-v3** per `SCHEMA.md`; additive fields only.
- **Canonical German** in stored data; `category` stays the German enum; translations are display
  overlays and never persist (guarded by `test-canonical.js`). **Decided for V3 (D8, 2026-10-04): English becomes canonical.** *Amended 2026-12-03 (D8-A): English is the only language; stored text turns English in v3.0-a2 (#196, #197), not with format 4; until then nothing changes here.*
- Shopping list = item-level merge set; **every edit calls `touch()`**, deletes are tombstones.
- Drive scope stays `drive.file`. The only server is the Supabase project (D9: a proper backend from v3.0). Today: I3 inbox, token-checked RPCs, no table access, no recipe data. Hardening is P7; scope beyond sharing is D10.
- No third-party scripts (the BYOK key lives in `localStorage`).
- Every release bumps `BUILD` + SW `CACHE`, lists new modules in the SW `SHELL`, keeps i18n in
  DE/EN/ES/DA with curly inner quotes, and runs `node v2/tests/run.js` **and**
  `npm --prefix v2/e2e test` green.

---

## 5. Shipped log

Full detail lives in the git history, the in-app changelog (`v2/src/version.js`) and the linked docs.

| Version / date | Shipped |
|----------------|---------|
| v2.0 | Offline-first rebuild: cookbook, cooking mode, weekly plan, shopping list, BYOK assistant |
| v2.1 | DE/EN/ES, photo + URL capture, Lager with fridge scan, in-app Guide |
| v2.2 | A1 capture photo reset · A2 AI busy state · A3 editable cook profile · C1 bulk add · D1 icon-based Lager · E1 clear list + undo · E2 sort aisle/A–Z |
| v2.3 | B1 Danish UI · B2 translated base recipes · B3 display overlay |
| 2026-06-13 | A4 bug sweep (shopping aisles in non-DE UI fixed) · G1 full-file edit contract (`SCHEMA.md`) |
| v2.4 | F2 multi-filter AND/OR |
| v2.5 | QW-1 "🥕 Aus Vorrat kochen" · QW-3 honest offline/no-key AI states |
| 2026-06-14 | H1–H4 QA agent fleet (`qa/`, `.claude/agents/`) |
| v2.6–v2.7 (2026-06-14) | K1 shared header + 🍳 → home (= A5, J1) · K2 pure `decideSync` + offline-overwrite fix · K3 accessibility pass · K4 SHELL + canonical guard tests · K5 i18n leak |
| v2.8 | I1 share list as text |
| v2.9 | S1 translated cuisine/season/last-cooked |
| v2.10 / v2.10.1 | I2 shared list with partner (Drive + Picker) · blank-app hotfix + syntax guard test |
| v2.11 | I2 blockers fixed (tombstones, write-only-on-change, Picker loading) · S3 localized shopping names |
| v2.12 | J2 bottom tab bar |
| v2.13 | C2 capture polish · C3 profile-aware capture · D2 shared ingredient catalog |
| v2.14 (2026-10-04) | I3 friends link via Supabase inbox (`v2/docs/SHARING.md`) · PR #8 |
| 2026-10-12 | P2 end-to-end suite (`v2/e2e/`, Playwright): ten core flows + recipe sync across devices, all offline with fakes |
| v2.14.1 (2026-10-12) | Hotfix found by P2: after visiting Settings, every later recipe save failed with „Speichern fehlgeschlagen“ and never reached Drive (leaked listeners); „Jetzt synchronisieren“ stayed disabled |
| v2.15 (2026-10-19) | P1 one sync core (`syncCore.js` + `syncRules.js`) behind recipes and shopping list; fixes the partner-link race and the save-during-pull overwrite |
| 2026-10-12 | QA fleet rework: shared `qa/AGENT-CONVENTIONS.md` (finding IDs, evidence levels, status of old findings), `qa/FIELD-REPORTS.md` intake, all 7 agents re-run → Epic T |
| v2.15.1 (2026-10-19) | Epic T1 · T2 · T3 · T11: saves read Drive first + per-recipe three-way merge (T12 core), re-sync on resume, broken Drive files refused/repaired with backup + mass-delete question, edit form writes German, contract docs |
| v2.15.2 (2026-10-19) | Epic T4 · T7 · T10 (+ their T8 tests): id-less legacy list items get a stable id and their copies collapse to one row (FR-01 main cause), tombstone pruning no longer loops and a long-offline device can't revive pruned deletes, `einkaufsliste.json` validated + escaped + documented |
| v2.15.3 (2026-10-26) | Epic T5 · T6 (+ their T8 tests): one "same item?" rule (recipe, tile, free text, friends, partner sync → one row per item, other units in the same row), tile badge shows that row, Lager beats 🛒, two-in-one lines split, double-tap guard, atomic list writes (AR-10) — closes the FR-01 duplicates |
| v2.16b (2026-10-26) | T9 shopping list clarity: origin on every row, "new since your last visit", undo snackbar for every list action, result sheet instead of `confirm()`, tile stays under the finger, ✕ away from + |
| v2.15b (2026-10-26) | P7 backend hardening: schema rebuild proven by a local test run, AR-12 abuse brakes on `fl_create`, DG-12 atomic friend import, keep-alive, dev/prod switch, ADR D9 (Free + keep-alive now, Pro with V3 accounts) |
| v2.16 (2026-10-26) | AI housekeeping: Q1 one model config + capture/fridge scan on Sonnet 5.5 (capture check by Marcel left) · Q2 assistant prompt caching · Q3 local per-action token log + usage view in Settings |
| v2.16.1 (2026-10-26) | Atomic app updates: the service worker reads only its own cache and no longer refreshes assets piecemeal in the background (could mix old and new modules, and re-created the old cache after the update — e2e 10 flaked under load); stray old caches swept on the next open; e2e 10 also runs the update from the current worker |
| v2.16.2 (2026-10-27) | Two follow-ups to v2.15.1, per Marcel's 2026-10-26 answers: mass-delete prompt now at **≥ 5 recipes or ≥ 20 %** (was > 3 and > 20 %, i.e. from 22 of 105) · translation overlay no longer hides fields edited in German (`buildLangMap(lang, de)` keeps the snapshot originals; edited fields show as stored) · tests: threshold cases in `test-recipe-merge.js`/`test-sync-core.js`, overlay cases in `test-baselang.js`, e2e 02 edit-in-Spanish-stays-visible |
| v2.17 (2026-10-27) | F4 lean cut: sort menu in the search field (newest · last cooked · most cooked · ♥ first · A–Z; remembered per device in `kochv2_sort`, first open = newest), multi-word search over name/ingredients/tips/cuisine ignoring accents and ß, time chips ≤ 15 / ≤ 30 / ≤ 60 (a chip only appears if it adds something), shorter search placeholder · `filter.js` `sortRecipes` / `cookedMonthKey` / `searchNorm` · tests: `test-filter.js` (+6), e2e `13-find-recipes.spec.js` |
| v2.18 (2026-11-18, live) | G2 recipe export/import: lossless export file (#29), Markdown share (#30), import core (#25), import UI (#42), untrusted-file hardening (#36 #49 #50 #48), canonical menu export (#35), export download fallback (#83) · QA-02/TW-15 month names (#28 #51) · P8.1/P8.2 i18n clean-up + English default (#26 #43) · UX-18 contrast (#39) · ahead of plan: Q4.1/Q4.2 editable assistant instructions (#69 #70), G3.1 `origin` field (#72), Q5 chat on 5.5 models (#79), R2.1 ingredient master + R3.1 matcher (#61 #62), QW-2/QW-4/QW-8 (#63 #65 #64) |
| v2.19 (2026-11-21) | G3.2 assistant proposes recipe changes, nothing saved before confirm (#73) · R2.2 ingredient master 70 → 113 (#105) · R3.2 `items[]` re-link on load, schema, export/import (#107) · DG-19 re-import of own export no longer duplicates (#89) · TW-22 `sameCollection` truth table (#92) |
| v2.21 (2026-12-02) | L2.1 `estimateNutrition` (#124) · L2.2 kcal on card and detail (#126) · L3 outlier tool (#125) · M3 goal-aware assistant (#156) · AR-15 move file carries nutritionGoal + deviceId (#174) · UX-01/UX-02 cook-mode timer buttons 44 px and timer chip (#177 #178) · R4.2 ingredient line model (#162) · R5.1/R5.2 unmatched lines (#169 #170) · DG-24 twin merge lastCooked (#150) · TW-31 goal limits + hint (#151) |
| v2.20 (2026-11-28) | G3.3 assistant deletes only user-created recipes, guard in code (#74) · P5 move helper (#108) · M1 nutrition goal in the cook profile (#138) · R2.3 ingredient master 113 → 150 (#106) · R4.1 `searchIngredients` type-ahead core (#139) · BH-16/DG-22 lost Drive ack no longer forks a recipe or drops another device's ♥/rating/photos (#90 #130) · DG-20/DG-21 import `items[]` cleaned, doubled items fixed (#111 #112) · TW-23/26/27 month parsing, `coerceUpdate` tips, pinned behaviour (#93 #113 #114) · TW-20 twin merge decision (#91) · BH-14 import sheet in UI language (#84) · C-5 same-origin isolation (#135) · ADRs: hosting/URL layout (#141), accounts and sharing D10/D11 (#140) |
| v2.22 (2026-12-05) | R6.1 editing a base recipe makes your version (#142) · M2 nutrition filter chips (#165) · BH-19 outlier tool fix (#183) · AR-18 lost-ack recovery by id provenance (#176) · E1.3 clean English starter recipes (#193) |
| v3.0-a1 (2026-12-20, live) | V2-line items inside the domain switch: R4.3 recipe-form rows (#163) · #175 `ing` row key · #184 stable timer chips · #227 fractions · #133 tests |
| v3.0-a2 (2026-12-24, prepared) | V2-line items: R4.4 picked ingredient stored as `items[].ing` (#164) · BH-21/TW-34 step timer (#208 #211) · DG-25 stale edit form (#209) · TW-33 (#210) · TW-30 (#217) · shopping rows BH-25/BH-26/DG-30/DG-32/TW-38 (#243–#247) · staples as whole words (#261) · ingredient master 150 → 448 (#259) · app shortcuts (#239) · filter chips of different kinds combine with AND (PR #271) |

**Architecture decisions worth remembering** (details in the linked files):
- Sharing models (Epic I): couples = shared Drive file + Google Picker, no backend; friends without
  Google = Supabase inbox + shop window, Drive stays the source of truth. `v2/docs/SHARING.md`.
- Translation (*retired by epic #202, D8-A 2026-12-03: English only; the overlay goes in v3.0-a6*): pre-translated bundled snapshots for the base recipes only; user recipes stay in
  their input language. Generator `v2/tools/build-snapshots.mjs`.
- QA fleet is read-only: agents write to `qa/findings/`, Marcel promotes findings into a roadmap.
