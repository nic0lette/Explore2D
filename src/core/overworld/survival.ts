import { getBiomeDef } from '../../data/biomes.ts';
import { HEARTH_TIERS, OW_TILE, SURVIVAL, WORLD_SIZE } from '../constants.ts';
import type { DayPhase, GameEvent, GameState } from '../types.ts';
import { inBounds, tileIndex } from '../worldGen.ts';
import { getBiomeAt } from './collision.ts';
import { isNearLitFire, isNearSolvedShrine } from './interactions.ts';
import { performCozyRescue } from './rescue.ts';
import { isInsideSunbeam } from './weather.ts';

export function stepOverworldSurvival(
  state: GameState,
  dt: number,
  phase: DayPhase,
  events: GameEvent[]
): void {
  const { world, player, gear } = state;
  const nearFire = isNearLitFire(world, player.x, player.y, state.hearthLevel || 1);
  const nearShrine = !nearFire ? isNearSolvedShrine(world, player.x, player.y) : null;
  if (nearFire && (state.hearthLevel || 1) >= 2) {
    state.buffs.hearthBlessing = 60;
  }
  player.nearFire = Boolean(nearFire);

  if (state.mode !== 'cozy') {
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 20 * dt);
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 20 * dt);
    return;
  }

  let coldDrain: number =
    phase === 'day' || phase === 'dawn'
      ? SURVIVAL.WARMTH_DRAIN_DAY
      : phase === 'dusk'
        ? SURVIVAL.WARMTH_DRAIN_DUSK
        : SURVIVAL.WARMTH_DRAIN_NIGHT;

  const biomeNow = getBiomeAt(world, player.x, player.y);
  const bDef = getBiomeDef(biomeNow);
  const size = world.size || WORLD_SIZE;
  const ptx = Math.floor(player.x / OW_TILE);
  const pty = Math.floor(player.y / OW_TILE);
  let biomeWarmthRegen = bDef?.warmthRegen ?? 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const tx = ptx + ox;
      const ty = pty + oy;
      if (inBounds(tx, ty, size)) {
        const regen = getBiomeDef(world.tiles[tileIndex(tx, ty, size)])?.warmthRegen ?? 0;
        if (regen > biomeWarmthRegen) biomeWarmthRegen = regen;
      }
    }
  }

  if (phase === 'day' && bDef?.hotDayColdMult !== undefined) {
    coldDrain *= bDef.hotDayColdMult;
  } else if (bDef) {
    coldDrain *= bDef.coldMult;
  }
  if (gear.cloak) coldDrain *= SURVIVAL.CLOAK_COLD_MULT;
  if (gear.lantern) coldDrain *= SURVIVAL.LANTERN_COLD_MULT;
  if (state.buffs.hearthBlessing > 0) coldDrain *= 0.75;

  const hearthRegenMult = HEARTH_TIERS[state.hearthLevel || 1]?.regenMult || 1.0;

  // Decoupled warmth calculation so hasSunstone never masks Hot Springs or Hearth Lv 4 energy regen
  if (nearFire) {
    state.warmth = Math.min(
      SURVIVAL.MAX_WARMTH,
      state.warmth + SURVIVAL.WARMTH_REGEN_FIRE * hearthRegenMult * dt
    );
  } else if (biomeWarmthRegen > 0) {
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + biomeWarmthRegen * dt);
  } else if (nearShrine) {
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_FIRE * 0.45 * dt);
  } else if (isInsideSunbeam(state, player.x, player.y)) {
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 4.0 * dt);
  } else if (state.hasSunstone) {
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_SUNSTONE * dt);
  } else {
    state.warmth = Math.max(0, state.warmth - coldDrain * dt);
  }

  // Decoupled energy calculation
  if (nearFire) {
    state.energy = Math.min(
      SURVIVAL.MAX_ENERGY,
      state.energy + SURVIVAL.ENERGY_REGEN_FIRE * hearthRegenMult * dt
    );
  } else if ((state.hearthLevel || 1) >= 4 && (phase === 'day' || phase === 'dawn')) {
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 0.6 * dt);
  } else {
    let eDrain: number = player.moving ? SURVIVAL.ENERGY_DRAIN_MOVE : SURVIVAL.ENERGY_DRAIN_IDLE;
    if (state.hasSunstone) eDrain *= 0.5;
    if (phase === 'day' && bDef?.heatEnergyMult !== undefined) {
      eDrain *= bDef.heatEnergyMult;
    } else if (bDef?.energyDrainMult !== undefined) {
      eDrain *= bDef.energyDrainMult;
    }
    if (state.buffs.hearthBlessing > 0) eDrain *= 0.75;
    if (nearShrine) eDrain *= 0.35;
    state.energy = Math.max(0, state.energy - (state.warmth <= 1 ? eDrain * 3.5 : eDrain) * dt);
  }

  if (state.warmth <= 0 || state.energy <= 0) {
    performCozyRescue(state, events, 'dozed_off');
  }
}
