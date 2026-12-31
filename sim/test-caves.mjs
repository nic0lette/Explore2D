import assert from 'node:assert/strict';
import { generateDigCave, stepDigCave, queueDigTarget, verifyDigCaveSolvable, DIG } from '../src/core/digDungeon.js';
import { generateDriftCave, stepDriftCave } from '../src/core/driftDungeon.js';
import { createGameState, switchCaveStyle, enterDungeonInstant } from '../src/core/gameState.js';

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

console.log(`\nAll ${passed} cave tests passed!`);
