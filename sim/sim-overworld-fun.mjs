/**
 * Overworld Momentum, Forage Streak, Chime Shrine, Weather & Quartz Economy Simulator.
 * Compares Walk-Only vs Active Dash/Streak/Wisp/Shrine Explorer across 20 seeds.
 */

import assert from 'node:assert/strict';
import { OW_TILE, RESOURCE, STRUCTURE, SURVIVAL, WEATHER_TYPES } from '../src/core/constants.js';
import { createGameState, stepGame, triggerAction, upgradeHearth, craftRecipe } from '../src/core/gameState.js';
import { tileIndex } from '../src/core/worldGen.js';

const NUM_SEEDS = 20;
const DT = 0.1;

function nextBfsStepPx(state, targetTx, targetTy) {
  const w = state.world.size;
  const sx = Math.floor(state.player.x / OW_TILE);
  const sy = Math.floor(state.player.y / OW_TILE);
  if (sx === targetTx && sy === targetTy) return { x: (targetTx + 0.5) * OW_TILE, y: (targetTy + 0.5) * OW_TILE };
  const start = sy * w + sx;
  const goal = targetTy * w + targetTx;
  const parent = new Int32Array(w * w).fill(-1);
  const queue = [start];
  parent[start] = start;
  let head = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let found = false;
  while (head < queue.length && head < 2800) {
    const cur = queue[head++];
    if (cur === goal) { found = true; break; }
    const cx = cur % w;
    const cy = Math.floor(cur / w);
    for (const [ox, oy] of dirs) {
      const nx = cx + ox, ny = cy + oy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= w) continue;
      const ni = ny * w + nx;
      if (parent[ni] !== -1) continue;
      const b = state.world.tiles[ni];
      const pass = state.world.bridgeTiles.has(ni) || b === 2 || b === 3 || b === 4 || b === 5 || (b === 6 && state.gear.wall_gloves) || (b === 7 && state.gear.glider);
      if (!pass && ni !== goal) continue;
      parent[ni] = cur;
      queue.push(ni);
    }
  }
  if (!found) return null;
  let step = goal;
  while (parent[step] !== start && parent[step] !== step) step = parent[step];
  return { x: ((step % w) + 0.5) * OW_TILE, y: (Math.floor(step / w) + 0.5) * OW_TILE };
}

function runForageSim(seed, useDash) {
  const state = createGameState({ seed, mode: 'cozy' });
  const simSeconds = 180; // 3 real minutes of active meadow/grove exploration
  const steps = Math.floor(simSeconds / DT);
  const ignored = new Set();

  for (let i = 0; i < steps; i++) {
    // Pick nearest reachable non-depleted node
    let best = null, bestD = Infinity;
    for (const n of state.world.nodes) {
      if (n.depleted || ignored.has(n.id)) continue;
      const b = state.world.tiles[tileIndex(n.tx, n.ty)];
      if (b !== 2 && b !== 3) continue;
      const d = Math.hypot((n.tx + 0.5) * OW_TILE - state.player.x, (n.ty + 0.5) * OW_TILE - state.player.y);
      if (d < bestD) { bestD = d; best = n; }
    }
    if (!best) {
      stepGame(state, DT, {});
      continue;
    }

    const txPx = (best.tx + 0.5) * OW_TILE;
    const tyPx = (best.ty + 0.5) * OW_TILE;
    const dist = Math.hypot(txPx - state.player.x, tyPx - state.player.y);

    if (!useDash && dist <= 38) {
      const evs = stepGame(state, DT, {});
      if (evs.some((e) => e.type === 'auto_interact')) triggerAction(state, []);
      continue;
    }

    const stepPt = nextBfsStepPx(state, best.tx, best.ty);
    if (!stepPt) { ignored.add(best.id); continue; }
    const dx = stepPt.x - state.player.x;
    const dy = stepPt.y - state.player.y;
    const d = Math.hypot(dx, dy) || 1;
    const pulsePressed = useDash && state.player.dashCooldown <= 0 && dist > 18;
    const evs = stepGame(state, DT, { moveX: dx / d, moveY: dy / d, pulsePressed });
    if (evs.some((e) => e.type === 'auto_interact')) triggerAction(state, []);
  }

  return {
    gatheredPerMin: state.stats.gathered / (simSeconds / 60),
    maxStreak: state.stats.maxForageStreak,
    dashes: state.stats.dashes,
    wisps: state.stats.wispsCaught,
    shrines: state.stats.shrinesSolved
  };
}

function testShrineSolvability(seed) {
  const state = createGameState({ seed, mode: 'cozy' });
  state.gear.wall_gloves = true;
  state.gear.glider = true;
  state.gear.spring_boots = true;
  let solved = 0;
  for (const sh of state.world.shrines) {
    // Place player at stone 0 and run dash-to-next-stone loop
    state.player.x = (sh.stones[0].tx + 0.5) * OW_TILE;
    state.player.y = (sh.stones[0].ty + 0.5) * OW_TILE;
    state.player.dashCooldown = 0;
    sh.activeTimer = 0;
    for (const st of sh.stones) st.lit = false;
    for (let tick = 0; tick < 180 && !sh.solved; tick++) {
      const next = sh.stones.find((s) => !s.lit);
      if (!next) break;
      const stepPt = nextBfsStepPx(state, next.tx, next.ty) || { x: (next.tx + 0.5) * OW_TILE, y: (next.ty + 0.5) * OW_TILE };
      const dx = stepPt.x - state.player.x;
      const dy = stepPt.y - state.player.y;
      const d = Math.hypot(dx, dy) || 1;
      stepGame(state, 0.05, { moveX: dx / d, moveY: dy / d, pulsePressed: state.player.dashCooldown <= 0 });
    }
    if (sh.solved) solved++;
  }
  return { solved, total: state.world.shrines.length };
}

