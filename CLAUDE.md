# Citchen (Koch) — project guide for Claude

Read this first, every session. It is short on purpose; details live in the files it points to.
If this file and the code disagree, the code wins. Note the drift in your final message.

## What this is
A personal cooking PWA ("Koch v2", becoming **Citchen** in V3) for Marcel, his partner and friends.
Live at `https://citchen.de/app/` (since the domain switch, v3.0-a1; the old
`marcipane3.github.io/Citchen/…` address redirects there). The root `index.html` is the landing page,
`privacy/` the privacy policy; `v2/` only holds redirect stubs for old links (keep them). v1 is archived
(tag `v1-final`).
Preview of `next`: `https://next.citchen.de/app/` (test account only; `docs/process/PREVIEW-NEXT.md`).
Plans: `ROADMAP.md` (what's next, index) → `ROADMAP-V2.md` (v2.x line) · `ROADMAP-V3.md` (V3 line) ·
`docs/v3/` (decisions, ADRs). Data contract: `SCHEMA.md`.

## Stack (no build step, by design)
- Vanilla JS ES modules in `app/src/`. No framework, no bundler, no npm for the app, no third-party scripts.
- Local-first: IndexedDB (`data/db.js`), cache-first service worker (`app/sw.js`, `CACHE` + `SHELL`).
- Sync: Google Drive, scope `drive.file`: `rezepte.json` (recipes) and `einkaufsliste.json` (shopping
  list), through one engine (`data/syncCore.js` + `syncRules.js`; config in `sync.js` / `listSync.js`).
- Supabase: friends inbox only, token-checked RPCs, no table access (`data/friendInbox.js`,
  `supabase/migrations/`).
- AI: Anthropic API from the browser with the user's own key (BYOK). Model IDs live **only** in
  `app/src/ai/models.js` (a test enforces this).
- Interface text: English only, in `app/src/i18n.js`. Starter recipes are English; fixed values are stored in German
  and shown in English.

## Map
`app/src/app.js` (boot) · `router.js` · `store.js` · `data/` (persistence, sync, schema, merge) ·
`features/<area>/` (cookbook, cooking, shopping, planner, lager, capture, assistant, settings, …) ·
`ai/` · `ui/` · `app/tests/` (unit, `run.js` lists every file) · `app/e2e/` (Playwright) ·
`supabase/` (migrations + tests) · `qa/` (QA fleet) · `.claude/agents/` (the `koch-*` reviewers) ·
`.claude/skills/` (pipeline roles).
Ignore unless asked: `00_`–`05_*.md`, `Projektwissen1.md`, `files.zip`, `.planning/` (old tools and handoffs).

## Commands
```bash
node app/tests/run.js                         # unit, offline, ~seconds — must stay green
node app/tools/check-snapshots.mjs            # starter recipes valid
node app/tools/gen-shell.mjs                  # rewrite the offline file list and the preload list
npm --prefix app/e2e ci && npm --prefix app/e2e test   # Playwright e2e (Chromium preinstalled in cloud)
bash supabase/tests/run.sh                   # migrations on a throwaway Postgres (needs Postgres ≥ 15)
python -m http.server 8011                   # run locally: http://localhost:8011/app/ (landing at /)
```

## Rules that are never broken
1. `rezepte.json` stays flat-v3 per `SCHEMA.md`; **additive fields only**. A format change is `risk:needs-human`.
2. Text the app supplies is English; own recipes stay as written; fixed values such as `category` stay German
   (`test-canonical.js`, `test-english-starters.js`).
3. Shopping list: every edit calls `touch()`; deletes are tombstones.
4. Everything rendered from files or users goes through `esc()`. No `innerHTML` with raw data.
5. After adding, renaming or removing a file or an import in `app/`, run `node app/tools/gen-shell.mjs`: it writes `SHELL`
   (`app/sw.js`) and the preload list (`app/index.html`). Never edit those lists by hand (`test-sw-shell.js`).
6. New UI text in English, with curly inner quotes.
7. No secrets in the repo. The Supabase publishable key is public by design; nothing else is.
8. Never call production Drive, Supabase or Anthropic from tests or scripts.
9. A test that fails is a bug to fix, never a test to skip or delete.

## Definition of Done (a PR into `next`)
- Each acceptance criterion of the issue is proven by a named test that fails without the change.
- Unit + e2e (+ supabase if touched) green locally and in CI.
- Rules above hold; diff stays inside the issue's scope; no debris (logs, temp files, commented code).
- **Not** in feature PRs: `BUILD`/`APP_VERSION`/`CHANGELOG` (`app/src/version.js`), `CACHE` (`app/sw.js`),
  any `ROADMAP*.md`. Release-prep does those once per release.

## How work flows (details: `docs/process/AGENT-PIPELINE.md` §14)
- **Live sessions with Marcel (since 2026-12-22).** Marcel brings a goal; Claude builds it in one session as
  one PR into **`next`** (integration). The scheduled agents are paused; don't rely on a night run.
- **Independent review before merge:** a fresh reviewer agent that didn't write the code checks the PR when it
  touches `data/`, `store.js`, `features/shopping/`, `features/lager/`, or anything that writes Drive or IndexedDB
  (`koch-bug-hunter`; add `koch-data-guardian` for file formats, sync and merge). Fix P0/P1 before asking for the merge.
- **Merge into `next`:** Marcel, or Claude when Marcel says so for that PR.
- **Release on demand:** when Marcel says "release", follow `.claude/skills/release-prep/SKILL.md`. `next` → **`main`**
  only through a release PR that Marcel merges after ~1 h of device checks on the preview.
  `main` = production (GitHub Pages). Never push to `main` or `next`.
- While a `release` PR into `main` is open, nothing is merged into `next` (release freeze).
- GitHub Issues with `status:*` labels are the backlog, versions = milestones. A PR names its issues (`Refs #N`).
  Bugs found on the way become issues; small ones in the same area are fixed in the same PR.
- The role skills (`/refine`, `/build-next`, `/review-pr`, `/release-prep`, `/propose`) still work by hand.
- **GitHub from Claude Code: REST only.** `gh api repos/Marcipane3/Citchen/...`. `gh pr list`,
  `gh issue list` and Projects use GraphQL and fail in cloud sessions.
- Unattended agent PRs never touch `supabase/`, `.github/`, `.claude/`, `CLAUDE.md` (`.github/workflows/policy.yml` enforces it).
  Those changes happen with Marcel in an interactive session.

## Working with Marcel
- Marcel is an industrial engineer, not a full-time developer. Explain trade-offs in plain words and recommend one option.
- He writes German or English; answer in his language. Code comments may be German; docs are English.
- Device checks are his scarce resource. Bundle them into the release checklist, ~1 h max per release
  (4–6 h/week in total).
