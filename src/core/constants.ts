/**
 * Shared gameplay, physics, biome, tile, and survival tuning constants.
 */

import type { HearthTierDef, ResourceId, ResourceMeta, TierInfo, TierNumber } from './types.ts';

export const WORLD_SIZE = 96;
export const OW_TILE = 32;

export const BIOME = {
  WATER: 0,
  CHASM: 1,
  MEADOW: 2,
  GROVE: 3,
  HIGHLANDS: 4,
  DRIFT_ISLES: 5,
  CLIFF_LEDGE: 6,
  WIND_CHASM: 7,
  DUNES: 8,
  CANYON: 9,
  OASIS: 10,
  TUNDRA: 11,
  TAIGA: 12,
  MIST_BOG: 13,
  HOT_SPRING: 14
} as const;

export const RESOURCE = {
  WOOD: 'wood',
  STONE: 'stone',
  BERRY: 'berry',
  FIBER: 'fiber',
  MOSS: 'moss',
  CRYSTAL: 'crystal',
  AMBER_SHARD: 'amber_shard',
  ECHO_CRYSTAL: 'echo_crystal',
  GALE_FEATHER: 'gale_feather',
  SUNSTONE: 'sunstone'
} as const;

export const RESOURCE_META: Record<ResourceId, ResourceMeta> = {
  wood: { labelKey: 'resource.wood.label', color: '#a8703f', shortKey: 'resource.wood.short' },
  stone: { labelKey: 'resource.stone.label', color: '#8e98a3', shortKey: 'resource.stone.short' },
  berry: { labelKey: 'resource.berry.label', color: '#e05a6d', shortKey: 'resource.berry.short' },
  fiber: { labelKey: 'resource.fiber.label', color: '#88b86d', shortKey: 'resource.fiber.short' },
  moss: { labelKey: 'resource.moss.label', color: '#58c9b9', shortKey: 'resource.moss.short' },
  crystal: { labelKey: 'resource.crystal.label', color: '#9cd6f5', shortKey: 'resource.crystal.short' },
  amber_shard: {
    labelKey: 'resource.amber_shard.label',
    color: '#f3a83b',
    shortKey: 'resource.amber_shard.short'
  },
  echo_crystal: {
    labelKey: 'resource.echo_crystal.label',
    color: '#45d4c5',
    shortKey: 'resource.echo_crystal.short'
  },
  gale_feather: {
    labelKey: 'resource.gale_feather.label',
    color: '#9ad8ff',
    shortKey: 'resource.gale_feather.short'
  },
  sunstone: { labelKey: 'resource.sunstone.label', color: '#ffcf56', shortKey: 'resource.sunstone.short' }
};

export const STRUCTURE = {
  HEARTH: 'hearth',
  CAMPFIRE: 'campfire',
  BRIDGE: 'bridge',
  WAYSTONE: 'waystone',
  WIND_CHIME: 'wind_chime'
} as const;

export const GEAR = {
  LANTERN: 'lantern',
  CLOAK: 'cloak',
  WALL_GLOVES: 'wall_gloves',
  SPRING_BOOTS: 'spring_boots',
  GLIDER: 'glider',
  RESONANCE_CHARM: 'resonance_charm'
} as const;

// Overworld player tuning
export const OW_PLAYER = {
  RADIUS: 9,
  SPEED: 148,
  BOOT_SPEED_MULT: 1.14,
  GLIDE_SPEED_MULT: 1.22,
  INTERACT_RADIUS: 44,
  DISCOVER_RADIUS: 9,
  WAYSTONE_DISCOVER_RADIUS: 14,
  AUTO_SATCHEL_SEC: 0.6,
  AUTO_GATHER_SEC: 1.05,
  AUTO_ENTER_SEC: 1.5,
  REENTER_CLEAR_DIST: OW_TILE * 2.2,
  // Drift Dash, Brook-Hop, Forage Streak & Tailwind tuning
  DASH_SPEED: 420,
  DASH_DURATION: 0.25,
  DASH_COOLDOWN: 1.05,
  DASH_BOOT_CD_MULT: 0.74,
  DASH_HEARTH3_CD_MULT: 0.85,
  DASH_HARVEST_RADIUS: 42,
  BROOK_HOP_MAX_TILES: 2.6,
  GLIDER_DASH_MULT: 1.45,
  PING_RADIUS: 115,
  PING_LANTERN_MULT: 1.32,
  PING_CHARM_MULT: 1.6,
  FORAGE_STREAK_WINDOW: 4.5,
  FORAGE_STREAK_CHARM_MULT: 1.35,
  STREAK_GATHER_SEC: 0.55,
  TAILWIND_SPEED_MULT: 1.3,
  TAILWIND_DURATION: 4.0,
  WIND_CHIME_RADIUS_TILES: 3.5
} as const;

// Lantern Drift active pulse, combo & surge tuning (empirically tuned via sim/tune-physics.mjs)
export const DRIFT_TUNING = {
  PULSE_SPEED: 245,
  PULSE_UP_VEL: -230,
  PULSE_RADIUS: 96,
  PULSE_LANTERN_MULT: 1.3,
  PULSE_CHARM_MULT: 1.25,
  PULSE_CD_BASE: 1.4,
  PULSE_CD_CLOAK: 1.15,
  PULSE_CD_GLIDER: 0.94,
  PULSE_CD_SURGE: 0.82,
  COMBO_WINDOW: 1.65,
  SURGE_THRESHOLD: 7,
  SURGE_GRACE: 2.6,
  SURGE_MAGNET_R: 68,
  SURGE_CHARM_MAGNET_R: 92,
  HOOP_BOOST: 195,
  BUD_UPDRAFT_VY: -215,
  BUD_UPDRAFT_R: 72,
  BUD_UPDRAFT_SEC: 2.6,
  WARMTH_DRAIN_TIER_ADD: 0.03,
  MAX_COMBO_REWARDS: 4
} as const;

