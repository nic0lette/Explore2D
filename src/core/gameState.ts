/**
 * Unified game state orchestrating overworld, dungeon delves, crafting,
 * building, scene transitions, and localStorage serialization.
 */

import {
  OW_TILE,
  SURVIVAL,
  STRUCTURE,
  RESOURCE,
  OW_PLAYER,
  WEATHER_TYPES
} from './constants.ts';
import { RECIPES, RECIPE_BY_ID, canAfford, spendCost, missingItems, getNextHearthUpgrade } from './recipes.ts';
import { tileIndex } from './worldGen.ts';
import { generateIsland, ISLAND_DEFS } from './islands.ts';
import {
  stepOverworld,
  canStandAtWorldPos,
  findNearestInteractable,
  getPlacementTile,
  isNearLitFire,
  revealFog,
  performCozyRescue,
  gatherNode
} from './overworldSim.ts';
import { generateDriftCave, stepDriftCave } from './driftDungeon.ts';
import {
  CURRENT_SAVE_VERSION,
  createEmptyStoryState,
  migrateSavePayload,
  sanitizeStoryState
} from './saveMigrations.ts';
import { syncStoryProgressFromEvents } from './storyEngine.ts';
import type {
  ActionResult,
  DungeonEntrance,
  GameEvent,
  GameMode,
  GameState,
  GearId,
  InputSnapshot,
  IslandDelta,
  IslandId,
  Portal,
  ResourceId,
  Structure,
  StructureType,
  WorldState
} from './types.ts';

