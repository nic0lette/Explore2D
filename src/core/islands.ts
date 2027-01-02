/**
 * Connected 3-island archipelago generator for Explore2D.
 * Keeps Hearth Isle (96x96) bit-for-bit identical for base terrain/caves/shrines
 * by placing its Ancient Portal using a separate deterministic sub-RNG, while
 * generating two distinct larger climate islands on demand:
 *   - Amber Atoll (144x144, hot crescent desert atoll & oases)
 *   - Rime Crag   (160x160, cold/wet twin-lobe glacial fjord & hot springs)
 */

import { BIOME, RESOURCE } from './constants.ts';
import { createNoise2D, hashSeed, mulberry32, randRange } from './prng.ts';
import { placeIslandStoryPois } from './storyEngine.ts';
import type {
  BfsScratch,
  BiomeId,
  ChimeShrine,
  DungeonEntrance,
  IslandDef,
  IslandId,
  Portal,
  WorldNode,
  WorldState
} from './types.ts';
import { bfsReachable, carvePath, generateOverworld, inBounds, tileIndex } from './worldGen.ts';
import {
  clearArea,
  createNodeAdder,
  finalizeNodeMap,
  markOccupiedRect,
  placeIslandShrine,
  removeNodesNear,
  revealInitialFog,
  spawnBoxWisps
} from './worldGenHelpers.ts';

export const ISLAND_ORDER: IslandId[] = ['hearth_isle', 'amber_atoll', 'rime_crag'];

export const ISLAND_DEFS: Record<IslandId, IslandDef> = {
  hearth_isle: {
    id: 'hearth_isle',
    nameKey: 'island.hearth_isle.name',
    shortNameKey: 'island.hearth_isle.short',
    climate: 'temperate',
    climateKey: 'climate.temperate',
    size: 96,
    accent: '#86ba6d',
    taglineKey: 'island.hearth_isle.tagline',
    unlockHintKey: 'island.hearth_isle.unlockHint'
  },
  amber_atoll: {
    id: 'amber_atoll',
    nameKey: 'island.amber_atoll.name',
    shortNameKey: 'island.amber_atoll.short',
    climate: 'hot',
    climateKey: 'climate.hot',
    size: 144,
    accent: '#f0a83f',
    taglineKey: 'island.amber_atoll.tagline',
    unlockHintKey: 'island.amber_atoll.unlockHint'
  },
  rime_crag: {
    id: 'rime_crag',
    nameKey: 'island.rime_crag.name',
    shortNameKey: 'island.rime_crag.short',
    climate: 'cold',
    climateKey: 'climate.cold',
    size: 160,
    accent: '#86c8ff',
    taglineKey: 'island.rime_crag.tagline',
    unlockHintKey: 'island.rime_crag.unlockHint'
  }
};

