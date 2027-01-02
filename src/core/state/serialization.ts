import { OW_PLAYER, OW_TILE, STRUCTURE, SURVIVAL, WEATHER_TYPES } from '../constants.ts';
import { ISLAND_DEFS } from '../islands.ts';
import { canStandAtWorldPos, findNearestInteractable } from '../overworldSim.ts';
import { createEmptyStoryState, parseSavePayload, SAVE_VERSION, sanitizeStoryState } from '../saveSchema.ts';
import type {
  CaveMasteryRecord,
  DroppedSatchel,
  GameState,
  GearId,
  IslandDelta,
  IslandId,
  ResourceCost,
  ResourceId,
  Structure,
  StructureType,
  WeatherType
} from '../types.ts';
import { applyIslandDelta, snapshotIslandDelta } from './islandTravel.ts';
import { createGameState } from './stateFactory.ts';

const VALID_STRUCTURES = new Set<string>(Object.values(STRUCTURE));
const VALID_WEATHERS = new Set<string>(Object.values(WEATHER_TYPES));
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeStructures(raw: unknown): Structure[] {
  if (!Array.isArray(raw)) return [];
  const out: Structure[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const s = item as Record<string, unknown>;
    if (typeof s.id !== 'string' || !s.id) continue;
    if (typeof s.type !== 'string' || !VALID_STRUCTURES.has(s.type)) continue;
    const tx = Number(s.tx);
    const ty = Number(s.ty);
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || tx < 0 || ty < 0 || tx >= 256 || ty >= 256)
      continue;
    out.push({
      id: s.id,
      type: s.type as StructureType,
      tx,
      ty,
      placedAt: Number.isFinite(Number(s.placedAt)) ? Number(s.placedAt) : 0,
      chimeCd: 0
    });
  }
  return out;
}

function sanitizeSatchels(raw: unknown): DroppedSatchel[] {
  if (!Array.isArray(raw)) return [];
  const out: DroppedSatchel[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const s = item as Record<string, unknown>;
    if (typeof s.id !== 'string' || !s.id) continue;
    const tx = Number(s.tx);
    const ty = Number(s.ty);
    if (!Number.isInteger(tx) || !Number.isInteger(ty) || tx < 0 || ty < 0 || tx >= 256 || ty >= 256)
      continue;
    if (!s.items || typeof s.items !== 'object' || Array.isArray(s.items)) continue;
    const items: ResourceCost = {};
    for (const [k, v] of Object.entries(s.items as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      const amt = Number(v);
      if (Number.isFinite(amt) && amt > 0) items[k as ResourceId] = Math.floor(amt);
    }
    if (Object.keys(items).length === 0) continue;
    out.push({ id: s.id, tx, ty, items });
  }
  return out;
}

function sanitizeIslandDeltas(raw: unknown): Partial<Record<IslandId, IslandDelta>> {
  const out: Partial<Record<IslandId, IslandDelta>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key) || !Object.hasOwn(ISLAND_DEFS, key)) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const d = val as Record<string, unknown>;
    const delta: IslandDelta = {};
    const sz = Number(d.size);
    if (Number.isInteger(sz) && sz >= 64 && sz <= 256) delta.size = sz;
    if (Array.isArray(d.placedStructures)) delta.placedStructures = sanitizeStructures(d.placedStructures);
    if (Array.isArray(d.bridgeTiles)) {
      delta.bridgeTiles = d.bridgeTiles.filter(
        (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 256 * 256
      );
    }
    if (Array.isArray(d.droppedSatchels)) delta.droppedSatchels = sanitizeSatchels(d.droppedSatchels);
    if (typeof d.discoveredB64 === 'string') delta.discoveredB64 = d.discoveredB64;
    if (Array.isArray(d.depletedNodes)) {
      delta.depletedNodes = d.depletedNodes
        .filter((x): x is { id: string; regrowTimer: number } =>
          Boolean(
            x &&
              typeof x === 'object' &&
              typeof (x as { id?: unknown }).id === 'string' &&
              Number.isFinite(Number((x as { regrowTimer?: unknown }).regrowTimer)) &&
              Number((x as { regrowTimer?: unknown }).regrowTimer) > 0
          )
        )
        .map((x) => ({ id: x.id, regrowTimer: Number(x.regrowTimer) }));
    }
    if (Array.isArray(d.wispTimers)) {
      delta.wispTimers = d.wispTimers
        .filter((x): x is { id: string; respawnTimer: number } =>
          Boolean(
            x &&
              typeof x === 'object' &&
              typeof (x as { id?: unknown }).id === 'string' &&
              Number.isFinite(Number((x as { respawnTimer?: unknown }).respawnTimer)) &&
              Number((x as { respawnTimer?: unknown }).respawnTimer) > 0
          )
        )
        .map((x) => ({ id: x.id, respawnTimer: Number(x.respawnTimer) }));
    }
    out[key as IslandId] = delta;
  }
  return out;
}