function encodeBitsetBase64(flags: Uint8Array): string {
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

function decodeBitsetBase64(b64: string, target: Uint8Array): void {
  const bin = atob(b64);
  const byteLen = bin.length;
  const maxTiles = target.length;
  for (let b = 0; b < byteLen; b++) {
    const val = bin.charCodeAt(b);
    if (val === 0) continue;
    const base = b << 3;
    for (let bit = 0; bit < 8; bit++) {
      const idx = base + bit;
      if (idx >= maxTiles) return;
      if (val & (1 << bit)) target[idx] = 1;
    }
  }
}

export interface CreateGameStateOptions {
  seed?: string;
  mode?: GameMode;
  size?: number;
  islandId?: IslandId;
}

export function createGameState({
  seed = 'moss-meadow-24',
  mode = 'cozy',
  size,
  islandId = 'hearth_isle'
}: CreateGameStateOptions = {}): GameState {
  const world = generateIsland(seed, islandId, size ? { size } : undefined);
  const startX = (world.spawn.tx + 0.5) * OW_TILE;
  const startY = (world.spawn.ty + 1.2) * OW_TILE;
  const unlockedIslands = new Set<IslandId>(['hearth_isle']);
  unlockedIslands.add(world.islandId || islandId);

  const state: GameState = {
    version: CURRENT_SAVE_VERSION,
    seed: world.seed,
    currentIslandId: world.islandId || 'hearth_isle',
    unlockedIslands,
    repairedPortals: new Set(),
    islandDeltas: {},
    mode: mode === 'explorer' ? 'explorer' : 'cozy',
    caveStyle: 'drift',
    scene: 'overworld',
    elapsedSec: 0,
    day: 1,
    timeOfDay: SURVIVAL.START_TIME_OF_DAY,
    warmth: SURVIVAL.MAX_WARMTH,
    energy: SURVIVAL.MAX_ENERGY,
    hasSunstone: false,
    victoryShown: false,
    hearthLevel: 1,
    caveMastery: {},
    solvedShrines: new Set(),
    weather: {
      type: WEATHER_TYPES.CALM,
      timer: 32,
      windX: 0.8,
      windY: -0.6,
      starfalls: [],
      sunbeams: []
    },
    buffs: {
      hearthBlessing: 0,
      tailwind: 0,
      flowElixir: 0
    },
    world,
    player: {
      x: startX,
      y: startY,
      lastTx: world.spawn.tx,
      lastTy: world.spawn.ty,
      faceX: 0,
      faceY: 1,
      moving: false,
      gliding: false,
      climbing: false,
      nearFire: true,
      walkPhase: 0,
      autoInteract: null,
      autoExitLock: null,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 0,
      dashDirY: 1,
      hopActive: false,
      hopFromX: 0,
      hopFromY: 0,
      hopToX: 0,
      hopToY: 0,
      hopProgress: 0,
      pingTimer: 0,
      pingRadius: 0,
      pingX: 0,
      pingY: 0,
      forageStreak: 0,
      forageTimer: 0,
      streakGatherCount: 0,
      squash: 0
    },
    inventory: {
      [RESOURCE.WOOD]: 2,
      [RESOURCE.STONE]: 1,
      [RESOURCE.BERRY]: 2,
      [RESOURCE.FIBER]: 0,
      [RESOURCE.MOSS]: 0,
      [RESOURCE.CRYSTAL]: 0,
      [RESOURCE.AMBER_SHARD]: 0,
      [RESOURCE.ECHO_CRYSTAL]: 0,
      [RESOURCE.GALE_FEATHER]: 0,
      [RESOURCE.SUNSTONE]: 0
    },
    gear: {
      lantern: false,
      cloak: false,
      wall_gloves: false,
      spring_boots: false,
      glider: false,
      resonance_charm: false
    },
    clearedDungeons: new Set(),
    activeDungeon: null,
    activeEntrance: null,
    interactable: null,
    placementMode: null,
    stats: {
      gathered: 0,
      crafted: 0,
      structuresBuilt: 0,
      dungeonsCleared: 0,
      rescues: 0,
      wispsCaught: 0,
      shrinesSolved: 0,
      starfallsCollected: 0,
      maxForageStreak: 0,
      dashes: 0
    },
    transition: { active: false, phase: 'idle', alpha: 0, onMid: null },
    nextEntityId: 1,
    story: createEmptyStoryState(),
    paused: false
  };

  state.interactable = findNearestInteractable(state);
  return state;
}

function snapshotIslandDelta(world: WorldState): IslandDelta {
  const placedStructures = world.structures.filter((s) => s.id !== 'hearth-spawn');
  return {
    size: world.size,
    placedStructures,
    bridgeTiles: Array.from(world.bridgeTiles),
    droppedSatchels: world.droppedSatchels,
    discoveredB64: encodeBitsetBase64(world.discovered)
  };
}

function applyIslandDelta(state: GameState, world: WorldState, delta: IslandDelta | undefined): void {
  const baseStructures = world.structures.filter((s) => s.id === 'hearth-spawn');
  if (delta) {
    if (Array.isArray(delta.placedStructures)) {
      world.structures = [...baseStructures, ...delta.placedStructures];
    }
    if (Array.isArray(delta.bridgeTiles)) {
      world.bridgeTiles = new Set(delta.bridgeTiles);
    }
    if (Array.isArray(delta.droppedSatchels)) {
      world.droppedSatchels = delta.droppedSatchels;
    }
    if (typeof delta.discoveredB64 === 'string') {
      decodeBitsetBase64(delta.discoveredB64, world.discovered);
    } else if (Array.isArray(delta.discoveredArr)) {
      for (const i of delta.discoveredArr) {
        if (i >= 0 && i < world.discovered.length) world.discovered[i] = 1;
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

export function repairPortal(state: GameState, portal: Portal | null | undefined, events: GameEvent[] = []): ActionResult {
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

function executeIslandTravel(state: GameState, targetIslandId: IslandId, events: GameEvent[] = []): void {
  const prevIslandId = state.currentIslandId || 'hearth_isle';
  if (!state.islandDeltas) state.islandDeltas = {};
  state.islandDeltas[prevIslandId] = snapshotIslandDelta(state.world);

  const targetDelta = state.islandDeltas[targetIslandId];
  const nextWorld = generateIsland(state.seed, targetIslandId, targetDelta?.size ? { size: targetDelta.size } : undefined);
  applyIslandDelta(state, nextWorld, targetDelta);

  const entryPortal =
    (nextWorld.portals || []).find((p) => p.targetIslandId === prevIslandId) ||
    (nextWorld.portals || []).find((p) => p.isArrival) ||
    null;
  const spawnTx = entryPortal ? entryPortal.tx : nextWorld.spawn.tx;
  const spawnTy = entryPortal ? entryPortal.ty : nextWorld.spawn.ty;

  state.world = nextWorld;
  state.currentIslandId = targetIslandId;
  state.scene = 'overworld';
  state.activeDungeon = null;
  state.activeEntrance = null;
  state.placementMode = null;
  state.player.x = (spawnTx + 0.5) * OW_TILE;
  state.player.y = (spawnTy + 1.45) * OW_TILE;
  state.player.lastTx = spawnTx;
  state.player.lastTy = spawnTy;
  state.player.autoInteract = null;
  state.player.autoExitLock = null;
  state.player.dashTimer = 0;
  state.player.hopActive = false;
  if (state.weather) {
    state.weather.starfalls = [];
    state.weather.sunbeams = [];
  }
  revealFog(nextWorld, spawnTx, spawnTy, OW_PLAYER.DISCOVER_RADIUS);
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
  { instantTransition = false }: { instantTransition?: boolean } = {}
): ActionResult {
  if (!ISLAND_DEFS[targetIslandId]) return { ok: false, reason: 'unknown_island' };
  if (!state.unlockedIslands || !state.unlockedIslands.has(targetIslandId)) {
    return { ok: false, reason: 'locked_island' };
  }
  if ((state.currentIslandId || 'hearth_isle') === targetIslandId) {
    return { ok: false, reason: 'same_island' };
  }
  if (instantTransition) {
    executeIslandTravel(state, targetIslandId, events);
  } else {
    startTransition(state, (midEvents) => executeIslandTravel(state, targetIslandId, midEvents || events));
  }
  return { ok: true, action: 'island_travel', targetIslandId };
}

export function enterDungeonInstant(state: GameState, entrance: DungeonEntrance, events: GameEvent[] = []): void {
  const dg = generateDriftCave(state.seed, entrance.id, entrance.tier, entrance.nameKey);
  if (state.clearedDungeons.has(entrance.id)) {
    dg.isMasteryRun = true;
    dg.relicCollected = false;
  } else {
    dg.isMasteryRun = false;
  }
  if ((state.buffs?.flowElixir || 0) > 0 && dg.player) {
    dg.player.flowCombo = Math.max(dg.player.flowCombo || 0, 3);
    dg.player.flowTimer = 4.0;
    dg.player.peakCombo = Math.max(dg.player.peakCombo || 0, 3);
  }
  state.activeDungeon = dg;
  state.activeEntrance = entrance;
  state.scene = 'dungeon';
  state.placementMode = null;
  state.player.autoInteract = null;
  state.player.autoExitLock = null;
  events.push({ type: 'enter_dungeon', entrance, dungeon: dg, style: 'drift', isMasteryRun: dg.isMasteryRun });
  const storyEvs = syncStoryProgressFromEvents(state, events);
  if (storyEvs.length > 0) events.push(...storyEvs);
}

export function exitDungeonInstant(state: GameState, events: GameEvent[] = []): void {
  const ent = state.activeEntrance;
  state.scene = 'overworld';
  state.activeDungeon = null;
  if (ent) {
    state.player.x = (ent.tx + 0.5) * OW_TILE;
    state.player.y = (ent.ty + 1.25) * OW_TILE;
    revealFog(state.world, ent.tx, ent.ty, OW_PLAYER.DISCOVER_RADIUS);
    state.player.autoExitLock = {
      entranceId: ent.id,
      x: (ent.tx + 0.5) * OW_TILE,
      y: (ent.ty + 0.5) * OW_TILE
    };
  } else {
    state.player.autoExitLock = null;
  }
  state.activeEntrance = null;
  state.player.autoInteract = null;
  state.interactable = findNearestInteractable(state);
  events.push({ type: 'exit_dungeon', entrance: ent });
}

export function triggerAction(
  state: GameState,
  events: GameEvent[] = [],
  { instantTransition = false }: { instantTransition?: boolean } = {}
): ActionResult {
  if (state.scene === 'dungeon') {
    const nearPortal = Boolean(state.activeDungeon?.player?.nearPortal);
    if (nearPortal) {
      if (instantTransition) {
        exitDungeonInstant(state, events);
      } else {
        startTransition(state, (midEvents) => exitDungeonInstant(state, midEvents || events));
      }
      return { ok: true, action: 'exit_dungeon' };
    }
    return { ok: false, action: 'none' };
  }

  if (state.placementMode) {
    return placeStructure(state, state.placementMode, events);
  }

  const inter = findNearestInteractable(state);
  state.interactable = inter;
  if (!inter) return { ok: false, action: 'none' };

  if (inter.kind === 'satchel') {
    for (const [res, amt] of Object.entries(inter.target.items) as Array<[ResourceId, number]>) {
      state.inventory[res] = (state.inventory[res] || 0) + amt;
    }
    state.world.droppedSatchels = state.world.droppedSatchels.filter((s) => s.id !== inter.target.id);
    events.push({ type: 'pickup_satchel', items: inter.target.items, x: inter.x, y: inter.y });
    return { ok: true, action: 'satchel' };
  }

  if (inter.kind === 'node') {
    const res = gatherNode(state, inter.target, events, { fromDash: false });
    state.interactable = findNearestInteractable(state);
    return { ok: true, action: 'gather', resource: res.resource, amount: res.amount };
  }

  if (inter.kind === 'npc') {
    events.push({
      type: 'open_dialogue',
      dialogueId: inter.target.dialogueId,
      sourceKind: 'npc',
      sourceId: inter.target.id,
      accent: inter.target.accent,
      x: inter.x,
      y: inter.y
    });
    return { ok: true, action: 'open_dialogue' };
  }

  if (inter.kind === 'lore') {
    events.push({
      type: 'open_dialogue',
      dialogueId: inter.target.dialogueId,
      sourceKind: 'lore',
      sourceId: inter.target.id,
      accent: inter.target.accent,
      x: inter.x,
      y: inter.y
    });
    return { ok: true, action: 'open_dialogue' };
  }

  if (inter.kind === 'entrance') {
    if (instantTransition) {
      enterDungeonInstant(state, inter.target, events);
    } else {
      startTransition(state, (midEvents) => enterDungeonInstant(state, inter.target, midEvents || events));
    }
    return { ok: true, action: 'enter_dungeon', entrance: inter.target };
  }

  if (inter.kind === 'portal_repair') {
    return repairPortal(state, inter.target, events);
  }

  if (inter.kind === 'portal_travel') {
    return travelToIsland(state, inter.target.targetIslandId, events, { instantTransition });
  }

  if (inter.kind === 'waystone') {
    const hearth = state.world.structures.find((s) => s.type === STRUCTURE.HEARTH);
    const homeNode = hearth || { tx: state.world.spawn.tx, ty: state.world.spawn.ty, type: 'spawn' };
    const waystones = state.world.structures.filter((s) => s.type === STRUCTURE.WAYSTONE);
    if ((state.hearthLevel || 1) >= 3 && waystones.length >= 2) {
      const nodes: Array<{ id?: string; tx: number; ty: number; type: string }> = [homeNode, ...waystones];
      const curIdx = nodes.findIndex((s) => s.id && s.id === inter.target.id);
      const next = nodes[(curIdx + 1) % nodes.length];
      state.player.x = (next.tx + 0.5) * OW_TILE;
      state.player.y = (next.ty + 1.2) * OW_TILE;
      state.player.autoExitLock = null;
      state.player.autoInteract = null;
      events.push({ type: 'warp_home', x: state.player.x, y: state.player.y, target: next.type });
      return { ok: true, action: 'warp_network' };
    }
    state.player.x = (homeNode.tx + 0.5) * OW_TILE;
    state.player.y = (homeNode.ty + 1.2) * OW_TILE;
    state.player.autoExitLock = null;
    state.player.autoInteract = null;
    events.push({ type: 'warp_home', x: state.player.x, y: state.player.y });
    return { ok: true, action: 'warp_home' };
  }

  if (inter.kind === 'hearth_warp') {
    const waystones = state.world.structures.filter((s) => s.type === STRUCTURE.WAYSTONE);
    if (waystones.length > 0) {
      const next = waystones[0];
      state.player.x = (next.tx + 0.5) * OW_TILE;
      state.player.y = (next.ty + 1.2) * OW_TILE;
      state.player.autoExitLock = null;
      state.player.autoInteract = null;
      events.push({ type: 'warp_home', x: state.player.x, y: state.player.y, target: 'waystone' });
      return { ok: true, action: 'warp_network' };
    }
    return { ok: false, action: 'none' };
  }

  if (inter.kind === 'hearth_upgrade') {
    return upgradeHearth(state, events);
  }

  if (inter.kind === 'roast') {
    return craftRecipe(state, 'warm_treat', events);
  }

  return { ok: false, action: 'none' };
}

export function upgradeHearth(state: GameState, events: GameEvent[] = []): ActionResult {
  const hearth = state.world.structures.find((s) => s.type === STRUCTURE.HEARTH);
  if (!hearth) return { ok: false, reason: 'no_hearth_on_island' };
  const next = getNextHearthUpgrade(state);
  if (!next) return { ok: false, reason: 'max_level' };
  if (!next.affordable) return { ok: false, reason: 'missing_resources' };
  spendCost(state.inventory, next.cost);
  state.hearthLevel = next.level;
  state.stats.crafted += 1;
  revealFog(state.world, hearth.tx, hearth.ty, Math.round(next.aura + 5));
  if (next.level >= 2) {
    state.buffs.hearthBlessing = Math.max(state.buffs.hearthBlessing || 0, 60);
  }
  events.push({
    type: 'hearth_upgrade',
    level: next.level,
    nameKey: next.nameKey,
    x: (hearth.tx + 0.5) * OW_TILE,
    y: (hearth.ty + 0.5) * OW_TILE
  });
  return { ok: true, level: next.level, nameKey: next.nameKey };
}

export function eatBerry(state: GameState, events: GameEvent[] = []): ActionResult {
  if ((state.inventory[RESOURCE.BERRY] || 0) < 1) return { ok: false, reason: 'no_berry' };
  state.inventory[RESOURCE.BERRY] -= 1;
  state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + SURVIVAL.BERRY_ENERGY);
  state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.BERRY_WARMTH);
  events.push({ type: 'eat', item: RESOURCE.BERRY, x: state.player.x, y: state.player.y });
  return { ok: true };
}

export function craftRecipe(state: GameState, recipeId: string, events: GameEvent[] = []): ActionResult {
  const recipe = RECIPE_BY_ID[recipeId];
  if (!recipe) return { ok: false, reason: 'unknown_recipe' };

  if (recipe.kind === 'gear' && state.gear[recipeId as GearId]) {
    return { ok: false, reason: 'already_crafted' };
  }
  if (recipe.requiresNearFire && !isNearLitFire(state.world, state.player.x, state.player.y, state.hearthLevel)) {
    return { ok: false, reason: 'need_fire' };
  }
  if (!canAfford(state.inventory, recipe)) {
    return { ok: false, reason: 'missing_resources' };
  }

  if (recipe.kind === 'structure' && recipe.structureType) {
    state.placementMode = recipe.structureType;
    events.push({ type: 'placement_start', structureType: recipe.structureType });
    return { ok: true, action: 'enter_placement', structureType: recipe.structureType };
  }

  spendCost(state.inventory, recipe);
  state.stats.crafted += 1;

  if (recipe.kind === 'consumable') {
    if (recipeId === 'sunbeam_brew') {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 60);
      state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 60);
      state.buffs.flowElixir = Math.max(state.buffs.flowElixir || 0, 90);
    } else {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARM_TREAT_WARMTH);
      state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + SURVIVAL.WARM_TREAT_ENERGY);
    }
    events.push({ type: 'consume', recipeId, nameKey: recipe.nameKey, x: state.player.x, y: state.player.y });
    return { ok: true, action: 'consumed' };
  }

  if (recipe.kind === 'gear') {
    state.gear[recipeId as GearId] = true;
    events.push({ type: 'gear_crafted', gearId: recipeId, nameKey: recipe.nameKey, x: state.player.x, y: state.player.y });
    return { ok: true, action: 'gear_crafted', gearId: recipeId };
  }

  return { ok: false, reason: 'unsupported' };
}

