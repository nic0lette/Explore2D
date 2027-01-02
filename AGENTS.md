# AGENTS.md

Guidelines for coding agents working in `Explore2D`.

## Mandatory Workflow: Test-Driven Development (TDD)

**Always use strict TDD (RED → GREEN → REFACTOR) for every bug fix and feature:**

1. **RED**: Write a focused failing test first in `tests/fast/<area>.test.mjs` (or `tests/slow/` / `tests/e2e/` when genuinely heavy or browser-only). Run it and confirm it fails **for the expected reason**.
2. **GREEN**: Implement the minimal production change needed to make the failing test pass.
3. **REFACTOR**: Clean up duplication or naming while keeping tests green.
4. **VERIFY**: Run `npm run verify:fast` before finishing any task.

Never write production fixes first and backfill tests afterward. If a bug has no regression test yet, add one before fixing it.

## Fast vs. Slow Test Tiers

Keep tests split intentionally by runtime so daily feedback stays instantaneous:

- **Fast suite (`npm test` → `node --test tests/fast/*.test.mjs`)**:
  - **Hard budget: <= 3 seconds total** (currently ~1.0s).
  - Covers core simulation, worldgen invariants, save schema/persistence, story triggers, input/audio/controller logic, particle/render math, server/SW safety (in-process, no TCP loopback needed), and i18n/orphan key checks.
  - Must run on every change and every CI push (`npm run verify:fast`).
  - If a proposed test pushes `npm test` past ~3s, move the heavy loop to `tests/slow/` and keep a fast deterministic slice in `tests/fast/`.
- **Slow & E2E suite (`npm run test:slow`)**:
  - NOT run on every push. Runs via `.github/workflows/slow-suite.yml` (weekly / manual dispatch) or before releases.
  - Covers 480-run cave stress (`tests/slow/cave-stress.test.mjs`), 180-seed archipelago verifier (`sim/verify-seeds.mjs`), 20-run real-physics Sunstone playthrough (`sim/simulate-playthrough.mjs`), fun/economy telemetry (`sim/sim-cave-fun.mjs`, `sim/sim-overworld-fun.mjs`), production build + PWA check (`sim/verify-pwa.mjs`), and headless Chromium Playwright E2E (`tests/e2e/game.spec.mjs`).

## Architecture & Engineering Guardrails

- **DOM-free `src/core/`**: Modules in `src/core/` and `src/data/` must stay 100% DOM-free and directly runnable by Node.js native type-stripping (`node --test`). Never import `window`, `document`, `CanvasRenderingContext2D`, or browser audio/render types into `src/core/`.
- **Erasable TypeScript syntax**: Avoid enums, parameter properties, and namespaces in TS files executed by Node. Use `as const` objects and union types.
- **Single-source-of-truth registries**: Keep biome rules in `src/data/biomes.ts` (`BIOME_DEFS`), island generators in `ISLAND_GENERATORS` (`src/core/islands.ts`), story triggers in `STORY_EVENT_TRIGGERS` (`src/data/story.ts`), and crafting recipes in `RECIPES` (`src/core/recipes.ts`).
- **Shared sim helpers**: Reuse `sim/lib/bots.mjs` and `sim/lib/pathfinding.mjs` instead of duplicating bot logic or BFS pathfinders in `sim/`.
- **Modals & Accessibility**: Every dialog/sheet in `src/ui/` must wrap `src/ui/ModalShell.svelte` (focus mount, Tab trap, focus restoration, Escape handling, backdrop drag-out guard, safe-area insets, reduced-motion transitions).
- **Styling Tokens**: Use variables from `src/styles/tokens.css` (tokenized system `--font-sans` / `--font-serif` stacks, `--z-*` scale with `--z-toast` above modals, WCAG AA contrast). Do not reference unloaded webfonts (`Nunito`, `Fraunces`) or add always-on `backdrop-filter: blur(...)` to gameplay HUD chrome.
- **Internationalization**: Put all user-facing strings in `src/locales/en.json`, format numbers with `formatNumber()`, avoid hardcoded UI copy, and keep zero orphan keys (`tests/fast/i18n.test.mjs` enforces this).
- **Canvas Rendering**: Route rounded rectangles through `drawRoundRect` in `src/render/canvasUtils.ts` (never unguarded `ctx.roundRect`). Key renderer camera resets on object reference (`lastWorldRef` / `lastCaveRef`), not string ID.

## Verification Checklist

- Every change: `npm run verify:fast` (must report 0 Biome errors/warnings, 0 `tsc`/`svelte-check` errors/warnings, 100% fast tests pass).
- Build, SW, server, or UI changes: `npm run build && npm run sim:pwa` (and `npm run test:e2e` for UI/layout/SW flows).
- Major refactors or releases: `npm run test:slow`.
- Never commit `dist/` or stray scratch files.

## Version Control (`jj`)

This repository is a colocated **Jujutsu** (`.jj/` + `.git/`) repo:

- **Always commit verified changes**: After verifying a completed change, always describe it (`jj describe -m "..."`) and start a fresh empty working copy (`jj new`) so completed work is never left as undescribed working-copy files. Keep unrelated changes in separate commits (using `jj split` when needed).
- Prefer `jj` commands (`jj status`, `jj diff`, `jj log`, `jj describe`, `jj new`, `jj split`) over `git` when inspecting or organizing changes.
- Because `jj` automatically snapshots untracked files in the working copy, never leave temporary or scratch files in the workspace and keep `.gitignore` up to date for generated output (`dist/`, `test-results/`, `playwright-report/`).
- Do not move `main` or push to remote unless explicitly requested by the user.
