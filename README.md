# I Don't Want to Train!

A clean-room, modular TypeScript incremental RPG engine inspired by Proto23's UI and progression mechanics, built with zero frameworks and zero `node_modules` using Deno.

## Architecture

- `src/engine/` — 100% headless, DOM-free simulation core (`GameEngine`, `EventBus`, `ModifierPipeline`, `TimeSystem`, `StatsSystem`, `SkillSystem`, `EffectSystem`, `InventorySystem`, `CombatSystem`, `SceneQuestSystem`, `Save`, `ContentVerifier`).
  - **Zero hardcoded content IDs:** Skills, quests, titles, items, effects, scenes, enemies, and weather all plug into the engine declaratively via `ContentPack` registries, event hooks, and modifiers.
  - **Overridable formulas:** Edit `src/engine/rules.ts` (or pass overrides in `src/content/index.ts`) to change XP curves, energy efficiency, or power rank.
  - **Save safety:** Skills persist `totalXp` and recompute levels on load so tuning XP curves won't corrupt saves.
- `src/content/` — Game-specific data, hooks, quests, scenes, skills, items, enemies, and weather. Everything here can be replaced or expanded without editing `src/engine/`.
- `src/ui/` — Thin DOM renderer subscribing to `GameEngine` events, with CSS Grid named layout presets (`classic` and `stats-right`) in `style.css` and a background-tab-safe Web Worker ticker (`src/ui/ticker.ts`).
- `reference/proto23/` — Local, gitignored clone of `23html/23html.github.io` kept strictly for local mechanics reference (never committed or published).

## Commands

```bash
# Typecheck engine, UI, and tests
deno task check

# Run headless engine tests + static content integrity verifier
deno task test

# Lint TypeScript sources and tests
deno task lint

# Build production browser bundle (no dev toolbar) -> dist/bundle.js
deno task build

# Build development browser bundle (with private DEV toolbar) -> dist/bundle.js
deno task build:dev

# Generate dev-only interactive state-graph visualizer -> dist/graph.html
deno task graph

# Watch mode for active development (includes DEV toolbar)
deno task watch

# Serve locally on http://127.0.0.1:8000
deno task serve
```

## Commit Convention

- **Feature / technical commits:** `<Area>: <Summary>` (e.g., `Engine:`, `Dialogue:`, `UI:`, `UX:`, `Market:`, `Chapter 0:`, `Dev:`, `CI:`, `Initial setup:`) with multi-line bulleted bodies.
- **Release commits & tags (`Release vX.Y.Z`):** Brief, non-technical, player-facing patch notes summarizing what's new since the previous version.
