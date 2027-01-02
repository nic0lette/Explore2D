/**
 * Top-down 2D overworld simulation orchestrator and public barrel.
 * Subsystems live under ./overworld/ for cohesion and testability.
 */

import { OW_PLAYER, SURVIVAL } from './constants.ts';
import {
  canStandAtWorldPos,
  findSafeStandPos,
  getBiomeAt,
  resetPlayerTransientMotion,
  revealFog
} from './overworld/collision.ts';
import { stepNodeRegrowth } from './overworld/foraging.ts';
import {
  findNearestInteractable,
  gatherNode,
  getPlacementTile,
  isNearLitFire,
  isNearSolvedShrine
} from './overworld/interactions.ts';
import { getDashCooldown, getMasteryBonusSpeed, stepOverworldLocomotion } from './overworld/locomotion.ts';
import { performCozyRescue } from './overworld/rescue.ts';
import { stepShrines, stepWisps } from './overworld/shrinesWisps.ts';
import { stepOverworldSurvival } from './overworld/survival.ts';
import { getDayPhase, isInsideSunbeam, stepStarfalls, updateWeather } from './overworld/weather.ts';
import type { GameEvent, GameState, InputSnapshot } from './types.ts';

export {
  canStandAtWorldPos,
  findNearestInteractable,
  findSafeStandPos,
  gatherNode,
  getBiomeAt,
  getDashCooldown,
  getDayPhase,
  getMasteryBonusSpeed,
  getPlacementTile,
  isInsideSunbeam,
  isNearLitFire,
  isNearSolvedShrine,
  performCozyRescue,
  resetPlayerTransientMotion,
  revealFog
};

export function stepOverworld(
  state: GameState,
  dt: number,
  input: InputSnapshot = {},
  events: GameEvent[] = []
): void {
  const { world, player } = state;

  if (!state.buffs) state.buffs = { hearthBlessing: 0, tailwind: 0, flowElixir: 0 };
  if (state.buffs.hearthBlessing > 0)
    state.buffs.hearthBlessing = Math.max(0, state.buffs.hearthBlessing - dt);
  if (state.buffs.tailwind > 0) state.buffs.tailwind = Math.max(0, state.buffs.tailwind - dt);
  if (state.buffs.flowElixir > 0) state.buffs.flowElixir = Math.max(0, state.buffs.flowElixir - dt);
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.pingTimer > 0) player.pingTimer = Math.max(0, player.pingTimer - dt);
  if (player.squash > 0) player.squash = Math.max(0, player.squash - dt * 4.5);
  if (player.forageTimer > 0) {
    player.forageTimer = Math.max(0, player.forageTimer - dt);
    if (player.forageTimer <= 0) {
      player.forageStreak = 0;
      player.streakGatherCount = 0;
    }
  }

  stepNodeRegrowth(world, dt);
  stepOverworldLocomotion(state, dt, input, events);
  stepShrines(state, dt, events);
  stepWisps(state, dt, events);
  stepStarfalls(state, dt, events);

  const prevPhase = getDayPhase(state.timeOfDay);
  state.timeOfDay += dt / SURVIVAL.DAY_LENGTH_SEC;
  if (state.timeOfDay >= 1) {
    state.timeOfDay -= 1;
    state.day += 1;
    events.push({ type: 'new_day', day: state.day });
  }
  const phase = getDayPhase(state.timeOfDay);
  if (phase !== prevPhase) {
    events.push({ type: 'phase_change', phase });
  }
  updateWeather(state, dt, phase, events);
  stepOverworldSurvival(state, dt, phase, events);

  state.interactable = findNearestInteractable(state);

  const lock = player.autoExitLock;
  if (lock) {
    if (Math.hypot(player.x - lock.x, player.y - lock.y) >= OW_PLAYER.REENTER_CLEAR_DIST) {
      player.autoExitLock = null;
    }
  }
  const inter = state.interactable;
  const entranceLocked = inter?.kind === 'entrance' && player.autoExitLock?.entranceId === inter.target.id;
  const allowAuto =
    !state.placementMode &&
    inter &&
    (inter.kind === 'node' || inter.kind === 'satchel' || (inter.kind === 'entrance' && !entranceLocked));

  if (allowAuto && inter) {
    const autoKind: 'node' | 'satchel' | 'entrance' = inter.kind;
    const key =
      autoKind === 'entrance'
        ? `ent:${inter.target.id}`
        : autoKind === 'node'
          ? `node:${inter.target.id}`
          : `sat:${inter.target.id}`;
    const duration =
      autoKind === 'satchel'
        ? OW_PLAYER.AUTO_SATCHEL_SEC
        : autoKind === 'node'
          ? player.forageStreak > 0
            ? OW_PLAYER.STREAK_GATHER_SEC
            : OW_PLAYER.AUTO_GATHER_SEC
          : OW_PLAYER.AUTO_ENTER_SEC;
    if (!player.autoInteract || player.autoInteract.key !== key) {
      player.autoInteract = { key, progress: 0, x: inter.x, y: inter.y, kind: autoKind };
    }
    player.autoInteract.x = inter.x;
    player.autoInteract.y = inter.y;
    player.autoInteract.progress += dt / duration;
    if (player.autoInteract.progress >= 1) {
      player.autoInteract = null;
      events.push({ type: 'auto_interact', kind: autoKind, x: inter.x, y: inter.y });
    }
  } else {
    player.autoInteract = null;
  }
}
