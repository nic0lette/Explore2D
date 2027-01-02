/**
 * Shared overworld BFS tile pathfinder for autonomous simulations.
 */

import { OW_TILE } from '../../src/core/constants.ts';
import { isPassableOverworld } from '../../src/core/worldGen.ts';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

export function nextBfsStepPx(state, targetTx, targetTy, maxNodes = 2800) {
  const w = state.world.size;
  const sx = Math.floor(state.player.x / OW_TILE);
  const sy = Math.floor(state.player.y / OW_TILE);
  if (sx === targetTx && sy === targetTy) {
    return { x: (targetTx + 0.5) * OW_TILE, y: (targetTy + 0.5) * OW_TILE };
  }
  const start = sy * w + sx;
  const goal = targetTy * w + targetTx;
  const parent = new Int32Array(w * w).fill(-1);
  const queue = [start];
  parent[start] = start;
  let head = 0;
  let found = false;

  while (head < queue.length && head < maxNodes) {
    const cur = queue[head++];
    if (cur === goal) {
      found = true;
      break;
    }
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (let i = 0; i < DIRS.length; i++) {
      const nx = cx + DIRS[i][0];
      const ny = cy + DIRS[i][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= w) continue;
      const ni = ny * w + nx;
      if (parent[ni] !== -1) continue;
      const pass = isPassableOverworld(state.world.tiles[ni], state.world.bridgeTiles.has(ni), state.gear);
      if (!pass && ni !== goal) continue;
      parent[ni] = cur;
      queue.push(ni);
    }
  }

  if (!found) return null;
  let step = goal;
  while (parent[step] !== start && parent[step] !== step) {
    step = parent[step];
  }
  return { x: ((step % w) + 0.5) * OW_TILE, y: (Math.floor(step / w) + 0.5) * OW_TILE };
}
