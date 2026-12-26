# Koch v2 — Personal Cookbook PWA

A personal, offline-first cookbook app with optional AI features via Bring Your Own Key (BYOK).
Lives in the `app/` folder of this repo and is served at `https://citchen.de/app/` (until v3.0-a1:
`marcipane3.github.io/Citchen/v2/`; `v2/` now only holds redirect stubs). The repo root is the landing page.

## Features
- 📖 **Recipe browser** with search (name/ingredient), category/cuisine/season filters, favorites & ratings
- ✏️ **Recipe capture**: manual entry, photo scan (camera, gallery or shared from another app) incl. stacks of cookbook pages (AI vision), URL import (AI via web_fetch)
- 👨‍🍳 **Cooking mode**: full-screen steps, live portion scaler, per-step timers, screen wake-lock
- 🗓️ **Weekly meal planner**: deterministic generator (everyday/weekend slots, rotation, lock a day,
  reroll, pick from cookbook, leftover days) — plus an optional AI tweak
- 🛒 **Shopping list**: auto-generated from the meal plan or any recipe; in-stock items subtracted
- 📦 **Lager**: always-on pantry (on/off toggles) + fridge fresh items with AI photo scan
- 🌍 **Multilingual**: German (default), English, Spanish — switch any time, no reload
- 🤖 **AI features** powered by your own Anthropic API key (stored locally, sent only to Anthropic)

## AI Features (BYOK)
All AI features require an Anthropic API key:
1. Settings → AI settings → paste your API key from the [Anthropic console](https://platform.claude.com/settings/keys)
2. The key is stored only in your browser's `localStorage` — never synced to Drive, never logged
3. Unlocks: recipe photo scan, URL recipe import, fridge photo scan, AI recipe suggestions & plan tweaks

The free tier (cookbook, cooking mode, planner, shopping list, Lager) works fully offline with **no key**.

## No backend, no account, no tracking
This app has no server. Recipe data lives in your browser (IndexedDB) and, when you sign in,
syncs to a single `rezepte.json` in your Google Drive (`drive.file` scope, in-place update).
AI calls go directly from your browser to the Anthropic API.

## Tech
- Vanilla JS + Web Components, **native ES modules, no bundler / no build step**
- PWA: installable, offline-capable (service worker + IndexedDB)
- Data: IndexedDB (recipes/plans/lists/settings); small flags in `localStorage`
- AI: Anthropic API direct from the browser. **All model IDs and prices live in
  `src/ai/models.js`** (v2.16): `claude-sonnet-5-6` for capture (photo, URL import via the
  `web_fetch` server tool) and the fridge scan, `claude-haiku-5-5` (default) / `claude-sonnet-5-6`
  for text generation (model picker in Settings → AI settings). The assistant's system prompt is prompt-cached;
  every call's `usage` is logged on the device (`src/ai/usage.js`, AI settings → Cost).
- Schema: flat v3 (`SCHEMA.md`) — string ingredients, single `tips` string, 16 fixed categories;
  fully compatible with v1 so both apps share the same Drive file.

## Run locally
No build needed — serve the repo and open `/app/`:
```
python -m http.server 8010
# → http://localhost:8010/app/
```
Tests (no deps, offline): `node app/tests/run.js`
End-to-end browser tests (dev-only, Playwright): `npm --prefix app/e2e test` — setup and coverage
in [`e2e/README.md`](e2e/README.md).

## Deploy
Push to `main`; GitHub Pages serves `/v2` automatically. Bump `CACHE` in `sw.js` and `BUILD`
in `src/version.js` on each release so installed clients update on the next load. Since v2.16.1 the
service worker no longer refreshes files in the background — a release that leaves `sw.js`
unchanged never reaches installed clients (e2e `10-update` fails on a missing bump).
