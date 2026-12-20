# Release-Captain — VERDICT: GO ✅
_2026-12-16 UTC · baseline origin/main 31ad50d (v2.22, BUILD 2026-12-05-v2.22; v2.22 release 6632c33) → candidate HEAD af56989 + uncommitted bump (version.js, sw.js, ROADMAP*.md, qa/findings) · BUILD 2026-12-16-v3.0-a1 · CACHE koch-v2-v3.0-a1-1 · tests 876/876_

## Gate
- ✅ 1. Suite green — `node app/tests/run.js`: 876 passed, 0 failed (includes test-sw-shell and test-origin-isolation). ⚠️ e2e not run: `app/e2e/node_modules` missing (warn, not a block).
- ✅ 2. BUILD bumped — 2026-12-05-v2.22 → 2026-12-16-v3.0-a1 (`app/src/version.js:2`); APP_VERSION 3.0-a1 (line 3) consistent; CHANGELOG entry v3.0-a1 present (line 7).
- ✅ 3. SW cache bumped — koch-v2.22-1 → koch-v2-v3.0-a1-1 (`app/sw.js:21`). The prefix `koch-v2` is kept on purpose (test-origin-isolation enforces it), so the name differs from the `koch-v<version>-1` scheme; the value did change, so the bump works.
- ✅ 4. Shell completeness — glob of every `app/src/**/*.js` vs SHELL: 0 missing. Styles (3), icons, manifest, index.html, and data snapshots/ingredients.json are in SHELL. `add.html` is deliberately not precached; documented at `app/sw.js:23-25` (needs network for Supabase).
- ✅ 5. Manifest & icons — parses; start_url `./`, scope `./`; icon-192.png and icon-512.png exist in `app/`.
- ✅ 6. Paper trail — CHANGELOG entry present; ROADMAP.md, ROADMAP-V2.md and ROADMAP-V3.md updated with v3.0-a1 status (`ROADMAP-V3.md:73`). I did not audit the "Recommended next" queue line by line.
- ✅ 7. Secrets / debris — diff origin/main..working tree under `app/`: no real secrets. `sk-ant-` hits are the e2e fake key `sk-ant-e2e-not-a-real-key`, the key-format check, and UI placeholder text. The only `console.log` is `app/src/app.js:45`, which is unchanged from the baseline (moved from `v2/`). No `debugger`, `service_role` or `eyJ` found.
- ✅ 8. Uncommitted noise — uncommitted: ROADMAP.md, ROADMAP-V2.md, ROADMAP-V3.md, app/src/version.js, app/sw.js, qa/findings/{bug-hunter,data-guardian,test-warden}.md. Only version.js and sw.js affect the deploy, and both belong to the release. The rest sit outside `app/`, so they don't change what ships, but they must be committed with the release PR.

## Blocking (fix before push)
none

## Warnings (won't block)
- e2e (Playwright) not run: `npm --prefix app/e2e ci` is needed. This release moves the app from `/v2/` to `/app/`, so run `20-domain-switch.spec.js` and `09-offline.spec.js` in CI or locally before merge.
- The uncommitted bump and ROADMAP edits must be committed to the release branch, or they will not be in the PR.

## Definition drift
Agent file still names `v2/` paths and `v2/tests/run.js`; the app now lives in `app/`. The deploy URL is now citchen.de/app, not `/Citchen/v2/`. Legacy `v2/` holds only redirect stubs (`v2/index.html`, `v2/add.html`).
