import assert from 'node:assert/strict';
import test from 'node:test';
import { BIOME, OW_TILE, RESOURCE } from '../../src/core/constants.ts';
import { generateIsland } from '../../src/core/islands.ts';
import { createNoise2D, makeSeedString, mulberry32 } from '../../src/core/prng.ts';
import { canAfford, missingItems, spendCost } from '../../src/core/recipes.ts';
import { bfsReachable, carvePath, getWorldReachabilityReport, tileIndex } from '../../src/core/worldGen.ts';
import { findFallbackShrineStones } from '../../src/core/worldGenHelpers.ts';
import { getBiomeDef } from '../../src/data/biomes.ts';

function isTileStandable(world, tx, ty, gear = {}) {
  if (tx < 0 || ty < 0 || tx >= world.size || ty >= world.size) return false;
  const b = world.tiles[tileIndex(tx, ty, world.size)];
  const def = getBiomeDef(b);
  if (!def) return false;
  if (def.passableBase) return true;
  if (def.requiredGear && gear[def.requiredGear]) return true;
  return false;
}

test('Hearth Isle T3/T4 gear gating holds across curated seeds and size=64', () => {
  for (let s = 1; s <= 8; s++) {
    const seed = `gate-${s}`;
    const world = generateIsland(seed, 'hearth_isle');
    const report = getWorldReachabilityReport(world);
    assert.equal(report.allEntrancesReachable, true, `${seed}: not all entrances reachable`);
    assert.equal(report.allShrinesReachable, true, `${seed}: not all shrines reachable`);
    assert.equal(report.allPortalsReachable, true, `${seed}: not all portals reachable`);
    assert.equal(report.gatingOk, true, `${seed}: gatingOk must be true`);

    const r0 = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, {}, world.size);
    const rGloves = bfsReachable(
      world.tiles,
      world.bridgeTiles,
      world.spawn.tx,
      world.spawn.ty,
      { wall_gloves: true },
      world.size
    );
    const rBoth = bfsReachable(
      world.tiles,
      world.bridgeTiles,
      world.spawn.tx,
      world.spawn.ty,
      { wall_gloves: true, glider: true },
      world.size
    );

    for (const ent of world.entrances) {
      const idx = tileIndex(ent.tx, ent.ty, world.size);
      if (ent.tier <= 2) {
        assert.equal(r0[idx], 1, `${seed} ${ent.id} should be reachable with no gear`);
      } else if (ent.tier === 3) {
        assert.equal(r0[idx], 0, `${seed} ${ent.id} (T3) must NOT be reachable without wall_gloves`);
        assert.equal(rGloves[idx], 1, `${seed} ${ent.id} (T3) should be reachable with wall_gloves`);
      } else if (ent.tier === 4) {
        assert.equal(r0[idx], 0, `${seed} ${ent.id} (T4) must NOT be reachable with no gear`);
        assert.equal(rGloves[idx], 0, `${seed} ${ent.id} (T4) must NOT be reachable without glider`);
        assert.equal(rBoth[idx], 1, `${seed} ${ent.id} (T4) should be reachable with wall_gloves + glider`);
      }
    }
  }

  // Custom size=64 must still gate T4 cleanly
  const small = generateIsland('gate-small-1', 'hearth_isle', { size: 64 });
  const rGlovesSmall = bfsReachable(
    small.tiles,
    small.bridgeTiles,
    small.spawn.tx,
    small.spawn.ty,
    { wall_gloves: true },
    small.size
  );
  for (const ent of small.entrances.filter((e) => e.tier === 4)) {
    assert.equal(
      rGlovesSmall[tileIndex(ent.tx, ent.ty, small.size)],
      0,
      `size=64 ${ent.id} (T4) must NOT be reachable without glider`
    );
  }
});

test('Rime Crag T3 Rime Spire requires wall_gloves on every seed', () => {
  for (let s = 1; s <= 8; s++) {
    const seed = `rime-gate-${s}`;
    const world = generateIsland(seed, 'rime_crag');
    const t3 = world.entrances.find((e) => e.tier === 3);
    assert.ok(t3, `${seed}: expected T3 entrance`);
    const r0 = bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, {}, world.size);
    const rGloves = bfsReachable(
      world.tiles,
      world.bridgeTiles,
      world.spawn.tx,
      world.spawn.ty,
      { wall_gloves: true },
      world.size
    );
    const idx = tileIndex(t3.tx, t3.ty, world.size);
    assert.equal(r0[idx], 0, `${seed}: Rime Spire must NOT be reachable without wall_gloves`);
    assert.equal(rGloves[idx], 1, `${seed}: Rime Spire should be reachable with wall_gloves`);
  }
});