export function placeStructure(state: GameState, structureType: StructureType, events: GameEvent[] = []): ActionResult {
  if (state.scene !== 'overworld') return { ok: false, reason: 'not_overworld' };
  const recipe = RECIPES.find((r) => r.kind === 'structure' && r.structureType === structureType);
  if (!recipe) return { ok: false, reason: 'unknown_structure' };
  if (!canAfford(state.inventory, recipe)) return { ok: false, reason: 'missing_resources' };

  const spot = getPlacementTile(state, structureType);
  if (!spot.valid) return { ok: false, reason: 'invalid_tile', spot };

  spendCost(state.inventory, recipe);
  state.placementMode = null;
  state.stats.structuresBuilt += 1;

  if (structureType === STRUCTURE.BRIDGE) {
    const idx = tileIndex(spot.tx, spot.ty, state.world.size);
    state.world.bridgeTiles.add(idx);
    if (state.world.dirtyMapTiles) state.world.dirtyMapTiles.push(idx);
    events.push({ type: 'structure_placed', structureType, tx: spot.tx, ty: spot.ty });
    return { ok: true, tx: spot.tx, ty: spot.ty };
  }

  const entId = (state.nextEntityId = (state.nextEntityId || 1) + 1);
  const st: Structure = {
    id: `${structureType}-${entId}`,
    type: structureType,
    tx: spot.tx,
    ty: spot.ty,
    placedAt: state.elapsedSec,
    chimeCd: 0
  };
  state.world.structures.push(st);
  if (structureType === STRUCTURE.WAYSTONE) {
    revealFog(state.world, spot.tx, spot.ty, OW_PLAYER.WAYSTONE_DISCOVER_RADIUS);
  } else if (structureType === STRUCTURE.CAMPFIRE) {
    revealFog(state.world, spot.tx, spot.ty, 7);
  } else if (structureType === STRUCTURE.WIND_CHIME) {
    revealFog(state.world, spot.tx, spot.ty, 6);
  }
  events.push({ type: 'structure_placed', structureType, tx: spot.tx, ty: spot.ty, structure: st });
  return { ok: true, structure: st };
}

