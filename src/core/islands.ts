/**
 * Connected 3-island archipelago generator for Explore2D.
 * Keeps Hearth Isle (96x96) bit-for-bit identical for base terrain/caves/shrines
 * by placing its Ancient Portal using a separate deterministic sub-RNG, while
 * generating two distinct larger climate islands on demand:
 *   - Amber Atoll (144x144, hot crescent desert atoll & oases)
 *   - Rime Crag   (160x160, cold/wet twin-lobe glacial fjord & hot springs)
 */

import { OW_TILE, BIOME, RESOURCE } from './constants.ts';
import { mulberry32, hashSeed, createNoise2D, randRange, randInt, type Rng } from './prng.ts';
import {
  generateOverworld,
  tileIndex,
  inBounds,
  bfsReachable,
  carvePath,
  getWorldReachabilityReport
} from './worldGen.ts';
import type {
  BfsScratch,
  BiomeId,
  ChimeShrine,
  DungeonEntrance,
  IslandDef,
  IslandId,
  OverworldWisp,
  Portal,
  ReachabilityReport,
  ResourceCost,
  ResourceId,
  TierNumber,
  WorldNode,
  WorldState
} from './types.ts';

export const ISLAND_ORDER: IslandId[] = ['hearth_isle', 'amber_atoll', 'rime_crag'];

export const ISLAND_DEFS: Record<IslandId, IslandDef> = {
  hearth_isle: {
    id: 'hearth_isle',
    name: 'Hearth Isle',
    shortName: 'Hearth',
    climate: 'temperate',
    climateLabel: 'Temperate',
    size: 96,
    accent: '#86ba6d',
    tagline: 'Cozy meadow hub & Starter Hearth.',
    unlockHint: 'Starting Island'
  },
  amber_atoll: {
    id: 'amber_atoll',
    name: 'Amber Atoll',
    shortName: 'Amber Atoll',
    climate: 'hot',
    climateLabel: 'Hot & Arid',
    size: 144,
    accent: '#f0a83f',
    tagline: 'Crescent dunes, red mesas & shaded palm oases.',
    unlockHint: 'Repair portal on Hearth Isle'
  },
  rime_crag: {
    id: 'rime_crag',
    name: 'Rime Crag',
    shortName: 'Rime Crag',
    climate: 'cold',
    climateLabel: 'Cold & Wet',
    size: 160,
    accent: '#86c8ff',
    tagline: 'Twin glacial peaks, misty fen & steaming hot springs.',
    unlockHint: 'Repair portal on Amber Atoll'
  }
};

function clearArea(tiles: Uint8Array, size: number, cx: number, cy: number, rad: number, biome: BiomeId): void {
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

function finalizeNodeMap(nodes: WorldNode[], size: number): Map<number, WorldNode> {
  const nodeAt = new Map<number, WorldNode>();
  for (const n of nodes) {
    nodeAt.set(tileIndex(n.tx, n.ty, size), n);
  }
  return nodeAt;
}

function removeNodesNear(nodes: WorldNode[], cx: number, cy: number, minDist: number): void {
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (Math.hypot(nodes[i].tx - cx, nodes[i].ty - cy) < minDist) {
      nodes.splice(i, 1);
    }
  }
}

