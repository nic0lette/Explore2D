/**
 * Shared procedural island generation helpers used by both Hearth Isle
 * (worldGen.ts) and archipelago islands (islands.ts).
 */

import { getBiomeDef } from '../data/biomes.ts';
import { OW_TILE, WORLD_SIZE } from './constants.ts';
import { type Rng, randInt, randRange } from './prng.ts';
import type {
  BiomeId,
  ChimeShrine,
  DungeonEntrance,
  OverworldWisp,
  ResourceCost,
  ResourceId,
  ShrineStone,
  TierNumber,
  WorldNode
} from './types.ts';

export function tileIndex(tx: number, ty: number, size = WORLD_SIZE): number {
  return ty * size + tx;
}

export function inBounds(tx: number, ty: number, size = WORLD_SIZE): boolean {
  return tx >= 0 && ty >= 0 && tx < size && ty < size;
}

export function clearArea(
  tiles: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  rad: number,
  biome: BiomeId
): void {
  const r = Math.ceil(rad);
  for (let oy = -r; oy <= r; oy++) {
    for (let ox = -r; ox <= r; ox++) {
      const tx = cx + ox;
      const ty = cy + oy;
      if (!inBounds(tx, ty, size)) continue;
      if (Math.hypot(ox, oy) <= rad) {
        tiles[tileIndex(tx, ty, size)] = biome;
      }
    }
  }
}

export function finalizeNodeMap(nodes: WorldNode[], size: number): Map<number, WorldNode> {
  const nodeAt = new Map<number, WorldNode>();
  for (const n of nodes) {
    nodeAt.set(tileIndex(n.tx, n.ty, size), n);
  }
  return nodeAt;
}

export function removeNodesNear(nodes: WorldNode[], cx: number, cy: number, minDist: number): void {
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (Math.hypot(nodes[i].tx - cx, nodes[i].ty - cy) < minDist) {
      nodes.splice(i, 1);
    }
  }
}

export function revealInitialFog(
  discovered: Uint8Array,
  size: number,
  cx: number,
  cy: number,
  radius = 11
): void {
  const r2 = radius * radius;
  const rCeil = Math.ceil(radius);
  for (let oy = -rCeil; oy <= rCeil; oy++) {
    for (let ox = -rCeil; ox <= rCeil; ox++) {
      if (ox * ox + oy * oy > r2) continue;
      const tx = cx + ox;
      const ty = cy + oy;
      if (inBounds(tx, ty, size)) discovered[tileIndex(tx, ty, size)] = 1;
    }
  }
}

export function markOccupiedRect(
  occupied: Set<number>,
  size: number,
  cx: number,
  cy: number,
  halfExtent: number
): void {
  for (let oy = -halfExtent; oy <= halfExtent; oy++) {
    for (let ox = -halfExtent; ox <= halfExtent; ox++) {
      if (inBounds(cx + ox, cy + oy, size)) {
        occupied.add(tileIndex(cx + ox, cy + oy, size));
      }
    }
  }
}

export function createNodeAdder(
  tiles: Uint8Array,
  size: number,
  occupied: Set<number>,
  nodes: WorldNode[],
  rng: Rng,
  idPrefix: string,
  allowedBiomes: ReadonlySet<BiomeId>
): (tx: number, ty: number, type: ResourceId, amount?: number) => boolean {
  let seq = 1;
  return (tx: number, ty: number, type: ResourceId, amount = 1): boolean => {
    if (!inBounds(tx, ty, size)) return false;
    const idx = tileIndex(tx, ty, size);
    if (occupied.has(idx)) return false;
    if (!allowedBiomes.has(tiles[idx] as BiomeId)) return false;
    occupied.add(idx);
    nodes.push({
      id: `${idPrefix}${seq++}`,
      type,
      tx,
      ty,
      amount,
      depleted: false,
      regrowTimer: 0,
      variant: Math.floor(rng() * 3)
    });
    return true;
  };
}

