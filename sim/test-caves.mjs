import assert from 'node:assert/strict';
import { generateDigCave, stepDigCave, queueDigTarget, verifyDigCaveSolvable, DIG } from '../src/core/digDungeon.js';
import { generateDriftCave, stepDriftCave } from '../src/core/driftDungeon.js';
import { createGameState, switchCaveStyle, enterDungeonInstant, exitDungeonInstant, serializeState, deserializeState } from '../src/core/gameState.js';
import { stepOverworld } from '../src/core/overworldSim.js';
import { OW_PLAYER, OW_TILE } from '../src/core/constants.js';

let passed = 0;
function test(name, fn) {
  fn();
  console.log(`  PASS  ${name}`);
  passed++;
}

console.log('Running Tap-to-Dig & Lantern Drift cave tests...');

test('Tap-to-Dig caves are 100% solvable across 50 seeds & all 4 tiers', () => {
  for (let s = 1; s <= 50; s++) {
    for (let tier = 1; tier <= 4; tier++) {
      const cave = generateDigCave(`cave-seed-${s}`, `t${tier}-1`, tier);
      const res = verifyDigCaveSolvable(cave);
      assert.ok(res.solvable, `Dig cave failed seed=${s} tier=${tier}`);
    }
  }
});

test('Tap-to-Dig queues tap target, digs solid tiles, and yields resources', () => {
  const state = createGameState({ seed: 'dig-test', caveStyle: 'dig' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  enterDungeonInstant(state, ent, []);
  const cave = state.activeDungeon;
  assert.equal(cave.style, 'dig');
  const startY = cave.player.ty;
  // Queue digging downward 4 tiles
  queueDigTarget(state, cave.player.tx, startY + 4);
  const events = [];
  for (let i = 0; i < 120; i++) {
    stepDigCave(state, 1 / 60, {}, events);
  }
  assert.ok(cave.player.ty > startY, `Expected player to dig/descend from ${startY}, got ${cave.player.ty}`);
  assert.ok(cave.player.digCount > 0, 'Expected at least 1 block dug');
});

test('Tap-to-Dig exit portal lives only at the bottom vault and blooms on relic claim', () => {
  const state = createGameState({ seed: 'dig-exit-test', caveStyle: 'dig' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  enterDungeonInstant(state, ent, []);
  const cave = state.activeDungeon;
  assert.notEqual(cave.tiles[cave.spawn.ty * cave.width + cave.spawn.tx], DIG.PORTAL, 'Top entry must not have an exit portal');
  assert.equal(cave.portalPos.tx, cave.relicPos.tx, 'Exit portal X should match bottom vault');
  assert.equal(cave.portalPos.ty, cave.relicPos.ty, 'Exit portal Y should match bottom vault');
  assert.equal(cave.player.nearPortal, false, 'Player should not start near exit portal');

  // Position player directly above relic and step down onto it
  cave.player.tx = cave.relicPos.tx;
  cave.player.ty = cave.relicPos.ty - 1;
  cave.tiles[cave.player.ty * cave.width + cave.player.tx] = DIG.AIR;
  const events = [];
  for (let i = 0; i < 40; i++) {
    stepDigCave(state, 1 / 60, { moveY: 1 }, events);
  }
  assert.equal(cave.relicCollected, true, 'Expected relic to be claimed');
  assert.equal(cave.tiles[cave.relicPos.ty * cave.width + cave.relicPos.tx], DIG.PORTAL, 'Expected DIG.PORTAL at bottom vault');
  assert.equal(cave.player.nearPortal, true, 'Expected nearPortal true after claiming relic');
});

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
  const state = createGameState({ seed: 'drift-test', caveStyle: 'drift' });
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

test('switchCaveStyle reloads the current cave seamlessly in the new style', () => {
  const state = createGameState({ seed: 'switch-test', caveStyle: 'dig' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  enterDungeonInstant(state, ent, []);
  assert.equal(state.activeDungeon.style, 'dig');
  switchCaveStyle(state, 'drift', []);
  assert.equal(state.activeDungeon.style, 'drift');
  switchCaveStyle(state, 'platformer', []);
  assert.equal(state.activeDungeon.style, 'platformer');
  assert.ok(state.dgPlayer, 'Expected platformer player to be created');
});

test('Auto-gather/enter are deliberate and exited cave stays locked until walking away', () => {
  const state = createGameState({ seed: 'lock-test', caveStyle: 'dig' });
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
  state.player.x = 512.5;
  state.player.y = 640.25;
  state.inventory.wood = 19;
  state.inventory.moss = 11;
  state.gear.lantern = true;
  state.gear.cloak = true;
  state.clearedDungeons.add('t1-0');
  state.world.discovered[42] = 1;
  state.world.discovered[123] = 1;

  const restored = deserializeState(serializeState(state));
  assert.ok(restored, 'Expected valid restored state');
  assert.equal(restored.seed, 'persist-check-9');
  assert.equal(restored.mode, 'explorer');
  assert.equal(restored.caveStyle, 'drift');
  assert.equal(restored.day, 3);
  assert.equal(restored.timeOfDay, 0.62);
  assert.equal(restored.player.x, 512.5);
  assert.equal(restored.player.y, 640.25);
  assert.equal(restored.inventory.wood, 19);
  assert.equal(restored.inventory.moss, 11);
  assert.equal(restored.gear.lantern, true);
  assert.equal(restored.gear.cloak, true);
  assert.ok(restored.clearedDungeons.has('t1-0'));
  assert.equal(restored.world.discovered[42], 1);
  assert.equal(restored.world.discovered[123], 1);
});

console.log(`\nAll ${passed} cave tests passed!`);
