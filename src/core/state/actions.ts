import { OW_PLAYER, OW_TILE, RESOURCE, STRUCTURE, SURVIVAL } from '../constants.ts';
import { generateDriftCave, stepDriftCave } from '../driftDungeon.ts';
import {
  findNearestInteractable,
  findSafeStandPos,
  gatherNode,
  getPlacementTile,
  isNearLitFire,
  performCozyRescue,
  resetPlayerTransientMotion,
  revealFog,
  stepOverworld
} from '../overworldSim.ts';
import { canAfford, getNextHearthUpgrade, RECIPE_BY_ID, RECIPES, spendCost } from '../recipes.ts';
import { syncStoryProgressFromEvents } from '../storyEngine.ts';
import type {
  ActionResult,
  DungeonEntrance,
  GameEvent,
  GameState,
  GearId,
  InputSnapshot,
  IslandId,
  ResourceId,
  Structure,
  StructureType
} from '../types.ts';
import { tileIndex } from '../worldGen.ts';
import { repairPortal, travelToIsland as travelToIslandCore } from './islandTravel.ts';
import { getActivePlayerPos } from './stateFactory.ts';

export function startTransition(state: GameState, onMid: (events: GameEvent[]) => void): void {
  if (state.transition.active) return;
  state.transition = { active: true, phase: 'out', alpha: 0, onMid };
}

export function travelToIsland(
  state: GameState,
  targetIslandId: IslandId,
  events: GameEvent[] = [],
  opts: { instantTransition?: boolean; instant?: boolean } = {}
): ActionResult {
  return travelToIslandCore(state, targetIslandId, events, {
    ...opts,
    startTransitionFn: startTransition
  });
}

export function enterDungeonInstant(
  state: GameState,
  entrance: DungeonEntrance,
  events: GameEvent[] = []
): void {
  const dg = generateDriftCave(state.seed, entrance.id, entrance.tier, entrance.nameKey, entrance.nameParams);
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
  state.player.autoExitLock = null;
  resetPlayerTransientMotion(state.player);
  events.push({
    type: 'enter_dungeon',
    entrance,
    dungeon: dg,
    style: 'drift',
    isMasteryRun: dg.isMasteryRun
  });
  const storyEvs = syncStoryProgressFromEvents(state, events);
  if (storyEvs.length > 0) events.push(...storyEvs);
}

