# Explore2D

A peaceful, mobile-first procedural 2D survival prototype combining a 3-island top-down overworld with vertical drifting lantern caverns, story/journal exploration, and offline-first PWA support.

## Features

- **3-Island Procedural Archipelago**: Hearth Isle (`96×96`), Amber Atoll (`144×144`), and Rime Crag (`160×160`) connected by repairable ancient portals.
- **Cozy Survival & Explorer Modes**: Warmth/energy management, day/dawn/dusk/night cycle, dynamic weather (Sunbeam, Breeze, Fireflies, Starfall), Chime Shrines, wisps, and Hearth upgrades (Lv 1–4).
- **Drifting Lantern Caverns**: Vertical buoyant physics across Tiers 1–4 with wind currents, spore pads, hoops, blooming buds, star caches, harmony bells, mastery stars, and combo surge flow.
- **Crafting & Metroidvania Gear**: Campfires, bridges, waystones, wind chime posts, consumables, and progression gear (Moss Lantern, Traveler Cloak, Wall-Grip Gloves, Spring Boots, Leaf Glider, Resonance Charm).
- **Story & Mystery Journal**: Companions, lore POIs, multi-step quests, and collectible journal entries.
- **Mobile-First Controls & PWA**: Virtual thumbstick with Outer Dash Ring and Quick Thumb-Bounce, keyboard/touch parity, Web Audio synthesizer, 3 save slots, and hashed offline Service Worker caching.

## Quick Start

Requires **Node.js >= 24.0.0** (uses native TypeScript type-stripping for fast unit tests).

```bash
npm install
npm run dev       # Start Vite dev server
npm run build     # Build production bundle + hashed Service Worker into dist/
npm start         # Serve dist/ locally via server.js
```

## Architecture

```text
src/
  core/           # DOM-free simulation, worldgen, recipes, save schema (Node-runnable)
    overworld/    # Locomotion, collision, foraging, weather, shrines/wisps, survival, rescue
    drift/        # Cave generation, buoyant physics, mastery scoring
    state/        # State factory, island travel, actions, serialization
  data/           # Declarative registries (biomes.ts, story.ts)
  app/            # Controller orchestration, persistence, save/modal/toast/viewport/HUD/PWA
  input/          # Touch/pointer/keyboard input manager
  audio/          # Web Audio API synth (master gain -> compressor -> voice cap)
  render/         # Canvas 2D renderers, chunked terrain cache, fixed-pool particles, minimap
  i18n/           # Framework-free localization core + reactive Svelte 5 store
  locales/        # en.json (single source of truth for UI text)
  styles/         # Tokenized design system (tokens.css)
  ui/             # Svelte 5 HUD, TitleOverlay, ModalShell, and modals
tests/
  fast/           # Fast deterministic unit/invariant suite (npm test, ~1s)
  slow/           # Heavy Monte Carlo cave stress tests (480 runs)
  e2e/            # Headless Chromium Playwright E2E tests
sim/              # Autonomous playthrough, seed verifier, physics tuner, fun telemetry
  lib/            # Shared bot drivers and BFS pathfinder
```

## Testing Tiers

| Command | Scope | Typical Runtime | When to Run |
| --- | --- | --- | --- |
| `npm test` | All `tests/fast/*.test.mjs` (server/SW, worldgen, overworld, drift, saves, story, input, audio, controller, render/particles, i18n) | **~1 second** | Every edit / every push |
| `npm run verify:fast` | Biome lint + `tsc` / `svelte-check` + `npm test` | **~2–3 seconds** | Every PR / before committing |
| `npm run test:slow` | 480-run cave stress, 180-seed verifier, 20-run real-physics playthrough, fun telemetry, build + PWA check, Playwright E2E | Longer (tens of seconds) | Periodically / weekly CI / before releases |
| `npm run test:e2e` | Playwright headless Chromium against `dist/` served at `/Explore2D/` | ~10–15 seconds | UI, modal, layout, or SW changes |
| `npm run sim:tune` | Non-mutating physics parameter sweep | ~5–15 seconds | Balance tuning |

## Deployment & PWA

- **GitHub Pages**: `.github/workflows/deploy-pages.yml` runs `npm run verify:fast`, `npm run build`, and `npm run sim:pwa`, then deploys `dist/` under `/Explore2D/`.
- **Weekly Slow Suite**: `.github/workflows/slow-suite.yml` runs the heavy simulation suite and Playwright E2E on a weekly schedule or manual dispatch.
- **Static Server (`server.js`)**: Serves `dist/` with path-traversal and symlink-escape protection, security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Content-Security-Policy`), and graceful shutdown.
- **Service Worker (`src/sw-template.js`)**: Built with an 8-character SHA-256 content hash (`explore2d-v*-<hash>`), scoped cache cleanup preserving sibling apps on shared origins, cache-first `./assets/*`, and offline fallback.

## License

Explore2D is licensed under the **GNU General Public License v3.0** (`GPL-3.0-or-later`). See [LICENSE](LICENSE) for the full text.
