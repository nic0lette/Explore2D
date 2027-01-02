/**
 * Procedural 96x96 top-down overworld generator.
 * Deterministic from seed string; guarantees spawn safety, starter resources,
 * and BFS-verified reachability to every tier's dungeon entrances.
 */

import {
  WORLD_SIZE,
  OW_TILE,
  BIOME,
  RESOURCE,
  STRUCTURE,
  TIER_INFO
} from './constants.ts';
import { mulberry32, hashSeed, createNoise2D, randRange, randInt, type Rng } from './prng.ts';
import type {
  BfsScratch,
  BiomeId,
  ChimeShrine,
  DungeonEntrance,
  GearState,
  IsleCenter,
  OverworldWisp,
  ReachabilityReport,
  ResourceCost,
  ResourceId,
  Structure,
  TierNumber,
  WorldNode,
  WorldState
} from './types.ts';

const DIRS_4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

export function tileIndex(tx: number, ty: number, size = WORLD_SIZE): number {
  return ty * size + tx;
}

export function inBounds(tx: number, ty: number, size = WORLD_SIZE): boolean {
  return tx >= 0 && ty >= 0 && tx < size && ty < size;
}

export function isPassableOverworld(biome: number, hasBridge: boolean, gear: Partial<GearState> = {}): boolean {
  if (hasBridge) return true;
  if (
    biome === BIOME.MEADOW ||
    biome === BIOME.GROVE ||
    biome === BIOME.HIGHLANDS ||
    biome === BIOME.DRIFT_ISLES ||
    biome === BIOME.DUNES ||
    biome === BIOME.CANYON ||
    biome === BIOME.OASIS ||
    biome === BIOME.TUNDRA ||
    biome === BIOME.TAIGA ||
    biome === BIOME.MIST_BOG ||
    biome === BIOME.HOT_SPRING
  ) {
    return true;
  }
  if (biome === BIOME.CLIFF_LEDGE) {
    return Boolean(gear.wall_gloves);
  }
  if (biome === BIOME.WIND_CHASM) {
    return Boolean(gear.glider);
  }
  return false;
}

export function bfsReachable(
  tiles: Uint8Array,
  bridgeSet: Set<number>,
  startX: number,
  startY: number,
  gear: Partial<GearState>,
  size = WORLD_SIZE,
  scratch: BfsScratch | null = null
): Uint8Array {
  const total = size * size;
  const visited = scratch?.visited || new Uint8Array(total);
  if (scratch?.visited) visited.fill(0);
  const queueX = scratch?.queueX || new Int16Array(total);
  const queueY = scratch?.queueY || new Int16Array(total);
  let head = 0;
  let tail = 0;

  const sIdx = tileIndex(startX, startY, size);
  visited[sIdx] = 1;
  queueX[tail] = startX;
  queueY[tail] = startY;
  tail++;

  while (head < tail) {
    const cx = queueX[head];
    const cy = queueY[head];
    head++;

    for (let d = 0; d < 4; d++) {
      const nx = cx + DIRS_4[d][0];
      const ny = cy + DIRS_4[d][1];
      if (!inBounds(nx, ny, size)) continue;
      const nIdx = tileIndex(nx, ny, size);
      if (visited[nIdx]) continue;
      if (!isPassableOverworld(tiles[nIdx], bridgeSet.has(nIdx), gear)) continue;
      visited[nIdx] = 1;
      queueX[tail] = nx;
      queueY[tail] = ny;
      tail++;
    }
  }
  return visited;
}

export function carvePath(
  tiles: Uint8Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  replacementForBlock: BiomeId | 'biome',
  rng: Rng,
  width = 1,
  size = WORLD_SIZE,
  spawnTx = size >> 1,
  spawnTy = size >> 1
): void {
  const scale = size / WORLD_SIZE;
  const meadowR = 19 * scale;
  const groveR = 31 * scale;
  let cx = x0;
  let cy = y0;
  let steps = 0;
  const maxSteps = size * 4;
  while ((cx !== x1 || cy !== y1) && steps < maxSteps) {
    steps++;
    for (let oy = -width; oy <= width; oy++) {
      for (let ox = -width; ox <= width; ox++) {
        const px = cx + ox;
        const py = cy + oy;
        if (!inBounds(px, py, size)) continue;
        if (Math.abs(ox) + Math.abs(oy) > width) continue;
        const idx = tileIndex(px, py, size);
        const b = tiles[idx];
        if (b === BIOME.WATER || b === BIOME.CHASM || b === BIOME.CLIFF_LEDGE || b === BIOME.WIND_CHASM) {
          if (replacementForBlock === 'biome') {
            const dist = Math.hypot(px - spawnTx, py - spawnTy);
            tiles[idx] = dist < meadowR ? BIOME.MEADOW : dist < groveR ? BIOME.GROVE : BIOME.HIGHLANDS;
          } else {
            tiles[idx] = replacementForBlock;
          }
        }
      }
    }
    const dx = x1 - cx;
    const dy = y1 - cy;
    if (Math.abs(dx) > Math.abs(dy)) {
      cx += Math.sign(dx);
      if (rng() < 0.25 && dy !== 0) cy += Math.sign(dy);
    } else if (dy !== 0) {
      cy += Math.sign(dy);
      if (rng() < 0.25 && dx !== 0) cx += Math.sign(dx);
    }
  }
}

