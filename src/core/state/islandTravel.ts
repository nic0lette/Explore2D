import { OW_PLAYER, OW_TILE, SURVIVAL, WEATHER_TYPES } from '../constants.ts';
import { generateIsland, ISLAND_DEFS } from '../islands.ts';
import {
  findNearestInteractable,
  findSafeStandPos,
  resetPlayerTransientMotion,
  revealFog
} from '../overworldSim.ts';
import { canAfford, missingItems, spendCost } from '../recipes.ts';
import { syncStoryProgressFromEvents } from '../storyEngine.ts';
import type {
  ActionResult,
  GameEvent,
  GameState,
  IslandDelta,
  IslandId,
  Portal,
  WorldState
} from '../types.ts';
import { tileIndex } from '../worldGen.ts';

export function encodeBitsetBase64(flags: Uint8Array): string {
  const len = flags.length;
  const bytes = new Uint8Array((len + 7) >> 3);
  for (let i = 0; i < len; i++) {
    if (flags[i]) bytes[i >> 3] |= 1 << (i & 7);
  }
  let bin = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function decodeBitsetBase64(b64: string, target: Uint8Array): boolean {
  try {
    const bin = atob(b64);
    const byteLen = bin.length;
    const maxTiles = target.length;
    for (let b = 0; b < byteLen; b++) {
      const val = bin.charCodeAt(b);
      if (val === 0) continue;
      const base = b << 3;
      for (let bit = 0; bit < 8; bit++) {
        const idx = base + bit;
        if (idx >= maxTiles) return true;
        if (val & (1 << bit)) target[idx] = 1;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function snapshotIslandDelta(world: WorldState): IslandDelta {
  const placedStructures = world.structures
    .filter((s) => s.id !== 'hearth-spawn')
    .map((s) => ({ ...s, chimeCd: 0 }));
  const droppedSatchels = world.droppedSatchels.map((sat) => ({
    ...sat,
    items: { ...sat.items }
  }));
  const depletedNodes: Array<{ id: string; regrowTimer: number }> = [];
  for (const n of world.nodes) {
    if (n.depleted && n.regrowTimer > 0) {
      depletedNodes.push({ id: n.id, regrowTimer: Number(n.regrowTimer.toFixed(2)) });
    }
  }
  const wispTimers: Array<{ id: string; respawnTimer: number }> = [];
  for (const w of world.wisps) {
    if (!w.temp && w.respawnTimer > 0) {
      wispTimers.push({ id: w.id, respawnTimer: Number(w.respawnTimer.toFixed(2)) });
    }
  }

  return {
    size: world.size,
    placedStructures,
    bridgeTiles: Array.from(world.bridgeTiles),
    droppedSatchels,
    discoveredB64: encodeBitsetBase64(world.discovered),
    depletedNodes,
    wispTimers
  };
}

export function applyIslandDelta(state: GameState, world: WorldState, delta: IslandDelta | undefined): void {
  const baseStructures = world.structures.filter((s) => s.id === 'hearth-spawn');
  if (delta) {
    if (Array.isArray(delta.placedStructures)) {
      world.structures = [...baseStructures, ...delta.placedStructures.map((s) => ({ ...s }))];
      // Suppress any regenerated nodes sitting underneath restored structures
      for (const st of delta.placedStructures) {
        const sIdx = tileIndex(st.tx, st.ty, world.size);
        const existing = world.nodeAt.get(sIdx);
        if (existing) {
          world.nodeAt.delete(sIdx);
          world.depletedNodes.delete(existing);
          const arrIdx = world.nodes.indexOf(existing);
          if (arrIdx !== -1) world.nodes.splice(arrIdx, 1);
        }
      }
    }
    if (Array.isArray(delta.bridgeTiles)) {
      world.bridgeTiles = new Set(delta.bridgeTiles);
    }
    if (Array.isArray(delta.droppedSatchels)) {
      world.droppedSatchels = delta.droppedSatchels.map((sat) => ({ ...sat, items: { ...sat.items } }));
    }
    if (typeof delta.discoveredB64 === 'string') {
      decodeBitsetBase64(delta.discoveredB64, world.discovered);
    }
    if (Array.isArray(delta.depletedNodes)) {
      const depletedById = new Map(delta.depletedNodes.map((d) => [d.id, d.regrowTimer]));
      for (const n of world.nodes) {
        const timer = depletedById.get(n.id);
        if (timer !== undefined && timer > 0) {
          n.depleted = true;
          n.regrowTimer = timer;
          world.depletedNodes.add(n);
        }
      }
    }
    if (Array.isArray(delta.wispTimers)) {
      const timersById = new Map(delta.wispTimers.map((w) => [w.id, w.respawnTimer]));
      for (const w of world.wisps) {
        const timer = timersById.get(w.id);
        if (timer !== undefined && timer > 0) {
          w.respawnTimer = timer;
        }
      }
    }
  }
  if (state.solvedShrines && world.shrines) {
    for (const sh of world.shrines) {
      if (state.solvedShrines.has(sh.id)) {
        sh.solved = true;
        for (const st of sh.stones) st.lit = true;
      }
    }
  }
  if (state.repairedPortals && world.portals) {
    for (const pt of world.portals) {
      if (state.repairedPortals.has(pt.id)) pt.repaired = true;
    }
  }
  world.mapFullDirty = true;
  if (world.dirtyMapTiles) world.dirtyMapTiles.length = 0;
}

export function repairPortal(
  state: GameState,
  portal: Portal | null | undefined,
  events: GameEvent[] = []
): ActionResult {
  if (!portal) return { ok: false, reason: 'no_portal' };
  if (portal.repaired) return { ok: false, reason: 'already_repaired' };
  if (!portal.cost || !canAfford(state.inventory, portal.cost)) {
    const missing = missingItems(state.inventory, { cost: portal.cost || {} });
    events.push({ type: 'portal_need_resources', portal, missing });
    return { ok: false, reason: 'missing_resources', missing };
  }
  spendCost(state.inventory, portal.cost);
  portal.repaired = true;
  if (!state.repairedPortals) state.repairedPortals = new Set();
  state.repairedPortals.add(portal.id);
  if (!state.unlockedIslands) state.unlockedIslands = new Set(['hearth_isle']);
  state.unlockedIslands.add(portal.targetIslandId);
  state.stats.crafted = (state.stats.crafted || 0) + 1;
  revealFog(state.world, portal.tx, portal.ty, 12);
  state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 20);
  state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 20);
  const px = (portal.tx + 0.5) * OW_TILE;
  const py = (portal.ty + 0.5) * OW_TILE;
  events.push({
    type: 'portal_repaired',
    portal,
    targetIslandId: portal.targetIslandId,
    x: px,
    y: py
  });
  const storyEvs = syncStoryProgressFromEvents(state, events);
  if (storyEvs.length > 0) events.push(...storyEvs);
  return { ok: true, action: 'portal_repaired', targetIslandId: portal.targetIslandId };
}

export function executeIslandTravel(
  state: GameState,
  targetIslandId: IslandId,
  events: GameEvent[] = []
): void {
  const prevIslandId = state.currentIslandId || 'hearth_isle';
  if (!state.islandDeltas) state.islandDeltas = {};
  state.islandDeltas[prevIslandId] = snapshotIslandDelta(state.world);

  const targetDelta = state.islandDeltas[targetIslandId];
  const validSize =
    typeof targetDelta?.size === 'number' &&
    Number.isInteger(targetDelta.size) &&
    targetDelta.size >= 64 &&
    targetDelta.size <= 256
      ? targetDelta.size
      : undefined;
  const nextWorld = generateIsland(state.seed, targetIslandId, validSize ? { size: validSize } : undefined);
  applyIslandDelta(state, nextWorld, targetDelta);

  // Only land at a REPAIRED portal matching the origin island, else the arrival pad
  const entryPortal =
    (nextWorld.portals || []).find((p) => p.targetIslandId === prevIslandId && p.repaired) ||
    (nextWorld.portals || []).find((p) => p.isArrival) ||
    null;
  const anchorTx = entryPortal ? entryPortal.tx : nextWorld.spawn.tx;
  const anchorTy = entryPortal ? entryPortal.ty : nextWorld.spawn.ty;
  const safe = findSafeStandPos(nextWorld, anchorTx, anchorTy, state.gear);

  state.world = nextWorld;
  state.currentIslandId = targetIslandId;
  state.scene = 'overworld';
  state.activeDungeon = null;
  state.activeEntrance = null;
  state.placementMode = null;
  state.player.x = safe.x;
  state.player.y = safe.y;
  state.player.lastTx = Math.floor(safe.x / OW_TILE);
  state.player.lastTy = Math.floor(safe.y / OW_TILE);
  state.player.autoExitLock = null;
  resetPlayerTransientMotion(state.player);

  if (state.weather) {
    state.weather.type = WEATHER_TYPES.CALM;
    state.weather.timer = 32;
    state.weather.starfalls = [];
    state.weather.sunbeams = [];
  }
  revealFog(nextWorld, state.player.lastTx, state.player.lastTy, OW_PLAYER.DISCOVER_RADIUS);
  state.interactable = findNearestInteractable(state);
  events.push({
    type: 'island_travel',
    fromIslandId: prevIslandId,
    islandId: targetIslandId,
    climate: nextWorld.climate
  });
  const storyEvs = syncStoryProgressFromEvents(state, events);
  if (storyEvs.length > 0) events.push(...storyEvs);
}

export function travelToIsland(
  state: GameState,
  targetIslandId: IslandId,
  events: GameEvent[] = [],
  opts: {
    instantTransition?: boolean;
    instant?: boolean;
    startTransitionFn?: (state: GameState, onMid: (evs: GameEvent[]) => void) => void;
  } = {}
): ActionResult {
  if (!Object.hasOwn(ISLAND_DEFS, targetIslandId)) return { ok: false, reason: 'unknown_island' };
  if (!state.unlockedIslands?.has(targetIslandId)) {
    return { ok: false, reason: 'locked_island' };
  }
  if ((state.currentIslandId || 'hearth_isle') === targetIslandId) {
    return { ok: false, reason: 'same_island' };
  }
  const instant = Boolean(opts.instantTransition || opts.instant);
  if (instant || !opts.startTransitionFn) {
    executeIslandTravel(state, targetIslandId, events);
  } else {
    opts.startTransitionFn(state, (midEvents) =>
      executeIslandTravel(state, targetIslandId, midEvents || events)
    );
  }
  return { ok: true, action: 'island_travel', targetIslandId };
}