export function hasCleanShrineSpan(
  a: { tx: number; ty: number },
  b: { tx: number; ty: number },
  reachMap: Uint8Array,
  size: number
): boolean {
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    const tx = Math.round(a.tx + (b.tx - a.tx) * f);
    const ty = Math.round(a.ty + (b.ty - a.ty) * f);
    if (!inBounds(tx, ty, size) || !reachMap[tileIndex(tx, ty, size)]) return false;
  }
  return true;
}

export function findFallbackShrineStones(
  ax: number,
  ay: number,
  radius: number,
  canPlace: (tx: number, ty: number) => boolean,
  reachMap?: Uint8Array,
  size?: number
): ShrineStone[] | null {
  const cands: Array<{ tx: number; ty: number; dist: number }> = [];
  for (let oy = -radius; oy <= radius; oy++) {
    for (let ox = -radius; ox <= radius; ox++) {
      const tx = ax + ox;
      const ty = ay + oy;
      const dist = Math.hypot(ox, oy);
      if (dist >= 2 && canPlace(tx, ty)) {
        cands.push({ tx, ty, dist });
      }
    }
  }
  if (cands.length < 3) return null;
  cands.sort((a, b) => a.dist - b.dist || a.ty - b.ty || a.tx - b.tx);

  const p0 = cands[0];
  const restAfterP0 = cands.slice(1);
  const checkSpan = (a: { tx: number; ty: number }, b: { tx: number; ty: number }): boolean =>
    !reachMap || !size ? true : hasCleanShrineSpan(a, b, reachMap, size);

  const p1 =
    restAfterP0.find((c) => {
      const d = Math.hypot(c.tx - p0.tx, c.ty - p0.ty);
      return d >= 2.2 && d <= 6 && checkSpan(p0, c);
    }) ??
    restAfterP0.find((c) => Math.hypot(c.tx - p0.tx, c.ty - p0.ty) >= 2.2) ??
    restAfterP0[0];

  const restAfterP1 = restAfterP0.filter((c) => c !== p1);
  const p2 =
    restAfterP1.find((c) => {
      const d0 = Math.hypot(c.tx - p0.tx, c.ty - p0.ty);
      const d1 = Math.hypot(c.tx - p1.tx, c.ty - p1.ty);
      return d0 >= 2.2 && d1 >= 2.2 && d0 <= 6 && d1 <= 6 && checkSpan(p0, c) && checkSpan(p1, c);
    }) ??
    restAfterP1.find(
      (c) => Math.hypot(c.tx - p0.tx, c.ty - p0.ty) >= 2.2 && Math.hypot(c.tx - p1.tx, c.ty - p1.ty) >= 2.2
    ) ??
    restAfterP1[0];

  if (!p0 || !p1 || !p2) return null;
  return [p0, p1, p2].map((p) => ({ tx: p.tx, ty: p.ty, lit: false }));
}