export function generateOverworld(seedInput: string = 'hearth-1', opts: { size?: number } = {}): WorldState {
  const seed = String(seedInput || 'hearth-1');
  const seedNum = hashSeed(seed);
  const size = Math.max(64, Math.floor(opts?.size || WORLD_SIZE));
  const spawnTx = size >> 1;
  const spawnTy = size >> 1;
  const scale = size / WORLD_SIZE;
  const total = size * size;
  const rng = mulberry32(seedNum);
  const noiseA = createNoise2D(seedNum ^ 0x9e3779b9);
  const noiseB = createNoise2D(seedNum ^ 0x7f4a7c15);
  const riverNoise = createNoise2D(seedNum ^ 0x517cc1b7);
  const decorNoise = createNoise2D(seedNum ^ 0x2545f491);

  const tiles = new Uint8Array(total);
  const tileVar = new Uint8Array(total);
  const discovered = new Uint8Array(total);

  // Pick 2 drift isle angles in the outer corners/sides for Tier 4 Sky Vaults
  const baseAngle = rng() * Math.PI * 2;
  const isleAngles = [baseAngle, baseAngle + Math.PI + randRange(rng, -0.35, 0.35)];
  const isleCenters: IsleCenter[] = isleAngles.map((ang) => ({
    x: Math.round(spawnTx + Math.cos(ang) * (40.5 * scale)),
    y: Math.round(spawnTy + Math.sin(ang) * (40.5 * scale)),
    ang
  }));

  // 1. Base biome layout with organic noise warping
  const meadowR = 19.5 * scale;
  const groveR = 30.2 * scale;
  const ridgeR = 32.1 * scale;
  const highlandR = 39.2 * scale;
  for (let ty = 0; ty < size; ty++) {
    for (let tx = 0; tx < size; tx++) {
      const idx = tileIndex(tx, ty, size);
      tileVar[idx] = Math.floor(decorNoise.value(tx * 0.7, ty * 0.7) * 255);

      const dx = tx - spawnTx;
      const dy = ty - spawnTy;
      const dist = Math.hypot(dx, dy);
      const warp = (noiseA.fbm(tx * 0.08, ty * 0.08, 3) - 0.5) * (7.5 * scale);
      const r = dist + warp;

      if (tx <= 1 || ty <= 1 || tx >= size - 2 || ty >= size - 2) {
        tiles[idx] = BIOME.CHASM;
        continue;
      }

      if (r < meadowR) {
        tiles[idx] = BIOME.MEADOW;
      } else if (r < groveR) {
        tiles[idx] = BIOME.GROVE;
      } else if (r < ridgeR) {
        tiles[idx] = BIOME.CHASM;
      } else if (r < highlandR) {
        tiles[idx] = BIOME.HIGHLANDS;
      } else {
        tiles[idx] = BIOME.CHASM;
      }
    }
  }

  // 2. Carve gentle brooks and ponds inside Meadow & Grove
  const riverAngle = rng() * Math.PI * 2;
  const rCos = Math.cos(riverAngle);
  const rSin = Math.sin(riverAngle);
  const riverMinD = 6.5 * scale;
  const riverMaxD = 29.5 * scale;
  for (let ty = 4; ty < size - 4; ty++) {
    for (let tx = 4; tx < size - 4; tx++) {
      const dx = tx - spawnTx;
      const dy = ty - spawnTy;
      const dist = Math.hypot(dx, dy);
      if (dist < riverMinD || dist > riverMaxD) continue;

      const along = dx * rCos + dy * rSin;
      const across = -dx * rSin + dy * rCos;
      const bend = (riverNoise.fbm(along * 0.07, 4.2, 2) - 0.5) * (14 * scale);
      const distToRiver = Math.abs(across - bend);
      const idx = tileIndex(tx, ty, size);
      if (tiles[idx] === BIOME.MEADOW || tiles[idx] === BIOME.GROVE) {
        if (distToRiver < 1.25 && Math.abs(along) > 5.5) {
          tiles[idx] = BIOME.WATER;
        }
      }
    }
  }

  // Add 2 scenic ponds in Grove
  for (let p = 0; p < 2; p++) {
    const ang = riverAngle + Math.PI * 0.55 + p * Math.PI + randRange(rng, -0.4, 0.4);
    const px = Math.round(spawnTx + Math.cos(ang) * randRange(rng, 21 * scale, 25 * scale));
    const py = Math.round(spawnTy + Math.sin(ang) * randRange(rng, 21 * scale, 25 * scale));
    const pr = randRange(rng, 2.3, 3.2);
    for (let oy = -4; oy <= 4; oy++) {
      for (let ox = -4; ox <= 4; ox++) {
        const tx = px + ox;
        const ty = py + oy;
        if (!inBounds(tx, ty, size)) continue;
        if (Math.hypot(ox, oy) <= pr + (noiseB.value(tx * 0.4, ty * 0.4) - 0.5) * 1.1) {
          const idx = tileIndex(tx, ty, size);
          if (tiles[idx] === BIOME.GROVE || tiles[idx] === BIOME.MEADOW) {
            tiles[idx] = BIOME.WATER;
          }
        }
      }
    }
  }

  // 3. Guarantee clear central meadow around starter hearth
  for (let oy = -5; oy <= 5; oy++) {
    for (let ox = -5; ox <= 5; ox++) {
      const tx = spawnTx + ox;
      const ty = spawnTy + oy;
      if (Math.hypot(ox, oy) <= 5.2) {
        tiles[tileIndex(tx, ty, size)] = BIOME.MEADOW;
      }
    }
  }

  // 4. Carve 4 CLIFF_LEDGE passes between Grove and Highlands (wall_gloves access)
  for (let k = 0; k < 4; k++) {
    const ang = k * (Math.PI / 2) + baseAngle + 0.45 + randRange(rng, -0.18, 0.18);
    const xInner = Math.round(spawnTx + Math.cos(ang) * (26 * scale));
    const yInner = Math.round(spawnTy + Math.sin(ang) * (26 * scale));
    const xOuter = Math.round(spawnTx + Math.cos(ang) * (35 * scale));
    const yOuter = Math.round(spawnTy + Math.sin(ang) * (35 * scale));
    const steps = Math.max(16, Math.round(16 * scale));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(xInner + (xOuter - xInner) * t);
      const cy = Math.round(yInner + (yOuter - yInner) * t);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = cx + ox;
          const ty = cy + oy;
          if (!inBounds(tx, ty, size)) continue;
          const idx = tileIndex(tx, ty, size);
          if (tiles[idx] === BIOME.CHASM || tiles[idx] === BIOME.WATER) {
            tiles[idx] = BIOME.CLIFF_LEDGE;
          }
        }
      }
    }
  }

  // 5. Carve 2 Drift Isles and glowing WIND_CHASM launch currents (glider access)
  for (const ic of isleCenters) {
    const rad = 5.4;
    for (let oy = -7; oy <= 7; oy++) {
      for (let ox = -7; ox <= 7; ox++) {
        const tx = ic.x + ox;
        const ty = ic.y + oy;
        if (!inBounds(tx, ty, size) || tx <= 2 || ty <= 2 || tx >= size - 3 || ty >= size - 3) continue;
        const d = Math.hypot(ox, oy);
        const w = (noiseA.value(tx * 0.35, ty * 0.35) - 0.5) * 1.4;
        if (d <= rad + w) {
          tiles[tileIndex(tx, ty, size)] = BIOME.DRIFT_ISLES;
        }
      }
    }
    const hx = Math.round(spawnTx + Math.cos(ic.ang) * (33.5 * scale));
    const hy = Math.round(spawnTy + Math.sin(ic.ang) * (33.5 * scale));
    const steps = Math.max(16, Math.round(16 * scale));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(hx + (ic.x - hx) * t);
      const cy = Math.round(hy + (ic.y - hy) * t);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = cx + ox;
          const ty = cy + oy;
          if (!inBounds(tx, ty, size)) continue;
          if (Math.abs(ox) + Math.abs(oy) > 1) continue;
          const idx = tileIndex(tx, ty, size);
          if (tiles[idx] === BIOME.CHASM || tiles[idx] === BIOME.WATER) {
            tiles[idx] = BIOME.WIND_CHASM;
          }
        }
      }
    }
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const tx = hx + ox;
        const ty = hy + oy;
        if (inBounds(tx, ty, size)) {
          tiles[tileIndex(tx, ty, size)] = BIOME.HIGHLANDS;
        }
      }
    }
  }

  const entrances: DungeonEntrance[] = [];

  function findEntranceSpot(
    preferredBiome: BiomeId,
    minDist: number,
    maxDist: number,
    minSepFromExisting: number,
    targetAngle: number | null = null
  ): { tx: number; ty: number } {
    for (let tries = 0; tries < 240; tries++) {
      const ang = targetAngle !== null && tries < 60
        ? targetAngle + randRange(rng, -0.32, 0.32)
        : rng() * Math.PI * 2;
      const dist = randRange(rng, minDist, maxDist);
      const tx = Math.round(spawnTx + Math.cos(ang) * dist);
      const ty = Math.round(spawnTy + Math.sin(ang) * dist);
      if (!inBounds(tx, ty, size) || tx < 4 || ty < 4 || tx > size - 5 || ty > size - 5) continue;
      if (tiles[tileIndex(tx, ty, size)] !== preferredBiome) continue;
      let clear = true;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const b = tiles[tileIndex(tx + ox, ty + oy, size)];
          if (b === BIOME.WATER || b === BIOME.CHASM || b === BIOME.WIND_CHASM) clear = false;
        }
      }
      if (!clear) continue;
      const farEnough = entrances.every((e) => Math.hypot(e.tx - tx, e.ty - ty) >= minSepFromExisting);
      if (!farEnough) continue;
      return { tx, ty };
    }
    const ang = targetAngle ?? rng() * Math.PI * 2;
    const dist = (minDist + maxDist) * 0.5;
    const tx = Math.max(5, Math.min(size - 6, Math.round(spawnTx + Math.cos(ang) * dist)));
    const ty = Math.max(5, Math.min(size - 6, Math.round(spawnTy + Math.sin(ang) * dist)));
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        tiles[tileIndex(tx + ox, ty + oy, size)] = preferredBiome;
      }
    }
    return { tx, ty };
  }

  for (let i = 0; i < 3; i++) {
    const ang = baseAngle + i * ((Math.PI * 2) / 3) + randRange(rng, -0.25, 0.25);
    const spot = findEntranceSpot(BIOME.MEADOW, 9.5 * scale, 16.5 * scale, 9 * scale, ang);
    entrances.push({
      id: `t1-${i + 1}`,
      tier: 1,
      name: `${TIER_INFO[1].name} ${['East', 'North', 'West'][i]}`,
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.MEADOW
    });
  }

  for (let i = 0; i < 3; i++) {
    const ang = baseAngle + Math.PI / 3 + i * ((Math.PI * 2) / 3) + randRange(rng, -0.25, 0.25);
    const spot = findEntranceSpot(BIOME.GROVE, 21.5 * scale, 27.5 * scale, 12 * scale, ang);
    entrances.push({
      id: `t2-${i + 1}`,
      tier: 2,
      name: `${TIER_INFO[2].name} ${['I', 'II', 'III'][i]}`,
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.GROVE
    });
  }

  for (let i = 0; i < 2; i++) {
    const ang = isleCenters[i].ang + randRange(rng, -0.55, 0.55);
    const spot = findEntranceSpot(BIOME.HIGHLANDS, 33 * scale, 37.5 * scale, 16 * scale, ang);
    entrances.push({
      id: `t3-${i + 1}`,
      tier: 3,
      name: `${TIER_INFO[3].name} ${['I', 'II'][i]}`,
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.HIGHLANDS
    });
  }

  const t4Count = rng() < 0.65 ? 2 : 1;
  for (let i = 0; i < t4Count; i++) {
    const ic = isleCenters[i];
    const tx = ic.x;
    const ty = ic.y;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (inBounds(tx + ox, ty + oy, size)) {
          tiles[tileIndex(tx + ox, ty + oy, size)] = BIOME.DRIFT_ISLES;
        }
      }
    }
    entrances.push({
      id: `t4-${i + 1}`,
      tier: 4,
      name: `${TIER_INFO[4].name}${t4Count > 1 ? ' ' + ['I', 'II'][i] : ''}`,
      tx,
      ty,
      biome: BIOME.DRIFT_ISLES
    });
  }

  // 6. BFS Reachability verification & natural path carving where needed
  const emptyBridges = new Set<number>();
  const bfsScratch: BfsScratch = {
    queueX: new Int16Array(total),
    queueY: new Int16Array(total)
  };

  const reach0 = bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, {}, size, bfsScratch);
  let carved0 = false;
  for (const e of entrances) {
    if (e.tier <= 2 && !reach0[tileIndex(e.tx, e.ty, size)]) {
      carvePath(tiles, spawnTx, spawnTy, e.tx, e.ty, 'biome', rng, 1, size, spawnTx, spawnTy);
      carved0 = true;
    }
  }
  if (carved0) {
    bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, {}, size, { ...bfsScratch, visited: reach0 });
  }

  const reachGloves = bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, { wall_gloves: true }, size, bfsScratch);
  let carvedGloves = false;
  for (const e of entrances) {
    if (e.tier === 3 && !reachGloves[tileIndex(e.tx, e.ty, size)]) {
      carvePath(tiles, spawnTx, spawnTy, e.tx, e.ty, BIOME.CLIFF_LEDGE, rng, 1, size, spawnTx, spawnTy);
      carvedGloves = true;
    }
  }
  if (carvedGloves) {
    bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, { wall_gloves: true }, size, { ...bfsScratch, visited: reachGloves });
  }

  const reachGlider = bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, { wall_gloves: true, glider: true }, size, bfsScratch);
  let carvedGlider = false;
  for (const e of entrances) {
    if (e.tier === 4 && !reachGlider[tileIndex(e.tx, e.ty, size)]) {
      carvePath(tiles, spawnTx, spawnTy, e.tx, e.ty, BIOME.WIND_CHASM, rng, 1, size, spawnTx, spawnTy);
      carvedGlider = true;
    }
  }
  if (carvedGlider) {
    bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, { wall_gloves: true, glider: true }, size, { ...bfsScratch, visited: reachGlider });
  }

  // 7. Place Starter Hearth structure
  const structures: Structure[] = [
    {
      id: 'hearth-spawn',
      type: STRUCTURE.HEARTH,
      tx: spawnTx,
      ty: spawnTy,
      placedAt: 0
    }
  ];

  // 8. Populate resource nodes & decorative flora
  const nodes: WorldNode[] = [];
  const occupied = new Set<number>();
  occupied.add(tileIndex(spawnTx, spawnTy, size));
  for (const e of entrances) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        occupied.add(tileIndex(e.tx + ox, e.ty + oy, size));
      }
    }
  }

  let nodeSeq = 1;
  function tryAddNode(tx: number, ty: number, type: ResourceId, amount = 1): boolean {
    if (!inBounds(tx, ty, size)) return false;
    const idx = tileIndex(tx, ty, size);
    if (occupied.has(idx)) return false;
    const b = tiles[idx];
    if (b !== BIOME.MEADOW && b !== BIOME.GROVE && b !== BIOME.HIGHLANDS && b !== BIOME.DRIFT_ISLES) {
      return false;
    }
    occupied.add(idx);
    nodes.push({
      id: `n-${nodeSeq++}`,
      type,
      tx,
      ty,
      amount,
      depleted: false,
      regrowTimer: 0,
      variant: Math.floor(rng() * 3)
    });
    return true;
  }

  const starterQuota: ReadonlyArray<readonly [ResourceId, number]> = [
    [RESOURCE.WOOD, 14],
    [RESOURCE.STONE, 11],
    [RESOURCE.BERRY, 11],
    [RESOURCE.FIBER, 9],
    [RESOURCE.MOSS, 7]
  ];
  for (const [resType, count] of starterQuota) {
    let added = 0;
    for (let tries = 0; tries < 200 && added < count; tries++) {
      const ang = rng() * Math.PI * 2;
      const dist = randRange(rng, 3.2, 13.5);
      const tx = Math.round(spawnTx + Math.cos(ang) * dist);
      const ty = Math.round(spawnTy + Math.sin(ang) * dist);
      if (inBounds(tx, ty, size) && reach0[tileIndex(tx, ty, size)]) {
        if (tryAddNode(tx, ty, resType, resType === RESOURCE.WOOD || resType === RESOURCE.BERRY ? 2 : 1)) {
          added++;
        }
      }
    }
  }

  for (let ty = 2; ty < size - 2; ty++) {
    for (let tx = 2; tx < size - 2; tx++) {
      const idx = tileIndex(tx, ty, size);
      if (occupied.has(idx)) continue;
      if (Math.hypot(tx - spawnTx, ty - spawnTy) < 3.4) continue;
      const b = tiles[idx];
      const r = rng();
      if (b === BIOME.MEADOW) {
        if (r < 0.025) tryAddNode(tx, ty, RESOURCE.WOOD, 2);
        else if (r < 0.044) tryAddNode(tx, ty, RESOURCE.BERRY, 2);
        else if (r < 0.058) tryAddNode(tx, ty, RESOURCE.FIBER, 1);
        else if (r < 0.068) tryAddNode(tx, ty, RESOURCE.STONE, 1);
      } else if (b === BIOME.GROVE) {
        if (r < 0.042) tryAddNode(tx, ty, RESOURCE.WOOD, 2);
        else if (r < 0.068) tryAddNode(tx, ty, RESOURCE.MOSS, 1);
        else if (r < 0.090) tryAddNode(tx, ty, RESOURCE.FIBER, 2);
        else if (r < 0.105) tryAddNode(tx, ty, RESOURCE.BERRY, 2);
        else if (r < 0.115) tryAddNode(tx, ty, RESOURCE.STONE, 1);
        else if (r < 0.120) tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1);
      } else if (b === BIOME.HIGHLANDS) {
        if (r < 0.042) tryAddNode(tx, ty, RESOURCE.STONE, 2);
        else if (r < 0.064) tryAddNode(tx, ty, RESOURCE.FIBER, 2);
        else if (r < 0.080) tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1);
        else if (r < 0.092) tryAddNode(tx, ty, RESOURCE.WOOD, 2);
      } else if (b === BIOME.DRIFT_ISLES) {
        if (r < 0.045) tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1);
        else if (r < 0.075) tryAddNode(tx, ty, RESOURCE.MOSS, 2);
        else if (r < 0.095) tryAddNode(tx, ty, RESOURCE.BERRY, 2);
      }
    }
  }

  let groveQuartz = 0;
  for (const n of nodes) {
    if (n.type === RESOURCE.CRYSTAL && tiles[tileIndex(n.tx, n.ty, size)] === BIOME.GROVE && reach0[tileIndex(n.tx, n.ty, size)]) {
      groveQuartz++;
    }
  }
  for (let tries = 0; tries < 200 && groveQuartz < 2; tries++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 20 * scale, 28.5 * scale);
    const tx = Math.round(spawnTx + Math.cos(ang) * dist);
    const ty = Math.round(spawnTy + Math.sin(ang) * dist);
    if (inBounds(tx, ty, size) && tiles[tileIndex(tx, ty, size)] === BIOME.GROVE && reach0[tileIndex(tx, ty, size)]) {
      if (tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1)) groveQuartz++;
    }
  }

  // 9. Place 4 Overworld Chime Shrines
  const shrineSpecs: Array<{
    id: string;
    biome: BiomeId;
    tier: TierNumber;
    reach: Uint8Array;
    minD: number;
    maxD: number;
    reward: ResourceCost;
  }> = [
    { id: 'shrine-meadow', biome: BIOME.MEADOW, tier: 1, reach: reach0, minD: 8 * scale, maxD: 16 * scale, reward: { [RESOURCE.CRYSTAL]: 2, [RESOURCE.AMBER_SHARD]: 1, [RESOURCE.MOSS]: 2 } },
    { id: 'shrine-grove', biome: BIOME.GROVE, tier: 2, reach: reach0, minD: 20 * scale, maxD: 28 * scale, reward: { [RESOURCE.CRYSTAL]: 2, [RESOURCE.AMBER_SHARD]: 1, [RESOURCE.FIBER]: 3 } },
    { id: 'shrine-highlands', biome: BIOME.HIGHLANDS, tier: 3, reach: reachGloves, minD: 32.5 * scale, maxD: 37.5 * scale, reward: { [RESOURCE.CRYSTAL]: 3, [RESOURCE.STONE]: 3, [RESOURCE.MOSS]: 2 } },
    { id: 'shrine-drift', biome: BIOME.DRIFT_ISLES, tier: 4, reach: reachGlider, minD: 37 * scale, maxD: 43 * scale, reward: { [RESOURCE.CRYSTAL]: 3, [RESOURCE.BERRY]: 3, [RESOURCE.MOSS]: 3 } }
  ];
  const shrines: ChimeShrine[] = [];
  const shrineOccupied = new Set<number>();
  for (const e of entrances) {
    shrineOccupied.add(tileIndex(e.tx, e.ty, size));
  }
  shrineOccupied.add(tileIndex(spawnTx, spawnTy, size));

  function canPlaceShrineStone(tx: number, ty: number, reachMap: Uint8Array): boolean {
    if (!inBounds(tx, ty, size) || tx < 3 || ty < 3 || tx > size - 4 || ty > size - 4) return false;
    const idx = tileIndex(tx, ty, size);
    if (!reachMap[idx]) return false;
    if (shrineOccupied.has(idx)) return false;
    const b = tiles[idx];
    if (b !== BIOME.MEADOW && b !== BIOME.GROVE && b !== BIOME.HIGHLANDS && b !== BIOME.DRIFT_ISLES) return false;
    if (entrances.some((e) => Math.hypot(e.tx - tx, e.ty - ty) < 2.2)) return false;
    if (Math.hypot(tx - spawnTx, ty - spawnTy) < 4.5) return false;
    return true;
  }

  function hasCleanShrineSpan(a: { tx: number; ty: number }, b: { tx: number; ty: number }, reachMap: Uint8Array): boolean {
    const steps = 8;
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const tx = Math.round(a.tx + (b.tx - a.tx) * f);
      const ty = Math.round(a.ty + (b.ty - a.ty) * f);
      if (!inBounds(tx, ty, size) || !reachMap[tileIndex(tx, ty, size)]) return false;
    }
    return true;
  }

  for (const spec of shrineSpecs) {
    let stones: Array<{ tx: number; ty: number; lit: boolean }> | null = null;
    for (let tries = 0; tries < 260 && !stones; tries++) {
      let cx: number;
      let cy: number;
      if (spec.biome === BIOME.DRIFT_ISLES) {
        const ic = isleCenters[tries % isleCenters.length];
        cx = ic.x + randInt(rng, -2, 2);
        cy = ic.y + randInt(rng, -2, 2);
      } else {
        const ang = rng() * Math.PI * 2;
        const d = randRange(rng, spec.minD, spec.maxD);
        cx = Math.round(spawnTx + Math.cos(ang) * d);
        cy = Math.round(spawnTy + Math.sin(ang) * d);
      }
      if (!inBounds(cx, cy, size) || tiles[tileIndex(cx, cy, size)] !== spec.biome) continue;
      if (!canPlaceShrineStone(cx, cy, spec.reach)) continue;
      const baseAng = rng() * Math.PI * 2;
      const rad = spec.biome === BIOME.DRIFT_ISLES ? 2.6 : randRange(rng, 2.6, 3.5);
      const pts = [{ tx: cx, ty: cy, lit: false }];
      let ok = true;
      for (let k = 0; k < 2; k++) {
        const a = baseAng + (k === 0 ? 0 : 2.1 + randRange(rng, -0.35, 0.35));
        const sx = Math.round(cx + Math.cos(a) * rad);
        const sy = Math.round(cy + Math.sin(a) * rad);
        if (
          !canPlaceShrineStone(sx, sy, spec.reach) ||
          pts.some((p) => Math.hypot(p.tx - sx, p.ty - sy) < 2.2) ||
          !pts.every((p) => hasCleanShrineSpan(p, { tx: sx, ty: sy }, spec.reach))
        ) {
          ok = false;
          break;
        }
        pts.push({ tx: sx, ty: sy, lit: false });
      }
      if (ok) stones = pts;
    }
    if (!stones) {
      const anchor = spec.biome === BIOME.DRIFT_ISLES
        ? isleCenters[0]
        : entrances.find((e) => e.tier === spec.tier) || { tx: spawnTx + 8, ty: spawnTy };
      const ax = 'x' in anchor ? anchor.x : anchor.tx;
      const ay = 'y' in anchor ? anchor.y : anchor.ty;
      const cands: Array<{ tx: number; ty: number }> = [];
      for (let oy = -6; oy <= 6; oy++) {
        for (let ox = -6; ox <= 6; ox++) {
          const tx = ax + ox;
          const ty = ay + oy;
          if (Math.hypot(ox, oy) >= 2 && canPlaceShrineStone(tx, ty, spec.reach)) {
            cands.push({ tx, ty });
          }
        }
      }
      if (cands.length >= 3) {
        const p0 = cands[0];
        const p1 = cands.find((c) => Math.hypot(c.tx - p0.tx, c.ty - p0.ty) >= 2.2) || cands[1];
        const p2 = cands.find((c) => Math.hypot(c.tx - p0.tx, c.ty - p0.ty) >= 2.2 && Math.hypot(c.tx - p1.tx, c.ty - p1.ty) >= 2.2) || cands[2];
        stones = [p0, p1, p2].map((p) => ({ tx: p.tx, ty: p.ty, lit: false }));
      }
    }
    if (stones) {
      for (const st of stones) {
        const sIdx = tileIndex(st.tx, st.ty, size);
        shrineOccupied.add(sIdx);
        const existingIdx = nodes.findIndex((n) => n.tx === st.tx && n.ty === st.ty);
        if (existingIdx !== -1) nodes.splice(existingIdx, 1);
      }
      const centerTx = stones.reduce((s, p) => s + p.tx, 0) / stones.length;
      const centerTy = stones.reduce((s, p) => s + p.ty, 0) / stones.length;
      shrines.push({
        id: spec.id,
        biome: spec.biome,
        tier: spec.tier,
        tx: Math.round(centerTx),
        ty: Math.round(centerTy),
        stones,
        solved: false,
        activeTimer: 0,
        maxTimer: 9.0,
        reward: spec.reward
      });
    }
  }

  // 10. Populate 10 roaming cozy wisps
  const wisps: OverworldWisp[] = [];
  const wispSpecs: Array<{ kind: 'guide' | 'ember'; minD: number; maxD: number; reach: Uint8Array }> = [
    { kind: 'guide', minD: 5 * scale, maxD: 12 * scale, reach: reach0 },
    { kind: 'guide', minD: 14 * scale, maxD: 24 * scale, reach: reach0 },
    { kind: 'ember', minD: 5 * scale, maxD: 14 * scale, reach: reach0 },
    { kind: 'ember', minD: 8 * scale, maxD: 18 * scale, reach: reach0 },
    { kind: 'ember', minD: 10 * scale, maxD: 20 * scale, reach: reach0 },
    { kind: 'ember', minD: 16 * scale, maxD: 25 * scale, reach: reach0 },
    { kind: 'ember', minD: 18 * scale, maxD: 28 * scale, reach: reach0 },
    { kind: 'ember', minD: 20 * scale, maxD: 28 * scale, reach: reach0 },
    { kind: 'ember', minD: 31 * scale, maxD: 37 * scale, reach: reachGloves },
    { kind: 'ember', minD: 32 * scale, maxD: 38 * scale, reach: reachGloves }
  ];
  for (let i = 0; i < wispSpecs.length; i++) {
    const ws = wispSpecs[i];
    let wx = (spawnTx + Math.cos(i * 0.7) * 7) * OW_TILE;
    let wy = (spawnTy + Math.sin(i * 0.7) * 7) * OW_TILE;
    for (let tries = 0; tries < 80; tries++) {
      const ang = rng() * Math.PI * 2;
      const d = randRange(rng, ws.minD, ws.maxD);
      const tx = Math.round(spawnTx + Math.cos(ang) * d);
      const ty = Math.round(spawnTy + Math.sin(ang) * d);
      if (inBounds(tx, ty, size) && ws.reach[tileIndex(tx, ty, size)]) {
        wx = (tx + 0.5) * OW_TILE;
        wy = (ty + 0.5) * OW_TILE;
        break;
      }
    }
    wisps.push({
      id: `wisp-${i + 1}`,
      kind: ws.kind,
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

  for (let oy = -10; oy <= 10; oy++) {
    for (let ox = -10; ox <= 10; ox++) {
      const tx = spawnTx + ox;
      const ty = spawnTy + oy;
      if (inBounds(tx, ty, size) && Math.hypot(ox, oy) <= 10) {
        discovered[tileIndex(tx, ty, size)] = 1;
      }
    }
  }

  const nodeAt = new Map<number, WorldNode>();
  for (const n of nodes) {
    nodeAt.set(tileIndex(n.tx, n.ty, size), n);
  }

  return {
    seed,
    seedNum,
    size,
    islandId: 'hearth_isle',
    islandName: 'Hearth Isle',
    climate: 'temperate',
    portals: [],
    tiles,
    tileVar,
    discovered,
    spawn: { tx: spawnTx, ty: spawnTy },
    entrances,
    structures,
    nodes,
    nodeAt,
    depletedNodes: new Set(),
    dirtyMapTiles: [],
    mapFullDirty: true,
    shrines,
    wisps,
    bridgeTiles: new Set(),
    droppedSatchels: [],
    isleCenters
  };
}

export function getWorldReachabilityReport(world: WorldState): ReachabilityReport {
  const size = world.size || WORLD_SIZE;
  const total = size * size;
  const scratch: BfsScratch = {
    queueX: new Int16Array(total),
    queueY: new Int16Array(total)
  };
  const reach0 = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, {}, size, scratch);
  const reachGloves = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, { wall_gloves: true }, size, scratch);
  const reachGlider = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, { wall_gloves: true, glider: true }, size, scratch);

  const entranceChecks = world.entrances.map((e) => {
    const idx = tileIndex(e.tx, e.ty, size);
    return {
      id: e.id,
      tier: e.tier,
      reachable: e.tier <= 2 ? Boolean(reach0[idx]) : e.tier === 3 ? Boolean(reachGloves[idx]) : Boolean(reachGlider[idx])
    };
  });

  const shrineChecks = (world.shrines || []).map((sh) => {
    const reachMap = sh.tier <= 2 ? reach0 : sh.tier === 3 ? reachGloves : reachGlider;
    const allStonesReachable = sh.stones.every((st) => Boolean(reachMap[tileIndex(st.tx, st.ty, size)]));
    return { id: sh.id, tier: sh.tier, reachable: allStonesReachable };
  });

  const portalChecks = (world.portals || []).map((p) => {
    const idx = tileIndex(p.tx, p.ty, size);
    return { id: p.id, targetIslandId: p.targetIslandId, reachable: Boolean(reach0[idx]) };
  });

  const starterCounts = { wood: 0, stone: 0, berry: 0, fiber: 0, moss: 0 };
  for (const n of world.nodes) {
    if (Math.hypot(n.tx - world.spawn.tx, n.ty - world.spawn.ty) <= 14) {
      if (n.type in starterCounts) {
        starterCounts[n.type as keyof typeof starterCounts] += n.amount;
      }
    }
  }

  return {
    allEntrancesReachable: entranceChecks.every((c) => c.reachable),
    allShrinesReachable: shrineChecks.every((c) => c.reachable),
    allPortalsReachable: portalChecks.every((c) => c.reachable),
    entranceChecks,
    shrineChecks,
    portalChecks,
    starterCounts
  };
}