function testWeatherAndQuartzEconomy(seed) {
  const state = createGameState({ seed, mode: 'cozy' });
  let weatherActiveSec = 0;
  const totalSec = SURVIVAL.DAY_LENGTH_SEC * 2;
  const weatherSeen = new Set();
  for (let t = 0; t < totalSec; t += 1.0) {
    stepGame(state, 1.0, {});
    if (state.weather.type !== WEATHER_TYPES.CALM) {
      weatherActiveSec += 1.0;
      weatherSeen.add(state.weather.type);
    }
  }

  // Test Quartz sinks: Wind Chime Post + Resonance Charm + Sunbeam Brew + Hearth Lv 3 & 4
  const inv = state.inventory;
  inv[RESOURCE.WOOD] = 40; inv[RESOURCE.STONE] = 40; inv[RESOURCE.BERRY] = 10;
  inv[RESOURCE.FIBER] = 20; inv[RESOURCE.MOSS] = 20;
  inv[RESOURCE.AMBER_SHARD] = 4; inv[RESOURCE.ECHO_CRYSTAL] = 4; inv[RESOURCE.GALE_FEATHER] = 4;
  inv[RESOURCE.CRYSTAL] = 16; // realistic mid-late game Quartz source total
  const startCrystal = inv[RESOURCE.CRYSTAL];

  upgradeHearth(state, []); // Lv 2
  upgradeHearth(state, []); // Lv 3 (-3 crystal)
  craftRecipe(state, 'resonance_charm', []); // -3 crystal
  craftRecipe(state, 'sunbeam_brew', []); // -1 crystal
  upgradeHearth(state, []); // Lv 4 (-5 crystal)
  const spentCrystal = startCrystal - inv[RESOURCE.CRYSTAL];

  return {
    weatherUptime: weatherActiveSec / totalSec,
    weatherCount: weatherSeen.size,
    quartzSinkRatio: spentCrystal / startCrystal,
    hearthLevel: state.hearthLevel
  };
}

console.log(`=== Overworld Fun, Shrines, Weather & Quartz Economy (${NUM_SEEDS} seeds) ===`);
const walkRes = [], dashRes = [];
let shrinesSolved = 0, shrinesTotal = 0;
let weatherSum = 0, weatherTypesMax = 0, quartzSinkSum = 0;

for (let s = 1; s <= NUM_SEEDS; s++) {
  const seed = `ow-fun-${s}`;
  walkRes.push(runForageSim(seed, false));
  dashRes.push(runForageSim(seed, true));
  const sh = testShrineSolvability(seed);
  shrinesSolved += sh.solved;
  shrinesTotal += sh.total;
  const wq = testWeatherAndQuartzEconomy(seed);
  weatherSum += wq.weatherUptime;
  weatherTypesMax = Math.max(weatherTypesMax, wq.weatherCount);
  quartzSinkSum += wq.quartzSinkRatio;
}

const avg = (arr, fn) => arr.reduce((sum, x) => sum + fn(x), 0) / arr.length;
const walkRate = avg(walkRes, (r) => r.gatheredPerMin);
const dashRate = avg(dashRes, (r) => r.gatheredPerMin);
const walkStreak = avg(walkRes, (r) => r.maxStreak);
const dashStreak = avg(dashRes, (r) => r.maxStreak);
const avgWeather = weatherSum / NUM_SEEDS;
const avgQuartzSink = quartzSinkSum / NUM_SEEDS;

console.log(`Walk-Only gather/min:  ${walkRate.toFixed(1)} | avg max streak: ${walkStreak.toFixed(1)}`);
console.log(`Active Dash gath/min:  ${dashRate.toFixed(1)} | avg max streak: ${dashStreak.toFixed(1)} | avg dashes: ${avg(dashRes, (r) => r.dashes).toFixed(0)} | wisps: ${avg(dashRes, (r) => r.wisps).toFixed(1)}`);
console.log(`Dash/Walk gather ratio: ${(dashRate / Math.max(0.1, walkRate)).toFixed(2)}×`);
console.log(`Chime Shrines solved:  ${shrinesSolved}/${shrinesTotal} (${((shrinesSolved / shrinesTotal) * 100).toFixed(1)}%)`);
console.log(`Dynamic Weather uptime: ${(avgWeather * 100).toFixed(1)}% (up to ${weatherTypesMax} event types / 2 days)`);
console.log(`Quartz sink ratio:     ${(avgQuartzSink * 100).toFixed(1)}% (Hearth Lv3/4 + Charm + Brew)`);

assert.ok(dashRate / Math.max(0.1, walkRate) >= 1.35, `Expected Dash gather ratio >= 1.35×, got ${(dashRate / walkRate).toFixed(2)}×`);
assert.ok(dashStreak >= 4.0, `Expected Active max Forage Streak >= 4, got ${dashStreak.toFixed(1)}`);
assert.equal(shrinesSolved, shrinesTotal, 'Expected 100% of Chime Shrines solvable within timer using Dash');
assert.ok(avgWeather >= 0.25 && avgWeather <= 0.55, `Expected weather uptime 25–55%, got ${(avgWeather * 100).toFixed(1)}%`);
assert.ok(avgQuartzSink >= 0.50, `Expected Quartz sink ratio >= 50%, got ${(avgQuartzSink * 100).toFixed(1)}%`);

console.log('\nPASS: All overworld fun, shrine, weather & Quartz economy checks passed!');
