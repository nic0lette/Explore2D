/**
 * Procedural 96x96 top-down overworld generator.
 * Deterministic from seed string; guarantees spawn safety, starter resources,
 * and BFS-verified reachability to every tier's dungeon entrances.
 */

import { getBiomeDef } from '../data/biomes.ts';
import { BIOME, OW_TILE, RESOURCE, STRUCTURE, TIER_INFO, WORLD_SIZE } from './constants.ts';
import { createNoise2D, hashSeed, mulberry32, type Rng, randRange } from './prng.ts';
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
import {
  clearArea,
  createNodeAdder,
  finalizeNodeMap,
  inBounds,
  placeIslandShrine,
  revealInitialFog,
  tileIndex
} from './worldGenHelpers.ts';

export { inBounds, tileIndex };

const DIRS_4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

export function isPassableOverworld(
  biome: number,
  hasBridge: boolean,
  gear: Partial<GearState> = {}
): boolean {
  if (hasBridge) return true;
  const def = getBiomeDef(biome);
  if (!def) return false;
  if (def.passableBase) return true;
  if (def.requiredGear) return Boolean(gear[def.requiredGear]);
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
  const hasVisited = scratch?.visited && scratch.visited.length >= total;
  const visited = hasVisited ? scratch.visited! : new Uint8Array(total);
  visited.fill(0);
  if (!inBounds(startX, startY, size)) return visited;
  const sIdx = tileIndex(startX, startY, size);
  if (!isPassableOverworld(tiles[sIdx], bridgeSet.has(sIdx), gear)) return visited;

  const queueX = scratch?.queueX && scratch.queueX.length >= total ? scratch.queueX : new Int16Array(total);
  const queueY = scratch?.queueY && scratch.queueY.length >= total ? scratch.queueY : new Int16Array(total);
  let head = 0;
  let tail = 0;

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

function canCarveReplace(currentBiome: number, replacement: BiomeId | 'biome'): boolean {
  if (replacement === BIOME.WIND_CHASM) {
    // Only fill open chasm when carving glider launch streams; never clobber CLIFF_LEDGE or WATER
    return currentBiome === BIOME.CHASM;
  }
  if (replacement === BIOME.CLIFF_LEDGE) {
    return currentBiome === BIOME.CHASM;
  }
  const def = getBiomeDef(currentBiome);
  return !def?.passableBase;
}

function stampCarveAt(
  tiles: Uint8Array,
  cx: number,
  cy: number,
  replacementForBlock: BiomeId | 'biome',
  width: number,
  size: number,
  spawnTx: number,
  spawnTy: number,
  meadowR: number,
  groveR: number
): void {
  for (let oy = -width; oy <= width; oy++) {
    for (let ox = -width; ox <= width; ox++) {
      const px = cx + ox;
      const py = cy + oy;
      if (!inBounds(px, py, size)) continue;
      if (Math.abs(ox) + Math.abs(oy) > width) continue;
      const idx = tileIndex(px, py, size);
      if (canCarveReplace(tiles[idx], replacementForBlock)) {
        if (replacementForBlock === 'biome') {
          const dist = Math.hypot(px - spawnTx, py - spawnTy);
          tiles[idx] = dist < meadowR ? BIOME.MEADOW : dist < groveR ? BIOME.GROVE : BIOME.HIGHLANDS;
        } else {
          tiles[idx] = replacementForBlock;
        }
      }
    }
  }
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
  const meadowR = 18 * scale;
  const groveR = 27 * scale;
  let cx = x0;
  let cy = y0;
  let steps = 0;
  const maxSteps = size * 4;
  while ((cx !== x1 || cy !== y1) && steps < maxSteps) {
    steps++;
    stampCarveAt(tiles, cx, cy, replacementForBlock, width, size, spawnTx, spawnTy, meadowR, groveR);
    const dx = x1 - cx;
    const dy = y1 - cy;
    if (width === 0) {
      // Cardinal-only steps preserve 4-connectivity when carving 1-tile paths
      if (Math.abs(dx) >= Math.abs(dy)) cx += Math.sign(dx);
      else cy += Math.sign(dy);
    } else if (Math.abs(dx) > Math.abs(dy)) {
      cx += Math.sign(dx);
      if (rng() < 0.25 && dy !== 0) cy += Math.sign(dy);
    } else if (dy !== 0) {
      cy += Math.sign(dy);
      if (rng() < 0.25 && dx !== 0) cx += Math.sign(dx);
    }
  }
  stampCarveAt(tiles, x1, y1, replacementForBlock, width, size, spawnTx, spawnTy, meadowR, groveR);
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
    x: Math.round(spawnTx + Math.cos(ang) * (41.5 * scale)),
    y: Math.round(spawnTy + Math.sin(ang) * (41.5 * scale)),
    ang
  }));

  // 1. Base biome layout with organic noise warping & guaranteed moat separation
  const meadowR = 18.0 * scale;
  const groveR = 26.8 * scale;
  const ridgeR = 30.2 * scale;
  const highlandR = 35.4 * scale;
  for (let ty = 0; ty < size; ty++) {
    for (let tx = 0; tx < size; tx++) {
      const idx = tileIndex(tx, ty, size);
      tileVar[idx] = Math.floor(decorNoise.value(tx * 0.7, ty * 0.7) * 255);

      const dx = tx - spawnTx;
      const dy = ty - spawnTy;
      const dist = Math.hypot(dx, dy);
      const warp = (noiseA.fbm(tx * 0.08, ty * 0.08, 3) - 0.5) * (5.2 * scale);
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
  const riverMaxD = 26.5 * scale;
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
    const px = Math.round(spawnTx + Math.cos(ang) * randRange(rng, 20 * scale, 23.5 * scale));
    const py = Math.round(spawnTy + Math.sin(ang) * randRange(rng, 20 * scale, 23.5 * scale));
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
  clearArea(tiles, size, spawnTx, spawnTy, 5.2, BIOME.MEADOW);

  // 4. Carve 4 CLIFF_LEDGE passes between Grove and Highlands (wall_gloves access)
  for (let k = 0; k < 4; k++) {
    const ang = k * (Math.PI / 2) + baseAngle + 0.45 + randRange(rng, -0.18, 0.18);
    const xInner = Math.round(spawnTx + Math.cos(ang) * (23.5 * scale));
    const yInner = Math.round(spawnTy + Math.sin(ang) * (23.5 * scale));
    const xOuter = Math.round(spawnTx + Math.cos(ang) * (34.5 * scale));
    const yOuter = Math.round(spawnTy + Math.sin(ang) * (34.5 * scale));
    const steps = Math.max(18, Math.round(20 * scale));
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
          if (tiles[idx] === BIOME.CHASM) {
            tiles[idx] = BIOME.CLIFF_LEDGE;
          }
        }
      }
    }
  }

  // 5. Carve 2 Drift Isles with explicit outer CHASM moats and WIND_CHASM launch currents (glider access)
  for (const ic of isleCenters) {
    const rad = Math.max(2.6, 4.0 * scale);
    const moatRad = rad + Math.max(1.8, 2.0 * scale);
    const bound = Math.ceil(moatRad + 1.5);
    // First carve an explicit chasm moat so Drift Isles never fuse into Highlands or Grove
    for (let oy = -bound; oy <= bound; oy++) {
      for (let ox = -bound; ox <= bound; ox++) {
        const tx = ic.x + ox;
        const ty = ic.y + oy;
        if (!inBounds(tx, ty, size) || tx <= 1 || ty <= 1 || tx >= size - 2 || ty >= size - 2) continue;
        const d = Math.hypot(ox, oy);
        if (d <= moatRad) {
          const idx = tileIndex(tx, ty, size);
          if (tiles[idx] === BIOME.HIGHLANDS || tiles[idx] === BIOME.CLIFF_LEDGE) {
            tiles[idx] = BIOME.CHASM;
          }
        }
      }
    }
    // Stamp Drift Isle land inside the moat
    for (let oy = -bound; oy <= bound; oy++) {
      for (let ox = -bound; ox <= bound; ox++) {
        const tx = ic.x + ox;
        const ty = ic.y + oy;
        if (!inBounds(tx, ty, size) || tx <= 2 || ty <= 2 || tx >= size - 3 || ty >= size - 3) continue;
        const d = Math.hypot(ox, oy);
        const w = (noiseA.value(tx * 0.35, ty * 0.35) - 0.5) * (0.9 * scale);
        if (d <= rad + w) {
          tiles[tileIndex(tx, ty, size)] = BIOME.DRIFT_ISLES;
        }
      }
    }
    // Find actual Highlands rim tile along ic.ang (never stamp synthetic Highlands inside the Grove moat!)
    let rimX = Math.round(spawnTx + Math.cos(ic.ang) * (32.5 * scale));
    let rimY = Math.round(spawnTy + Math.sin(ic.ang) * (32.5 * scale));
    const maxScan = Math.round(41.5 * scale);
    const minScan = Math.round(ridgeR - 1);
    for (let d = maxScan; d >= minScan; d--) {
      const tx = Math.round(spawnTx + Math.cos(ic.ang) * d);
      const ty = Math.round(spawnTy + Math.sin(ic.ang) * d);
      if (inBounds(tx, ty, size) && tiles[tileIndex(tx, ty, size)] === BIOME.HIGHLANDS) {
        rimX = tx;
        rimY = ty;
        break;
      }
    }
    const steps = Math.max(16, Math.round(18 * scale));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(rimX + (ic.x - rimX) * t);
      const cy = Math.round(rimY + (ic.y - rimY) * t);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = cx + ox;
          const ty = cy + oy;
          if (!inBounds(tx, ty, size)) continue;
          if (Math.abs(ox) + Math.abs(oy) > 1) continue;
          const idx = tileIndex(tx, ty, size);
          if (tiles[idx] === BIOME.CHASM) {
            tiles[idx] = BIOME.WIND_CHASM;
          }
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
      const ang =
        targetAngle !== null && tries < 60 ? targetAngle + randRange(rng, -0.32, 0.32) : rng() * Math.PI * 2;
      const dist = randRange(rng, minDist, maxDist);
      const tx = Math.round(spawnTx + Math.cos(ang) * dist);
      const ty = Math.round(spawnTy + Math.sin(ang) * dist);
      if (!inBounds(tx, ty, size) || tx < 4 || ty < 4 || tx > size - 5 || ty > size - 5) continue;
      if (tiles[tileIndex(tx, ty, size)] !== preferredBiome) continue;
      let clear = true;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const b = tiles[tileIndex(tx + ox, ty + oy, size)];
          if (!getBiomeDef(b)?.buildable) clear = false;
        }
      }
      if (!clear) continue;
      const farEnough = entrances.every((e) => Math.hypot(e.tx - tx, e.ty - ty) >= minSepFromExisting);
      if (!farEnough) continue;
      return { tx, ty };
    }
    let tx = Math.max(
      5,
      Math.min(size - 6, Math.round(spawnTx + Math.cos(targetAngle ?? 0) * ((minDist + maxDist) * 0.5)))
    );
    let ty = Math.max(
      5,
      Math.min(size - 6, Math.round(spawnTy + Math.sin(targetAngle ?? 0) * ((minDist + maxDist) * 0.5)))
    );
    for (let tries = 0; tries < 36; tries++) {
      const ang = (targetAngle ?? 0) + tries * 0.5;
      const dist = (minDist + maxDist) * 0.5;
      const cx = Math.max(5, Math.min(size - 6, Math.round(spawnTx + Math.cos(ang) * dist)));
      const cy = Math.max(5, Math.min(size - 6, Math.round(spawnTy + Math.sin(ang) * dist)));
      if (entrances.every((e) => Math.hypot(e.tx - cx, e.ty - cy) >= Math.max(4, minSepFromExisting * 0.5))) {
        tx = cx;
        ty = cy;
        break;
      }
    }
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        tiles[tileIndex(tx + ox, ty + oy, size)] = preferredBiome;
      }
    }
    return { tx, ty };
  }

  function compassDirKey(tx: number, ty: number): string {
    const ang = Math.atan2(ty - spawnTy, tx - spawnTx);
    const norm = (ang + Math.PI * 2) % (Math.PI * 2);
    if (norm < Math.PI * 0.25 || norm >= Math.PI * 1.75) return 'cave.dir.east';
    if (norm < Math.PI * 0.75) return 'cave.dir.south';
    if (norm < Math.PI * 1.25) return 'cave.dir.west';
    return 'cave.dir.north';
  }

  for (let i = 0; i < 3; i++) {
    const ang = baseAngle + i * ((Math.PI * 2) / 3) + randRange(rng, -0.25, 0.25);
    const spot = findEntranceSpot(BIOME.MEADOW, 8.5 * scale, 15.5 * scale, 8 * scale, ang);
    entrances.push({
      id: `t1-${i + 1}`,
      tier: 1,
      nameKey: TIER_INFO[1].nameKey,
      nameParams: { dirKey: compassDirKey(spot.tx, spot.ty) },
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.MEADOW
    });
  }

  for (let i = 0; i < 3; i++) {
    const ang = baseAngle + Math.PI / 3 + i * ((Math.PI * 2) / 3) + randRange(rng, -0.25, 0.25);
    const spot = findEntranceSpot(BIOME.GROVE, 19.5 * scale, 24.5 * scale, 11 * scale, ang);
    entrances.push({
      id: `t2-${i + 1}`,
      tier: 2,
      nameKey: TIER_INFO[2].nameKey,
      nameParams: { numeral: ['I', 'II', 'III'][i] },
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.GROVE
    });
  }

  for (let i = 0; i < 2; i++) {
    const ang = isleCenters[i].ang + randRange(rng, -0.55, 0.55);
    const spot = findEntranceSpot(BIOME.HIGHLANDS, 31.2 * scale, 34.4 * scale, 14 * scale, ang);
    entrances.push({
      id: `t3-${i + 1}`,
      tier: 3,
      nameKey: TIER_INFO[3].nameKey,
      nameParams: { numeral: ['I', 'II'][i] },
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
      nameKey: TIER_INFO[4].nameKey,
      ...(t4Count > 1 ? { nameParams: { numeral: ['I', 'II'][i] } } : {}),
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

  const reachGloves = bfsReachable(
    tiles,
    emptyBridges,
    spawnTx,
    spawnTy,
    { wall_gloves: true },
    size,
    bfsScratch
  );
  let carvedGloves = false;
  for (const e of entrances) {
    if (e.tier === 3 && !reachGloves[tileIndex(e.tx, e.ty, size)]) {
      carvePath(tiles, spawnTx, spawnTy, e.tx, e.ty, BIOME.CLIFF_LEDGE, rng, 1, size, spawnTx, spawnTy);
      carvedGloves = true;
    }
  }
  if (carvedGloves) {
    bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, { wall_gloves: true }, size, {
      ...bfsScratch,
      visited: reachGloves
    });
  }

  const reachGlider = bfsReachable(
    tiles,
    emptyBridges,
    spawnTx,
    spawnTy,
    { wall_gloves: true, glider: true },
    size,
    bfsScratch
  );
  let carvedGlider = false;
  for (const e of entrances) {
    if (e.tier === 4 && !reachGlider[tileIndex(e.tx, e.ty, size)]) {
      // Find closest Highlands tile reachable with wall_gloves so we never carve across the Grove moat
      let bestX = spawnTx;
      let bestY = spawnTy;
      let bestD = Infinity;
      for (let ty = 2; ty < size - 2; ty++) {
        for (let tx = 2; tx < size - 2; tx++) {
          const idx = tileIndex(tx, ty, size);
          if (reachGloves[idx] && tiles[idx] === BIOME.HIGHLANDS) {
            const d = Math.hypot(tx - e.tx, ty - e.ty);
            if (d < bestD) {
              bestD = d;
              bestX = tx;
              bestY = ty;
            }
          }
        }
      }
      carvePath(tiles, bestX, bestY, e.tx, e.ty, BIOME.WIND_CHASM, rng, 1, size, spawnTx, spawnTy);
      carvedGlider = true;
    }
  }
  if (carvedGlider) {
    bfsReachable(tiles, emptyBridges, spawnTx, spawnTy, { wall_gloves: true, glider: true }, size, {
      ...bfsScratch,
      visited: reachGlider
    });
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

  const allowedNodeBiomes = new Set<BiomeId>([BIOME.MEADOW, BIOME.GROVE, BIOME.HIGHLANDS, BIOME.DRIFT_ISLES]);
  const tryAddNode = createNodeAdder(tiles, size, occupied, nodes, rng, 'n-', allowedNodeBiomes);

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
        else if (r < 0.09) tryAddNode(tx, ty, RESOURCE.FIBER, 2);
        else if (r < 0.105) tryAddNode(tx, ty, RESOURCE.BERRY, 2);
        else if (r < 0.115) tryAddNode(tx, ty, RESOURCE.STONE, 1);
        else if (r < 0.12) tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1);
      } else if (b === BIOME.HIGHLANDS) {
        if (r < 0.042) tryAddNode(tx, ty, RESOURCE.STONE, 2);
        else if (r < 0.064) tryAddNode(tx, ty, RESOURCE.FIBER, 2);
        else if (r < 0.08) tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1);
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
    if (
      n.type === RESOURCE.CRYSTAL &&
      tiles[tileIndex(n.tx, n.ty, size)] === BIOME.GROVE &&
      reach0[tileIndex(n.tx, n.ty, size)]
    ) {
      groveQuartz++;
    }
  }
  for (let tries = 0; tries < 200 && groveQuartz < 2; tries++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 20 * scale, 28.5 * scale);
    const tx = Math.round(spawnTx + Math.cos(ang) * dist);
    const ty = Math.round(spawnTy + Math.sin(ang) * dist);
    if (
      inBounds(tx, ty, size) &&
      tiles[tileIndex(tx, ty, size)] === BIOME.GROVE &&
      reach0[tileIndex(tx, ty, size)]
    ) {
      if (tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1)) groveQuartz++;
    }
  }

  // 9. Place 4 Overworld Chime Shrines via shared placeIslandShrine helper
  const shrineSpecs: Array<{
    id: string;
    biome: BiomeId;
    tier: TierNumber;
    reach: Uint8Array;
    anchors: Array<{ tx: number; ty: number }>;
    reward: ResourceCost;
  }> = [
    {
      id: 'shrine-meadow',
      biome: BIOME.MEADOW,
      tier: 1,
      reach: reach0,
      anchors: entrances.filter((e) => e.tier === 1).map((e) => ({ tx: e.tx, ty: e.ty })),
      reward: { [RESOURCE.CRYSTAL]: 2, [RESOURCE.AMBER_SHARD]: 1, [RESOURCE.MOSS]: 2 }
    },
    {
      id: 'shrine-grove',
      biome: BIOME.GROVE,
      tier: 2,
      reach: reach0,
      anchors: entrances.filter((e) => e.tier === 2).map((e) => ({ tx: e.tx, ty: e.ty })),
      reward: { [RESOURCE.CRYSTAL]: 2, [RESOURCE.AMBER_SHARD]: 1, [RESOURCE.FIBER]: 3 }
    },
    {
      id: 'shrine-highlands',
      biome: BIOME.HIGHLANDS,
      tier: 3,
      reach: reachGloves,
      anchors: entrances.filter((e) => e.tier === 3).map((e) => ({ tx: e.tx, ty: e.ty })),
      reward: { [RESOURCE.CRYSTAL]: 3, [RESOURCE.STONE]: 3, [RESOURCE.MOSS]: 2 }
    },
    {
      id: 'shrine-drift',
      biome: BIOME.DRIFT_ISLES,
      tier: 4,
      reach: reachGlider,
      anchors: isleCenters.map((ic) => ({ tx: ic.x, ty: ic.y })),
      reward: { [RESOURCE.CRYSTAL]: 3, [RESOURCE.BERRY]: 3, [RESOURCE.MOSS]: 3 }
    }
  ];
  const shrines: ChimeShrine[] = [];
  const shrineOccupied = new Set<number>();
  for (const e of entrances) {
    shrineOccupied.add(tileIndex(e.tx, e.ty, size));
  }
  shrineOccupied.add(tileIndex(spawnTx, spawnTy, size));

  for (const spec of shrineSpecs) {
    const anchors = spec.anchors.length > 0 ? spec.anchors : [{ tx: spawnTx + 8, ty: spawnTy }];
    const sh = placeIslandShrine(
      tiles,
      size,
      spec.reach,
      rng,
      spec.id,
      spec.biome,
      spec.tier,
      anchors,
      shrineOccupied,
      spec.reward,
      entrances,
      spawnTx,
      spawnTy
    );
    if (sh) {
      for (const st of sh.stones) {
        const existingIdx = nodes.findIndex((n) => n.tx === st.tx && n.ty === st.ty);
        if (existingIdx !== -1) nodes.splice(existingIdx, 1);
      }
      shrines.push(sh);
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

  revealInitialFog(discovered, size, spawnTx, spawnTy, 10);

  const nodeAt = finalizeNodeMap(nodes, size);

  return {
    seed,
    seedNum,
    size,
    islandId: 'hearth_isle',
    islandNameKey: 'island.hearth_isle.name',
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
    isleCenters,
    npcs: [],
    lorePois: []
  };
}

export function getWorldReachabilityReport(world: WorldState): ReachabilityReport {
  const size = world.size || WORLD_SIZE;
  const total = size * size;
  const scratch: BfsScratch = {
    queueX: new Int16Array(total),
    queueY: new Int16Array(total)
  };
  const reach0 = bfsReachable(
    world.tiles,
    world.bridgeTiles,
    world.spawn.tx,
    world.spawn.ty,
    {},
    size,
    scratch
  );
  const reachGloves = bfsReachable(
    world.tiles,
    world.bridgeTiles,
    world.spawn.tx,
    world.spawn.ty,
    { wall_gloves: true },
    size,
    scratch
  );
  const reachGlider = bfsReachable(
    world.tiles,
    world.bridgeTiles,
    world.spawn.tx,
    world.spawn.ty,
    { wall_gloves: true, glider: true },
    size,
    scratch
  );

  const entranceChecks = world.entrances.map((e) => {
    const idx = tileIndex(e.tx, e.ty, size);
    const reachable =
      e.tier <= 2
        ? Boolean(reach0[idx])
        : e.tier === 3
          ? Boolean(reachGloves[idx])
          : Boolean(reachGlider[idx]);
    const gatedOk =
      e.tier <= 2
        ? true
        : e.tier === 3
          ? !reach0[idx] && Boolean(reachGloves[idx])
          : !reach0[idx] && !reachGloves[idx] && Boolean(reachGlider[idx]);
    return { id: e.id, tier: e.tier, reachable, gatedOk };
  });

  const exitStandableOk = world.entrances
    .filter((e) => e.tier <= 2)
    .every((e) => {
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = e.tx + ox;
          const ty = e.ty + oy;
          if (!inBounds(tx, ty, size)) return false;
          if (!getBiomeDef(world.tiles[tileIndex(tx, ty, size)])?.buildable) return false;
        }
      }
      return true;
    });

  const shrineChecks = (world.shrines || []).map((sh) => {
    const reachMap = sh.tier <= 2 ? reach0 : sh.tier === 3 ? reachGloves : reachGlider;
    const allStonesReachable =
      sh.stones.length === 3 &&
      sh.stones.every((st) => {
        const idx = tileIndex(st.tx, st.ty, size);
        return Boolean(reachMap[idx]) && Boolean(getBiomeDef(world.tiles[idx])?.buildable);
      });
    return { id: sh.id, tier: sh.tier, reachable: allStonesReachable };
  });

  const portalChecks = (world.portals || []).map((p) => {
    const idx = tileIndex(p.tx, p.ty, size);
    const landTx = Math.floor(((p.tx + 0.5) * OW_TILE) / OW_TILE);
    const landTy = Math.floor(((p.ty + 1.45) * OW_TILE) / OW_TILE);
    const returnStandable =
      inBounds(landTx, landTy, size) &&
      isPassableOverworld(
        world.tiles[tileIndex(landTx, landTy, size)],
        world.bridgeTiles.has(tileIndex(landTx, landTy, size)),
        {}
      );
    return { id: p.id, targetIslandId: p.targetIslandId, reachable: Boolean(reach0[idx]), returnStandable };
  });

  const allNpcsReachable = (world.npcs || []).every((n) => Boolean(reach0[tileIndex(n.tx, n.ty, size)]));
  const allLoreReachable = (world.lorePois || []).every((l) => Boolean(reach0[tileIndex(l.tx, l.ty, size)]));

  const starterCounts = { wood: 0, stone: 0, berry: 0, fiber: 0, moss: 0 };
  for (const n of world.nodes) {
    if (
      Math.hypot(n.tx - world.spawn.tx, n.ty - world.spawn.ty) <= 14 &&
      reach0[tileIndex(n.tx, n.ty, size)]
    ) {
      if (n.type in starterCounts) {
        starterCounts[n.type as keyof typeof starterCounts] += n.amount;
      }
    }
  }

  return {
    allEntrancesReachable: entranceChecks.every((c) => c.reachable),
    allShrinesReachable: shrineChecks.length > 0 && shrineChecks.every((c) => c.reachable),
    allPortalsReachable: portalChecks.every((c) => c.reachable),
    allNpcsReachable,
    allLoreReachable,
    gatingOk: entranceChecks.every((c) => c.gatedOk),
    exitStandableOk,
    returnStandableOk: portalChecks.every((c) => c.returnStandable),
    entranceChecks,
    shrineChecks,
    portalChecks,
    starterCounts
  };
}
