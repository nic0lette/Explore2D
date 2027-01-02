/**
 * Data-driven biome definitions shared by world generation, overworld physics,
 * climate survival, minimap, and canvas rendering.
 */

import { BIOME, SURVIVAL } from '../core/constants.ts';
import type { BiomeDef, BiomeId } from '../core/types.ts';

export const BIOME_DEFS: Record<BiomeId, BiomeDef> = {
  [BIOME.WATER]: {
    id: BIOME.WATER,
    key: 'water',
    nameKey: 'biome.water',
    passableBase: false,
    buildable: false,
    bridgeable: true,
    coldMult: 1.0,
    mapColor: '#4f99b8',
    palette: ['#4c98b5', '#468da9', '#55a2bf'],
    floraTheme: 'temperate'
  },
  [BIOME.CHASM]: {
    id: BIOME.CHASM,
    key: 'chasm',
    nameKey: 'biome.chasm',
    passableBase: false,
    buildable: false,
    bridgeable: true,
    coldMult: 1.0,
    mapColor: '#23303a',
    palette: ['#27343e', '#232f39', '#2b3944'],
    floraTheme: 'temperate'
  },
  [BIOME.MEADOW]: {
    id: BIOME.MEADOW,
    key: 'meadow',
    nameKey: 'biome.meadow',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: 1.0,
    mapColor: '#7daa62',
    palette: ['#7aab5f', '#72a357', '#80b265'],
    floraTheme: 'temperate'
  },
  [BIOME.GROVE]: {
    id: BIOME.GROVE,
    key: 'grove',
    nameKey: 'biome.grove',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: 1.0,
    mapColor: '#4f7d4b',
    palette: ['#4f7e4b', '#487444', '#578652'],
    floraTheme: 'temperate'
  },
  [BIOME.HIGHLANDS]: {
    id: BIOME.HIGHLANDS,
    key: 'highlands',
    nameKey: 'biome.highlands',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: SURVIVAL.WARMTH_DRAIN_HIGHLANDS_MULT,
    mapColor: '#9da394',
    palette: ['#9aa191', '#909887', '#a3aa9a'],
    floraTheme: 'temperate'
  },
  [BIOME.DRIFT_ISLES]: {
    id: BIOME.DRIFT_ISLES,
    key: 'drift_isles',
    nameKey: 'biome.drift_isles',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: SURVIVAL.WARMTH_DRAIN_DRIFT_MULT,
    mapColor: '#b3d1a3',
    palette: ['#a6c79c', '#9ec094', '#b0d1a6'],
    floraTheme: 'temperate'
  },
  [BIOME.CLIFF_LEDGE]: {
    id: BIOME.CLIFF_LEDGE,
    key: 'cliff_ledge',
    nameKey: 'biome.cliff_ledge',
    passableBase: false,
    requiredGear: 'wall_gloves',
    buildable: false,
    bridgeable: false,
    coldMult: 1.0,
    mapColor: '#bfa984',
    palette: ['#b8a586', '#ad997b', '#c2b091'],
    floraTheme: 'temperate'
  },
  [BIOME.WIND_CHASM]: {
    id: BIOME.WIND_CHASM,
    key: 'wind_chasm',
    nameKey: 'biome.wind_chasm',
    passableBase: false,
    requiredGear: 'glider',
    buildable: false,
    bridgeable: false,
    coldMult: SURVIVAL.WARMTH_DRAIN_DRIFT_MULT,
    mapColor: '#4a7085',
    palette: ['#3c5a6b', '#436375', '#375262'],
    floraTheme: 'temperate'
  },
  [BIOME.DUNES]: {
    id: BIOME.DUNES,
    key: 'dunes',
    nameKey: 'biome.dunes',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: 1.0,
    hotDayColdMult: SURVIVAL.WARMTH_DRAIN_HOT_DAY_MULT,
    heatEnergyMult: SURVIVAL.HEAT_ENERGY_DRAIN_MULT,
    mapColor: '#d9b56c',
    palette: ['#dfb96f', '#d6ae62', '#e6c47c'],
    floraTheme: 'hot'
  },
  [BIOME.CANYON]: {
    id: BIOME.CANYON,
    key: 'canyon',
    nameKey: 'biome.canyon',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: 1.0,
    hotDayColdMult: SURVIVAL.WARMTH_DRAIN_HOT_DAY_MULT,
    heatEnergyMult: SURVIVAL.HEAT_ENERGY_DRAIN_MULT,
    mapColor: '#c27955',
    palette: ['#c47b54', '#b96f4a', '#ce865f'],
    floraTheme: 'hot'
  },
  [BIOME.OASIS]: {
    id: BIOME.OASIS,
    key: 'oasis',
    nameKey: 'biome.oasis',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: 1.0,
    energyDrainMult: SURVIVAL.OASIS_ENERGY_MULT,
    mapColor: '#6fb565',
    palette: ['#6db262', '#64a859', '#78bc6c'],
    floraTheme: 'hot'
  },
  [BIOME.TUNDRA]: {
    id: BIOME.TUNDRA,
    key: 'tundra',
    nameKey: 'biome.tundra',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: SURVIVAL.WARMTH_DRAIN_TUNDRA_MULT,
    mapColor: '#d4e2ea',
    palette: ['#d3e1e8', '#c8d8e0', '#dde9ef'],
    floraTheme: 'cold'
  },
  [BIOME.TAIGA]: {
    id: BIOME.TAIGA,
    key: 'taiga',
    nameKey: 'biome.taiga',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: SURVIVAL.WARMTH_DRAIN_TAIGA_MULT,
    mapColor: '#5b7f76',
    palette: ['#5d8076', '#53766c', '#668a80'],
    floraTheme: 'cold'
  },
  [BIOME.MIST_BOG]: {
    id: BIOME.MIST_BOG,
    key: 'mist_bog',
    nameKey: 'biome.mist_bog',
    passableBase: true,
    buildable: true,
    bridgeable: false,
    coldMult: SURVIVAL.WARMTH_DRAIN_BOG_MULT,
    speedMult: SURVIVAL.BOG_SPEED_MULT,
    mapColor: '#5e7e68',
    palette: ['#5b7a64', '#52705b', '#65856e'],
    floraTheme: 'bog'
  },
  [BIOME.HOT_SPRING]: {
    id: BIOME.HOT_SPRING,
    key: 'hot_spring',
    nameKey: 'biome.hot_spring',
    passableBase: true,
    buildable: false,
    bridgeable: false,
    coldMult: 1.0,
    warmthRegen: SURVIVAL.WARMTH_REGEN_HOT_SPRING,
    mapColor: '#62c8c9',
    palette: ['#5ec6c6', '#53baba', '#6cd1cf'],
    floraTheme: 'temperate'
  }
};

export function getBiomeDef(biome: number): BiomeDef | undefined {
  return BIOME_DEFS[biome as BiomeId];
}
