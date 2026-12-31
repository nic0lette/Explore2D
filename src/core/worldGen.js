/**
 * Procedural 96x96 top-down overworld generator.
 * Deterministic from seed string; guarantees spawn safety, starter resources,
 * and BFS-verified reachability to every tier's dungeon entrances.
 */

import {
  WORLD_SIZE,
  OW_TILE,
  SPAWN_TX,
  SPAWN_TY,
  BIOME,
  RESOURCE,
  STRUCTURE,
  TIER_INFO
} from './constants.js';
import { mulberry32, hashSeed, createNoise2D, randRange, randInt } from './prng.js';

const DIRS_4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

export function tileIndex(tx, ty) {
  return ty * WORLD_SIZE + tx;
}

export function inBounds(tx, ty) {
  return tx >= 0 && ty >= 0 && tx < WORLD_SIZE && ty < WORLD_SIZE;
}

export function isPassableOverworld(biome, hasBridge, gear = {}) {
  if (hasBridge) return true;
  if (biome === BIOME.MEADOW || biome === BIOME.GROVE || biome === BIOME.HIGHLANDS || biome === BIOME.DRIFT_ISLES) {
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

function bfsReachable(tiles, bridgeSet, startX, startY, gear) {
  const visited = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
  const queueX = new Int16Array(WORLD_SIZE * WORLD_SIZE);
  const queueY = new Int16Array(WORLD_SIZE * WORLD_SIZE);
  let head = 0;
  let tail = 0;

  const sIdx = tileIndex(startX, startY);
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
      if (!inBounds(nx, ny)) continue;
      const nIdx = tileIndex(nx, ny);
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

function carvePath(tiles, x0, y0, x1, y1, replacementForBlock, rng, width = 1) {
  let cx = x0;
  let cy = y0;
  let steps = 0;
  const maxSteps = WORLD_SIZE * 4;
  while ((cx !== x1 || cy !== y1) && steps < maxSteps) {
    steps++;
    for (let oy = -width; oy <= width; oy++) {
      for (let ox = -width; ox <= width; ox++) {
        const px = cx + ox;
        const py = cy + oy;
        if (!inBounds(px, py)) continue;
        if (Math.abs(ox) + Math.abs(oy) > width) continue;
        const idx = tileIndex(px, py);
        const b = tiles[idx];
        if (b === BIOME.WATER || b === BIOME.CHASM || b === BIOME.CLIFF_LEDGE || b === BIOME.WIND_CHASM) {
          if (replacementForBlock === 'biome') {
            const dist = Math.hypot(px - SPAWN_TX, py - SPAWN_TY);
            tiles[idx] = dist < 19 ? BIOME.MEADOW : dist < 31 ? BIOME.GROVE : BIOME.HIGHLANDS;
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

export function generateOverworld(seedInput = 'hearth-1') {
  const seed = String(seedInput || 'hearth-1');
  const seedNum = hashSeed(seed);
  const rng = mulberry32(seedNum);
  const noiseA = createNoise2D(seedNum ^ 0x9e3779b9);
  const noiseB = createNoise2D(seedNum ^ 0x7f4a7c15);
  const riverNoise = createNoise2D(seedNum ^ 0x517cc1b7);
  const decorNoise = createNoise2D(seedNum ^ 0x2545f491);

  const tiles = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
  const tileVar = new Uint8Array(WORLD_SIZE * WORLD_SIZE);
  const discovered = new Uint8Array(WORLD_SIZE * WORLD_SIZE);

  // Pick 2 drift isle angles in the outer corners/sides for Tier 4 Sky Vaults
  const baseAngle = rng() * Math.PI * 2;
  const isleAngles = [baseAngle, baseAngle + Math.PI + randRange(rng, -0.35, 0.35)];
  const isleCenters = isleAngles.map((ang) => ({
    x: Math.round(SPAWN_TX + Math.cos(ang) * 40.5),
    y: Math.round(SPAWN_TY + Math.sin(ang) * 40.5),
    ang
  }));

  // 1. Base biome layout with organic noise warping
  for (let ty = 0; ty < WORLD_SIZE; ty++) {
    for (let tx = 0; tx < WORLD_SIZE; tx++) {
      const idx = tileIndex(tx, ty);
      tileVar[idx] = Math.floor(decorNoise.value(tx * 0.7, ty * 0.7) * 255);

      const dx = tx - SPAWN_TX;
      const dy = ty - SPAWN_TY;
      const dist = Math.hypot(dx, dy);
      const warp = (noiseA.fbm(tx * 0.08, ty * 0.08, 3) - 0.5) * 7.5;
      const r = dist + warp;

      if (tx <= 1 || ty <= 1 || tx >= WORLD_SIZE - 2 || ty >= WORLD_SIZE - 2) {
        tiles[idx] = BIOME.CHASM;
        continue;
      }

      if (r < 19.5) {
        tiles[idx] = BIOME.MEADOW;
      } else if (r < 30.2) {
        tiles[idx] = BIOME.GROVE;
      } else if (r < 32.1) {
        // Natural rocky ridge separating Grove and Highlands (crossable via CLIFF_LEDGE ramps)
        tiles[idx] = BIOME.CHASM;
      } else if (r < 39.2) {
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
  for (let ty = 4; ty < WORLD_SIZE - 4; ty++) {
    for (let tx = 4; tx < WORLD_SIZE - 4; tx++) {
      const dx = tx - SPAWN_TX;
      const dy = ty - SPAWN_TY;
      const dist = Math.hypot(dx, dy);
      if (dist < 6.5 || dist > 29.5) continue;

      const along = dx * rCos + dy * rSin;
      const across = -dx * rSin + dy * rCos;
      const bend = (riverNoise.fbm(along * 0.07, 4.2, 2) - 0.5) * 14;
      const distToRiver = Math.abs(across - bend);
      const idx = tileIndex(tx, ty);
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
    const px = Math.round(SPAWN_TX + Math.cos(ang) * randRange(rng, 21, 25));
    const py = Math.round(SPAWN_TY + Math.sin(ang) * randRange(rng, 21, 25));
    const pr = randRange(rng, 2.3, 3.2);
    for (let oy = -4; oy <= 4; oy++) {
      for (let ox = -4; ox <= 4; ox++) {
        const tx = px + ox;
        const ty = py + oy;
        if (!inBounds(tx, ty)) continue;
        if (Math.hypot(ox, oy) <= pr + (noiseB.value(tx * 0.4, ty * 0.4) - 0.5) * 1.1) {
          const idx = tileIndex(tx, ty);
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
      const tx = SPAWN_TX + ox;
      const ty = SPAWN_TY + oy;
      if (Math.hypot(ox, oy) <= 5.2) {
        tiles[tileIndex(tx, ty)] = BIOME.MEADOW;
      }
    }
  }

  // 4. Carve 4 CLIFF_LEDGE passes between Grove and Highlands (wall_gloves access)
  for (let k = 0; k < 4; k++) {
    const ang = k * (Math.PI / 2) + baseAngle + 0.45 + randRange(rng, -0.18, 0.18);
    const xInner = Math.round(SPAWN_TX + Math.cos(ang) * 26);
    const yInner = Math.round(SPAWN_TY + Math.sin(ang) * 26);
    const xOuter = Math.round(SPAWN_TX + Math.cos(ang) * 35);
    const yOuter = Math.round(SPAWN_TY + Math.sin(ang) * 35);
    // Walk radially and convert CHASM ridge to CLIFF_LEDGE
    const steps = 16;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(xInner + (xOuter - xInner) * t);
      const cy = Math.round(yInner + (yOuter - yInner) * t);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = cx + ox;
          const ty = cy + oy;
          if (!inBounds(tx, ty)) continue;
          const idx = tileIndex(tx, ty);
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
        if (!inBounds(tx, ty) || tx <= 2 || ty <= 2 || tx >= WORLD_SIZE - 3 || ty >= WORLD_SIZE - 3) continue;
        const d = Math.hypot(ox, oy);
        const w = (noiseA.value(tx * 0.35, ty * 0.35) - 0.5) * 1.4;
        if (d <= rad + w) {
          tiles[tileIndex(tx, ty)] = BIOME.DRIFT_ISLES;
        }
      }
    }
    // Create WIND_CHASM bridge corridor from Highlands edge (dist ~33) to isle center
    const hx = Math.round(SPAWN_TX + Math.cos(ic.ang) * 33.5);
    const hy = Math.round(SPAWN_TY + Math.sin(ic.ang) * 33.5);
    const steps = 16;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(hx + (ic.x - hx) * t);
      const cy = Math.round(hy + (ic.y - hy) * t);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = cx + ox;
          const ty = cy + oy;
          if (!inBounds(tx, ty)) continue;
          if (Math.abs(ox) + Math.abs(oy) > 1) continue;
          const idx = tileIndex(tx, ty);
          if (tiles[idx] === BIOME.CHASM || tiles[idx] === BIOME.WATER) {
            tiles[idx] = BIOME.WIND_CHASM;
          }
        }
      }
    }
    // Make sure launch pad on Highlands side is solid Highlands
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const tx = hx + ox;
        const ty = hy + oy;
        if (inBounds(tx, ty)) {
          tiles[tileIndex(tx, ty)] = BIOME.HIGHLANDS;
        }
      }
    }
  }

  // Ensure continuous walkable Meadow/Grove land inside radius 30 around spawn for non-water gaps
  const entrances = [];

  function findEntranceSpot(preferredBiome, minDist, maxDist, minSepFromExisting, targetAngle = null) {
    for (let tries = 0; tries < 240; tries++) {
      const ang = targetAngle !== null && tries < 60
        ? targetAngle + randRange(rng, -0.32, 0.32)
        : rng() * Math.PI * 2;
      const dist = randRange(rng, minDist, maxDist);
      const tx = Math.round(SPAWN_TX + Math.cos(ang) * dist);
      const ty = Math.round(SPAWN_TY + Math.sin(ang) * dist);
      if (!inBounds(tx, ty) || tx < 4 || ty < 4 || tx > WORLD_SIZE - 5 || ty > WORLD_SIZE - 5) continue;
      if (tiles[tileIndex(tx, ty)] !== preferredBiome) continue;
      // Ensure 3x3 patch around entrance is open solid biome
      let clear = true;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const b = tiles[tileIndex(tx + ox, ty + oy)];
          if (b === BIOME.WATER || b === BIOME.CHASM || b === BIOME.WIND_CHASM) clear = false;
        }
      }
      if (!clear) continue;
      const farEnough = entrances.every((e) => Math.hypot(e.tx - tx, e.ty - ty) >= minSepFromExisting);
      if (!farEnough) continue;
      return { tx, ty };
    }
    // Fallback deterministic spot forced to preferredBiome
    const ang = targetAngle ?? rng() * Math.PI * 2;
    const dist = (minDist + maxDist) * 0.5;
    const tx = Math.max(5, Math.min(WORLD_SIZE - 6, Math.round(SPAWN_TX + Math.cos(ang) * dist)));
    const ty = Math.max(5, Math.min(WORLD_SIZE - 6, Math.round(SPAWN_TY + Math.sin(ang) * dist)));
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        tiles[tileIndex(tx + ox, ty + oy)] = preferredBiome;
      }
    }
    return { tx, ty };
  }

  // Place 3 Tier-1 Meadow Burrows
  for (let i = 0; i < 3; i++) {
    const ang = baseAngle + i * ((Math.PI * 2) / 3) + randRange(rng, -0.25, 0.25);
    const spot = findEntranceSpot(BIOME.MEADOW, 9.5, 16.5, 9, ang);
    entrances.push({
      id: `t1-${i + 1}`,
      tier: 1,
      name: `${TIER_INFO[1].name} ${['East', 'North', 'West'][i]}`,
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.MEADOW
    });
  }

  // Place 3 Tier-2 Dim Grottos
  for (let i = 0; i < 3; i++) {
    const ang = baseAngle + Math.PI / 3 + i * ((Math.PI * 2) / 3) + randRange(rng, -0.25, 0.25);
    const spot = findEntranceSpot(BIOME.GROVE, 21.5, 27.5, 12, ang);
    entrances.push({
      id: `t2-${i + 1}`,
      tier: 2,
      name: `${TIER_INFO[2].name} ${['I', 'II', 'III'][i]}`,
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.GROVE
    });
  }

  // Place 2 Tier-3 Echo Spires (Highlands)
  for (let i = 0; i < 2; i++) {
    const ang = isleCenters[i].ang + randRange(rng, -0.55, 0.55);
    const spot = findEntranceSpot(BIOME.HIGHLANDS, 33, 37.5, 16, ang);
    entrances.push({
      id: `t3-${i + 1}`,
      tier: 3,
      name: `${TIER_INFO[3].name} ${['I', 'II'][i]}`,
      tx: spot.tx,
      ty: spot.ty,
      biome: BIOME.HIGHLANDS
    });
  }

  // Place 1-2 Tier-4 Sky Vaults (Drift Isles)
  const t4Count = rng() < 0.65 ? 2 : 1;
  for (let i = 0; i < t4Count; i++) {
    const ic = isleCenters[i];
    let tx = ic.x;
    let ty = ic.y;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (inBounds(tx + ox, ty + oy)) {
          tiles[tileIndex(tx + ox, ty + oy)] = BIOME.DRIFT_ISLES;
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
  const emptyBridges = new Set();

  // Tier 1 & Tier 2 must be reachable on foot with 0 gear
  let reach0 = bfsReachable(tiles, emptyBridges, SPAWN_TX, SPAWN_TY, {});
  for (const e of entrances) {
    if (e.tier <= 2 && !reach0[tileIndex(e.tx, e.ty)]) {
      carvePath(tiles, SPAWN_TX, SPAWN_TY, e.tx, e.ty, 'biome', rng, 1);
      reach0 = bfsReachable(tiles, emptyBridges, SPAWN_TX, SPAWN_TY, {});
    }
  }

  // Tier 3 must be reachable with wall_gloves
  let reachGloves = bfsReachable(tiles, emptyBridges, SPAWN_TX, SPAWN_TY, { wall_gloves: true });
  for (const e of entrances) {
    if (e.tier === 3 && !reachGloves[tileIndex(e.tx, e.ty)]) {
      carvePath(tiles, SPAWN_TX, SPAWN_TY, e.tx, e.ty, BIOME.CLIFF_LEDGE, rng, 1);
      reachGloves = bfsReachable(tiles, emptyBridges, SPAWN_TX, SPAWN_TY, { wall_gloves: true });
    }
  }

  // Tier 4 must be reachable with wall_gloves + glider
  let reachGlider = bfsReachable(tiles, emptyBridges, SPAWN_TX, SPAWN_TY, { wall_gloves: true, glider: true });
  for (const e of entrances) {
    if (e.tier === 4 && !reachGlider[tileIndex(e.tx, e.ty)]) {
      carvePath(tiles, SPAWN_TX, SPAWN_TY, e.tx, e.ty, BIOME.WIND_CHASM, rng, 1);
      reachGlider = bfsReachable(tiles, emptyBridges, SPAWN_TX, SPAWN_TY, { wall_gloves: true, glider: true });
    }
  }

  // 7. Place Starter Hearth structure
  const structures = [
    {
      id: 'hearth-spawn',
      type: STRUCTURE.HEARTH,
      tx: SPAWN_TX,
      ty: SPAWN_TY,
      placedAt: 0
    }
  ];

  // 8. Populate resource nodes & decorative flora
  const nodes = [];
  const occupied = new Set();
  occupied.add(tileIndex(SPAWN_TX, SPAWN_TY));
  for (const e of entrances) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        occupied.add(tileIndex(e.tx + ox, e.ty + oy));
      }
    }
  }

  let nodeSeq = 1;
  function tryAddNode(tx, ty, type, amount = 1) {
    if (!inBounds(tx, ty)) return false;
    const idx = tileIndex(tx, ty);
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

  // Guaranteed lush starter ring around spawn (within 13 tiles)
  const starterQuota = [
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
      const tx = Math.round(SPAWN_TX + Math.cos(ang) * dist);
      const ty = Math.round(SPAWN_TY + Math.sin(ang) * dist);
      if (inBounds(tx, ty) && reach0[tileIndex(tx, ty)]) {
        if (tryAddNode(tx, ty, resType, resType === RESOURCE.WOOD || resType === RESOURCE.BERRY ? 2 : 1)) {
          added++;
        }
      }
    }
  }

  // Biome scatter
  for (let ty = 2; ty < WORLD_SIZE - 2; ty++) {
    for (let tx = 2; tx < WORLD_SIZE - 2; tx++) {
      const idx = tileIndex(tx, ty);
      if (occupied.has(idx)) continue;
      if (Math.hypot(tx - SPAWN_TX, ty - SPAWN_TY) < 3.4) continue;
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

  // Ensure at least 2 reachable Quartz nodes exist in Grove for early taste
  let groveQuartz = 0;
  for (const n of nodes) {
    if (n.type === RESOURCE.CRYSTAL && tiles[tileIndex(n.tx, n.ty)] === BIOME.GROVE && reach0[tileIndex(n.tx, n.ty)]) {
      groveQuartz++;
    }
  }
  for (let tries = 0; tries < 200 && groveQuartz < 2; tries++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 20, 28.5);
    const tx = Math.round(SPAWN_TX + Math.cos(ang) * dist);
    const ty = Math.round(SPAWN_TY + Math.sin(ang) * dist);
    if (inBounds(tx, ty) && tiles[tileIndex(tx, ty)] === BIOME.GROVE && reach0[tileIndex(tx, ty)]) {
      if (tryAddNode(tx, ty, RESOURCE.CRYSTAL, 1)) groveQuartz++;
    }
  }

  // 9. Place 4 Overworld Chime Shrines (3 resonant stones spaced 3–5 tiles apart)
  const shrineSpecs = [
    { id: 'shrine-meadow', biome: BIOME.MEADOW, tier: 1, reach: reach0, minD: 8, maxD: 16, reward: { [RESOURCE.CRYSTAL]: 2, [RESOURCE.AMBER_SHARD]: 1, [RESOURCE.MOSS]: 2 } },
    { id: 'shrine-grove', biome: BIOME.GROVE, tier: 2, reach: reach0, minD: 20, maxD: 28, reward: { [RESOURCE.CRYSTAL]: 2, [RESOURCE.AMBER_SHARD]: 1, [RESOURCE.FIBER]: 3 } },
    { id: 'shrine-highlands', biome: BIOME.HIGHLANDS, tier: 3, reach: reachGloves, minD: 32.5, maxD: 37.5, reward: { [RESOURCE.CRYSTAL]: 3, [RESOURCE.STONE]: 3, [RESOURCE.MOSS]: 2 } },
    { id: 'shrine-drift', biome: BIOME.DRIFT_ISLES, tier: 4, reach: reachGlider, minD: 37, maxD: 43, reward: { [RESOURCE.CRYSTAL]: 3, [RESOURCE.BERRY]: 3, [RESOURCE.MOSS]: 3 } }
  ];
  const shrines = [];
  const shrineOccupied = new Set();
  for (const e of entrances) {
    shrineOccupied.add(tileIndex(e.tx, e.ty));
  }
  shrineOccupied.add(tileIndex(SPAWN_TX, SPAWN_TY));

  function canPlaceShrineStone(tx, ty, reachMap) {
    if (!inBounds(tx, ty) || tx < 3 || ty < 3 || tx > WORLD_SIZE - 4 || ty > WORLD_SIZE - 4) return false;
    const idx = tileIndex(tx, ty);
    if (!reachMap[idx]) return false;
    if (shrineOccupied.has(idx)) return false;
    const b = tiles[idx];
    if (b !== BIOME.MEADOW && b !== BIOME.GROVE && b !== BIOME.HIGHLANDS && b !== BIOME.DRIFT_ISLES) return false;
    if (entrances.some((e) => Math.hypot(e.tx - tx, e.ty - ty) < 2.2)) return false;
    if (Math.hypot(tx - SPAWN_TX, ty - SPAWN_TY) < 4.5) return false;
    return true;
  }

  function hasCleanShrineSpan(a, b, reachMap) {
    const steps = 8;
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const tx = Math.round(a.tx + (b.tx - a.tx) * f);
      const ty = Math.round(a.ty + (b.ty - a.ty) * f);
      if (!inBounds(tx, ty) || !reachMap[tileIndex(tx, ty)]) return false;
    }
    return true;
  }

  for (const spec of shrineSpecs) {
    let stones = null;
    for (let tries = 0; tries < 260 && !stones; tries++) {
      let cx, cy;
      if (spec.biome === BIOME.DRIFT_ISLES) {
        const ic = isleCenters[tries % isleCenters.length];
        cx = ic.x + randInt(rng, -2, 2);
        cy = ic.y + randInt(rng, -2, 2);
      } else {
        const ang = rng() * Math.PI * 2;
        const d = randRange(rng, spec.minD, spec.maxD);
        cx = Math.round(SPAWN_TX + Math.cos(ang) * d);
        cy = Math.round(SPAWN_TY + Math.sin(ang) * d);
      }
      if (!inBounds(cx, cy) || tiles[tileIndex(cx, cy)] !== spec.biome) continue;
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
      // Guaranteed fallback: pick 3 nearby valid tiles in reach map near anchor
      const anchor = spec.biome === BIOME.DRIFT_ISLES
        ? isleCenters[0]
        : entrances.find((e) => e.tier === spec.tier) || { x: SPAWN_TX + 8, y: SPAWN_TY };
      const ax = anchor.x ?? anchor.tx;
      const ay = anchor.y ?? anchor.ty;
      const cands = [];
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
        const sIdx = tileIndex(st.tx, st.ty);
        shrineOccupied.add(sIdx);
        // Clear any node directly sitting on a shrine stone so visuals stay clean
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

  // 10. Populate 10 roaming cozy wisps (8 Ember Wisps + 2 Guide Wisps)
  const wisps = [];
  const wispSpecs = [
    { kind: 'guide', minD: 5, maxD: 12, reach: reach0 },
    { kind: 'guide', minD: 14, maxD: 24, reach: reach0 },
    { kind: 'ember', minD: 5, maxD: 14, reach: reach0 },
    { kind: 'ember', minD: 8, maxD: 18, reach: reach0 },
    { kind: 'ember', minD: 10, maxD: 20, reach: reach0 },
    { kind: 'ember', minD: 16, maxD: 25, reach: reach0 },
    { kind: 'ember', minD: 18, maxD: 28, reach: reach0 },
    { kind: 'ember', minD: 20, maxD: 28, reach: reach0 },
    { kind: 'ember', minD: 31, maxD: 37, reach: reachGloves },
    { kind: 'ember', minD: 32, maxD: 38, reach: reachGloves }
  ];
  for (let i = 0; i < wispSpecs.length; i++) {
    const ws = wispSpecs[i];
    let wx = (SPAWN_TX + Math.cos(i * 0.7) * 7) * OW_TILE;
    let wy = (SPAWN_TY + Math.sin(i * 0.7) * 7) * OW_TILE;
    for (let tries = 0; tries < 80; tries++) {
      const ang = rng() * Math.PI * 2;
      const d = randRange(rng, ws.minD, ws.maxD);
      const tx = Math.round(SPAWN_TX + Math.cos(ang) * d);
      const ty = Math.round(SPAWN_TY + Math.sin(ang) * d);
      if (inBounds(tx, ty) && ws.reach[tileIndex(tx, ty)]) {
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

  // Reveal initial clearing around spawn
  for (let oy = -10; oy <= 10; oy++) {
    for (let ox = -10; ox <= 10; ox++) {
      const tx = SPAWN_TX + ox;
      const ty = SPAWN_TY + oy;
      if (inBounds(tx, ty) && Math.hypot(ox, oy) <= 10) {
        discovered[tileIndex(tx, ty)] = 1;
      }
    }
  }

  // Index structures and nodes for fast lookups
  const nodeAt = new Map();
  for (const n of nodes) {
    nodeAt.set(tileIndex(n.tx, n.ty), n);
  }

  return {
    seed,
    seedNum,
    size: WORLD_SIZE,
    tiles,
    tileVar,
    discovered,
    spawn: { tx: SPAWN_TX, ty: SPAWN_TY },
    entrances,
    structures,
    nodes,
    nodeAt,
    shrines,
    wisps,
    bridgeTiles: new Set(),
    droppedSatchels: [],
    isleCenters
  };
}

export function getWorldReachabilityReport(world) {
  const reach0 = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, {});
  const reachGloves = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, { wall_gloves: true });
  const reachGlider = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, { wall_gloves: true, glider: true });

  const entranceChecks = world.entrances.map((e) => {
    const idx = tileIndex(e.tx, e.ty);
    return {
      id: e.id,
      tier: e.tier,
      reachable: e.tier <= 2 ? Boolean(reach0[idx]) : e.tier === 3 ? Boolean(reachGloves[idx]) : Boolean(reachGlider[idx])
    };
  });

  const shrineChecks = (world.shrines || []).map((sh) => {
    const reachMap = sh.tier <= 2 ? reach0 : sh.tier === 3 ? reachGloves : reachGlider;
    const allStonesReachable = sh.stones.every((st) => Boolean(reachMap[tileIndex(st.tx, st.ty)]));
    return { id: sh.id, tier: sh.tier, reachable: allStonesReachable };
  });

  const starterCounts = { wood: 0, stone: 0, berry: 0, fiber: 0, moss: 0 };
  for (const n of world.nodes) {
    if (Math.hypot(n.tx - world.spawn.tx, n.ty - world.spawn.ty) <= 14) {
      if (starterCounts[n.type] !== undefined) starterCounts[n.type] += n.amount;
    }
  }

  return {
    allEntrancesReachable: entranceChecks.every((c) => c.reachable),
    allShrinesReachable: shrineChecks.every((c) => c.reachable),
    entranceChecks,
    shrineChecks,
    starterCounts
  };
}
