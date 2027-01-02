import { SURVIVAL } from '../constants.ts';
import type { WorldState } from '../types.ts';

export function stepNodeRegrowth(world: WorldState, dt: number): void {
  if (world.depletedNodes) {
    for (const n of world.depletedNodes) {
      if (!n.depleted) {
        world.depletedNodes.delete(n);
        continue;
      }
      n.regrowTimer -= dt;
      if (n.regrowTimer <= 0) {
        n.depleted = false;
        n.regrowTimer = 0;
        world.depletedNodes.delete(n);
      }
    }
    return;
  }
  for (const n of world.nodes) {
    if (n.depleted) {
      n.regrowTimer -= dt;
      if (n.regrowTimer <= 0) {
        n.depleted = false;
        n.regrowTimer = 0;
      }
    }
  }
}

export { SURVIVAL };
