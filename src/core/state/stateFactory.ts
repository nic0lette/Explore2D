import { OW_TILE, RESOURCE, SURVIVAL, WEATHER_TYPES } from '../constants.ts';
import { generateIsland } from '../islands.ts';
import { findNearestInteractable } from '../overworldSim.ts';
import { createEmptyStoryState, SAVE_VERSION } from '../saveSchema.ts';
import type { GameMode, GameState, IslandId, WorldPos } from '../types.ts';

export interface CreateGameStateOptions {
  seed?: string;
  mode?: GameMode;
  size?: number;
  islandId?: IslandId;
}

export function getActivePlayerPos(state: GameState): WorldPos {
  if (state.scene === 'dungeon' && state.activeDungeon?.player) {
    return { x: state.activeDungeon.player.x, y: state.activeDungeon.player.y };
  }
  return { x: state.player.x, y: state.player.y };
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
    version: SAVE_VERSION,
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
