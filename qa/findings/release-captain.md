# Release-Captain — VERDICT: GO ✅
_2026-12-05 UTC · baseline d0b6d99 (BUILD 2026-12-02-v2.21) → candidate HEAD 3657221 (clean tree, no uncommitted changes) · BUILD 2026-12-05-v2.22 · CACHE koch-v2.22-1 · tests 818/818_

## Gate
- ✅ 1. Suite green — `node v2/tests/run.js`: 818 passed, 0 failed. ⚠️ e2e not run: `v2/e2e/node_modules` missing (warn, not a block).
- ✅ 2. BUILD bumped — 2026-12-02-v2.21 → 2026-12-05-v2.22 (`v2/src/version.js:3`); APP_VERSION 2.22 consistent; CHANGELOG has a v2.22 entry (line 7).
- ✅ 3. SW cache bumped — koch-v2.21-1 → koch-v2.22-1 (`v2/sw.js:21`).
- ✅ 4. Shell completeness — every `v2/src/**/*.js` appears in SHELL (glob check: 0 missing); changed snapshot `data/rezepte.snapshot.en.json` is in SHELL (`v2/sw.js:108`). `add.html` deliberately excluded, documented in `v2/sw.js:23` (needs network for Supabase).
- ✅ 5. Manifest & icons — parses; start_url `./`, scope `./`; icon-192.png and icon-512.png exist.
- ✅ 6. Paper trail — CHANGELOG entry present; ROADMAP.md and ROADMAP-V2.md updated in the release commit. I did not check the content of the ROADMAP-V2 edits line by line.
- ✅ 7. Secrets / debris — diff d0b6d99..HEAD under `v2/`: no `sk-ant-`, `client_secret`, `service_role`, `eyJ`, `debugger` or `console.log` added.
- ✅ 8. Uncommitted noise — `git status` is clean.

## Blocking (fix before push)
none

## Warnings (won't block)
- e2e (Playwright) not run: dependencies are not installed (`npm --prefix v2/e2e ci` needed). Run it in CI or locally before merging.

## Definition drift
none