function placeHearthIslePortal(world: WorldState): WorldState {
  const size = world.size;
  const rng = mulberry32(world.seedNum ^ 0x4a5b6c7d);
  const reach0 = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, {}, size);

  const isPortalLandingSafe = (tx: number, ty: number): boolean => {
    for (let oy = -1; oy <= 2; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = tx + ox;
        const cy = ty + oy;
        if (!inBounds(cx, cy, size)) return false;
        const cIdx = tileIndex(cx, cy, size);
        if (!reach0[cIdx]) return false;
        const b = world.tiles[cIdx];
        if (b === BIOME.WATER || b === BIOME.CHASM || b === BIOME.WIND_CHASM || b === BIOME.CLIFF_LEDGE) {
          return false;
        }
      }
    }
    return true;
  };

  let chosen: { tx: number; ty: number } | null = null;
  for (let tries = 0; tries < 360 && !chosen; tries++) {
    const ang = rng() * Math.PI * 2;
    const dist = randRange(rng, 10, 17);
    const tx = Math.round(world.spawn.tx + Math.cos(ang) * dist);
    const ty = Math.round(world.spawn.ty + Math.sin(ang) * dist);
    if (!inBounds(tx, ty, size) || tx < 4 || ty < 4 || tx > size - 5 || ty > size - 6) continue;
    const idx = tileIndex(tx, ty, size);
    if (!reach0[idx]) continue;
    const b = world.tiles[idx];
    if (b !== BIOME.MEADOW && b !== BIOME.GROVE) continue;
    if (!isPortalLandingSafe(tx, ty)) continue;
    if (Math.hypot(tx - world.spawn.tx, ty - world.spawn.ty) < 6) continue;
    if (world.entrances.some((e) => Math.hypot(e.tx - tx, e.ty - ty) < 4)) continue;
    if ((world.shrines || []).some((sh) => sh.stones.some((st) => Math.hypot(st.tx - tx, st.ty - ty) < 3)))
      continue;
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
      if (inBounds(fx, fy, size) && inBounds(fx, fy + 2, size)) {
        for (let oy = -1; oy <= 2; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const cx = fx + ox;
            const cy = fy + oy;
            if (inBounds(cx, cy, size)) world.tiles[tileIndex(cx, cy, size)] = BIOME.MEADOW;
          }
        }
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
  world.islandNameKey = ISLAND_DEFS.hearth_isle.nameKey;
  world.climate = ISLAND_DEFS.hearth_isle.climate;
  world.portals = [
    {
      id: 'portal-amber',
      tx: chosen.tx,
      ty: chosen.ty,
      targetIslandId: 'amber_atoll',
      repaired: false,
      isArrival: false,
      labelKey: 'portal.amber_atoll',
      cost: {
        [RESOURCE.WOOD]: 6,
        [RESOURCE.STONE]: 4,
        [RESOURCE.BERRY]: 3
      }
    }
  ];
  return world;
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
  // Oasis rim points are standable BIOME.OASIS tiles (NOT the water pool center!)
  const oasisRimTargets = oasisAngles.map((a) => {
    const rOuter = Math.max(0, ringR - 4.0);
    return toWorld(Math.cos(a) * rOuter, Math.sin(a) * rOuter);
  });

  // Connect oasis 0 and oasis 2 via a gently curved rotated sandbar without paving over oasis water pools
  const startLocal = { lx: Math.cos(oasisAngles[0]) * ringR, ly: Math.sin(oasisAngles[0]) * ringR };
  const endLocal = { lx: Math.cos(oasisAngles[2]) * ringR, ly: Math.sin(oasisAngles[2]) * ringR };
  for (let s = 0; s <= 24; s++) {
    const f = s / 24;
    const lx = startLocal.lx + (endLocal.lx - startLocal.lx) * f + Math.sin(f * Math.PI) * (-size * 0.06);
    const ly = startLocal.ly + (endLocal.ly - startLocal.ly) * f;
    const pt = toWorld(lx, ly);
    if (oasisCenters.some((oc) => Math.hypot(oc.x - pt.x, oc.y - pt.y) < 4.5)) continue;
    clearArea(tiles, size, pt.x, pt.y, 2.1, BIOME.DUNES);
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
      labelKey: 'portal.hearth_isle',
      cost: null
    },
    {
      id: 'portal-rime',
      tx: rimePortalPt.x,
      ty: rimePortalPt.y,
      targetIslandId: 'rime_crag',
      repaired: false,
      isArrival: false,
      labelKey: 'portal.rime_crag',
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
      nameKey: 'cave.sunlit_burrow',
      tx: cave1Pt.x,
      ty: cave1Pt.y,
      biome: BIOME.DUNES
    },
    {
      id: 'aa-t2-1',
      tier: 2,
      nameKey: 'cave.amber_grotto',
      tx: cave2Pt.x,
      ty: cave2Pt.y,
      biome: BIOME.CANYON
    }
  ];

  const bridgeTiles = new Set<number>();
  const scratch: BfsScratch = { queueX: new Int16Array(total), queueY: new Int16Array(total) };
  const reach0 = bfsReachable(tiles, bridgeTiles, spawnPt.x, spawnPt.y, {}, size, scratch);
  let carved = false;
  for (const pt of [rimePortalPt, cave1Pt, cave2Pt, ...oasisRimTargets]) {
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
    markOccupiedRect(occupied, size, p.tx, p.ty, 2);
  }
  for (const e of entrances) {
    markOccupiedRect(occupied, size, e.tx, e.ty, 1);
  }

  const shrineAmber = placeIslandShrine(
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
  const tryAdd = createNodeAdder(
    tiles,
    size,
    occupied,
    nodes,
    rng,
    'aa-n-',
    new Set<BiomeId>([BIOME.DUNES, BIOME.CANYON, BIOME.OASIS])
  );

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

  const wisps = spawnBoxWisps({
    idPrefix: 'aa-wisp-',
    count: 8,
    guideCount: 2,
    spawnPt,
    fallbackOffset: { x: 4, y: -3 },
    reach: reach0,
    size,
    rng
  });

  revealInitialFog(discovered, size, spawnPt.x, spawnPt.y, 12);

  return {
    seed,
    seedNum,
    size,
    islandId: def.id,
    islandNameKey: def.nameKey,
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
    isleCenters: [],
    npcs: [],
    lorePois: []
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
  const ridgeR = Math.max(7.2, size * 0.052);
  const moatInner = ridgeR - 1.2;
  const moatOuter = ridgeR + 1.4;
  const moatBound = Math.ceil(moatOuter + 1);
  clearArea(tiles, size, ridgeCenter.x, ridgeCenter.y, moatOuter, BIOME.HIGHLANDS);
  // Stamp a continuous gap-free CHASM ring with one CLIFF_LEDGE approach arc (requires wall_gloves)
  const entryAng = Math.PI * 0.78;
  for (let oy = -moatBound; oy <= moatBound; oy++) {
    for (let ox = -moatBound; ox <= moatBound; ox++) {
      const tx = ridgeCenter.x + ox;
      const ty = ridgeCenter.y + oy;
      if (!inBounds(tx, ty, size)) continue;
      const d = Math.hypot(ox, oy);
      if (d < moatInner || d > moatOuter) continue;
      const ang = Math.atan2(oy, ox);
      let diff = ang - entryAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      tiles[tileIndex(tx, ty, size)] = Math.abs(diff) <= 0.42 ? BIOME.CLIFF_LEDGE : BIOME.CHASM;
    }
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
      labelKey: 'portal.amber_atoll',
      cost: null
    },
    {
      id: 'portal-hearth',
      tx: hearthPortalPt.x,
      ty: hearthPortalPt.y,
      targetIslandId: 'hearth_isle',
      repaired: false,
      isArrival: false,
      labelKey: 'portal.hearth_isle',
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
      nameKey: 'cave.frost_grotto',
      tx: cave1Pt.x,
      ty: cave1Pt.y,
      biome: BIOME.TAIGA
    },
    {
      id: 'rc-t3-1',
      tier: 3,
      nameKey: 'cave.rime_spire',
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

  const reachGloves = bfsReachable(
    tiles,
    bridgeTiles,
    spawnPt.x,
    spawnPt.y,
    { wall_gloves: true },
    size,
    scratch
  );
  if (!reachGloves[tileIndex(ridgeCenter.x, ridgeCenter.y, size)]) {
    carvePath(
      tiles,
      springMid.x,
      springMid.y,
      ridgeCenter.x,
      ridgeCenter.y,
      BIOME.CLIFF_LEDGE,
      rng,
      1,
      size,
      spawnPt.x,
      spawnPt.y
    );
  }

  const occupied = new Set<number>();
  for (const p of portals) {
    markOccupiedRect(occupied, size, p.tx, p.ty, 2);
  }
  for (const e of entrances) {
    markOccupiedRect(occupied, size, e.tx, e.ty, 1);
  }

  const shrineRime = placeIslandShrine(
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
  const tryAdd = createNodeAdder(
    tiles,
    size,
    occupied,
    nodes,
    rng,
    'rc-n-',
    new Set<BiomeId>([BIOME.TAIGA, BIOME.TUNDRA, BIOME.MIST_BOG, BIOME.HIGHLANDS])
  );

  for (let ty = 3; ty < size - 3; ty++) {
    for (let tx = 3; tx < size - 3; tx++) {
      const idx = tileIndex(tx, ty, size);
      if (occupied.has(idx)) continue;
      const b = tiles[idx];
      const r = rng();
      if (b === BIOME.TAIGA) {
        if (r < 0.044) tryAdd(tx, ty, RESOURCE.WOOD, 2);
        else if (r < 0.064) tryAdd(tx, ty, RESOURCE.BERRY, 2);
        else if (r < 0.08) tryAdd(tx, ty, RESOURCE.FIBER, 1);
        else if (r < 0.092) tryAdd(tx, ty, RESOURCE.STONE, 1);
      } else if (b === BIOME.MIST_BOG) {
        if (r < 0.042) tryAdd(tx, ty, RESOURCE.MOSS, 2);
        else if (r < 0.068) tryAdd(tx, ty, RESOURCE.FIBER, 2);
        else if (r < 0.085) tryAdd(tx, ty, RESOURCE.WOOD, 2);
        else if (r < 0.095) tryAdd(tx, ty, RESOURCE.BERRY, 1);
      } else if (b === BIOME.TUNDRA || b === BIOME.HIGHLANDS) {
        if (r < 0.036) tryAdd(tx, ty, RESOURCE.CRYSTAL, 1);
        else if (r < 0.064) tryAdd(tx, ty, RESOURCE.STONE, 2);
        else if (r < 0.08) tryAdd(tx, ty, RESOURCE.WOOD, 1);
      }
    }
  }

  const wisps = spawnBoxWisps({
    idPrefix: 'rc-wisp-',
    count: 8,
    guideCount: 2,
    spawnPt,
    fallbackOffset: { x: 3, y: -3 },
    reach: reach0,
    size,
    rng
  });

  revealInitialFog(discovered, size, spawnPt.x, spawnPt.y, 12);

  return {
    seed,
    seedNum,
    size,
    islandId: def.id,
    islandNameKey: def.nameKey,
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
    isleCenters: [],
    npcs: [],
    lorePois: []
  };
}

const ISLAND_GENERATORS: Record<IslandId, (seed: string, opts: { size?: number }) => WorldState> = {
  hearth_isle: (worldSeed, opts) => placeHearthIslePortal(generateOverworld(worldSeed, opts)),
  amber_atoll: generateAmberAtoll,
  rime_crag: generateRimeCrag
};

export function generateIsland(
  worldSeed: string = 'hearth-1',
  islandId: IslandId = 'hearth_isle',
  opts: { size?: number } = {}
): WorldState {
  const generator = ISLAND_GENERATORS[islandId] ?? ISLAND_GENERATORS.hearth_isle;
  const world = generator(worldSeed, opts);
  placeIslandStoryPois(world);
  return world;
}
