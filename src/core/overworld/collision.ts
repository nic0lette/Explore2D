import { BIOME, OW_PLAYER, OW_TILE, WORLD_SIZE } from '../constants.ts';
import type { BiomeId, GearState, PlayerState, TilePos, WorldPos, WorldState } from '../types.ts';
import { inBounds, isPassableOverworld, tileIndex } from '../worldGen.ts';

export function getBiomeAt(world: WorldState, px: number, py: number): BiomeId {
  const size = world.size || WORLD_SIZE;
  const tx = Math.floor(px / OW_TILE);
  const ty = Math.floor(py / OW_TILE);
  if (!inBounds(tx, ty, size)) return BIOME.CHASM;
  return world.tiles[tileIndex(tx, ty, size)] as BiomeId;
}

export function revealFog(
  world: WorldState,
  tx: number,
  ty: number,
  radius: number = OW_PLAYER.DISCOVER_RADIUS
): void {
  const size = world.size || WORLD_SIZE;
  const r2 = radius * radius;
  const rCeil = Math.ceil(radius);
  for (let oy = -rCeil; oy <= rCeil; oy++) {
    for (let ox = -rCeil; ox <= rCeil; ox++) {
      if (ox * ox + oy * oy > r2) continue;
      const nx = tx + ox;
      const ny = ty + oy;
      if (inBounds(nx, ny, size)) {
        const idx = tileIndex(nx, ny, size);
        if (world.discovered[idx] === 0) {
          world.discovered[idx] = 1;
          if (world.dirtyMapTiles) world.dirtyMapTiles.push(idx);
        }
      }
    }
  }
}

export function canStandAtWorldPos(
  world: WorldState,
  px: number,
  py: number,
  radius: number,
  gear: Partial<GearState>
): boolean {
  const size = world.size || WORLD_SIZE;
  const minTx = Math.floor((px - radius) / OW_TILE);
  const maxTx = Math.floor((px + radius) / OW_TILE);
  const minTy = Math.floor((py - radius) / OW_TILE);
  const maxTy = Math.floor((py + radius) / OW_TILE);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!inBounds(tx, ty, size)) return false;
      const idx = tileIndex(tx, ty, size);
      const biome = world.tiles[idx];
      if (!isPassableOverworld(biome, world.bridgeTiles.has(idx), gear)) {
        const rx = Math.max(tx * OW_TILE, Math.min(px, (tx + 1) * OW_TILE));
        const ry = Math.max(ty * OW_TILE, Math.min(py, (ty + 1) * OW_TILE));
        const dx = px - rx;
        const dy = py - ry;
        if (dx * dx + dy * dy < radius * radius - 0.01) {
          return false;
        }
      }
    }
  }
  return true;
}

const DEFAULT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0.5, 1.45],
  [0.5, 1.2],
  [0.5, -0.25],
  [1.45, 0.5],
  [-0.45, 0.5],
  [0.5, 0.5]
];

export function findSafeStandPos(
  world: WorldState,
  anchorTx: number,
  anchorTy: number,
  gear: Partial<GearState>,
  preferredOffsets: ReadonlyArray<readonly [number, number]> = DEFAULT_OFFSETS
): WorldPos {
  const size = world.size || WORLD_SIZE;
  const radius = OW_PLAYER.RADIUS;

  for (const [ox, oy] of preferredOffsets) {
    const px = (anchorTx + ox) * OW_TILE;
    const py = (anchorTy + oy) * OW_TILE;
    if (canStandAtWorldPos(world, px, py, radius, gear)) {
      return { x: px, y: py };
    }
  }

  // BFS outward to nearest standable tile center
  const visited = new Uint8Array(size * size);
  const queue: TilePos[] = [
    { tx: Math.max(1, Math.min(size - 2, anchorTx)), ty: Math.max(1, Math.min(size - 2, anchorTy)) }
  ];
  visited[tileIndex(queue[0].tx, queue[0].ty, size)] = 1;
  let head = 0;
  const dirs = [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1]
  ];
  while (head < queue.length && head < 512) {
    const cur = queue[head++];
    const px = (cur.tx + 0.5) * OW_TILE;
    const py = (cur.ty + 0.5) * OW_TILE;
    if (canStandAtWorldPos(world, px, py, radius, gear)) {
      return { x: px, y: py };
    }
    for (const [dx, dy] of dirs) {
      const nx = cur.tx + dx;
      const ny = cur.ty + dy;
      if (!inBounds(nx, ny, size)) continue;
      const nIdx = tileIndex(nx, ny, size);
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      queue.push({ tx: nx, ty: ny });
    }
  }

  return { x: (world.spawn.tx + 0.5) * OW_TILE, y: (world.spawn.ty + 0.5) * OW_TILE };
}

export function resetPlayerTransientMotion(player: PlayerState): void {
  player.hopActive = false;
  player.hopProgress = 0;
  player.dashTimer = 0;
  player.moving = false;
  player.autoInteract = null;
}
