import { OW_PLAYER, OW_TILE, RESOURCE, SURVIVAL, WEATHER_TYPES } from '../constants.ts';
import type { ChimeShrine, GameEvent, GameState, ResourceId, ShrineStone } from '../types.ts';
import { revealFog } from './collision.ts';

export function lightShrineStone(
  state: GameState,
  shrine: ChimeShrine,
  stone: ShrineStone,
  events: GameEvent[]
): void {
  if (shrine.solved || stone.lit) return;
  stone.lit = true;
  if (shrine.activeTimer <= 0) {
    shrine.maxTimer = state.mode === 'explorer' ? 12.0 : 9.0;
    shrine.activeTimer = shrine.maxTimer;
  }
  const sx = (stone.tx + 0.5) * OW_TILE;
  const sy = (stone.ty + 0.5) * OW_TILE;
  const litCount = shrine.stones.filter((s) => s.lit).length;
  events.push({ type: 'shrine_stone', shrineId: shrine.id, stoneIndex: litCount, x: sx, y: sy });

  if (litCount >= shrine.stones.length) {
    shrine.solved = true;
    shrine.activeTimer = 0;
    if (state.solvedShrines) state.solvedShrines.add(shrine.id);
    if (state.stats) state.stats.shrinesSolved = (state.stats.shrinesSolved || 0) + 1;
    revealFog(state.world, shrine.tx, shrine.ty, 12);
    for (const [res, amt] of Object.entries(shrine.reward) as Array<[ResourceId, number]>) {
      state.inventory[res] = (state.inventory[res] || 0) + amt;
    }
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 20);
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 20);
    events.push({ type: 'shrine_complete', shrineId: shrine.id, reward: shrine.reward, x: sx, y: sy });
  }
}

export function stepShrines(state: GameState, dt: number, events: GameEvent[]): void {
  const { world, player } = state;
  if (!world.shrines) return;
  for (const sh of world.shrines) {
    if (sh.solved) continue;
    if (sh.activeTimer > 0) {
      sh.activeTimer -= dt;
      if (sh.activeTimer <= 0) {
        sh.activeTimer = 0;
        for (const st of sh.stones) st.lit = false;
      }
    }
    for (const st of sh.stones) {
      if (st.lit) continue;
      const sx = (st.tx + 0.5) * OW_TILE;
      const sy = (st.ty + 0.5) * OW_TILE;
      if (Math.hypot(player.x - sx, player.y - sy) <= 28) {
        lightShrineStone(state, sh, st, events);
      }
    }
  }
}

export function stepWisps(state: GameState, dt: number, events: GameEvent[]): void {
  const { world, player } = state;
  if (!world.wisps) return;
  const lerpAlpha = 1 - Math.exp(-1.4 * dt);

  for (const ws of world.wisps) {
    if (ws.respawnTimer > 0) {
      ws.respawnTimer -= dt;
      continue;
    }
    ws.phase += dt * 2.2;
    let targetX = ws.homeX + Math.sin(ws.phase * 0.7) * 52;
    let targetY = ws.homeY + Math.cos(ws.phase * 0.55) * 44;

    if (ws.kind === 'guide' && (ws.guideTimer > 0 || Math.hypot(player.x - ws.x, player.y - ws.y) < 120)) {
      if (ws.guideTimer > 0) ws.guideTimer = Math.max(0, ws.guideTimer - dt);
      let best: { x: number; y: number } | null = null;
      let bestD = Infinity;
      for (const e of world.entrances) {
        if (state.clearedDungeons.has(e.id)) continue;
        const d = Math.hypot((e.tx + 0.5) * OW_TILE - ws.x, (e.ty + 0.5) * OW_TILE - ws.y);
        if (d < bestD && d > 80) {
          bestD = d;
          best = { x: (e.tx + 0.5) * OW_TILE, y: (e.ty + 0.5) * OW_TILE };
        }
      }
      if (world.shrines) {
        for (const sh of world.shrines) {
          if (sh.solved) continue;
          const d = Math.hypot((sh.tx + 0.5) * OW_TILE - ws.x, (sh.ty + 0.5) * OW_TILE - ws.y);
          if (d < bestD && d > 80) {
            bestD = d;
            best = { x: (sh.tx + 0.5) * OW_TILE, y: (sh.ty + 0.5) * OW_TILE };
          }
        }
      }
      if (world.portals) {
        for (const pt of world.portals) {
          if (pt.repaired) continue;
          const d = Math.hypot((pt.tx + 0.5) * OW_TILE - ws.x, (pt.ty + 0.5) * OW_TILE - ws.y);
          if (d < bestD && d > 80) {
            bestD = d;
            best = { x: (pt.tx + 0.5) * OW_TILE, y: (pt.ty + 0.5) * OW_TILE };
          }
        }
      }
      if (best) {
        const dx = best.x - ws.x;
        const dy = best.y - ws.y;
        const d = Math.hypot(dx, dy) || 1;
        targetX = ws.x + (dx / d) * 140;
        targetY = ws.y + (dy / d) * 140;
      }
    }

    ws.x += (targetX - ws.x) * lerpAlpha;
    ws.y += (targetY - ws.y) * lerpAlpha;

    const catchR = player.dashTimer > 0 ? 34 : 23;
    if (Math.hypot(player.x - ws.x, player.y - ws.y) <= catchR) {
      const mult = state.weather?.type === WEATHER_TYPES.FIREFLIES ? 2 : 1;
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 12 * mult);
      state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 14 * mult);
      const res: ResourceId =
        ws.kind === 'guide'
          ? RESOURCE.CRYSTAL
          : state.weather?.type === WEATHER_TYPES.FIREFLIES
            ? RESOURCE.MOSS
            : RESOURCE.BERRY;
      state.inventory[res] = (state.inventory[res] || 0) + 1;
      if (player.forageTimer > 0)
        player.forageTimer = Math.max(player.forageTimer, OW_PLAYER.FORAGE_STREAK_WINDOW);
      if (state.stats) state.stats.wispsCaught = (state.stats.wispsCaught || 0) + 1;
      events.push({ type: 'wisp_catch', kind: ws.kind, resource: res, amount: 1, x: ws.x, y: ws.y });
      if (ws.temp) {
        ws.respawnTimer = 9999;
      } else {
        ws.respawnTimer = 35;
        ws.x = ws.homeX;
        ws.y = ws.homeY;
      }
    }
  }
}