function revealInitialFog(discovered: Uint8Array, size: number, cx: number, cy: number, radius = 11): void {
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

function placeHearthIslePortal(world: WorldState): WorldState {
  const size = world.size;
  const rng = mulberry32(world.seedNum ^ 0x4a5b6c7d);
  const reach0 = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, {}, size);

  let chosen: { tx: number; ty: number } | null = null;
  for (let tries = 0; tries < 300 && !chosen; tries++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 10, 17);
    const tx = Math.round(world.spawn.tx + Math.cos(ang) * dist);
    const ty = Math.round(world.spawn.ty + Math.sin(ang) * dist);
    if (!inBounds(tx, ty, size) || tx < 4 || ty < 4 || tx > size - 5 || ty > size - 5) continue;
    const idx = tileIndex(tx, ty, size);
    if (!reach0[idx]) continue;
    const b = world.tiles[idx];
    if (b !== BIOME.MEADOW && b !== BIOME.GROVE) continue;
    if (Math.hypot(tx - world.spawn.tx, ty - world.spawn.ty) < 6) continue;
    if (world.entrances.some((e) => Math.hypot(e.tx - tx, e.ty - ty) < 4)) continue;
    if ((world.shrines || []).some((sh) => sh.stones.some((st) => Math.hypot(st.tx - tx, st.ty - ty) < 3))) continue;
    chosen = { tx, ty };
  }

  if (!chosen) {
    const fallbackCandidates: ReadonlyArray<readonly [number, number]> = [
      [world.spawn.tx + 7, world.spawn.ty - 3],
      [world.spawn.tx - 7, world.spawn.ty - 3],
      [world.spawn.tx + 6, world.spawn.ty + 5],
      [world.spawn.tx - 6, world.spawn.ty + 5]
    ];
    for (const [fx, fy] of fallbackCandidates) {
      if (inBounds(fx, fy, size)) {
        world.tiles[tileIndex(fx, fy, size)] = BIOME.MEADOW;
        chosen = { tx: fx, ty: fy };
        break;
      }
    }
  }

  if (!chosen) {
    chosen = { tx: world.spawn.tx + 7, ty: world.spawn.ty };
  }

  removeNodesNear(world.nodes, chosen.tx, chosen.ty, 1.5);
  world.nodeAt = finalizeNodeMap(world.nodes, size);

  world.islandId = 'hearth_isle';
  world.islandName = ISLAND_DEFS.hearth_isle.name;
  world.climate = ISLAND_DEFS.hearth_isle.climate;
  world.portals = [
    {
      id: 'portal-amber',
      tx: chosen.tx,
      ty: chosen.ty,
      targetIslandId: 'amber_atoll',
      repaired: false,
      isArrival: false,
      label: 'Amber Atoll Portal',
      cost: {
        [RESOURCE.WOOD]: 6,
        [RESOURCE.STONE]: 4,
        [RESOURCE.BERRY]: 3
      }
    }
  ];
  return world;
}