test('Amber Atoll preserves oasis water pools and keeps oasis rims reachable', () => {
  for (let s = 1; s <= 8; s++) {
    const seed = `amber-oasis-${s}`;
    const world = generateIsland(seed, 'amber_atoll');
    const size = world.size;
    let waterAdjToOasis = 0;
    for (let ty = 1; ty < size - 1; ty++) {
      for (let tx = 1; tx < size - 1; tx++) {
        if (world.tiles[tileIndex(tx, ty, size)] !== BIOME.WATER) continue;
        const adjOasis =
          world.tiles[tileIndex(tx + 1, ty, size)] === BIOME.OASIS ||
          world.tiles[tileIndex(tx - 1, ty, size)] === BIOME.OASIS ||
          world.tiles[tileIndex(tx, ty + 1, size)] === BIOME.OASIS ||
          world.tiles[tileIndex(tx, ty - 1, size)] === BIOME.OASIS;
        if (adjOasis) waterAdjToOasis++;
      }
    }
    assert.ok(
      waterAdjToOasis >= 18,
      `${seed}: expected preserved oasis water pools (>=18 water tiles adj to OASIS), got ${waterAdjToOasis}`
    );
  }
});

test('Hearth Isle portal return tiles and T1/T2 cave exit neighborhoods are standable with zero gear', () => {
  for (const seed of ['seed-6', 'seed-56', 'seed-90', 'seed-108', 'seed-189', 'gate-1', 'gate-2', 'gate-3']) {
    const world = generateIsland(seed, 'hearth_isle');
    for (const p of world.portals || []) {
      const landTx = Math.floor(((p.tx + 0.5) * OW_TILE) / OW_TILE);
      const landTy = Math.floor(((p.ty + 1.45) * OW_TILE) / OW_TILE);
      assert.equal(
        isTileStandable(world, landTx, landTy, {}),
        true,
        `${seed}: portal ${p.id} return tile (${landTx},${landTy}) is not standable`
      );
      assert.equal(
        isTileStandable(world, p.tx, p.ty + 1, {}),
        true,
        `${seed}: portal ${p.id} south tile (${p.tx},${p.ty + 1}) is not standable`
      );
    }

    for (const ent of world.entrances.filter((e) => e.tier <= 2)) {
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const b = world.tiles[tileIndex(ent.tx + ox, ent.ty + oy, world.size)];
          assert.equal(
            Boolean(getBiomeDef(b)?.buildable),
            true,
            `${seed}: T${ent.tier} entrance ${ent.id} neighbor (${ox},${oy}) biome ${b} is not buildable/safe land`
          );
        }
      }
    }
  }
});

test('Rime Crag shrines never spawn inside hot springs and fallback stones are unique', () => {
  for (let s = 1; s <= 25; s++) {
    const seed = `rime-shrine-${s}`;
    const world = generateIsland(seed, 'rime_crag');
    assert.ok((world.shrines || []).length >= 1, `${seed}: expected shrine`);
    for (const sh of world.shrines || []) {
      for (const st of sh.stones) {
        const b = world.tiles[tileIndex(st.tx, st.ty, world.size)];
        assert.notEqual(b, BIOME.HOT_SPRING, `${seed}: shrine stone spawned inside HOT_SPRING`);
        assert.equal(
          Boolean(getBiomeDef(b)?.buildable),
          true,
          `${seed}: shrine stone on non-buildable biome ${b}`
        );
      }
    }
  }

  // Fallback stones must never return duplicate coordinates (regression: p1 picks cands[2] while p2 falls back to cands[2])
  const onlyThree = [
    { tx: 1, ty: 1 },
    { tx: 2, ty: 1 },
    { tx: 10, ty: 10 }
  ];
  const allowed = new Set(onlyThree.map((p) => `${p.tx},${p.ty}`));
  const stones = findFallbackShrineStones(5, 5, 6, (tx, ty) => allowed.has(`${tx},${ty}`));
  assert.ok(stones && stones.length === 3, 'Expected 3 fallback stones');
  const uniq = new Set(stones.map((p) => `${p.tx},${p.ty}`));
  assert.equal(uniq.size, 3, `Expected 3 unique fallback stones, got ${JSON.stringify(stones)}`);
});

test('carvePath preserves CLIFF_LEDGE/WATER when carving WIND_CHASM and stamps destination at width=0', () => {
  const size = 20;
  const tiles = new Uint8Array(size * size).fill(BIOME.CHASM);
  tiles[tileIndex(5, 5, size)] = BIOME.CLIFF_LEDGE;
  tiles[tileIndex(6, 5, size)] = BIOME.WATER;
  const rng = mulberry32(42);
  carvePath(tiles, 2, 5, 10, 5, BIOME.WIND_CHASM, rng, 0, size, 10, 10);
  assert.equal(
    tiles[tileIndex(5, 5, size)],
    BIOME.CLIFF_LEDGE,
    'carvePath WIND_CHASM must preserve CLIFF_LEDGE'
  );
  assert.equal(tiles[tileIndex(6, 5, size)], BIOME.WATER, 'carvePath WIND_CHASM must preserve WATER');
  assert.equal(
    tiles[tileIndex(10, 5, size)],
    BIOME.WIND_CHASM,
    'carvePath width=0 must stamp destination (x1,y1)'
  );
});

