# Citchen

A personal cooking PWA: cookbook, cooking mode, shared shopping list, week plan, pantry and an
optional AI assistant (bring your own Anthropic key). Local-first, no build step, no account.

**Live:** <https://citchen.de/app/> · landing page <https://citchen.de/> ·
preview of `next`: <https://next.citchen.de/app/> (test account only)

## What is where

| Path | What it is | Served at |
|------|------------|-----------|
| `index.html`, `site.css` | Landing page | `/` |
| `privacy/` | Privacy policy | `/privacy/` |
| `app/` | The app (vanilla JS ES modules, service worker, tests) — see [`app/README.md`](app/README.md) | `/app/` |
| `v2/` | Redirect stubs only: old links to `/v2/…` (bookmarks, home-screen icons, friends links) go to `/app/…` | `/v2/` |
| `supabase/` | Friends-link backend: migrations + tests | — |
| `docs/`, `ROADMAP*.md`, `SCHEMA.md` | Plans, decisions, data contract | — |
| `qa/`, `.claude/` | QA fleet and the agent pipeline | — |

Start with [`CLAUDE.md`](CLAUDE.md) (project guide) and [`ROADMAP.md`](ROADMAP.md) (what is next).

## Run locally

```bash
python -m http.server 8011        # then open http://localhost:8011/app/
node app/tests/run.js             # unit tests, offline
```

## History

- **v1** (single-file app at the repo root) is archived: git tag `v1-final`.
- **v2** lived at `marcipane3.github.io/Citchen/v2/` until the domain switch to `citchen.de`
  (v3.0-a1, December 2026). Hosting and URL layout: `docs/v3/adr/ADR-HOSTING-url-layout.md`.