function generateShrine(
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
  function canPlace(tx: number, ty: number): boolean {
    if (!inBounds(tx, ty, size) || tx < 4 || ty < 4 || tx > size - 5 || ty > size - 5) return false;
    const idx = tileIndex(tx, ty, size);
    if (!reach[idx] || occupiedSet.has(idx)) return false;
    const b = tiles[idx];
    if (b === BIOME.WATER || b === BIOME.CHASM || b === BIOME.WIND_CHASM) return false;
    if (entrances.some((e) => Math.hypot(e.tx - tx, e.ty - ty) < 3.0)) return false;
    if (Math.hypot(tx - spawnTx, ty - spawnTy) < 5.5) return false;
    return true;
  }

  function cleanSpan(a: { tx: number; ty: number }, b: { tx: number; ty: number }): boolean {
    const steps = 8;
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const tx = Math.round(a.tx + (b.tx - a.tx) * f);
      const ty = Math.round(a.ty + (b.ty - a.ty) * f);
      if (!inBounds(tx, ty, size) || !reach[tileIndex(tx, ty, size)]) return false;
    }
    return true;
  }

  let stones: Array<{ tx: number; ty: number; lit: boolean }> | null = null;
  for (let tries = 0; tries < 220 && !stones; tries++) {
    const anchor = anchorPts[tries % anchorPts.length];
    const ax = anchor.x ?? anchor.tx ?? spawnTx;
    const ay = anchor.y ?? anchor.ty ?? spawnTy;
    const cx = Math.round(ax + randRange(rng, -8, 8));
    const cy = Math.round(ay + randRange(rng, -8, 8));
    if (!canPlace(cx, cy)) continue;
    const baseAng = rng() * Math.PI * 2;
    const rad = randRange(rng, 2.8, 3.8);
    const pts = [{ tx: cx, ty: cy, lit: false }];
    let ok = true;
    for (let k = 0; k < 2; k++) {
      const a = baseAng + (k === 0 ? 0 : 2.1 + randRange(rng, -0.35, 0.35));
      const sx = Math.round(cx + Math.cos(a) * rad);
      const sy = Math.round(cy + Math.sin(a) * rad);
      if (
        !canPlace(sx, sy) ||
        pts.some((p) => Math.hypot(p.tx - sx, p.ty - sy) < 2.2) ||
        !pts.every((p) => cleanSpan(p, { tx: sx, ty: sy }))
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
    const cands: Array<{ tx: number; ty: number }> = [];
    for (let oy = -8; oy <= 8; oy++) {
      for (let ox = -8; ox <= 8; ox++) {
        const tx = ax + ox;
        const ty = ay + oy;
        if (Math.hypot(ox, oy) >= 2 && canPlace(tx, ty)) cands.push({ tx, ty });
      }
    }
    if (cands.length >= 3) {
      const p0 = cands[0];
      const p1 = cands.find((c) => Math.hypot(c.tx - p0.tx, c.ty - p0.ty) >= 2.2) || cands[1];
      const p2 = cands.find((c) => Math.hypot(c.tx - p0.tx, c.ty - p0.ty) >= 2.2 && Math.hypot(c.tx - p1.tx, c.ty - p1.ty) >= 2.2) || cands[2];
      stones = [p0, p1, p2].map((p) => ({ tx: p.tx, ty: p.ty, lit: false }));
    }
  }

  if (!stones) return null;
  for (const st of stones) occupiedSet.add(tileIndex(st.tx, st.ty, size));
  return {
    id,
    biome,
    tier,
    tx: Math.round(stones.reduce((s, p) => s + p.tx, 0) / stones.length),
    ty: Math.round(stones.reduce((s, p) => s + p.ty, 0) / stones.length),
    stones,
    solved: false,
    activeTimer: 0,
    maxTimer: 9.0,
    reward
  };
}

function generateAmberAtoll(worldSeed: string, opts: { size?: number } = {}): WorldState {
  const def = ISLAND_DEFS.amber_atoll;
  const size = Math.max(112, Math.floor(opts?.size || def.size));
  const total = size * size;
  const seed = String(worldSeed || 'hearth-1');
  const seedNum = hashSeed(`${seed}::amber_atoll`);
  const rng = mulberry32(seedNum);
  const shapeNoise = createNoise2D(seedNum ^ 0x1a2b3c4d);
  const ridgeNoise = createNoise2D(seedNum ^ 0x5d6e7f80);
  const decorNoise = createNoise2D(seedNum ^ 0x91827364);

  const tiles = new Uint8Array(total);
  const tileVar = new Uint8Array(total);
  const discovered = new Uint8Array(total);

  const cx0 = size * 0.5;
  const cy0 = size * 0.5;
  const rot = randRange(rng, -0.35, 0.35);
  const cR = Math.cos(rot);
  const sR = Math.sin(rot);

  const toWorld = (lx: number, ly: number): { x: number; y: number } => ({
    x: Math.max(10, Math.min(size - 11, Math.round(cx0 + lx * cR - ly * sR))),
    y: Math.max(10, Math.min(size - 11, Math.round(cy0 + lx * sR + ly * cR)))
  });

  const ringR = size * 0.27;
  const armHalfW = size * 0.145;

  for (let ty = 0; ty < size; ty++) {
    for (let tx = 0; tx < size; tx++) {
      const idx = tileIndex(tx, ty, size);
      tileVar[idx] = Math.floor(decorNoise.value(tx * 0.65, ty * 0.65) * 255);

      if (tx <= 2 || ty <= 2 || tx >= size - 3 || ty >= size - 3) {
        tiles[idx] = BIOME.WATER;
        continue;
      }

      const dx = tx - cx0;
      const dy = ty - cy0;
      const lx = dx * cR + dy * sR;
      const ly = -dx * sR + dy * cR;

      const ang = Math.atan2(ly, lx);
      const dist = Math.hypot(lx, ly);
      const warp = (shapeNoise.fbm(tx * 0.055, ty * 0.055, 3) - 0.5) * 14;

      const mouthCenter = 0.22;
      let aDiff = ang - mouthCenter;
      while (aDiff > Math.PI) aDiff -= Math.PI * 2;
      while (aDiff < -Math.PI) aDiff += Math.PI * 2;
      const inMouth = Math.abs(aDiff) < 0.72;

      const taper = inMouth ? 0 : Math.min(1, (Math.abs(aDiff) - 0.72) / 0.45 + 0.35);
      const localHalfW = armHalfW * taper;
      const distFromSpine = Math.abs(dist - ringR);

      if (inMouth || distFromSpine > localHalfW + warp * 0.55) {
        tiles[idx] = BIOME.WATER;
        continue;
      }

      const mesaFactor = ridgeNoise.fbm(tx * 0.075, ty * 0.075, 2);
      if (dist > ringR + localHalfW * 0.42 + warp * 0.25 || mesaFactor > 0.71) {
        tiles[idx] = BIOME.CANYON;
      } else {
        tiles[idx] = BIOME.DUNES;
      }
    }
  }

  const oasisAngles = [1.55, 3.05, -1.65];
  const oasisCenters = oasisAngles.map((a) => {
    const pt = toWorld(Math.cos(a) * ringR, Math.sin(a) * ringR);
    clearArea(tiles, size, pt.x, pt.y, 6.2, BIOME.OASIS);
    clearArea(tiles, size, pt.x, pt.y, 2.0, BIOME.WATER);
    return pt;
  });

  for (let s = 0; s <= 24; s++) {
    const f = s / 24;
    const bx = Math.round(oasisCenters[0].x + (oasisCenters[2].x - oasisCenters[0].x) * f + Math.sin(f * Math.PI) * -9);
    const by = Math.round(oasisCenters[0].y + (oasisCenters[2].y - oasisCenters[0].y) * f);
    clearArea(tiles, size, bx, by, 2.1, BIOME.DUNES);
  }

  const spawnPt = toWorld(Math.cos(1.12) * ringR, Math.sin(1.12) * ringR);
  const rimePortalPt = toWorld(Math.cos(-0.82) * ringR, Math.sin(-0.82) * ringR);
  clearArea(tiles, size, spawnPt.x, spawnPt.y, 6.0, BIOME.DUNES);
  clearArea(tiles, size, rimePortalPt.x, rimePortalPt.y, 5.5, BIOME.DUNES);

  const portals: Portal[] = [
    {
      id: 'arrival-amber',
      tx: spawnPt.x,
      ty: spawnPt.y,
      targetIslandId: 'hearth_isle',
      repaired: true,
      isArrival: true,
      label: 'Hearth Isle Portal',
      cost: null
    },
    {
      id: 'portal-rime',
      tx: rimePortalPt.x,
      ty: rimePortalPt.y,
      targetIslandId: 'rime_crag',
      repaired: false,
      isArrival: false,
      label: 'Rime Crag Portal',
      cost: {
        [RESOURCE.STONE]: 8,
        [RESOURCE.FIBER]: 6,
        [RESOURCE.CRYSTAL]: 2
      }
    }
  ];

  const cave1Pt = toWorld(Math.cos(2.35) * ringR, Math.sin(2.35) * ringR);
  const cave2Pt = toWorld(Math.cos(-2.45) * ringR, Math.sin(-2.45) * ringR);
  clearArea(tiles, size, cave1Pt.x, cave1Pt.y, 3.6, BIOME.DUNES);
  clearArea(tiles, size, cave2Pt.x, cave2Pt.y, 3.6, BIOME.CANYON);
  const entrances: DungeonEntrance[] = [
    {
      id: 'aa-t1-1',
      tier: 1,
      name: 'Sunlit Burrow',
      tx: cave1Pt.x,
      ty: cave1Pt.y,
      biome: BIOME.DUNES
    },
    {
      id: 'aa-t2-1',
      tier: 2,
      name: 'Amber Grotto',
      tx: cave2Pt.x,
      ty: cave2Pt.y,
      biome: BIOME.CANYON
    }
  ];

  const bridgeTiles = new Set<number>();
  const scratch: BfsScratch = { queueX: new Int16Array(total), queueY: new Int16Array(total) };
  const reach0 = bfsReachable(tiles, bridgeTiles, spawnPt.x, spawnPt.y, {}, size, scratch);
  let carved = false;
  for (const pt of [rimePortalPt, cave1Pt, cave2Pt, ...oasisCenters]) {
    if (!reach0[tileIndex(pt.x, pt.y, size)]) {
      carvePath(tiles, spawnPt.x, spawnPt.y, pt.x, pt.y, BIOME.DUNES, rng, 2, size, spawnPt.x, spawnPt.y);
      carved = true;
    }
  }
  if (carved) {
    bfsReachable(tiles, bridgeTiles, spawnPt.x, spawnPt.y, {}, size, { ...scratch, visited: reach0 });
  }

  const occupied = new Set<number>();
  for (const p of portals) {
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        if (inBounds(p.tx + ox, p.ty + oy, size)) occupied.add(tileIndex(p.tx + ox, p.ty + oy, size));
      }
    }
  }
  for (const e of entrances) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (inBounds(e.tx + ox, e.ty + oy, size)) occupied.add(tileIndex(e.tx + ox, e.ty + oy, size));
      }
    }
  }

  const shrineAmber = generateShrine(
    tiles,
    size,
    reach0,
    rng,
    'shrine-amber',
    BIOME.DUNES,
    2,
    [oasisCenters[1], oasisCenters[2], cave1Pt],
    occupied,
    { [RESOURCE.CRYSTAL]: 3, [RESOURCE.AMBER_SHARD]: 1, [RESOURCE.FIBER]: 4 },
    entrances,
    spawnPt.x,
    spawnPt.y
  );
  const shrines: ChimeShrine[] = shrineAmber ? [shrineAmber] : [];

  const nodes: WorldNode[] = [];
  let seq = 1;
  function tryAdd(tx: number, ty: number, type: ResourceId, amount = 1): boolean {
    if (!inBounds(tx, ty, size)) return false;
    const idx = tileIndex(tx, ty, size);
    if (occupied.has(idx)) return false;
    const b = tiles[idx];
    if (b !== BIOME.DUNES && b !== BIOME.CANYON && b !== BIOME.OASIS) return false;
    occupied.add(idx);
    nodes.push({
      id: `aa-n-${seq++}`,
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

  for (let ty = 3; ty < size - 3; ty++) {
    for (let tx = 3; tx < size - 3; tx++) {
      const idx = tileIndex(tx, ty, size);
      if (occupied.has(idx)) continue;
      const b = tiles[idx];
      const r = rng();
      if (b === BIOME.OASIS) {
        if (r < 0.085) tryAdd(tx, ty, RESOURCE.WOOD, 2);
        else if (r < 0.14) tryAdd(tx, ty, RESOURCE.BERRY, 2);
        else if (r < 0.175) tryAdd(tx, ty, RESOURCE.FIBER, 2);
      } else if (b === BIOME.DUNES) {
        if (r < 0.024) tryAdd(tx, ty, RESOURCE.FIBER, 2);
        else if (r < 0.044) tryAdd(tx, ty, RESOURCE.STONE, 2);
        else if (r < 0.056) tryAdd(tx, ty, RESOURCE.WOOD, 1);
        else if (r < 0.064) tryAdd(tx, ty, RESOURCE.CRYSTAL, 1);
      } else if (b === BIOME.CANYON) {
        if (r < 0.048) tryAdd(tx, ty, RESOURCE.STONE, 2);
        else if (r < 0.068) tryAdd(tx, ty, RESOURCE.CRYSTAL, 1);
        else if (r < 0.082) tryAdd(tx, ty, RESOURCE.FIBER, 1);
      }
    }
  }

  const wisps: OverworldWisp[] = [];
  for (let i = 0; i < 8; i++) {
    const kind = i < 2 ? 'guide' : 'ember';
    let wx = (spawnPt.x + 4) * OW_TILE;
    let wy = (spawnPt.y - 3) * OW_TILE;
    for (let tries = 0; tries < 90; tries++) {
      const tx = randInt(rng, 10, size - 11);
      const ty = randInt(rng, 10, size - 11);
      if (reach0[tileIndex(tx, ty, size)] && Math.hypot(tx - spawnPt.x, ty - spawnPt.y) > 5) {
        wx = (tx + 0.5) * OW_TILE;
        wy = (ty + 0.5) * OW_TILE;
        break;
      }
    }
    wisps.push({
      id: `aa-wisp-${i + 1}`,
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

  revealInitialFog(discovered, size, spawnPt.x, spawnPt.y, 12);

  return {
    seed,
    seedNum,
    size,
    islandId: def.id,
    islandName: def.name,
    climate: def.climate,
    portals,
    tiles,
    tileVar,
    discovered,
    spawn: { tx: spawnPt.x, ty: spawnPt.y },
    entrances,
    structures: [],
    nodes,
    nodeAt: finalizeNodeMap(nodes, size),
    depletedNodes: new Set(),
    dirtyMapTiles: [],
    mapFullDirty: true,
    shrines,
    wisps,
    bridgeTiles,
    droppedSatchels: [],
    isleCenters: []
  };
}

function generateRimeCrag(worldSeed: string, opts: { size?: number } = {}): WorldState {
  const def = ISLAND_DEFS.rime_crag;
  const size = Math.max(128, Math.floor(opts?.size || def.size));
  const total = size * size;
  const seed = String(worldSeed || 'hearth-1');
  const seedNum = hashSeed(`${seed}::rime_crag`);
  const rng = mulberry32(seedNum);
  const shapeNoise = createNoise2D(seedNum ^ 0x3c4d5e6f);
  const fjordNoise = createNoise2D(seedNum ^ 0x718293a4);
  const decorNoise = createNoise2D(seedNum ^ 0xb5c6d7e8);

  const tiles = new Uint8Array(total);
  const tileVar = new Uint8Array(total);
  const discovered = new Uint8Array(total);

  const cx0 = size * 0.5;
  const cy0 = size * 0.5;
  const rot = randRange(rng, -0.45, 0.45);
  const cR = Math.cos(rot);
  const sR = Math.sin(rot);

  const toWorld = (lx: number, ly: number): { x: number; y: number } => ({
    x: Math.max(12, Math.min(size - 13, Math.round(cx0 + lx * cR - ly * sR))),
    y: Math.max(12, Math.min(size - 13, Math.round(cy0 + lx * sR + ly * cR)))
  });

  const lobeOff = size * 0.19;
  const lobeRx = size * 0.25;
  const lobeRy = size * 0.21;

  for (let ty = 0; ty < size; ty++) {
    for (let tx = 0; tx < size; tx++) {
      const idx = tileIndex(tx, ty, size);
      tileVar[idx] = Math.floor(decorNoise.value(tx * 0.65, ty * 0.65) * 255);

      if (tx <= 2 || ty <= 2 || tx >= size - 3 || ty >= size - 3) {
        tiles[idx] = BIOME.WATER;
        continue;
      }

      const dx = tx - cx0;
      const dy = ty - cy0;
      const lx = dx * cR + dy * sR;
      const ly = -dx * sR + dy * cR;

      const warp = (shapeNoise.fbm(tx * 0.045, ty * 0.045, 3) - 0.5) * 0.26;
      const dSouth = Math.hypot(lx / lobeRx, (ly - lobeOff) / lobeRy) + warp;
      const dNorth = Math.hypot((lx - 4) / (lobeRx * 0.94), (ly + lobeOff) / lobeRy) + warp;
      const dIsthmus = Math.hypot(lx / (size * 0.135), ly / (size * 0.17)) + warp * 0.6;

      if (dSouth > 1.0 && dNorth > 1.0 && dIsthmus > 1.0) {
        tiles[idx] = BIOME.WATER;
        continue;
      }

      if (Math.abs(ly) < size * 0.115 && dIsthmus < 1.02) {
        tiles[idx] = BIOME.MIST_BOG;
      } else if (dNorth < 0.56) {
        tiles[idx] = BIOME.TUNDRA;
      } else if (dSouth < 0.72 || dNorth < 0.85) {
        tiles[idx] = BIOME.TAIGA;
      } else {
        tiles[idx] = BIOME.TUNDRA;
      }

      const fBend = (fjordNoise.fbm(lx * 0.05, 3.1, 2) - 0.5) * 10;
      if (lx < -size * 0.075 && Math.abs(ly - fBend) < 3.6) {
        tiles[idx] = BIOME.WATER;
      }
    }
  }

  const ridgeCenter = toWorld(size * 0.145, -lobeOff * 1.08);
  clearArea(tiles, size, ridgeCenter.x, ridgeCenter.y, 8.2, BIOME.HIGHLANDS);
  for (let a = 0; a < 14; a++) {
    const ang = (a / 14) * Math.PI * 2;
    const rx = Math.round(ridgeCenter.x + Math.cos(ang) * 8.2);
    const ry = Math.round(ridgeCenter.y + Math.sin(ang) * 8.2);
    clearArea(tiles, size, rx, ry, 1.1, a === 5 || a === 6 ? BIOME.CLIFF_LEDGE : BIOME.CHASM);
  }

  const spawnPt = toWorld(-2, lobeOff * 1.05);
  const hearthPortalPt = toWorld(-6, -lobeOff * 1.18);
  const springSouth = toWorld(9, lobeOff * 0.72);
  const springMid = toWorld(8, 2);
  const springNorth = toWorld(-14, -lobeOff * 0.65);

  for (const sp of [springSouth, springMid, springNorth]) {
    clearArea(tiles, size, sp.x, sp.y, 4.4, BIOME.TUNDRA);
    clearArea(tiles, size, sp.x, sp.y, 2.7, BIOME.HOT_SPRING);
  }

  clearArea(tiles, size, spawnPt.x, spawnPt.y, 6.0, BIOME.TAIGA);
  clearArea(tiles, size, hearthPortalPt.x, hearthPortalPt.y, 5.5, BIOME.TUNDRA);

  const portals: Portal[] = [
    {
      id: 'arrival-rime',
      tx: spawnPt.x,
      ty: spawnPt.y,
      targetIslandId: 'amber_atoll',
      repaired: true,
      isArrival: true,
      label: 'Amber Atoll Portal',
      cost: null
    },
    {
      id: 'portal-hearth',
      tx: hearthPortalPt.x,
      ty: hearthPortalPt.y,
      targetIslandId: 'hearth_isle',
      repaired: false,
      isArrival: false,
      label: 'Hearth Isle Portal',
      cost: {
        [RESOURCE.WOOD]: 8,
        [RESOURCE.MOSS]: 6,
        [RESOURCE.CRYSTAL]: 3
      }
    }
  ];

  const cave1Pt = toWorld(-16, lobeOff * 0.85);
  clearArea(tiles, size, cave1Pt.x, cave1Pt.y, 3.6, BIOME.TAIGA);
  clearArea(tiles, size, ridgeCenter.x, ridgeCenter.y, 3.0, BIOME.HIGHLANDS);

  const entrances: DungeonEntrance[] = [
    {
      id: 'rc-t2-1',
      tier: 2,
      name: 'Frost Grotto',
      tx: cave1Pt.x,
      ty: cave1Pt.y,
      biome: BIOME.TAIGA
    },
    {
      id: 'rc-t3-1',
      tier: 3,
      name: 'Rime Spire',
      tx: ridgeCenter.x,
      ty: ridgeCenter.y,
      biome: BIOME.HIGHLANDS
    }
  ];

  const bridgeTiles = new Set<number>();
  const scratch: BfsScratch = { queueX: new Int16Array(total), queueY: new Int16Array(total) };
  const reach0 = bfsReachable(tiles, bridgeTiles, spawnPt.x, spawnPt.y, {}, size, scratch);
  let carved0 = false;
  for (const pt of [hearthPortalPt, cave1Pt, springSouth, springMid, springNorth]) {
    if (!reach0[tileIndex(pt.x, pt.y, size)]) {
      carvePath(tiles, spawnPt.x, spawnPt.y, pt.x, pt.y, BIOME.MIST_BOG, rng, 2, size, spawnPt.x, spawnPt.y);
      carved0 = true;
    }
  }
  if (carved0) {
    bfsReachable(tiles, bridgeTiles, spawnPt.x, spawnPt.y, {}, size, { ...scratch, visited: reach0 });
  }

  const reachGloves = bfsReachable(tiles, bridgeTiles, spawnPt.x, spawnPt.y, { wall_gloves: true }, size, scratch);
  if (!reachGloves[tileIndex(ridgeCenter.x, ridgeCenter.y, size)]) {
    carvePath(tiles, springMid.x, springMid.y, ridgeCenter.x, ridgeCenter.y, BIOME.CLIFF_LEDGE, rng, 1, size, spawnPt.x, spawnPt.y);
  }

  const occupied = new Set<number>();
  for (const p of portals) {
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        if (inBounds(p.tx + ox, p.ty + oy, size)) occupied.add(tileIndex(p.tx + ox, p.ty + oy, size));
      }
    }
  }
  for (const e of entrances) {
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (inBounds(e.tx + ox, e.ty + oy, size)) occupied.add(tileIndex(e.tx + ox, e.ty + oy, size));
      }
    }
  }

  const shrineRime = generateShrine(
    tiles,
    size,
    reach0,
    rng,
    'shrine-rime',
    BIOME.TUNDRA,
    2,
    [springNorth, springMid, cave1Pt],
    occupied,
    { [RESOURCE.CRYSTAL]: 3, [RESOURCE.MOSS]: 4, [RESOURCE.ECHO_CRYSTAL]: 1 },
    entrances,
    spawnPt.x,
    spawnPt.y
  );
  const shrines: ChimeShrine[] = shrineRime ? [shrineRime] : [];

  const nodes: WorldNode[] = [];
  let seq = 1;
  function tryAdd(tx: number, ty: number, type: ResourceId, amount = 1): boolean {
    if (!inBounds(tx, ty, size)) return false;
    const idx = tileIndex(tx, ty, size);
    if (occupied.has(idx)) return false;
    const b = tiles[idx];
    if (b !== BIOME.TAIGA && b !== BIOME.TUNDRA && b !== BIOME.MIST_BOG && b !== BIOME.HIGHLANDS) return false;
    occupied.add(idx);
    nodes.push({
      id: `rc-n-${seq++}`,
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

  for (let ty = 3; ty < size - 3; ty++) {
    for (let tx = 3; tx < size - 3; tx++) {
      const idx = tileIndex(tx, ty, size);
      if (occupied.has(idx)) continue;
      const b = tiles[idx];
      const r = rng();
      if (b === BIOME.TAIGA) {
        if (r < 0.044) tryAdd(tx, ty, RESOURCE.WOOD, 2);
        else if (r < 0.064) tryAdd(tx, ty, RESOURCE.BERRY, 2);
        else if (r < 0.080) tryAdd(tx, ty, RESOURCE.FIBER, 1);
        else if (r < 0.092) tryAdd(tx, ty, RESOURCE.STONE, 1);
      } else if (b === BIOME.MIST_BOG) {
        if (r < 0.042) tryAdd(tx, ty, RESOURCE.MOSS, 2);
        else if (r < 0.068) tryAdd(tx, ty, RESOURCE.FIBER, 2);
        else if (r < 0.085) tryAdd(tx, ty, RESOURCE.WOOD, 2);
        else if (r < 0.095) tryAdd(tx, ty, RESOURCE.BERRY, 1);
      } else if (b === BIOME.TUNDRA || b === BIOME.HIGHLANDS) {
        if (r < 0.036) tryAdd(tx, ty, RESOURCE.CRYSTAL, 1);
        else if (r < 0.064) tryAdd(tx, ty, RESOURCE.STONE, 2);
        else if (r < 0.080) tryAdd(tx, ty, RESOURCE.WOOD, 1);
      }
    }
  }

  const wisps: OverworldWisp[] = [];
  for (let i = 0; i < 8; i++) {
    const kind = i < 2 ? 'guide' : 'ember';
    let wx = (spawnPt.x + 3) * OW_TILE;
    let wy = (spawnPt.y - 3) * OW_TILE;
    for (let tries = 0; tries < 90; tries++) {
      const tx = randInt(rng, 10, size - 11);
      const ty = randInt(rng, 10, size - 11);
      if (reach0[tileIndex(tx, ty, size)] && Math.hypot(tx - spawnPt.x, ty - spawnPt.y) > 5) {
        wx = (tx + 0.5) * OW_TILE;
        wy = (ty + 0.5) * OW_TILE;
        break;
      }
    }
    wisps.push({
      id: `rc-wisp-${i + 1}`,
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

  revealInitialFog(discovered, size, spawnPt.x, spawnPt.y, 12);

  return {
    seed,
    seedNum,
    size,
    islandId: def.id,
    islandName: def.name,
    climate: def.climate,
    portals,
    tiles,
    tileVar,
    discovered,
    spawn: { tx: spawnPt.x, ty: spawnPt.y },
    entrances,
    structures: [],
    nodes,
    nodeAt: finalizeNodeMap(nodes, size),
    depletedNodes: new Set(),
    dirtyMapTiles: [],
    mapFullDirty: true,
    shrines,
    wisps,
    bridgeTiles,
    droppedSatchels: [],
    isleCenters: []
  };
}

export function generateIsland(
  worldSeed: string = 'hearth-1',
  islandId: IslandId = 'hearth_isle',
  opts: { size?: number } = {}
): WorldState {
  if (islandId === 'amber_atoll') return generateAmberAtoll(worldSeed, opts);
  if (islandId === 'rime_crag') return generateRimeCrag(worldSeed, opts);
  const world = generateOverworld(worldSeed, opts);
  return placeHearthIslePortal(world);
}

export function getIslandReachabilityReport(world: WorldState): ReachabilityReport {
  return getWorldReachabilityReport(world);
}
