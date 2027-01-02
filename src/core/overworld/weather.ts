import { OW_TILE, RESOURCE, SURVIVAL, WEATHER_TYPES, WORLD_SIZE } from '../constants.ts';
import { hashSeed, mulberry32 } from '../prng.ts';
import type { DayPhase, GameEvent, GameState } from '../types.ts';
import { bfsReachable, inBounds, isPassableOverworld, tileIndex } from '../worldGen.ts';

export function getDayPhase(timeOfDay: number): DayPhase {
  if (timeOfDay >= 0.16 && timeOfDay < 0.22) return 'dawn';
  if (timeOfDay >= 0.22 && timeOfDay < 0.68) return 'day';
  if (timeOfDay >= 0.68 && timeOfDay < 0.8) return 'dusk';
  return 'night';
}

export function isInsideSunbeam(state: GameState, px: number, py: number): boolean {
  const beams = state.weather?.sunbeams;
  if (!beams || state.weather?.type !== WEATHER_TYPES.SUNBEAM) return false;
  for (const sb of beams) {
    if (Math.hypot(px - sb.x, py - sb.y) <= sb.r) return true;
  }
  return false;
}

export function updateWeather(state: GameState, dt: number, phase: DayPhase, events: GameEvent[]): void {
  if (!state.weather) {
    state.weather = {
      type: WEATHER_TYPES.CALM,
      timer: 32,
      windX: 0.8,
      windY: -0.6,
      starfalls: [],
      sunbeams: []
    };
  }
  const w = state.weather;
  w.timer -= dt;

  if (w.type === WEATHER_TYPES.SUNBEAM && w.sunbeams) {
    for (let i = 0; i < w.sunbeams.length; i++) {
      const sb = w.sunbeams[i];
      sb.x += Math.cos(state.elapsedSec * 0.25 + i * 2) * 14 * dt;
      sb.y += Math.sin(state.elapsedSec * 0.21 + i * 2) * 10 * dt;
    }
  }

  // Clear phase-mismatched active weather cleanly
  if (phase !== 'night' && (w.type === WEATHER_TYPES.STARFALL || (w.starfalls && w.starfalls.length > 0))) {
    w.starfalls = [];
    if (w.type === WEATHER_TYPES.STARFALL) {
      w.type = WEATHER_TYPES.CALM;
      w.timer = Math.max(w.timer, 24);
    }
  }
  if (phase === 'night' && w.type === WEATHER_TYPES.SUNBEAM) {
    w.sunbeams = [];
    w.type = WEATHER_TYPES.CALM;
    w.timer = Math.max(w.timer, 24);
  }

  if (w.timer > 0) return;

  const rng = mulberry32(hashSeed(`${state.seed}::weather::d${state.day}::${Math.floor(state.elapsedSec)}`));

  if (w.type !== WEATHER_TYPES.CALM) {
    w.type = WEATHER_TYPES.CALM;
    w.timer = 55 + rng() * 25;
    w.sunbeams = [];
    if (state.world.wisps) {
      state.world.wisps = state.world.wisps.filter((ws) => !ws.temp);
    }
    return;
  }

  if (phase === 'night') {
    const size = state.world.size || WORLD_SIZE;
    w.type = WEATHER_TYPES.STARFALL;
    w.timer = 52;
    w.starfalls = [];
    const ptx = Math.floor(state.player.x / OW_TILE);
    const pty = Math.floor(state.player.y / OW_TILE);
    const reach = bfsReachable(state.world.tiles, state.world.bridgeTiles, ptx, pty, state.gear, size);
    const count = 3;
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < 50; tries++) {
        const ang = rng() * Math.PI * 2;
        const dTiles = 6 + rng() * 14;
        const tx = Math.round(state.player.x / OW_TILE + Math.cos(ang) * dTiles);
        const ty = Math.round(state.player.y / OW_TILE + Math.sin(ang) * dTiles);
        if (!inBounds(tx, ty, size)) continue;
        const idx = tileIndex(tx, ty, size);
        if (!reach[idx]) continue;
        if (!isPassableOverworld(state.world.tiles[idx], state.world.bridgeTiles.has(idx), state.gear))
          continue;
        w.starfalls.push({
          id: `sf-${state.day}-${i}`,
          tx,
          ty,
          x: (tx + 0.5) * OW_TILE,
          y: (ty + 0.5) * OW_TILE,
          fallProgress: 0,
          collected: false
        });
        break;
      }
    }
    events.push({ type: 'weather_change', weather: WEATHER_TYPES.STARFALL });
  } else if (phase === 'dusk' || phase === 'dawn') {
    const size = state.world.size || WORLD_SIZE;
    w.type = WEATHER_TYPES.FIREFLIES;
    w.timer = 42;
    if (state.world.wisps) {
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + rng() * 0.4;
        const d = 110 + rng() * 180;
        const wx = Math.max(OW_TILE * 3, Math.min((size - 3) * OW_TILE, state.player.x + Math.cos(ang) * d));
        const wy = Math.max(OW_TILE * 3, Math.min((size - 3) * OW_TILE, state.player.y + Math.sin(ang) * d));
        state.world.wisps.push({
          id: `temp-wisp-${state.day}-${i}`,
          kind: 'ember',
          x: wx,
          y: wy,
          homeX: wx,
          homeY: wy,
          vx: 0,
          vy: 0,
          phase: rng() * Math.PI * 2,
          respawnTimer: 0,
          guideTarget: null,
          guideTimer: 0,
          temp: true
        });
      }
    }
    events.push({ type: 'weather_change', weather: WEATHER_TYPES.FIREFLIES });
  } else {
    if (rng() < 0.5) {
      w.type = WEATHER_TYPES.SUNBEAM;
      w.timer = 44;
      w.sunbeams = [];
      for (let i = 0; i < 3; i++) {
        const ang = rng() * Math.PI * 2;
        const d = i === 0 ? 70 : 160 + rng() * 150;
        w.sunbeams.push({
          x: state.player.x + Math.cos(ang) * d,
          y: state.player.y + Math.sin(ang) * d,
          r: 82
        });
      }
      events.push({ type: 'weather_change', weather: WEATHER_TYPES.SUNBEAM });
    } else {
      const ang = rng() * Math.PI * 2;
      w.type = WEATHER_TYPES.BREEZE;
      w.timer = 44;
      w.windX = Math.cos(ang);
      w.windY = Math.sin(ang);
      events.push({ type: 'weather_change', weather: WEATHER_TYPES.BREEZE });
    }
  }
}

export function stepStarfalls(state: GameState, dt: number, events: GameEvent[]): void {
  const starfalls = state.weather?.starfalls;
  if (!starfalls) return;
  const player = state.player;
  for (const sf of starfalls) {
    if (sf.collected) continue;
    if (sf.fallProgress < 1) {
      sf.fallProgress = Math.min(1, sf.fallProgress + dt * 0.65);
      continue;
    }
    const catchR = player.dashTimer > 0 ? 36 : 26;
    if (Math.hypot(player.x - sf.x, player.y - sf.y) <= catchR) {
      sf.collected = true;
      state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 1;
      state.inventory[RESOURCE.MOSS] = (state.inventory[RESOURCE.MOSS] || 0) + 1;
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 25);
      if (state.stats) state.stats.starfallsCollected = (state.stats.starfallsCollected || 0) + 1;
      events.push({ type: 'starfall_pickup', resource: RESOURCE.CRYSTAL, amount: 1, x: sf.x, y: sf.y });
    }
  }
}
