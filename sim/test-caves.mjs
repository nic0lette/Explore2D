import assert from 'node:assert/strict';
import { generateDriftCave, stepDriftCave } from '../src/core/driftDungeon.ts';
import {
  createGameState,
  stepGame,
  triggerAction,
  upgradeHearth,
  enterDungeonInstant,
  exitDungeonInstant,
  repairPortal,
  travelToIsland,
  serializeState,
  deserializeState
} from '../src/core/gameState.ts';
import { stepOverworld, gatherNode } from '../src/core/overworldSim.ts';
import { generateOverworld, getWorldReachabilityReport } from '../src/core/worldGen.ts';
import { generateIsland, ISLAND_ORDER } from '../src/core/islands.ts';
import { OW_PLAYER, OW_TILE, SURVIVAL, BIOME, RESOURCE, STRUCTURE } from '../src/core/constants.ts';

let passed = 0;
function test(name, fn) {
  fn();
  console.log(`  PASS  ${name}`);
  passed++;
}

console.log('Running Lantern Drift cave & state tests...');

test('Lantern Drift generates valid winding caverns across 50 seeds & all 4 tiers', () => {
  for (let s = 1; s <= 50; s++) {
    for (let tier = 1; tier <= 4; tier++) {
      const cave = generateDriftCave(`drift-seed-${s}`, `t${tier}-1`, tier);
      assert.ok(cave.currents.length >= 4, 'Expected wind currents');
      assert.ok(cave.spores.length >= 4, 'Expected bouncy spore pads');
      assert.ok(cave.chimes.length >= 6, 'Expected chime motes');
      assert.ok(cave.gates.length === 1, 'Expected crystal bell gate');
      assert.ok(cave.relicPos.y > cave.gates[0].y, 'Expected relic behind gate');
    }
  }
});

test('Lantern Drift glides smoothly with buoyant physics and zero NaNs', () => {
  const state = createGameState({ seed: 'drift-test' });
  const ent = state.world.entrances.find((e) => e.tier === 2);
  enterDungeonInstant(state, ent, []);
  const cave = state.activeDungeon;
  const startY = cave.player.y;
  const events = [];
  for (let i = 0; i < 90; i++) {
    stepDriftCave(state, 1 / 60, { moveX: 0.4, moveY: 0.9 }, events);
    assert.ok(Number.isFinite(cave.player.x) && Number.isFinite(cave.player.y), 'Player position must stay finite');
  }
  assert.ok(cave.player.y > startY + 60, `Expected lantern-explorer to drift downward, delta=${(cave.player.y - startY).toFixed(1)}`);
});

