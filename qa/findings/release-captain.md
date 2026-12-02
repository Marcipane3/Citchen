# Release-Captain — VERDICT: GO ✅
_2026-12-02 (UTC) · baseline origin/main b22c75e (merge of PR #153, v2.20, BUILD 2026-11-28-v2.20, CACHE koch-v2.20-1) → candidate HEAD 9e9d5be (= origin/next) + uncommitted v2/src/version.js and v2/sw.js · BUILD 2026-12-02-v2.21 · CACHE koch-v2.21-1 · tests 779/779_

Compared `git diff origin/main -- v2/` (38 files incl. tests) plus the uncommitted bump. Branch: release-bump/2.21.

## Gate
- [✅] 1. Suite green: `node v2/tests/run.js` 779 passed, 0 failed. e2e not run: `v2/e2e/node_modules` is missing (warning).
- [✅] 2. BUILD bumped: `2026-11-28-v2.20` to `2026-12-02-v2.21` (v2/src/version.js:2). `APP_VERSION "2.21"` (:3) consistent. CHANGELOG has a v2.21 entry at the top (:8).
- [✅] 3. SW cache bumped: `koch-v2.20-1` to `koch-v2.21-1` (v2/sw.js:21).
- [✅] 4. Shell completeness: a loop over every tracked `v2/src/**/*.js` against the literal SHELL strings found 0 missing. The two new modules (`data/nutrition.js`, `data/ingredientLine.js`) were added to SHELL. Styles, snapshots, `ingredients.json`, `index.html` and icons are listed. `add.html` stays deliberately excluded and is documented (v2/sw.js:23-25).
- [✅] 5. Manifest & icons: manifest parses. `start_url "./"`, `scope "./"`. `icon-192.png` and `icon-512.png` exist.
- [✅] 6. Paper trail: CHANGELOG v2.21 is present. ROADMAP.md and ROADMAP-V2.md mark v2.21 as release PR open, the shipped items are ticked, and the queue is refilled.
- [✅] 7. Secrets / debris: no `sk-ant-`, `client_secret`, `service_role` or `eyJ` in added lines. The only `console.log` hits are in the new CLI tool `v2/tools/nutrition-outliers.mjs`, which is not under `v2/src` and not part of the app.
- [✅] 8. Uncommitted noise: under `v2/` only version.js and sw.js, both intended bump files. No untracked files. ROADMAP*.md and qa/findings/*.md are outside `v2/` and don't affect the deploy.

## Blocking (fix before push)
none

## Warnings (won't block)
- e2e not run: `v2/e2e/node_modules` is missing. Run `npm --prefix v2/e2e ci && npm --prefix v2/e2e test`, or confirm CI is green on the release PR.
- `test-sw-shell.js` still doesn't guard `data/*.json` (carried over from RC-02, optional, effort S).
- ROADMAP-V2.md notes the open BH-19 outlier-tool bug (#183). It affects the dev tool only, not the shipped app.

## Definition drift
none