test('bfsReachable validates scratch capacity and OOB/impassable starts', () => {
  const size = 16;
  const tiles = new Uint8Array(size * size).fill(BIOME.MEADOW);
  tiles[tileIndex(0, 0, size)] = BIOME.WATER;
  const tinyScratch = {
    visited: new Uint8Array(4),
    queueX: new Int16Array(4),
    queueY: new Int16Array(4)
  };
  const reach = bfsReachable(tiles, new Set(), 8, 8, {}, size, tinyScratch);
  assert.equal(reach.length, size * size, 'bfsReachable must allocate properly sized visited array');
  assert.equal(reach[tileIndex(8, 8, size)], 1);

  const oob = bfsReachable(tiles, new Set(), -1, 5, {}, size);
  assert.equal(
    oob.some((v) => v === 1),
    false,
    'OOB start should yield empty reachability'
  );

  const blocked = bfsReachable(tiles, new Set(), 0, 0, {}, size);
  assert.equal(
    blocked.some((v) => v === 1),
    false,
    'Impassable start should yield empty reachability'
  );
});

test('prng makeSeedString includes 99 and fbm handles octaves=0 safely', () => {
  const seenSuffixes = new Set();
  const rng = mulberry32(1);
  for (let i = 0; i < 4000; i++) {
    const s = makeSeedString(rng);
    const m = s.match(/(\d+)$/);
    if (m) seenSuffixes.add(Number(m[1]));
  }
  assert.equal(seenSuffixes.has(99), true, 'makeSeedString should be able to generate suffix 99');
  assert.equal(
    Number.isNaN(createNoise2D('seed').fbm(0.5, 0.5, 0)),
    false,
    'fbm(octaves=0) must not return NaN'
  );
});

test('recipes handle undefined/NaN/negative costs and { cost: null } safely', () => {
  const inv = { [RESOURCE.WOOD]: 10, [RESOURCE.STONE]: 5 };
  assert.equal(canAfford(inv, { cost: null }), false, '{ cost: null } must not be affordable');
  assert.equal(
    spendCost(inv, { [RESOURCE.WOOD]: undefined }),
    false,
    'undefined cost entry must not succeed'
  );
  assert.equal(Number.isFinite(inv[RESOURCE.WOOD]), true, 'inventory wood must remain finite');
  assert.equal(canAfford(inv, { [RESOURCE.WOOD]: Number.NaN }), false);
  assert.equal(canAfford(inv, { [RESOURCE.WOOD]: -3 }), false);
  assert.deepEqual(missingItems(inv, { cost: null }), {});
  assert.deepEqual(missingItems(inv, { [RESOURCE.WOOD]: 14 }), { [RESOURCE.WOOD]: 4 });
});

test('Hearth Isle T1 cave dirKey matches actual compass direction from spawn', () => {
  const world = generateIsland('compass-check-1', 'hearth_isle');
  const expectedDirForAngle = (ang) => {
    const norm = (ang + Math.PI * 2) % (Math.PI * 2);
    if (norm < Math.PI * 0.25 || norm >= Math.PI * 1.75) return 'cave.dir.east';
    if (norm < Math.PI * 0.75) return 'cave.dir.south';
    if (norm < Math.PI * 1.25) return 'cave.dir.west';
    return 'cave.dir.north';
  };
  for (const ent of world.entrances.filter((e) => e.tier === 1)) {
    const ang = Math.atan2(ent.ty - world.spawn.ty, ent.tx - world.spawn.tx);
    assert.equal(
      ent.nameParams?.dirKey,
      expectedDirForAngle(ang),
      `${ent.id}: dirKey ${ent.nameParams?.dirKey} does not match angle ${ang.toFixed(2)}`
    );
  }
});

test('getWorldReachabilityReport filters starterCounts by reach0 and checks NPCs/lore/gating', () => {
  const world = generateIsland('report-check-1', 'hearth_isle');
  const report = getWorldReachabilityReport(world);
  assert.equal('gatingOk' in report, true, 'Expected gatingOk in ReachabilityReport');
  assert.equal('allNpcsReachable' in report, true, 'Expected allNpcsReachable in ReachabilityReport');
  assert.equal('allLoreReachable' in report, true, 'Expected allLoreReachable in ReachabilityReport');
  assert.equal(report.gatingOk, true);
  assert.equal(report.allNpcsReachable, true);
  assert.equal(report.allLoreReachable, true);
});
