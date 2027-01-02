/**
 * Empirical Physics & Flow Parameter Grid Sweep for Lantern Drift.
 * Mutates DRIFT_TUNING in-memory across candidate tuples and scores each on:
 *   - Zero-Gear safety (must stay 100%)
 *   - Lantern Surge Uptime separation (Bot C high, Bot A low)
 *   - 3-Star Mastery separation (Bot C - Bot A)
 *   - Pinball Pulse-Reset Chains
 */

import { generateDriftCave } from '../src/core/driftDungeon.ts';
import { createGameState } from '../src/core/gameState.ts';
import { driveDriftCave, tierGear } from './lib/bots.mjs';

const SEEDS = 12;

function runQuick(seed, tier, skilled, tuningOverride) {
  const state = createGameState({ seed, mode: 'cozy' });
  if (skilled) Object.assign(state.gear, tierGear(tier));
  const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
  state.activeDungeon = cave;
  state.scene = 'dungeon';
  return driveDriftCave(state, skilled ? 'skilled' : 'passive', { maxTicks: 3000, tuningOverride });
}

const candidates = [
  { PULSE_CD_BASE: 1.8, SURGE_THRESHOLD: 6, HOOP_BOOST: 145, PULSE_SPEED: 200 },
  { PULSE_CD_BASE: 1.55, SURGE_THRESHOLD: 7, HOOP_BOOST: 170, PULSE_SPEED: 225 },
  { PULSE_CD_BASE: 1.4, SURGE_THRESHOLD: 7, HOOP_BOOST: 195, PULSE_SPEED: 245 },
  { PULSE_CD_BASE: 1.5, SURGE_THRESHOLD: 6, HOOP_BOOST: 185, PULSE_SPEED: 230 },
  { PULSE_CD_BASE: 1.35, SURGE_THRESHOLD: 7, HOOP_BOOST: 210, PULSE_SPEED: 255 },
  { PULSE_CD_BASE: 1.65, SURGE_THRESHOLD: 7, HOOP_BOOST: 200, PULSE_SPEED: 235 }
];

console.log('=== Lantern Drift Physics & Flow Grid Sweep ===');
const results = [];
for (const cfg of candidates) {
  const a = [];
  const c = [];
  for (let s = 1; s <= SEEDS; s++) {
    for (let t = 1; t <= 4; t++) {
      a.push(runQuick(`tune-${s}`, t, false, cfg));
      c.push(runQuick(`tune-${s}`, t, true, cfg));
    }
  }
  const safe = a.every((r) => r.done) && c.every((r) => r.done);
  const avg = (arr, fn) => arr.reduce((sum, x) => sum + fn(x), 0) / arr.length;
  const aSurge = avg(a, (r) => r.surgeRatio);
  const cSurge = avg(c, (r) => r.surgeRatio);
  const aStar3 = avg(a, (r) => (r.stars === 3 ? 1 : 0));
  const cStar3 = avg(c, (r) => (r.stars === 3 ? 1 : 0));
  const cResets = avg(c, (r) => r.resets);
  const cCombo = avg(c, (r) => r.peakCombo);
  const aCombo = avg(a, (r) => r.peakCombo);
  const sep = cStar3 - aStar3;
  // Balanced score rewarding clean surge separation, 3-star gap, combo ratio, and resets
  const score =
    (safe ? 100 : -100) +
    sep * 45 +
    (cSurge - aSurge) * 35 +
    Math.min(20, cResets * 2.2) +
    Math.min(20, (cCombo / Math.max(1, aCombo)) * 5);
  results.push({ cfg, safe, aSurge, cSurge, aStar3, cStar3, sep, cResets, aCombo, cCombo, score });
}

results.sort((x, y) => y.score - x.score);
for (const r of results) {
  console.log(
    `score=${r.score.toFixed(1)} | safe=${r.safe} | cd=${r.cfg.PULSE_CD_BASE} thr=${r.cfg.SURGE_THRESHOLD} hoop=${r.cfg.HOOP_BOOST} spd=${r.cfg.PULSE_SPEED} | combo=${r.aCombo.toFixed(1)}/${r.cCombo.toFixed(1)} | surge=${(r.aSurge * 100).toFixed(0)}%/${(r.cSurge * 100).toFixed(0)}% | ★3=${(r.aStar3 * 100).toFixed(0)}%/${(r.cStar3 * 100).toFixed(0)}% | resets=${r.cResets.toFixed(1)}`
  );
}
console.log('\nRecommended config:', JSON.stringify(results[0].cfg));