// Sanctuary Hearth upgrade tiers (Lv 1–4)
export const HEARTH_TIERS: Record<number, HearthTierDef> = {
  1: {
    level: 1,
    nameKey: 'hearth.1.name',
    aura: 4.5,
    regenMult: 1.0,
    cost: null,
    descKey: 'hearth.1.desc'
  },
  2: {
    level: 2,
    nameKey: 'hearth.2.name',
    aura: 6.5,
    regenMult: 1.3,
    cost: { [RESOURCE.WOOD]: 8, [RESOURCE.STONE]: 6, [RESOURCE.AMBER_SHARD]: 1 },
    descKey: 'hearth.2.desc'
  },
  3: {
    level: 3,
    nameKey: 'hearth.3.name',
    aura: 8.5,
    regenMult: 1.5,
    cost: { [RESOURCE.WOOD]: 10, [RESOURCE.STONE]: 8, [RESOURCE.CRYSTAL]: 3, [RESOURCE.ECHO_CRYSTAL]: 1 },
    descKey: 'hearth.3.desc'
  },
  4: {
    level: 4,
    nameKey: 'hearth.4.name',
    aura: 11.0,
    regenMult: 1.8,
    cost: { [RESOURCE.STONE]: 12, [RESOURCE.CRYSTAL]: 5, [RESOURCE.GALE_FEATHER]: 2 },
    sunstoneAltCost: { [RESOURCE.CRYSTAL]: 3 },
    descKey: 'hearth.4.desc'
  }
};

export const WEATHER_TYPES = {
  CALM: 'calm',
  SUNBEAM: 'sunbeam',
  BREEZE: 'breeze',
  FIREFLIES: 'fireflies',
  STARFALL: 'starfall'
} as const;

// Peaceful survival tuning
export const SURVIVAL = {
  DAY_LENGTH_SEC: 270, // 4.5 min full cycle
  START_TIME_OF_DAY: 0.22, // bright morning
  MAX_WARMTH: 100,
  MAX_ENERGY: 100,
  // Warmth drain per second (Cozy Survival mode)
  WARMTH_DRAIN_DAY: 0.04,
  WARMTH_DRAIN_DUSK: 0.16,
  WARMTH_DRAIN_NIGHT: 0.42,
  WARMTH_DRAIN_HIGHLANDS_MULT: 1.35,
  WARMTH_DRAIN_DRIFT_MULT: 1.45,
  WARMTH_DRAIN_TUNDRA_MULT: 1.55,
  WARMTH_DRAIN_TAIGA_MULT: 1.35,
  WARMTH_DRAIN_BOG_MULT: 1.2,
  WARMTH_DRAIN_HOT_DAY_MULT: 0.15,
  WARMTH_REGEN_HOT_SPRING: 9.0,
  HEAT_ENERGY_DRAIN_MULT: 1.45,
  OASIS_ENERGY_MULT: 0.55,
  BOG_SPEED_MULT: 0.88,
  WARMTH_DRAIN_DUNGEON_BASE: 0.12,
  WARMTH_REGEN_FIRE: 16.0,
  WARMTH_REGEN_SUNSTONE: 1.8,
  FIRE_AURA_TILES: 4.5,
  CLOAK_COLD_MULT: 0.4,
  LANTERN_COLD_MULT: 0.78,
  // Energy drain & regen
  ENERGY_DRAIN_IDLE: 0.02,
  ENERGY_DRAIN_MOVE: 0.08,
  ENERGY_DRAIN_DUNGEON: 0.11,
  ENERGY_REGEN_FIRE: 9.0,
  BERRY_ENERGY: 18,
  BERRY_WARMTH: 10,
  WARM_TREAT_ENERGY: 45,
  WARM_TREAT_WARMTH: 45,
  RESCUE_WARMTH: 70,
  RESCUE_ENERGY: 65,
  RESOURCE_REGROW_SEC: 85
} as const;

// Fixed simulation timestep shared by browser runtime and headless tests
export const FIXED_DT = 1 / 60;

export const TIER_INFO: Record<TierNumber, TierInfo> = {
  1: {
    nameKey: 'tier.1.name',
    reward: RESOURCE.AMBER_SHARD,
    rewardCount: 2,
    requiredGear: [],
    recommendedKey: 'tier.1.recommended',
    accent: '#f0a83f'
  },
  2: {
    nameKey: 'tier.2.name',
    reward: RESOURCE.ECHO_CRYSTAL,
    rewardCount: 2,
    requiredGear: ['lantern'],
    recommendedKey: 'tier.2.recommended',
    accent: '#42d1c1'
  },
  3: {
    nameKey: 'tier.3.name',
    reward: RESOURCE.GALE_FEATHER,
    rewardCount: 3,
    requiredGear: ['lantern', 'wall_gloves'],
    recommendedKey: 'tier.3.recommended',
    accent: '#86c8ff'
  },
  4: {
    nameKey: 'tier.4.name',
    reward: RESOURCE.SUNSTONE,
    rewardCount: 1,
    requiredGear: ['lantern', 'wall_gloves', 'spring_boots', 'glider'],
    recommendedKey: 'tier.4.recommended',
    accent: '#ffcf56'
  }
};
