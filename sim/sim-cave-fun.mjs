/**
 * Quantitative Cave Fun & Skill-Expression Simulator.
 * Compares 3 bot archetypes across 40 seeds x 4 tiers (480 runs):
 *   - Bot A: Passive zero-gear (horizontal-only steering, never Pulses, 0 gear)
 *   - Bot B: Active zero-gear (steers + Pulses at Buds/Hoops/Bells, 0 gear)
 *   - Bot C: Skilled geared explorer (tier gear, chains Pulse-resets, Hoops, Buds, Star Caches)
 */

import assert from 'node:assert/strict';
import { createGameState } from '../src/core/gameState.ts';
import { generateDriftCave, stepDriftCave } from '../src/core/driftDungeon.ts';

const NUM_SEEDS = 40;
const DT = 1 / 60;
const MAX_TICKS = 4800; // 80s virtual cap per cave

function median(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function tierGear(tier) {
  return {
    lantern: tier >= 2,
    cloak: tier >= 2,
    wall_gloves: tier >= 3,
    spring_boots: tier >= 3,
    glider: tier >= 4,
    resonance_charm: tier >= 3
  };
}

function runCaveBot(seed, tier, archetype) {
  const state = createGameState({ seed, mode: 'cozy' });
  if (archetype === 'skilled') {
    Object.assign(state.gear, tierGear(tier));
  }
  const cave = generateDriftCave(state.seed, `t${tier}-1`, tier);
  state.activeDungeon = cave;
  state.scene = 'dungeon';
  const g = cave.gates[0];

  let done = false;
  let maxY = 0;
  let stallTicks = 0;
  let dodgeTicks = 0;
  let dodgeDir = 1;
  let pulseCount = 0;
  let stars = 0;
  const events = [];

  for (let tick = 0; tick < MAX_TICKS; tick++) {
    const p = cave.player;
    let target = p.y < g.y - 140
      ? cave.pathPoints.find((pt) => pt.y > p.y + 45) || (g.open ? cave.relicPos : { x: g.bellX, y: g.bellY })
      : g.open
        ? cave.relicPos
        : { x: g.bellX, y: g.bellY };

    let wantPulse = false;

    if (archetype === 'active_base' || archetype === 'skilled') {
      if (!g.open && p.y < g.y - 145) {
        // Skilled bot detours toward nearby unopened Star Caches, then Hoops/Buds
        if (archetype === 'skilled') {
          const cache = stallTicks < 50 && cave.caches.find((c) => !c.opened && c.y > p.y - 60 && c.y < p.y + 240);
          if (cache) {
            target = cache;
            if (p.pulseCooldown <= 0 && Math.hypot(cache.x - p.x, cache.y - p.y) < 165) {
              wantPulse = true;
            }
          } else {
            const hoop = cave.hoops.find((h) => !h.triggered && h.y > p.y - 20 && h.y < p.y + 180);
            if (hoop) target = hoop;
          }
        }
        // Pulse near unbloomed buds or to kick toward target
        const bud = stallTicks < 40 && cave.buds.find((b) => !b.bloomed && Math.hypot(b.x - p.x, b.y - p.y) < (archetype === 'skilled' ? 115 : 92));
        if (bud && p.pulseCooldown <= 0) {
          target = bud;
          wantPulse = true;
        }
        if (archetype === 'skilled' && !wantPulse && stallTicks < 20 && tick < 900 && p.pulseCooldown <= 0 && tick % 35 === 0) {
          wantPulse = true;
        }
      } else if (!g.open && p.y >= g.y - 170) {
        if (p.pulseCooldown <= 0 && Math.hypot(g.bellX - p.x, g.bellY - p.y) < 130) {
          wantPulse = true;
        }
      }
      // Skilled bot also grabs nearby Harmony Bell in T3-T4 while descending
      if (archetype === 'skilled' && !g.open && cave.harmonyBell && !cave.harmonyBell.rung && Math.hypot(cave.harmonyBell.x - p.x, cave.harmonyBell.y - p.y) < 180) {
        target = cave.harmonyBell;
        if (p.pulseCooldown <= 0 && Math.hypot(cave.harmonyBell.x - p.x, cave.harmonyBell.y - p.y) < 120) {
          wantPulse = true;
        }
      }
    }

    let moveX = 0;
    let moveY = 0;
    if (p.y < g.y - 40) {
      if (p.y > maxY + 20) {
        maxY = p.y;
        stallTicks = 0;
      } else {
        stallTicks++;
        if (stallTicks > 85) {
          stallTicks = 0;
          dodgeTicks = 55;
          dodgeDir *= -1;
        }
      }
    }

    if (dodgeTicks > 0) {
      dodgeTicks--;
      moveX = dodgeDir;
      wantPulse = false;
      if (archetype !== 'passive') moveY = 0.25;
    } else {
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      moveX = Math.abs(dx) < 6 ? 0 : Math.max(-1, Math.min(1, dx / 36));
      if (archetype !== 'passive') {
        moveY = Math.max(-1, Math.min(1, dy / 90));
      }
    }

    if (wantPulse) pulseCount++;
    events.length = 0;
    stepDriftCave(state, DT, { moveX, moveY, pulsePressed: wantPulse }, events);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `NaN position in ${archetype} seed=${seed} tier=${tier}`);

    const relEv = events.find((e) => e.type === 'relic');
    if (relEv) stars = relEv.stars;

    if (g.open && cave.relicCollected && p.nearPortal) {
      done = true;
      break;
    }
  }

  const p = cave.player;
  return {
    done,
    tier,
    peakCombo: p.peakCombo,
    surgeRatio: p.elapsed > 0 ? p.surgeTime / p.elapsed : 0,
    stars,
    pulseResets: p.pulseResets,
    pulseCount,
    moteRatio: p.totalMotes > 0 ? p.motesCollected / p.totalMotes : 0,
    cachesOpened: p.cachesOpened,
    totalCaches: cave.caches.length,
    elapsed: p.elapsed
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
    medCaches: median(runs.map((r) => r.totalCaches ? r.cachesOpened / r.totalCaches : 0)),
    medTime: median(runs.map((r) => r.elapsed))
  };
}