function sanitizeCaveMastery(raw: unknown): Record<string, CaveMasteryRecord> {
  const out: Record<string, CaveMasteryRecord> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const r = v as Record<string, unknown>;
    const rawBestTime = r.bestTime;
    const bestTime =
      typeof rawBestTime === 'number' && Number.isFinite(rawBestTime) && rawBestTime >= 0
        ? rawBestTime
        : Infinity;
    const bestMotes = Math.max(0, Math.floor(Number.isFinite(Number(r.bestMotes)) ? Number(r.bestMotes) : 0));
    const totalMotes = Math.max(
      bestMotes,
      Math.floor(Number.isFinite(Number(r.totalMotes)) ? Number(r.totalMotes) : 0)
    );
    out[k] = {
      stars: Math.max(0, Math.min(3, Math.floor(Number.isFinite(Number(r.stars)) ? Number(r.stars) : 0))),
      bestCombo: Math.max(0, Math.floor(Number.isFinite(Number(r.bestCombo)) ? Number(r.bestCombo) : 0)),
      bestMotes,
      totalMotes,
      bestTime,
      bonusClaimed: Boolean(r.bonusClaimed)
    };
  }
  return out;
}

export function serializeState(state: GameState): string {
  const curDelta = snapshotIslandDelta(state.world);
  const islandDeltas = { ...(state.islandDeltas || {}), [state.currentIslandId || 'hearth_isle']: curDelta };
  return JSON.stringify({
    version: SAVE_VERSION,
    savedAt: Date.now(),
    seed: state.seed,
    worldSize: state.world.size,
    currentIslandId: state.currentIslandId || 'hearth_isle',
    unlockedIslands: Array.from(state.unlockedIslands || ['hearth_isle']),
    repairedPortals: Array.from(state.repairedPortals || []),
    islandDeltas,
    mode: state.mode,
    caveStyle: 'drift',
    elapsedSec: state.elapsedSec,
    day: state.day,
    timeOfDay: state.timeOfDay,
    warmth: state.warmth,
    energy: state.energy,
    hasSunstone: state.hasSunstone,
    victoryShown: state.victoryShown,
    hearthLevel: state.hearthLevel || 1,
    caveMastery: state.caveMastery || {},
    solvedShrines: Array.from(state.solvedShrines || []),
    buffs: state.buffs || { hearthBlessing: 0, tailwind: 0, flowElixir: 0 },
    weather: state.weather
      ? {
          type: state.weather.type,
          timer: Number.isFinite(state.weather.timer) ? Number(state.weather.timer.toFixed(2)) : 32,
          windX: state.weather.windX,
          windY: state.weather.windY
        }
      : undefined,
    player: {
      x: state.player.x,
      y: state.player.y,
      lastTx: state.player.lastTx,
      lastTy: state.player.lastTy
    },
    inventory: state.inventory,
    gear: state.gear,
    clearedDungeons: Array.from(state.clearedDungeons),
    nextEntityId: state.nextEntityId || 1,
    story: state.story || createEmptyStoryState(),
    stats: state.stats
  });
}