test('Auto-gather/enter are deliberate and exited cave stays locked until walking away', () => {
  const state = createGameState({ seed: 'lock-test' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  enterDungeonInstant(state, ent, []);
  exitDungeonInstant(state, []);

  assert.ok(state.player.autoExitLock, 'Expected autoExitLock right after exiting');
  // Standing right outside the exited entrance for 5 full seconds must NOT trigger auto-enter
  const eventsStay = [];
  for (let i = 0; i < 300; i++) {
    stepOverworld(state, 1 / 60, {}, eventsStay);
  }
  assert.ok(!eventsStay.some((e) => e.type === 'auto_interact' && e.kind === 'entrance'), 'Should not auto-re-enter exited cave without walking away');
  assert.ok(state.player.autoExitLock, 'Lock should remain active while standing at entrance');

  // Walk past REENTER_CLEAR_DIST to clear the lock
  state.player.x = (ent.tx + 0.5) * OW_TILE + OW_PLAYER.REENTER_CLEAR_DIST + 8;
  state.player.y = (ent.ty + 0.5) * OW_TILE;
  stepOverworld(state, 1 / 60, {}, []);
  assert.equal(state.player.autoExitLock, null, 'Lock should clear once player moves away');

  // Return to entrance: auto-enter should NOT fire at 0.9s, and SHOULD fire after AUTO_ENTER_SEC (1.5s)
  state.player.x = (ent.tx + 0.5) * OW_TILE;
  state.player.y = (ent.ty + 1.1) * OW_TILE;
  const eventsEarly = [];
  for (let i = 0; i < 54; i++) {
    stepOverworld(state, 1 / 60, {}, eventsEarly);
  }
  assert.ok(!eventsEarly.some((e) => e.type === 'auto_interact' && e.kind === 'entrance'), 'Should not auto-enter before 0.9s');

  const eventsFull = [];
  for (let i = 0; i < 50; i++) {
    stepOverworld(state, 1 / 60, {}, eventsFull);
  }
  assert.ok(eventsFull.some((e) => e.type === 'auto_interact' && e.kind === 'entrance'), 'Should auto-enter once AUTO_ENTER_SEC elapses');

  // Resource auto-gather should NOT fire at 0.5s, and SHOULD fire after AUTO_GATHER_SEC (1.05s)
  const node = state.world.nodes.find((n) => !n.depleted && Math.hypot(n.tx - state.world.spawn.tx, n.ty - state.world.spawn.ty) <= 10);
  assert.ok(node, 'Expected a nearby resource node');
  state.player.x = (node.tx + 0.5) * OW_TILE;
  state.player.y = (node.ty + 0.5) * OW_TILE + 12;
  const gEarly = [];
  for (let i = 0; i < 30; i++) stepOverworld(state, 1 / 60, {}, gEarly);
  assert.ok(!gEarly.some((e) => e.type === 'auto_interact' && e.kind === 'node'), 'Should not auto-gather at 0.5s');
  const gFull = [];
  for (let i = 0; i < 45; i++) stepOverworld(state, 1 / 60, {}, gFull);
  assert.ok(gFull.some((e) => e.type === 'auto_interact' && e.kind === 'node'), 'Should auto-gather after AUTO_GATHER_SEC');
});

test('Lantern Drift uses bottom-only exit, gravity-driven upgrades, and non-softlocking gate bounce', () => {
  const makeDriftRun = (gear = {}) => {
    const s = createGameState({ seed: 'drift-prog', caveStyle: 'drift' });
    Object.assign(s.gear, gear);
    const ent = s.world.entrances.find((e) => e.tier === 1);
    enterDungeonInstant(s, ent, []);
    // Clear wind currents & islands along spawn drop line so comparison isolates gravity/gear
    s.activeDungeon.currents = [];
    s.activeDungeon.islands = [];
    s.activeDungeon.spores = [];
    return s;
  };

  // 1. Bottom-only exit portal
  const baseCheck = makeDriftRun();
  const c0 = baseCheck.activeDungeon;
  assert.equal(c0.portalPos.x, c0.relicPos.x, 'Drift exit portal X should match bottom relic');
  assert.equal(c0.portalPos.y, c0.relicPos.y, 'Drift exit portal Y should match bottom relic');
  assert.equal(c0.player.nearPortal, false, 'Player must not start near exit portal');

  c0.gates[0].open = true;
  c0.gates[0].alpha = 0;
  c0.player.x = c0.relicPos.x;
  c0.player.y = c0.relicPos.y;
  stepDriftCave(baseCheck, 1 / 60, {}, []);
  assert.equal(c0.relicCollected, true, 'Expected relic claimed at bottom sanctum');
  assert.equal(c0.player.nearPortal, true, 'Expected nearPortal true at bottom sanctum after claiming relic');

  // 2. Neutral fall speed progression: base > cloak > glider
  const baseFall = makeDriftRun();
  const cloakFall = makeDriftRun({ cloak: true });
  const gliderFall = makeDriftRun({ glider: true });
  for (let i = 0; i < 60; i++) {
    stepDriftCave(baseFall, 1 / 60, {}, []);
    stepDriftCave(cloakFall, 1 / 60, {}, []);
    stepDriftCave(gliderFall, 1 / 60, {}, []);
  }
  const dyBase = baseFall.activeDungeon.player.y - baseFall.activeDungeon.spawn.y;
  const dyCloak = cloakFall.activeDungeon.player.y - cloakFall.activeDungeon.spawn.y;
  const dyGlider = gliderFall.activeDungeon.player.y - gliderFall.activeDungeon.spawn.y;
  assert.ok(dyBase > dyCloak + 20, `Expected base fall (${dyBase.toFixed(1)}) faster than cloak (${dyCloak.toFixed(1)})`);
  assert.ok(dyCloak > dyGlider + 20, `Expected cloak fall (${dyCloak.toFixed(1)}) faster than glider (${dyGlider.toFixed(1)})`);

  // 3. Holding up brakes fall without gear, climbs upward with Leaf Glider
  const baseUp = makeDriftRun();
  const gliderUp = makeDriftRun({ glider: true });
  baseUp.activeDungeon.player.y = 400;
  gliderUp.activeDungeon.player.y = 400;
  for (let i = 0; i < 90; i++) {
    stepDriftCave(baseUp, 1 / 60, { moveY: -1 }, []);
    stepDriftCave(gliderUp, 1 / 60, { moveY: -1 }, []);
  }
  assert.ok(baseUp.activeDungeon.player.y > 400, `Expected zero-gear holding up to still descend, got y=${baseUp.activeDungeon.player.y.toFixed(1)}`);
  assert.ok(gliderUp.activeDungeon.player.y < 360, `Expected Leaf Glider holding up to climb, got y=${gliderUp.activeDungeon.player.y.toFixed(1)}`);

  // 4. Closed root curtain bounces zero-gear player high enough to reach bellY
  const bounceRun = makeDriftRun();
  const bc = bounceRun.activeDungeon;
  const g = bc.gates[0];
  bc.player.x = g.bellX;
  bc.player.y = g.y - 5;
  bc.player.vy = 180;
  let minY = bc.player.y;
  for (let i = 0; i < 90; i++) {
    stepDriftCave(bounceRun, 1 / 60, {}, []);
    minY = Math.min(minY, bc.player.y);
  }
  assert.ok(minY <= g.bellY + 20, `Expected root curtain bounce to reach bell height (minY=${minY.toFixed(1)}, bellY=${g.bellY})`);
});

test('Lantern Drift zero-gear horizontal-only recovery & full playthrough (480 cave runs)', () => {
  // 1. Worst-case bottom floor recovery (50 seeds x 4 tiers = 200 caves)
  for (let s = 1; s <= 50; s++) {
    for (let tier = 1; tier <= 4; tier++) {
      const state = createGameState({ seed: `drift-floor-${s}`, caveStyle: 'drift' });
      const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
      state.activeDungeon = cave;
      state.scene = 'dungeon';
      cave.gates[0].open = true;
      cave.gates[0].alpha = 0;
      cave.player.x = 48;
      cave.player.y = cave.height - 62;
      cave.player.vx = 0;
      cave.player.vy = 0;
      let ok = false;
      for (let i = 0; i < 240; i++) {
        stepDriftCave(state, 1 / 60, { moveX: 1, moveY: 0 }, []);
        if (cave.relicCollected && cave.player.nearPortal) {
          ok = true;
          break;
        }
      }
      assert.ok(ok, `Floor recovery failed seed=${s} tier=${tier} x=${cave.player.x.toFixed(1)} y=${cave.player.y.toFixed(1)} relic=${cave.relicCollected} portal=${cave.player.nearPortal}`);
    }
  }

  // 2. Worst-case missed-bell recovery (50 seeds x 4 tiers = 200 caves)
  for (let s = 1; s <= 50; s++) {
    for (let tier = 1; tier <= 4; tier++) {
      const state = createGameState({ seed: `drift-bell-${s}`, caveStyle: 'drift' });
      const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
      state.activeDungeon = cave;
      state.scene = 'dungeon';
      const g = cave.gates[0];
      cave.player.x = cave.width - g.bellX;
      cave.player.y = g.y - 10;
      cave.player.vx = 0;
      cave.player.vy = 0;
      for (let i = 0; i < 360; i++) {
        const dx = g.bellX - cave.player.x;
        const moveX = Math.abs(dx) < 6 ? 0 : dx > 0 ? 1 : -1;
        stepDriftCave(state, 1 / 60, { moveX, moveY: 0 }, []);
        if (g.open) break;
      }
      assert.ok(g.open, `Missed-bell recovery failed seed=${s} tier=${tier} x=${cave.player.x.toFixed(1)} y=${cave.player.y.toFixed(1)} bell=(${g.bellX.toFixed(1)},${g.bellY.toFixed(1)})`);
    }
  }

  // 3. Full top-to-bottom zero-gear playthrough (20 seeds x 4 tiers = 80 caves)
  for (let s = 1; s <= 20; s++) {
    for (let tier = 1; tier <= 4; tier++) {
      const state = createGameState({ seed: `drift-full-${s}`, caveStyle: 'drift' });
      const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
      state.activeDungeon = cave;
      state.scene = 'dungeon';
      const g = cave.gates[0];
      let done = false;
      let maxY = 0;
      let stallTicks = 0;
      let dodgeTicks = 0;
      let dodgeDir = 1;
      for (let i = 0; i < 2400; i++) {
        const p = cave.player;
        const target = g.open
          ? cave.relicPos
          : p.y >= g.y - 140
            ? { x: g.bellX, y: g.bellY }
            : cave.pathPoints.find((pt) => pt.y > p.y + 45) || { x: g.bellX, y: g.bellY };
        let moveX;
        if (!g.open && p.y < g.y - 140) {
          if (p.y > maxY + 25) {
            maxY = p.y;
            stallTicks = 0;
          } else {
            stallTicks++;
            if (stallTicks > 120) {
              stallTicks = 0;
              dodgeTicks = 45;
              dodgeDir *= -1;
            }
          }
        }
        if (dodgeTicks > 0) {
          dodgeTicks--;
          moveX = dodgeDir;
        } else {
          const dx = target.x - p.x;
          moveX = Math.abs(dx) < 6 ? 0 : dx > 0 ? 1 : -1;
        }
        stepDriftCave(state, 1 / 60, { moveX, moveY: 0 }, []);
        if (g.open && cave.relicCollected && cave.player.nearPortal) {
          done = true;
          break;
        }
      }
      assert.ok(done, `Full zero-gear playthrough failed seed=${s} tier=${tier} open=${g.open} relic=${cave.relicCollected} portal=${cave.player.nearPortal} pos=(${cave.player.x.toFixed(1)},${cave.player.y.toFixed(1)})`);
    }
  }
});

test('serializeState and deserializeState preserve progress accurately across reloads', () => {
  const state = createGameState({ seed: 'persist-check-9', mode: 'explorer', caveStyle: 'drift' });
  state.day = 3;
  state.timeOfDay = 0.62;
  const testPx = (state.world.spawn.tx + 2) * OW_TILE + 12.5;
  const testPy = (state.world.spawn.ty - 1) * OW_TILE + 8.25;
  state.player.x = testPx;
  state.player.y = testPy;
  state.inventory.wood = 19;
  state.inventory.moss = 11;
  state.gear.lantern = true;
  state.gear.cloak = true;
  state.clearedDungeons.add('t1-0');
  state.world.discovered[42] = 1;
  state.world.discovered[123] = 1;

  const serialized = serializeState(state);
  const parsed = JSON.parse(serialized);
  assert.equal(typeof parsed.islandDeltas[parsed.currentIslandId].discoveredB64, 'string', 'Expected compact base64 fog-of-war bitset inside active islandDelta');
  assert.equal(parsed.discoveredB64, undefined, 'Expected duplicate top-level discoveredB64 to be omitted in new saves');
  assert.equal(parsed.discoveredArr, undefined, 'Expected legacy discoveredArr to be omitted in new saves');
  assert.equal(parsed.worldSize, state.world.size);

  const restored = deserializeState(serialized);
  assert.ok(restored, 'Expected valid restored state');
  assert.equal(restored.seed, 'persist-check-9');
  assert.equal(restored.mode, 'explorer');
  assert.equal(restored.caveStyle, 'drift');
  assert.equal(restored.day, 3);
  assert.equal(restored.timeOfDay, 0.62);
  assert.equal(restored.player.x, testPx);
  assert.equal(restored.player.y, testPy);
  assert.equal(restored.inventory.wood, 19);
  assert.equal(restored.inventory.moss, 11);
  assert.equal(restored.gear.lantern, true);
  assert.equal(restored.gear.cloak, true);
  assert.ok(restored.clearedDungeons.has('t1-0'));
  assert.equal(restored.world.discovered[42], 1);
  assert.equal(restored.world.discovered[123], 1);
  assert.equal(restored.world.mapFullDirty, true);

  // Older saves referencing archived cave styles and legacy discoveredArr migrate cleanly
  const legacyObj = { ...parsed, caveStyle: 'dig', discoveredArr: [77, 199] };
  delete legacyObj.discoveredB64;
  delete legacyObj.islandDeltas;
  const migrated = deserializeState(JSON.stringify(legacyObj));
  assert.equal(migrated.caveStyle, 'drift');
  assert.equal(migrated.world.discovered[77], 1);
  assert.equal(migrated.world.discovered[199], 1);
});

test('depletedNodes tracks gathered nodes and regrows them cleanly', () => {
  const state = createGameState({ seed: 'regrow-set-check', mode: 'cozy' });
  const node = state.world.nodes.find((n) => !n.depleted);
  assert.ok(node, 'Expected at least one node');
  assert.equal(state.world.depletedNodes.size, 0);

  gatherNode(state, node, []);
  assert.equal(node.depleted, true);
  assert.ok(state.world.depletedNodes.has(node), 'Expected gathered node in depletedNodes set');

  stepOverworld(state, SURVIVAL.RESOURCE_REGROW_SEC * 0.5, {});
  assert.equal(node.depleted, true);
  assert.equal(state.world.depletedNodes.size, 1);

  stepOverworld(state, SURVIVAL.RESOURCE_REGROW_SEC * 0.6, {});
  assert.equal(node.depleted, false);
  assert.equal(node.regrowTimer, 0);
  assert.equal(state.world.depletedNodes.size, 0);
});

test('generateOverworld scales cleanly to 160x160 with full reachability', () => {
  const world = generateOverworld('scale-check-1', { size: 160 });
  assert.equal(world.size, 160);
  assert.equal(world.tiles.length, 160 * 160);
  assert.equal(world.discovered.length, 160 * 160);
  assert.equal(world.spawn.tx, 80);
  assert.equal(world.spawn.ty, 80);

  const report = getWorldReachabilityReport(world);
  assert.equal(report.allEntrancesReachable, true, 'Expected all entrances reachable on 160x160 world');
  assert.equal(report.allShrinesReachable, true, 'Expected all shrines reachable on 160x160 world');
});

test('all 3 archipelago islands generate distinct climates and 100% reachability across 20 seeds', () => {
  const expectedSizes = { hearth_isle: 96, amber_atoll: 144, rime_crag: 160 };
  for (let s = 1; s <= 20; s++) {
    const seed = `archipelago-seed-${s}`;
    for (const id of ISLAND_ORDER) {
      const world = generateIsland(seed, id);
      assert.equal(world.islandId, id);
      assert.equal(world.size, expectedSizes[id], `Expected ${id} size=${expectedSizes[id]}`);
      assert.ok(world.portals.length >= 1, `Expected portals on ${id}`);

      const report = getWorldReachabilityReport(world);
      assert.equal(report.allEntrancesReachable, true, `Unreachable entrance on ${id} (${seed})`);
      assert.equal(report.allShrinesReachable, true, `Unreachable shrine on ${id} (${seed})`);
      assert.equal(report.allPortalsReachable, true, `Unreachable portal on ${id} (${seed})`);

      if (id === 'amber_atoll') {
        assert.ok(world.tiles.includes(BIOME.DUNES), 'Amber Atoll must have DUNES');
        assert.ok(world.tiles.includes(BIOME.CANYON), 'Amber Atoll must have CANYON');
        assert.ok(world.tiles.includes(BIOME.OASIS), 'Amber Atoll must have OASIS');
      } else if (id === 'rime_crag') {
        assert.ok(world.tiles.includes(BIOME.TUNDRA), 'Rime Crag must have TUNDRA');
        assert.ok(world.tiles.includes(BIOME.TAIGA), 'Rime Crag must have TAIGA');
        assert.ok(world.tiles.includes(BIOME.MIST_BOG), 'Rime Crag must have MIST_BOG');
        assert.ok(world.tiles.includes(BIOME.HOT_SPRING), 'Rime Crag must have HOT_SPRING');
      }
    }
  }
});

test('portal repair, 3-island travel loop, and islandDeltas preserve structures and fog', () => {
  const state = createGameState({ seed: 'portal-loop-42', mode: 'cozy' });
  state.inventory[RESOURCE.WOOD] = 50;
  state.inventory[RESOURCE.STONE] = 50;
  state.inventory[RESOURCE.BERRY] = 20;
  state.inventory[RESOURCE.FIBER] = 50;
  state.inventory[RESOURCE.MOSS] = 50;
  state.inventory[RESOURCE.CRYSTAL] = 20;

  // Add a custom campfire on Hearth Isle to verify delta retention
  state.world.structures.push({ id: 'test-cf-hearth', type: STRUCTURE.CAMPFIRE, tx: 45, ty: 45, placedAt: 1 });
  state.world.discovered[333] = 1;

  // 1. Repair Hearth -> Amber Atoll
  const pAmber = state.world.portals.find((p) => p.id === 'portal-amber');
  const rep1 = repairPortal(state, pAmber, []);
  assert.equal(rep1.ok, true);
  assert.equal(pAmber.repaired, true);
  assert.ok(state.unlockedIslands.has('amber_atoll'));

  // 2. Travel Hearth -> Amber Atoll
  const tr1 = [];
  assert.equal(travelToIsland(state, 'amber_atoll', tr1, { instantTransition: true }).ok, true);
  assert.equal(state.currentIslandId, 'amber_atoll');
  assert.equal(state.world.size, 144);
  assert.ok(tr1.some((e) => e.type === 'island_travel' && e.islandId === 'amber_atoll'));

  // 3. Repair Amber Atoll -> Rime Crag
  const pRime = state.world.portals.find((p) => p.id === 'portal-rime');
  assert.equal(repairPortal(state, pRime, []).ok, true);
  assert.ok(state.unlockedIslands.has('rime_crag'));

  // 4. Serialize while on Amber Atoll and restore
  const saved = deserializeState(serializeState(state));
  assert.equal(saved.currentIslandId, 'amber_atoll');
  assert.equal(saved.world.size, 144);
  assert.ok(saved.unlockedIslands.has('amber_atoll'));
  assert.ok(saved.unlockedIslands.has('rime_crag'));
  assert.ok(saved.repairedPortals.has('portal-amber'));
  assert.ok(saved.repairedPortals.has('portal-rime'));
  assert.ok(saved.islandDeltas.hearth_isle, 'Expected saved Hearth Isle delta');

  // 5. Travel Amber Atoll -> Rime Crag and repair Rime -> Hearth
  assert.equal(travelToIsland(saved, 'rime_crag', [], { instantTransition: true }).ok, true);
  assert.equal(saved.currentIslandId, 'rime_crag');
  assert.equal(saved.world.size, 160);
  const pHearth = saved.world.portals.find((p) => p.id === 'portal-hearth');
  assert.equal(repairPortal(saved, pHearth, []).ok, true);

  // 6. Travel back to Hearth Isle and confirm custom campfire & fog survived
  assert.equal(travelToIsland(saved, 'hearth_isle', [], { instantTransition: true }).ok, true);
  assert.equal(saved.currentIslandId, 'hearth_isle');
  assert.ok(saved.world.structures.some((s) => s.id === 'test-cf-hearth'), 'Expected Hearth campfire preserved');
  assert.equal(saved.world.discovered[333], 1, 'Expected Hearth fog preserved');
  assert.equal(saved.world.portals.find((p) => p.id === 'portal-amber').repaired, true, 'Expected portal stayed repaired');
});

test('climate survival mechanics differentiate hot, cold, oasis, and hot spring tiles', () => {
  function runTile(biome, startWarmth = 60, startEnergy = 80) {
    const state = createGameState({ seed: 'climate-check-1', mode: 'cozy' });
    state.timeOfDay = 0.5; // noon (day)
    state.world.structures = []; // remove hearth aura
    state.world.tiles.fill(biome);
    state.player.x = (state.world.spawn.tx + 0.5) * OW_TILE;
    state.player.y = (state.world.spawn.ty + 0.5) * OW_TILE;
    state.warmth = startWarmth;
    state.energy = startEnergy;
    stepOverworld(state, 1.0, {});
    return { warmth: state.warmth, energy: state.energy };
  }

  const hotSpring = runTile(BIOME.HOT_SPRING, 50, 80);
  assert.ok(hotSpring.warmth > 50, `Expected hot spring to warm player (got ${hotSpring.warmth})`);

  const meadow = runTile(BIOME.MEADOW, 80, 80);
  const tundra = runTile(BIOME.TUNDRA, 80, 80);
  assert.ok(tundra.warmth < meadow.warmth, `Expected Tundra (${tundra.warmth}) to chill faster than Meadow (${meadow.warmth})`);

  const dunes = runTile(BIOME.DUNES, 80, 80);
  const oasis = runTile(BIOME.OASIS, 80, 80);
  assert.ok(dunes.energy < oasis.energy, `Expected daytime Dunes (${dunes.energy}) to drain energy faster than Oasis (${oasis.energy})`);
});

test('non-instant cave fade transitions emit enter_dungeon and exit_dungeon events', () => {
  const state = createGameState({ seed: 'fade-event-test' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  state.player.x = (ent.tx + 0.5) * OW_TILE;
  state.player.y = (ent.ty + 0.5) * OW_TILE;
  const triggerEvs = [];
  const res = triggerAction(state, triggerEvs, { instantTransition: false });
  assert.equal(res.ok, true);
  assert.equal(res.action, 'enter_dungeon');
  assert.equal(state.transition.active, true);

  let enterEvents = [];
  for (let i = 0; i < 60; i++) {
    const evs = stepGame(state, 1 / 60, {});
    if (evs.length) enterEvents.push(...evs);
    if (!state.transition.active) break;
  }
  assert.equal(state.scene, 'dungeon');
  assert.ok(enterEvents.some((e) => e.type === 'enter_dungeon'), 'Expected enter_dungeon emitted during fade transition');

  // Position player at bottom exit portal with relic collected
  const cave = state.activeDungeon;
  cave.relicCollected = true;
  cave.player.nearPortal = true;
  const exitRes = triggerAction(state, [], { instantTransition: false });
  assert.equal(exitRes.ok, true);
  assert.equal(exitRes.action, 'exit_dungeon');

  let exitEvents = [];
  for (let i = 0; i < 60; i++) {
    const evs = stepGame(state, 1 / 60, {});
    if (evs.length) exitEvents.push(...evs);
    if (!state.transition.active) break;
  }
  assert.equal(state.scene, 'overworld');
  assert.ok(exitEvents.some((e) => e.type === 'exit_dungeon'), 'Expected exit_dungeon emitted during fade transition');
});

test('upgradeHearth requires a Hearth on the current island', () => {
  const state = createGameState({ seed: 'hearth-island-guard' });
  state.inventory[RESOURCE.WOOD] = 50;
  state.inventory[RESOURCE.STONE] = 50;
  state.inventory[RESOURCE.AMBER_SHARD] = 5;
  state.unlockedIslands.add('amber_atoll');

  travelToIsland(state, 'amber_atoll', [], { instantTransition: true });
  assert.equal(state.currentIslandId, 'amber_atoll');
  const blocked = upgradeHearth(state, []);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'no_hearth_on_island');
  assert.equal(state.hearthLevel, 1);

  travelToIsland(state, 'hearth_isle', [], { instantTransition: true });
  assert.equal(state.currentIslandId, 'hearth_isle');
  const ok = upgradeHearth(state, []);
  assert.equal(ok.ok, true);
  assert.equal(state.hearthLevel, 2);
});

test('deserializeState sanitizes bad values, snaps unpassable coords, and locks nearby cave entrance', () => {
  const state = createGameState({ seed: 'sanitize-save-1' });
  const ent = state.world.entrances[0];
  const raw = JSON.parse(serializeState(state));
  raw.inventory.wood = -9;
  raw.inventory.stone = 'bad';
  raw.inventory.berry = 7;
  raw.inventory.unknown_item = 999;
  raw.gear.lantern = 1;
  raw.gear.unknown_gear = true;
  // Out-of-bounds player should snap safely to spawn
  raw.player = { x: -500, y: 99999 };
  const sanitized = deserializeState(JSON.stringify(raw));
  assert.equal(sanitized.inventory.wood, state.inventory.wood, 'negative inventory should be ignored');
  assert.equal(sanitized.inventory.stone, state.inventory.stone, 'NaN inventory should be ignored');
  assert.equal(sanitized.inventory.berry, 7);
  assert.equal(sanitized.inventory.unknown_item, undefined);
  assert.equal(sanitized.gear.lantern, true);
  assert.equal(sanitized.gear.unknown_gear, undefined);
  assert.equal(sanitized.player.x, (sanitized.world.spawn.tx + 0.5) * OW_TILE);
  assert.equal(sanitized.player.y, (sanitized.world.spawn.ty + 1.2) * OW_TILE);

  // Restoring right on top of a cave entrance should engage autoExitLock
  raw.player = { x: (ent.tx + 0.5) * OW_TILE, y: (ent.ty + 0.5) * OW_TILE };
  const nearCave = deserializeState(JSON.stringify(raw));
  assert.ok(nearCave.player.autoExitLock, 'Expected autoExitLock when restored near entrance');
  assert.equal(nearCave.player.autoExitLock.entranceId, ent.id);
});

console.log(`\nAll ${passed} cave tests passed!`);