export function startTransition(state: GameState, onMid: (events: GameEvent[]) => void): void {
  if (state.transition.active) return;
  state.transition = { active: true, phase: 'out', alpha: 0, onMid };
}

export function stepGame(state: GameState, dt: number, input: InputSnapshot = {}): GameEvent[] {
  const events: GameEvent[] = [];

  if (state.transition.active) {
    const tr = state.transition;
    const speed = 3.8;
    if (tr.phase === 'out') {
      tr.alpha = Math.min(1, tr.alpha + dt * speed);
      if (tr.alpha >= 1) {
        if (tr.onMid) tr.onMid(events);
        tr.onMid = null;
        tr.phase = 'in';
      }
    } else {
      tr.alpha = Math.max(0, tr.alpha - dt * speed);
      if (tr.alpha <= 0) {
        tr.active = false;
        tr.phase = 'idle';
      }
    }
    return events;
  }

  if (state.paused) return events;

  state.elapsedSec += dt;

  if (state.scene === 'overworld') {
    stepOverworld(state, dt, input, events);
  } else if (state.scene === 'dungeon') {
    stepDriftCave(state, dt, input, events);
    if (events.some((e) => e.type === 'dungeon_rescue')) {
      performCozyRescue(state, events, 'exhausted_in_dungeon');
    }
  }

  if (events.length > 0) {
    const storyEvs = syncStoryProgressFromEvents(state, events);
    if (storyEvs.length > 0) events.push(...storyEvs);
  }

  return events;
}

