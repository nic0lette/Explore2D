import assert from 'node:assert/strict';
import { generateDigCave, stepDigCave, queueDigTarget, verifyDigCaveSolvable, DIG } from '../src/core/digDungeon.js';
import { generateDriftCave, stepDriftCave } from '../src/core/driftDungeon.js';
import { createGameState, switchCaveStyle, enterDungeonInstant, exitDungeonInstant } from '../src/core/gameState.js';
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

console.log(`\nAll ${passed} cave tests passed!`);
