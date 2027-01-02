/**
 * Quantitative Cave Fun & Skill-Expression Simulator.
 * Compares 3 bot archetypes across 40 seeds x 4 tiers (480 runs) via shared sim/lib/bots.mjs.
 */

import assert from 'node:assert/strict';
import { generateDriftCave } from '../src/core/driftDungeon.ts';
import { createGameState } from '../src/core/gameState.ts';
import { driveDriftCave, tierGear } from './lib/bots.mjs';

const NUM_SEEDS = 40;

function median(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function runCaveBot(seed, tier, archetype) {
  const state = createGameState({ seed, mode: 'cozy' });
  if (archetype === 'skilled') {
    Object.assign(state.gear, tierGear(tier));
  }
  const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
  state.activeDungeon = cave;
  state.scene = 'dungeon';
  const r = driveDriftCave(state, archetype, { maxTicks: 4800 });
  return {
    done: r.done,
    tier,
    peakCombo: r.peakCombo,
    surgeRatio: r.surgeRatio,
    stars: r.stars,
    pulseResets: r.resets,
    pulseCount: r.pulseCount,
    moteRatio: r.totalMotes > 0 ? Math.min(1, r.motesCollected / r.totalMotes) : 0,
    cachesOpened: cave.player.cachesOpened,
    totalCaches: cave.caches.length,
    elapsed: r.elapsed
  };
}

function summarize(name, runs) {
  const doneCount = runs.filter((r) => r.done).length;
  const star3 = runs.filter((r) => r.stars === 3).length;
  const star2plus = runs.filter((r) => r.stars >= 2).length;
  return {
    name,
    completion: doneCount / runs.length,
    medCombo: median(runs.map((r) => r.peakCombo)),
    medSurge: median(runs.map((r) => r.surgeRatio)),
    star2Rate: star2plus / runs.length,
    star3Rate: star3 / runs.length,
    medResets: median(runs.map((r) => r.pulseResets)),
    medMotes: median(runs.map((r) => r.moteRatio)),
    medCaches: median(runs.map((r) => (r.totalCaches ? r.cachesOpened / r.totalCaches : 0))),
    medTime: median(runs.map((r) => r.elapsed))
  };
}

console.log(
  `=== Lantern Drift Fun & Skill-Expression Simulation (${NUM_SEEDS} seeds × 4 tiers × 3 bots = ${NUM_SEEDS * 12} runs) ===`
);
const groups = { passive: [], active_base: [], skilled: [] };
for (const arch of Object.keys(groups)) {
  for (let s = 1; s <= NUM_SEEDS; s++) {
    for (let tier = 1; tier <= 4; tier++) {
      groups[arch].push(runCaveBot(`fun-cave-${s}`, tier, arch));
    }
  }
}

const stats = {
  passive: summarize('Bot A (Passive 0-Gear)', groups.passive),
  active_base: summarize('Bot B (Active 0-Gear)', groups.active_base),
  skilled: summarize('Bot C (Skilled Geared)', groups.skilled)
};

for (const st of Object.values(stats)) {
  console.log(
    `${st.name.padEnd(24)} | done=${(st.completion * 100).toFixed(1)}% | combo=${st.medCombo.toFixed(1)} | surge=${(st.medSurge * 100).toFixed(1)}% | ★2+=${(st.star2Rate * 100).toFixed(1)}% | ★3=${(st.star3Rate * 100).toFixed(1)}% | resets=${st.medResets.toFixed(1)} | motes=${(Math.min(1, st.medMotes) * 100).toFixed(0)}% | caches=${(st.medCaches * 100).toFixed(0)}% | t=${st.medTime.toFixed(1)}s`
  );
}

const comboRatio = stats.skilled.medCombo / Math.max(0.1, stats.passive.medCombo);
console.log(`\nSkill ratio (Bot C / Bot A peak combo): ${comboRatio.toFixed(2)}×`);
console.log(
  `3-Star separation (Bot C - Bot A):     ${((stats.skilled.star3Rate - stats.passive.star3Rate) * 100).toFixed(1)} pts`
);

assert.equal(stats.passive.completion, 1, 'Bot A (Passive 0-Gear) must complete 100% of caves');
assert.equal(stats.active_base.completion, 1, 'Bot B (Active 0-Gear) must complete 100% of caves');
assert.equal(stats.skilled.completion, 1, 'Bot C (Skilled Geared) must complete 100% of caves');
assert.ok(comboRatio >= 2.0, `Expected skilled combo ratio >= 2.0×, got ${comboRatio.toFixed(2)}×`);
assert.ok(
  stats.skilled.medSurge >= 0.3,
  `Expected skilled surge uptime >= 30%, got ${(stats.skilled.medSurge * 100).toFixed(1)}%`
);
assert.ok(
  stats.skilled.star3Rate - stats.passive.star3Rate >= 0.45,
  'Expected 3-Star skill separation >= 45pts'
);

console.log('\nPASS: All cave fun & zero-softlock health bands met!');