export function serializeState(state: GameState): string {
  const curDelta = snapshotIslandDelta(state.world);
  const islandDeltas = { ...(state.islandDeltas || {}), [state.currentIslandId || 'hearth_isle']: curDelta };
  return JSON.stringify({
    version: CURRENT_SAVE_VERSION,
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
    const data = migrateSavePayload(parsed);
    if (!data || typeof data.seed !== 'string' || !data.seed) return null;
    const rawIslandId = data.currentIslandId;
    const islandId: IslandId =
      typeof rawIslandId === 'string' && rawIslandId in ISLAND_DEFS
        ? (rawIslandId as IslandId)
        : 'hearth_isle';
    const rawSize = data.worldSize;
    const size = typeof rawSize === 'number' && Number.isInteger(rawSize) && rawSize >= 64 ? rawSize : undefined;
    const state = createGameState({ seed: data.seed, mode: data.mode === 'explorer' ? 'explorer' : 'cozy', size, islandId });
    state.elapsedSec = Number(data.elapsedSec) || 0;
    state.day = Number(data.day) || 1;
    state.timeOfDay = typeof data.timeOfDay === 'number' ? data.timeOfDay : SURVIVAL.START_TIME_OF_DAY;
    state.warmth = typeof data.warmth === 'number' ? data.warmth : SURVIVAL.MAX_WARMTH;
    state.energy = typeof data.energy === 'number' ? data.energy : SURVIVAL.MAX_ENERGY;
    state.hasSunstone = Boolean(data.hasSunstone);
    state.victoryShown = Boolean(data.victoryShown);
    state.hearthLevel = Math.max(1, Math.min(4, Number(data.hearthLevel) || 1));

    const unlocked = Array.isArray(data.unlockedIslands) && data.unlockedIslands.length
      ? data.unlockedIslands.filter((id): id is IslandId => typeof id === 'string' && id in ISLAND_DEFS)
      : ['hearth_isle' as IslandId];
    state.unlockedIslands = new Set<IslandId>(unlocked);
    state.unlockedIslands.add('hearth_isle');
    state.unlockedIslands.add(islandId);

    state.repairedPortals = new Set(Array.isArray(data.repairedPortals) ? data.repairedPortals.filter((x): x is string => typeof x === 'string') : []);
    state.islandDeltas = data.islandDeltas && typeof data.islandDeltas === 'object'
      ? { ...(data.islandDeltas as Partial<Record<IslandId, IslandDelta>>) }
      : {};

    if (data.caveMastery && typeof data.caveMastery === 'object') {
      state.caveMastery = { ...(data.caveMastery as GameState['caveMastery']) };
    }
    if (Array.isArray(data.solvedShrines)) {
      state.solvedShrines = new Set(data.solvedShrines.filter((x): x is string => typeof x === 'string'));
    }
    if (data.buffs && typeof data.buffs === 'object') {
      const buffs = data.buffs as Record<string, unknown>;
      state.buffs = {
        hearthBlessing: Number(buffs.hearthBlessing) || 0,
        tailwind: Number(buffs.tailwind) || 0,
        flowElixir: Number(buffs.flowElixir) || 0
      };
    }

    if (data.inventory && typeof data.inventory === 'object') {
      const inv = data.inventory as Record<string, unknown>;
      for (const k of Object.keys(state.inventory) as ResourceId[]) {
        const val = Number(inv[k]);
        if (Number.isFinite(val) && val >= 0) {
          state.inventory[k] = val;
        }
      }
    }
    if (data.gear && typeof data.gear === 'object') {
      const g = data.gear as Record<string, unknown>;
      for (const k of Object.keys(state.gear) as GearId[]) {
        if (k in g) {
          state.gear[k] = Boolean(g[k]);
        }
      }
    }
    if (Array.isArray(data.clearedDungeons)) {
      state.clearedDungeons = new Set(data.clearedDungeons.filter((x): x is string => typeof x === 'string'));
    }

    const delta: IslandDelta = state.islandDeltas[islandId] || {
      placedStructures: data.placedStructures as IslandDelta['placedStructures'],
      bridgeTiles: data.bridgeTiles as IslandDelta['bridgeTiles'],
      droppedSatchels: data.droppedSatchels as IslandDelta['droppedSatchels'],
      discoveredB64: data.discoveredB64 as IslandDelta['discoveredB64'],
      discoveredArr: data.discoveredArr as IslandDelta['discoveredArr']
    };
    applyIslandDelta(state, state.world, delta);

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
    state.nextEntityId = Number.isFinite(savedNextId) && savedNextId > maxEntityNum
      ? Math.floor(savedNextId)
      : maxEntityNum + 1;

    const minPos = OW_TILE;
    const maxPos = (state.world.size - 1) * OW_TILE;
    const playerData = data.player && typeof data.player === 'object' ? (data.player as Record<string, unknown>) : null;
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
      state.player.lastTx = Number.isFinite(Number(playerData?.lastTx)) ? Number(playerData?.lastTx) : Math.floor(px / OW_TILE);
      state.player.lastTy = Number.isFinite(Number(playerData?.lastTy)) ? Number(playerData?.lastTy) : Math.floor(py / OW_TILE);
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
    if (data.stats && typeof data.stats === 'object') {
      state.stats = { ...state.stats, ...(data.stats as Partial<GameState['stats']>) };
    }
    state.interactable = findNearestInteractable(state);
    return state;
  } catch {
    return null;
  }
}