export function deserializeState(rawJson: string | null): GameState | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    const data = parseSavePayload(parsed);
    if (!data || typeof data.seed !== 'string' || !data.seed) return null;

    const rawIslandId = data.currentIslandId;
    const islandId: IslandId =
      typeof rawIslandId === 'string' && Object.hasOwn(ISLAND_DEFS, rawIslandId)
        ? (rawIslandId as IslandId)
        : 'hearth_isle';

    const rawSize = data.worldSize;
    const size =
      typeof rawSize === 'number' && Number.isInteger(rawSize) && rawSize >= 64 && rawSize <= 256
        ? rawSize
        : undefined;

    const state = createGameState({
      seed: data.seed,
      mode: data.mode === 'explorer' ? 'explorer' : 'cozy',
      islandId,
      ...(size !== undefined ? { size } : {})
    });

    state.elapsedSec = Math.max(0, Number.isFinite(Number(data.elapsedSec)) ? Number(data.elapsedSec) : 0);
    state.day = Math.max(1, Math.floor(Number.isFinite(Number(data.day)) ? Number(data.day) : 1));
    const rawTod = Number(data.timeOfDay);
    state.timeOfDay = Number.isFinite(rawTod) ? ((rawTod % 1) + 1) % 1 : SURVIVAL.START_TIME_OF_DAY;
    state.warmth = clampNum(data.warmth, 0, SURVIVAL.MAX_WARMTH, SURVIVAL.MAX_WARMTH);
    state.energy = clampNum(data.energy, 0, SURVIVAL.MAX_ENERGY, SURVIVAL.MAX_ENERGY);
    state.hasSunstone = Boolean(data.hasSunstone);
    state.victoryShown = Boolean(data.victoryShown);
    state.hearthLevel = Math.max(
      1,
      Math.min(4, Math.floor(Number.isFinite(Number(data.hearthLevel)) ? Number(data.hearthLevel) : 1))
    );

    const unlocked =
      Array.isArray(data.unlockedIslands) && data.unlockedIslands.length
        ? data.unlockedIslands.filter(
            (id): id is IslandId => typeof id === 'string' && Object.hasOwn(ISLAND_DEFS, id)
          )
        : ['hearth_isle' as IslandId];
    state.unlockedIslands = new Set<IslandId>(unlocked);
    state.unlockedIslands.add('hearth_isle');
    state.unlockedIslands.add(islandId);

    state.repairedPortals = new Set(
      Array.isArray(data.repairedPortals)
        ? data.repairedPortals.filter((x): x is string => typeof x === 'string')
        : []
    );
    state.islandDeltas = sanitizeIslandDeltas(data.islandDeltas);
    state.caveMastery = sanitizeCaveMastery(data.caveMastery);

    if (Array.isArray(data.solvedShrines)) {
      state.solvedShrines = new Set(data.solvedShrines.filter((x): x is string => typeof x === 'string'));
    }
    if (data.buffs && typeof data.buffs === 'object' && !Array.isArray(data.buffs)) {
      const buffs = data.buffs as Record<string, unknown>;
      state.buffs = {
        hearthBlessing: clampNum(buffs.hearthBlessing, 0, 600, 0),
        tailwind: clampNum(buffs.tailwind, 0, 600, 0),
        flowElixir: clampNum(buffs.flowElixir, 0, 600, 0)
      };
    }
    if (data.weather && typeof data.weather === 'object' && !Array.isArray(data.weather)) {
      const w = data.weather as Record<string, unknown>;
      if (typeof w.type === 'string' && VALID_WEATHERS.has(w.type)) {
        state.weather.type = w.type as WeatherType;
        state.weather.timer = clampNum(w.timer, 0, 180, 32);
        state.weather.windX = clampNum(w.windX, -1, 1, 0.8);
        state.weather.windY = clampNum(w.windY, -1, 1, -0.6);
      }
    }

    if (data.inventory && typeof data.inventory === 'object' && !Array.isArray(data.inventory)) {
      const inv = data.inventory as Record<string, unknown>;
      for (const k of Object.keys(state.inventory) as ResourceId[]) {
        const val = Number(inv[k]);
        if (Number.isFinite(val) && val >= 0) {
          state.inventory[k] = val;
        }
      }
    }
    if (data.gear && typeof data.gear === 'object' && !Array.isArray(data.gear)) {
      const g = data.gear as Record<string, unknown>;
      for (const k of Object.keys(state.gear) as GearId[]) {
        if (Object.hasOwn(g, k)) {
          state.gear[k] = Boolean(g[k]);
        }
      }
    }
    if (Array.isArray(data.clearedDungeons)) {
      state.clearedDungeons = new Set(data.clearedDungeons.filter((x): x is string => typeof x === 'string'));
    }

    applyIslandDelta(state, state.world, state.islandDeltas[islandId]);

    let maxEntityNum = 0;
    const scanIds = (items: unknown): void => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const id = (item as { id?: unknown }).id;
        if (typeof id !== 'string') continue;
        const m = id.match(/-(\d+)$/);
        if (m) maxEntityNum = Math.max(maxEntityNum, Number(m[1]));
      }
    };
    scanIds(state.world.structures);
    scanIds(state.world.droppedSatchels);
    for (const d of Object.values(state.islandDeltas)) {
      if (d && typeof d === 'object') {
        scanIds(d.placedStructures);
        scanIds(d.droppedSatchels);
      }
    }
    const savedNextId = Number(data.nextEntityId);
    state.nextEntityId =
      Number.isFinite(savedNextId) && savedNextId > maxEntityNum ? Math.floor(savedNextId) : maxEntityNum + 1;

    const minPos = OW_TILE;
    const maxPos = (state.world.size - 1) * OW_TILE;
    const playerData =
      data.player && typeof data.player === 'object' && !Array.isArray(data.player)
        ? (data.player as Record<string, unknown>)
        : null;
    const px = Number(playerData?.x);
    const py = Number(playerData?.y);
    if (
      Number.isFinite(px) &&
      Number.isFinite(py) &&
      px >= minPos &&
      px <= maxPos &&
      py >= minPos &&
      py <= maxPos &&
      canStandAtWorldPos(state.world, px, py, OW_PLAYER.RADIUS, state.gear)
    ) {
      state.player.x = px;
      state.player.y = py;
      state.player.lastTx = Number.isFinite(Number(playerData?.lastTx))
        ? Number(playerData?.lastTx)
        : Math.floor(px / OW_TILE);
      state.player.lastTy = Number.isFinite(Number(playerData?.lastTy))
        ? Number(playerData?.lastTy)
        : Math.floor(py / OW_TILE);
    } else {
      state.player.x = (state.world.spawn.tx + 0.5) * OW_TILE;
      state.player.y = (state.world.spawn.ty + 1.2) * OW_TILE;
      state.player.lastTx = state.world.spawn.tx;
      state.player.lastTy = state.world.spawn.ty;
    }

    const nearEnt = state.world.entrances.find((e) => {
      const ex = (e.tx + 0.5) * OW_TILE;
      const ey = (e.ty + 0.5) * OW_TILE;
      return Math.hypot(state.player.x - ex, state.player.y - ey) < OW_PLAYER.REENTER_CLEAR_DIST;
    });
    if (nearEnt) {
      state.player.autoExitLock = {
        entranceId: nearEnt.id,
        x: (nearEnt.tx + 0.5) * OW_TILE,
        y: (nearEnt.ty + 0.5) * OW_TILE
      };
    }

    state.story = sanitizeStoryState(data.story);
    if (data.stats && typeof data.stats === 'object' && !Array.isArray(data.stats)) {
      const rawStats = data.stats as Record<string, unknown>;
      for (const k of Object.keys(state.stats) as Array<keyof GameState['stats']>) {
        const val = Number(rawStats[k]);
        if (Number.isFinite(val) && val >= 0) state.stats[k] = Math.floor(val);
      }
    }
    state.interactable = findNearestInteractable(state);
    return state;
  } catch {
    return null;
  }
}
