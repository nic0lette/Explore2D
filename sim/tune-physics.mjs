/**
 * Empirical Physics & Flow Parameter Grid Sweep for Lantern Drift.
 * Mutates DRIFT_TUNING in-memory across candidate tuples and scores each on:
 *   - Zero-Gear safety (must stay 100%)
 *   - Lantern Surge Uptime separation (Bot C high, Bot A low)
 *   - 3-Star Mastery separation (Bot C - Bot A)
 *   - Pinball Pulse-Reset Chains
 */

import { DRIFT_TUNING } from '../src/core/constants.js';
import { createGameState } from '../src/core/gameState.js';
import { generateDriftCave, stepDriftCave } from '../src/core/driftDungeon.js';

const SEEDS = 12;
const DT = 1 / 60;

function runQuick(seed, tier, skilled) {
  const state = createGameState({ seed, mode: 'cozy' });
  if (skilled) {
    Object.assign(state.gear, {
      lantern: tier >= 2,
      cloak: tier >= 2,
      wall_gloves: tier >= 3,
      spring_boots: tier >= 3,
      glider: tier >= 4,
      resonance_charm: tier >= 3
    });
  }
  const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
  state.activeDungeon = cave;
  state.scene = 'dungeon';
  const g = cave.gates[0];
  let maxY = 0, stall = 0, dodge = 0, dir = 1, stars = 0, done = false;
  const evs = [];

  for (let tick = 0; tick < 3000; tick++) {
    const p = cave.player;
    let target = g.open
      ? cave.relicPos
      : p.y >= g.y - 140
        ? { x: g.bellX, y: g.bellY }
        : cave.pathPoints.find((pt) => pt.y > p.y + 45) || { x: g.bellX, y: g.bellY };
    let pulse = false;
    if (skilled) {
      if (!g.open && p.y < g.y - 145) {
        const cache = cave.caches.find((c) => !c.opened && c.y > p.y - 90 && c.y < p.y + 240);
        if (cache) {
          target = cache;
          if (p.pulseCooldown <= 0 && Math.hypot(cache.x - p.x, cache.y - p.y) < 165) pulse = true;
        }
        const bud = cave.buds.find((b) => !b.bloomed && Math.hypot(b.x - p.x, b.y - p.y) < 115);
        if (bud && p.pulseCooldown <= 0) { target = bud; pulse = true; }
      } else if (!g.open && p.pulseCooldown <= 0 && Math.hypot(g.bellX - p.x, g.bellY - p.y) < 130) {
        pulse = true;
      }
    }
    let moveX = 0, moveY = 0;
    if (!g.open && p.y < g.y - 140) {
      if (p.y > maxY + 25) { maxY = p.y; stall = 0; }
      else if (++stall > 120) { stall = 0; dodge = 45; dir *= -1; }
    }
    if (dodge > 0) { dodge--; moveX = dir; if (skilled) moveY = 0.25; }
    else {
      moveX = Math.abs(target.x - p.x) < 6 ? 0 : Math.max(-1, Math.min(1, (target.x - p.x) / 36));
      if (skilled) moveY = Math.max(-1, Math.min(1, (target.y - p.y) / 90));
    }
    evs.length = 0;
    stepDriftCave(state, DT, { moveX, moveY, pulsePressed: pulse }, evs);
    const re = evs.find((e) => e.type === 'relic');
    if (re) stars = re.stars;
    if (g.open && cave.relicCollected && p.nearPortal) { done = true; break; }
  }
  return {
    done,
    stars,
    surgeRatio: cave.player.elapsed > 0 ? cave.player.surgeTime / cave.player.elapsed : 0,
    peakCombo: cave.player.peakCombo,
    resets: cave.player.pulseResets
  };
}

const candidates = [
  { PULSE_CD_BASE: 1.80, SURGE_THRESHOLD: 6, HOOP_BOOST: 145, PULSE_SPEED: 200 },
  { PULSE_CD_BASE: 1.55, SURGE_THRESHOLD: 5, HOOP_BOOST: 170, PULSE_SPEED: 225 },
  { PULSE_CD_BASE: 1.40, SURGE_THRESHOLD: 5, HOOP_BOOST: 195, PULSE_SPEED: 245 },
  { PULSE_CD_BASE: 1.50, SURGE_THRESHOLD: 4, HOOP_BOOST: 185, PULSE_SPEED: 230 },
  { PULSE_CD_BASE: 1.35, SURGE_THRESHOLD: 6, HOOP_BOOST: 210, PULSE_SPEED: 255 },
  { PULSE_CD_BASE: 1.65, SURGE_THRESHOLD: 5, HOOP_BOOST: 200, PULSE_SPEED: 235 }
];

console.log('=== Lantern Drift Physics & Flow Grid Sweep ===');
const results = [];
for (const cfg of candidates) {
  Object.assign(DRIFT_TUNING, cfg);
  const a = [], c = [];
  for (let s = 1; s <= SEEDS; s++) {
    for (let t = 1; t <= 4; t++) {
      a.push(runQuick(`tune-${s}`, t, false));
      c.push(runQuick(`tune-${s}`, t, true));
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
  const score = (safe ? 100 : -100) + sep * 45 + (cSurge - aSurge) * 35 + Math.min(20, cResets * 2.2) + Math.min(20, (cCombo / Math.max(1, aCombo)) * 5);
  results.push({ cfg, safe, aSurge, cSurge, aStar3, cStar3, sep, cResets, aCombo, cCombo, score });
}

results.sort((x, y) => y.score - x.score);
for (const r of results) {
  console.log(
    `score=${r.score.toFixed(1)} | safe=${r.safe} | cd=${r.cfg.PULSE_CD_BASE} thr=${r.cfg.SURGE_THRESHOLD} hoop=${r.cfg.HOOP_BOOST} spd=${r.cfg.PULSE_SPEED} | combo=${r.aCombo.toFixed(1)}/${r.cCombo.toFixed(1)} | surge=${(r.aSurge * 100).toFixed(0)}%/${(r.cSurge * 100).toFixed(0)}% | ★3=${(r.aStar3 * 100).toFixed(0)}%/${(r.cStar3 * 100).toFixed(0)}% | resets=${r.cResets.toFixed(1)}`
  );
}
console.log('\nRecommended config:', JSON.stringify(results[0].cfg));