export function placeIslandShrine(
  tiles: Uint8Array,
  size: number,
  reach: Uint8Array,
  rng: Rng,
  id: string,
  biome: BiomeId,
  tier: TierNumber,
  anchorPts: Array<{ x?: number; y?: number; tx?: number; ty?: number }>,
  occupiedSet: Set<number>,
  reward: ResourceCost,
  entrances: DungeonEntrance[],
  spawnTx: number,
  spawnTy: number
): ChimeShrine | null {
  if (anchorPts.length === 0) return null;

  function canPlace(tx: number, ty: number): boolean {
    if (!inBounds(tx, ty, size) || tx < 4 || ty < 4 || tx > size - 5 || ty > size - 5) return false;
    const idx = tileIndex(tx, ty, size);
    if (!reach[idx] || occupiedSet.has(idx)) return false;
    const def = getBiomeDef(tiles[idx]);
    if (!def?.buildable) return false;
    if (entrances.some((e) => Math.hypot(e.tx - tx, e.ty - ty) < 3.0)) return false;
    if (Math.hypot(tx - spawnTx, ty - spawnTy) < 5.5) return false;
    return true;
  }

  let stones: ShrineStone[] | null = null;
  for (let tries = 0; tries < 220 && !stones; tries++) {
    const anchor = anchorPts[tries % anchorPts.length];
    const ax = anchor.x ?? anchor.tx ?? spawnTx;
    const ay = anchor.y ?? anchor.ty ?? spawnTy;
    const cx = Math.round(ax + randRange(rng, -8, 8));
    const cy = Math.round(ay + randRange(rng, -8, 8));
    if (!canPlace(cx, cy)) continue;
    const baseAng = rng() * Math.PI * 2;
    const rad = randRange(rng, 2.8, 3.8);
    const pts: ShrineStone[] = [{ tx: cx, ty: cy, lit: false }];
    let ok = true;
    for (let k = 0; k < 2; k++) {
      const a = baseAng + (k === 0 ? 0 : 2.1 + randRange(rng, -0.35, 0.35));
      const sx = Math.round(cx + Math.cos(a) * rad);
      const sy = Math.round(cy + Math.sin(a) * rad);
      if (
        !canPlace(sx, sy) ||
        pts.some((p) => Math.hypot(p.tx - sx, p.ty - sy) < 2.2) ||
        !pts.every((p) => hasCleanShrineSpan(p, { tx: sx, ty: sy }, reach, size))
      ) {
        ok = false;
        break;
      }
      pts.push({ tx: sx, ty: sy, lit: false });
    }
    if (ok) stones = pts;
  }

  if (!stones) {
    const ax = anchorPts[0].x ?? anchorPts[0].tx ?? spawnTx;
    const ay = anchorPts[0].y ?? anchorPts[0].ty ?? spawnTy;
    stones = findFallbackShrineStones(ax, ay, 8, canPlace, reach, size);
  }

  if (!stones) return null;
  for (const st of stones) occupiedSet.add(tileIndex(st.tx, st.ty, size));
  const cx = Math.round(stones.reduce((s, p) => s + p.tx, 0) / stones.length);
  const cy = Math.round(stones.reduce((s, p) => s + p.ty, 0) / stones.length);
  const actualBiome = (tiles[tileIndex(cx, cy, size)] as BiomeId) ?? biome;
  return {
    id,
    biome: actualBiome,
    tier,
    tx: cx,
    ty: cy,
    stones,
    solved: false,
    activeTimer: 0,
    maxTimer: 9.0,
    reward
  };
}

export interface SpawnBoxWispsOptions {
  idPrefix: string;
  count: number;
  guideCount: number;
  spawnPt: { x: number; y: number };
  fallbackOffset: { x: number; y: number };
  reach: Uint8Array;
  size: number;
  rng: Rng;
}

export function spawnBoxWisps(opts: SpawnBoxWispsOptions): OverworldWisp[] {
  const { idPrefix, count, guideCount, spawnPt, fallbackOffset, reach, size, rng } = opts;
  const wisps: OverworldWisp[] = [];
  for (let i = 0; i < count; i++) {
    const kind = i < guideCount ? 'guide' : 'ember';
    let wx = (spawnPt.x + fallbackOffset.x) * OW_TILE;
    let wy = (spawnPt.y + fallbackOffset.y) * OW_TILE;
    for (let tries = 0; tries < 90; tries++) {
      const tx = randInt(rng, 10, size - 11);
      const ty = randInt(rng, 10, size - 11);
      if (reach[tileIndex(tx, ty, size)] && Math.hypot(tx - spawnPt.x, ty - spawnPt.y) > 5) {
        wx = (tx + 0.5) * OW_TILE;
        wy = (ty + 0.5) * OW_TILE;
        break;
      }
    }
    wisps.push({
      id: `${idPrefix}${i + 1}`,
      kind,
      x: wx,
      y: wy,
      homeX: wx,
      homeY: wy,
      vx: 0,
      vy: 0,
      phase: rng() * Math.PI * 2,
      respawnTimer: 0,
      guideTarget: null,
      guideTimer: 0,
      temp: false
    });
  }
  return wisps;
}
