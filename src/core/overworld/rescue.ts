import { OW_PLAYER, OW_TILE, RESOURCE, STRUCTURE, SURVIVAL } from '../constants.ts';
import type { GameEvent, GameState, ResourceCost, Structure } from '../types.ts';
import { findSafeStandPos, resetPlayerTransientMotion, revealFog } from './collision.ts';
import { findNearestInteractable } from './interactions.ts';

export function performCozyRescue(state: GameState, events: GameEvent[], reason = 'dozed_off'): void {
  const { world, player } = state;
  const fromDungeon = state.scene === 'dungeon';
  const ent = state.activeEntrance;

  const dropped: ResourceCost = {};
  if ((state.inventory[RESOURCE.WOOD] || 0) >= 6) {
    dropped[RESOURCE.WOOD] = 2;
    state.inventory[RESOURCE.WOOD] -= 2;
  }
  if ((state.inventory[RESOURCE.BERRY] || 0) >= 4) {
    dropped[RESOURCE.BERRY] = 1;
    state.inventory[RESOURCE.BERRY] -= 1;
  }

  if (Object.keys(dropped).length > 0) {
    const satId = (state.nextEntityId = (state.nextEntityId || 1) + 1);
    const satTx = fromDungeon && ent ? ent.tx : Math.floor(player.x / OW_TILE);
    const satTy = fromDungeon && ent ? ent.ty : Math.floor(player.y / OW_TILE);
    world.droppedSatchels.push({
      id: `sat-${satId}`,
      tx: satTx,
      ty: satTy,
      items: dropped
    });
  }

  let nearestFire: Structure | null = null;
  let bestD = Infinity;
  for (const st of world.structures) {
    if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
      const d = Math.hypot(player.x - (st.tx + 0.5) * OW_TILE, player.y - (st.ty + 0.5) * OW_TILE);
      if (d < bestD) {
        bestD = d;
        nearestFire = st;
      }
    }
  }
  const rescueTx = nearestFire ? nearestFire.tx : world.spawn.tx;
  const rescueTy = nearestFire ? nearestFire.ty : world.spawn.ty;
  const safe = findSafeStandPos(world, rescueTx, rescueTy, state.gear);

  state.scene = 'overworld';
  state.activeDungeon = null;
  state.activeEntrance = null;
  player.x = safe.x;
  player.y = safe.y;
  player.lastTx = Math.floor(safe.x / OW_TILE);
  player.lastTy = Math.floor(safe.y / OW_TILE);
  player.autoExitLock = null;
  resetPlayerTransientMotion(player);
  revealFog(world, player.lastTx, player.lastTy, OW_PLAYER.DISCOVER_RADIUS);
  state.warmth = SURVIVAL.RESCUE_WARMTH;
  state.energy = SURVIVAL.RESCUE_ENERGY;
  state.stats.rescues += 1;
  state.interactable = findNearestInteractable(state);
  events.push({ type: 'rescue', reason, x: player.x, y: player.y, dropped });
}