console.log(`=== Lantern Drift Fun & Skill-Expression Simulation (${NUM_SEEDS} seeds × 4 tiers × 3 bots = ${NUM_SEEDS * 12} runs) ===`);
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
    `${st.name.padEnd(24)} | done=${(st.completion * 100).toFixed(1)}% | combo=${st.medCombo.toFixed(1)} | surge=${(st.medSurge * 100).toFixed(1)}% | ★2+=${(st.star2Rate * 100).toFixed(1)}% | ★3=${(st.star3Rate * 100).toFixed(1)}% | resets=${st.medResets.toFixed(1)} | motes=${(st.medMotes * 100).toFixed(0)}% | caches=${(st.medCaches * 100).toFixed(0)}% | t=${st.medTime.toFixed(1)}s`
  );
}

const comboRatio = stats.skilled.medCombo / Math.max(0.1, stats.passive.medCombo);
console.log(`\nSkill ratio (Bot C / Bot A peak combo): ${comboRatio.toFixed(2)}×`);
console.log(`3-Star separation (Bot C - Bot A):     ${((stats.skilled.star3Rate - stats.passive.star3Rate) * 100).toFixed(1)} pts`);

assert.equal(stats.passive.completion, 1, 'Bot A (Passive 0-Gear) must complete 100% of caves');
assert.equal(stats.active_base.completion, 1, 'Bot B (Active 0-Gear) must complete 100% of caves');
assert.equal(stats.skilled.completion, 1, 'Bot C (Skilled Geared) must complete 100% of caves');
assert.ok(comboRatio >= 2.0, `Expected skilled combo ratio >= 2.0×, got ${comboRatio.toFixed(2)}×`);
assert.ok(stats.skilled.medSurge >= 0.30, `Expected skilled surge uptime >= 30%, got ${(stats.skilled.medSurge * 100).toFixed(1)}%`);
assert.ok(stats.skilled.star3Rate - stats.passive.star3Rate >= 0.45, `Expected 3-Star skill separation >= 45pts`);

console.log('\nPASS: All cave fun & zero-softlock health bands met!');