export function exitDungeonInstant(state: GameState, events: GameEvent[] = []): void {
  const ent = state.activeEntrance;
  state.scene = 'overworld';
  state.activeDungeon = null;
  resetPlayerTransientMotion(state.player);
  if (ent) {
    const safe = findSafeStandPos(state.world, ent.tx, ent.ty, state.gear, [
      [0.5, 1.25],
      [0.5, -0.25],
      [1.25, 0.5],
      [-0.25, 0.5],
      [0.5, 0.5]
    ]);
    state.player.x = safe.x;
    state.player.y = safe.y;
    state.player.lastTx = Math.floor(safe.x / OW_TILE);
    state.player.lastTy = Math.floor(safe.y / OW_TILE);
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
      const safe = findSafeStandPos(state.world, next.tx, next.ty, state.gear, [
        [0.5, 1.2],
        [0.5, -0.25],
        [1.25, 0.5],
        [-0.25, 0.5],
        [0.5, 0.5]
      ]);
      state.player.x = safe.x;
      state.player.y = safe.y;
      state.player.lastTx = Math.floor(safe.x / OW_TILE);
      state.player.lastTy = Math.floor(safe.y / OW_TILE);
      state.player.autoExitLock = null;
      resetPlayerTransientMotion(state.player);
      events.push({ type: 'warp_home', x: state.player.x, y: state.player.y, target: next.type });
      return { ok: true, action: 'warp_network' };
    }
    const safe = findSafeStandPos(state.world, homeNode.tx, homeNode.ty, state.gear, [
      [0.5, 1.2],
      [0.5, -0.25],
      [1.25, 0.5],
      [-0.25, 0.5],
      [0.5, 0.5]
    ]);
    state.player.x = safe.x;
    state.player.y = safe.y;
    state.player.lastTx = Math.floor(safe.x / OW_TILE);
    state.player.lastTy = Math.floor(safe.y / OW_TILE);
    state.player.autoExitLock = null;
    resetPlayerTransientMotion(state.player);
    events.push({ type: 'warp_home', x: state.player.x, y: state.player.y });
    return { ok: true, action: 'warp_home' };
  }

  if (inter.kind === 'hearth_warp') {
    const waystones = state.world.structures.filter((s) => s.type === STRUCTURE.WAYSTONE);
    if (waystones.length > 0) {
      const next = waystones[0];
      const safe = findSafeStandPos(state.world, next.tx, next.ty, state.gear, [
        [0.5, 1.2],
        [0.5, -0.25],
        [1.25, 0.5],
        [-0.25, 0.5],
        [0.5, 0.5]
      ]);
      state.player.x = safe.x;
      state.player.y = safe.y;
      state.player.lastTx = Math.floor(safe.x / OW_TILE);
      state.player.lastTy = Math.floor(safe.y / OW_TILE);
      state.player.autoExitLock = null;
      resetPlayerTransientMotion(state.player);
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
  if (state.scene !== 'overworld') return { ok: false, reason: 'not_overworld' };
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
  const pos = getActivePlayerPos(state);
  events.push({ type: 'eat', item: RESOURCE.BERRY, x: pos.x, y: pos.y });
  return { ok: true };
}

export function craftRecipe(state: GameState, recipeId: string, events: GameEvent[] = []): ActionResult {
  const recipe = Object.hasOwn(RECIPE_BY_ID, recipeId) ? RECIPE_BY_ID[recipeId] : undefined;
  if (!recipe) return { ok: false, reason: 'unknown_recipe' };

  if (recipe.kind === 'gear' && state.gear[recipeId as GearId]) {
    return { ok: false, reason: 'already_crafted' };
  }
  if (recipe.kind === 'structure' && state.scene !== 'overworld') {
    return { ok: false, reason: 'not_overworld' };
  }
  if (recipe.requiresNearFire) {
    if (state.scene !== 'overworld') return { ok: false, reason: 'not_overworld' };
    if (!isNearLitFire(state.world, state.player.x, state.player.y, state.hearthLevel)) {
      return { ok: false, reason: 'need_fire' };
    }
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
  const pos = getActivePlayerPos(state);

  if (recipe.kind === 'consumable') {
    if (recipeId === 'sunbeam_brew') {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 60);
      state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 60);
      state.buffs.flowElixir = Math.max(state.buffs.flowElixir || 0, 90);
    } else {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARM_TREAT_WARMTH);
      state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + SURVIVAL.WARM_TREAT_ENERGY);
    }
    events.push({ type: 'consume', recipeId, nameKey: recipe.nameKey, x: pos.x, y: pos.y });
    return { ok: true, action: 'consumed' };
  }

  if (recipe.kind === 'gear') {
    state.gear[recipeId as GearId] = true;
    events.push({ type: 'gear_crafted', gearId: recipeId, nameKey: recipe.nameKey, x: pos.x, y: pos.y });
    return { ok: true, action: 'gear_crafted', gearId: recipeId };
  }

  return { ok: false, reason: 'unsupported' };
}

export function placeStructure(
  state: GameState,
  structureType: StructureType,
  events: GameEvent[] = []
): ActionResult {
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

  if (input.actionPressed) {
    triggerAction(state, events);
    if (state.transition.active || events.some((e) => e.type === 'open_dialogue')) {
      if (events.length > 0) {
        const storyEvs = syncStoryProgressFromEvents(state, events);
        if (storyEvs.length > 0) events.push(...storyEvs);
      }
      return events;
    }
  }

  state.elapsedSec += dt;

  if (state.scene === 'overworld') {
    stepOverworld(state, dt, input, events);
  } else if (state.scene === 'dungeon') {
    stepDriftCave(state, dt, input, events);
    if (events.some((e) => e.type === 'dungeon_rescue')) {
      performCozyRescue(state, events, 'exhausted_in_dungeon');
    }
  }

  // Mark victoryShown in core simulation right when Sunstone is claimed (before feedback saves)
  if (!state.victoryShown && events.some((e) => e.type === 'relic' && e.reward === RESOURCE.SUNSTONE)) {
    state.victoryShown = true;
  }

  if (events.length > 0) {
    const storyEvs = syncStoryProgressFromEvents(state, events);
    if (storyEvs.length > 0) events.push(...storyEvs);
  }

  return events;
}
