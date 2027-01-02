import assert from 'node:assert/strict';
import test from 'node:test';
import { driveDriftCave, tierGear } from '../../sim/lib/bots.mjs';
import { generateDriftCave } from '../../src/core/driftDungeon.ts';
import { createGameState } from '../../src/core/gameState.ts';

const SEEDS = 40;
const TIERS = [1, 2, 3, 4];

function runBatch(archetype, geared) {
  let completed = 0;
  const failures = [];
  for (let s = 1; s <= SEEDS; s++) {
    const seed = `stress-cave-${s}`;
    for (const tier of TIERS) {
      const state = createGameState({ seed, mode: 'cozy' });
      if (geared) Object.assign(state.gear, tierGear(tier));
      const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
      state.activeDungeon = cave;
      state.scene = 'dungeon';
      const r = driveDriftCave(state, archetype, { maxTicks: 4800 });
      assert.equal(r.nanDetected, false, `NaN detected in ${archetype} ${seed} T${tier}`);
      if (r.done) completed++;
      else
        failures.push({
          seed,
          tier,
          y: Math.round(cave.player.y),
          gateY: Math.round(cave.gates[0].y),
          open: cave.gates[0].open
        });
    }
  }
  return { completed, total: SEEDS * TIERS.length, failures };
}

test('480-run cave stress: passive zero-gear reaches floor & exits 100%', () => {
  const res = runBatch('passive', false);
  assert.equal(res.completed, res.total, `Passive failures: ${JSON.stringify(res.failures.slice(0, 5))}`);
});

test('480-run cave stress: active zero-gear rings bell & exits 100%', () => {
  const res = runBatch('active_base', false);
  assert.equal(
    res.completed,
    res.total,
    `Active zero-gear failures: ${JSON.stringify(res.failures.slice(0, 5))}`
  );
});

test('480-run cave stress: skilled geared explorer completes 100%', () => {
  const res = runBatch('skilled', true);
  assert.equal(
    res.completed,
    res.total,
    `Skilled geared failures: ${JSON.stringify(res.failures.slice(0, 5))}`
  );
});
