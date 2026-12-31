/**
 * Shared gameplay, physics, biome, tile, and survival tuning constants.
 */

export const WORLD_SIZE = 96;
export const OW_TILE = 32;
export const SPAWN_TX = 48;
export const SPAWN_TY = 48;

export const BIOME = {
  WATER: 0,
  CHASM: 1,
  MEADOW: 2,
  GROVE: 3,
  HIGHLANDS: 4,
  DRIFT_ISLES: 5,
  CLIFF_LEDGE: 6,
  WIND_CHASM: 7
};

export const BIOME_NAMES = {
  [BIOME.WATER]: 'Brook',
  [BIOME.CHASM]: 'Mist Chasm',
  [BIOME.MEADOW]: 'Sun Meadow',
  [BIOME.GROVE]: 'Moss Grove',
  [BIOME.HIGHLANDS]: 'Echo Highlands',
  [BIOME.DRIFT_ISLES]: 'Drift Isles',
  [BIOME.CLIFF_LEDGE]: 'Climb Ledge',
  [BIOME.WIND_CHASM]: 'Wind Draft'
};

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
};

export const RESOURCE_META = {
  wood: { label: 'Wood', color: '#a8703f', short: 'Wd' },
  stone: { label: 'Stone', color: '#8e98a3', short: 'St' },
  berry: { label: 'Berry', color: '#e05a6d', short: 'Br' },
  fiber: { label: 'Fiber', color: '#88b86d', short: 'Fb' },
  moss: { label: 'Glow Moss', color: '#58c9b9', short: 'Ms' },
  crystal: { label: 'Quartz', color: '#9cd6f5', short: 'Qz' },
  amber_shard: { label: 'Amber Shard', color: '#f3a83b', short: 'Am' },
  echo_crystal: { label: 'Echo Crystal', color: '#45d4c5', short: 'Ec' },
  gale_feather: { label: 'Gale Feather', color: '#9ad8ff', short: 'Gf' },
  sunstone: { label: 'Sunstone', color: '#ffcf56', short: 'Sn' }
};

export const STRUCTURE = {
  HEARTH: 'hearth',
  CAMPFIRE: 'campfire',
  BRIDGE: 'bridge',
  WAYSTONE: 'waystone'
};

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
  REENTER_CLEAR_DIST: OW_TILE * 2.2
};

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
  WARMTH_DRAIN_DUNGEON_BASE: 0.12,
  WARMTH_DRAIN_DUNGEON_TIER_ADD: 0.06,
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
  HAZARD_ENERGY_PENALTY: 10,
  BERRY_ENERGY: 18,
  BERRY_WARMTH: 10,
  WARM_TREAT_ENERGY: 45,
  WARM_TREAT_WARMTH: 45,
  RESCUE_WARMTH: 70,
  RESCUE_ENERGY: 65,
  RESOURCE_REGROW_SEC: 85
};

// Side-scrolling dungeon tile types
export const DG_TILE = 32;

export const DT = {
  EMPTY: 0,
  SOLID: 1,
  SEMISOLID: 2,
  CRUMBLE: 3,
  BOUNCE: 4,
  THORN: 5,
  UPDRAFT: 6,
  GATE: 7,
  SWITCH: 8,
  CHECKPOINT: 9,
  SHIMMER: 10,
  CLIMB_WALL: 11,
  EXIT_PORTAL: 12,
  RELIC_PEDESTAL: 13
};

// Side-scrolling dungeon physics (shared identically by browser sim, solver, and Node tests)
export const DG_PHYS = {
  PLAYER_W: 18,
  PLAYER_H: 24,
  MAX_RUN: 185,
  GROUND_ACCEL: 1650,
  GROUND_DECEL: 1950,
  AIR_ACCEL: 1150,
  AIR_DECEL: 420,
  GRAVITY_UP: 920,
  GRAVITY_DOWN: 1280,
  MAX_FALL: 520,
  JUMP_VEL: -365,
  JUMP_CUT: 0.48,
  DOUBLE_JUMP_VEL: -335,
  COYOTE_TIME: 0.12,
  JUMP_BUFFER: 0.14,
  LEDGE_MANTLE_PX: 10,
  CORNER_NUDGE_PX: 5,
  WALL_SLIDE_MAX: 65,
  WALL_JUMP_VX: 210,
  WALL_JUMP_VY: -345,
  WALL_JUMP_LOCK: 0.11,
  GLIDE_FALL_MAX: 55,
  GLIDE_RUN_MULT: 1.08,
  UPDRAFT_VY: -215,
  UPDRAFT_ACCEL: 980,
  BOUNCE_VY: -515,
  BOUNCE_BOOST_VY: -565,
  CRUMBLE_TIME: 0.55,
  CRUMBLE_RESPAWN: 2.4,
  RESPAWN_INVULN: 0.9,
  FIXED_DT: 1 / 60
};

export const TIER_INFO = {
  1: {
    name: 'Meadow Burrow',
    reward: RESOURCE.AMBER_SHARD,
    rewardCount: 2,
    requiredGear: [],
    recommendedLabel: 'Starter Delve',
    accent: '#f0a83f',
    chambers: 4
  },
  2: {
    name: 'Dim Grotto',
    reward: RESOURCE.ECHO_CRYSTAL,
    rewardCount: 2,
    requiredGear: ['lantern'],
    recommendedLabel: 'Lantern Recommended',
    accent: '#42d1c1',
    chambers: 5
  },
  3: {
    name: 'Echo Spire',
    reward: RESOURCE.GALE_FEATHER,
    rewardCount: 3,
    requiredGear: ['lantern', 'wall_gloves'],
    recommendedLabel: 'Wall Gloves Recommended',
    accent: '#86c8ff',
    chambers: 6
  },
  4: {
    name: 'Sky Vault',
    reward: RESOURCE.SUNSTONE,
    rewardCount: 1,
    requiredGear: ['lantern', 'wall_gloves', 'spring_boots', 'glider'],
    recommendedLabel: 'Full Gear Expedition',
    accent: '#ffcf56',
    chambers: 7
  }
};
