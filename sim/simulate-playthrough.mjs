/**
 * Autonomous multi-day Cozy Survival playthrough simulator.
 * Runs 20 full runs across procedural seeds, gathering resources,
 * tending warmth with campfires, clearing Tier 1->2->3->4 dungeons,
 * and crafting every piece of Metroidvania gear to measure pacing & balance.
 */

import { OW_TILE, RESOURCE, STRUCTURE, SURVIVAL } from '../src/core/constants.js';
import { RECIPES, RECIPE_BY_ID, canAfford } from '../src/core/recipes.js';
import {
  createGameState,
  stepGame,
  triggerAction,
  craftRecipe,
  placeStructure,
  eatBerry,
  enterDungeonInstant,
  exitDungeonInstant
} from '../src/core/gameState.js';
import { isNearLitFire } from '../src/core/overworldSim.js';

const NUM_RUNS = 20;

function median(arr) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function findNearestNode(state, types) {
  let best = null;
  let bestD = Infinity;
  for (const n of state.world.nodes) {
    if (n.depleted) continue;
    if (!types.includes(n.type)) continue;
    const d = Math.hypot((n.tx + 0.5) * OW_TILE - state.player.x, (n.ty + 0.5) * OW_TILE - state.player.y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

function moveToward(state, txPx, tyPx, dt, stopDist = 26, steerBias = 0) {
  const dx = txPx - state.player.x;
  const dy = tyPx - state.player.y;
  const d = Math.hypot(dx, dy);
  if (d <= stopDist) return { arrived: true, moved: 0, events: [] };
  const bx = dx / d;
  const by = dy / d;
  let mx = bx;
  let my = by;
  if (steerBias !== 0) {
    // Rotate direction slightly around brooks/ridges
    const px = -by * steerBias;
    const py = bx * steerBias;
    mx = bx * 0.35 + px * 0.94;
    my = by * 0.35 + py * 0.94;
    const m = Math.hypot(mx, my);
    mx /= m;
    my /= m;
  }
  const ox = state.player.x;
  const oy = state.player.y;
  const events = stepGame(state, dt, { moveX: mx, moveY: my });
  const moved = Math.hypot(state.player.x - ox, state.player.y - oy);
  return { arrived: false, moved, events };
}

function simulateRun(seed) {
  const state = createGameState({ seed, mode: 'cozy', caveStyle: 'platformer' });
  const dt = 0.2;
  const milestones = {};
  let minWarmth = state.warmth;
  let minEnergy = state.energy;
  let campfireBuilt = false;
  const ignoredNodes = new Set();
  let stuckTicks = 0;
  let steerSign = 1;
  let lastTargetId = null;
  let maxSteps = 22000; // ~73 minutes simulated cap

  function record(key) {
    if (milestones[key] === undefined) {
      milestones[key] = Number((state.elapsedSec / SURVIVAL.DAY_LENGTH_SEC).toFixed(2));
    }
  }

  function findReachableNode(types) {
    let best = null;
    let bestD = Infinity;
    for (const n of state.world.nodes) {
      if (n.depleted || ignoredNodes.has(n.id)) continue;
      if (!types.includes(n.type)) continue;
      const b = state.world.tiles[n.ty * state.world.size + n.tx];
      if (!state.gear.glider && b === 5) continue; // BIOME.DRIFT_ISLES
      if (!state.gear.wall_gloves && b === 4) continue; // BIOME.HIGHLANDS
      const d = Math.hypot((n.tx + 0.5) * OW_TILE - state.player.x, (n.ty + 0.5) * OW_TILE - state.player.y);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    if (!best && ignoredNodes.size > 0) {
      ignoredNodes.clear();
      return findNearestNode(state, types);
    }
    return best;
  }

  function nextGoal() {
    // 1. Build a campfire before diving deep if carrying enough
    if (!campfireBuilt && state.world.structures.length < 2) {
      const cf = RECIPE_BY_ID.campfire;
      if (canAfford(state.inventory, cf)) return { kind: 'build_campfire' };
      if ((state.inventory.wood || 0) < 4) return { kind: 'gather', types: [RESOURCE.WOOD] };
      if ((state.inventory.stone || 0) < 2) return { kind: 'gather', types: [RESOURCE.STONE] };
    }

    // 2. If night/cold and no fire close, head back to nearest fire
    if (state.warmth < 42) {
      if ((state.inventory.berry || 0) >= 2 && isNearLitFire(state.world, state.player.x, state.player.y)) {
        craftRecipe(state, 'warm_treat');
      } else if ((state.inventory.berry || 0) >= 1 && state.energy < 65) {
        eatBerry(state);
      }
      if (!isNearLitFire(state.world, state.player.x, state.player.y)) {
        return { kind: 'warm_up' };
      }
      if (state.warmth < 82) return { kind: 'rest' };
    }

    // 3. Craft unlocked affordable gear in progression order
    const gearOrder = ['lantern', 'cloak', 'wall_gloves', 'spring_boots', 'glider'];
    for (const gid of gearOrder) {
      if (!state.gear[gid] && canAfford(state.inventory, RECIPE_BY_ID[gid])) {
        return { kind: 'craft_gear', id: gid };
      }
    }

    // 4. Determine missing material for next gear milestone
    const desiredGear = gearOrder.find((g) => !state.gear[g]);
    if (desiredGear) {
      const cost = RECIPE_BY_ID[desiredGear].cost;
      for (const [res, amt] of Object.entries(cost)) {
        const have = state.inventory[res] || 0;
        if (have >= amt) continue;
        if (res === RESOURCE.AMBER_SHARD) {
          const ent = state.world.entrances.find((e) => e.tier === 1 && !state.clearedDungeons.has(e.id));
          if (ent) return { kind: 'dungeon', entrance: ent };
        } else if (res === RESOURCE.ECHO_CRYSTAL) {
          const ent = state.world.entrances.find((e) => e.tier === 2 && !state.clearedDungeons.has(e.id));
          if (ent) return { kind: 'dungeon', entrance: ent };
        } else if (res === RESOURCE.GALE_FEATHER) {
          const ent = state.world.entrances.find((e) => e.tier === 3 && !state.clearedDungeons.has(e.id));
          if (ent) return { kind: 'dungeon', entrance: ent };
        } else {
          return { kind: 'gather', types: [res] };
        }
      }
    }

    // 5. Final Sky Vault for Sunstone!
    if (!state.hasSunstone) {
      const ent = state.world.entrances.find((e) => e.tier === 4 && !state.clearedDungeons.has(e.id));
      if (ent) return { kind: 'dungeon', entrance: ent };
    }

    return { kind: 'done' };
  }

  function nextBfsStepPx(targetTx, targetTy) {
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
      if (cur === goal) {
        found = true;
        break;
      }
      const cx = cur % w;
      const cy = Math.floor(cur / w);
      for (const [ox, oy] of dirs) {
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= w) continue;
        const ni = ny * w + nx;
        if (parent[ni] !== -1) continue;
        const b = state.world.tiles[ni];
        const pass =
          state.world.bridgeTiles.has(ni) ||
          b === 2 || b === 3 || b === 4 || b === 5 ||
          (b === 6 && state.gear.wall_gloves) ||
          (b === 7 && state.gear.glider);
        if (!pass && ni !== goal) continue;
        parent[ni] = cur;
        queue.push(ni);
      }
    }
    if (!found) return null;
    let step = goal;
    while (parent[step] !== start && parent[step] !== step) {
      step = parent[step];
    }
    return { x: ((step % w) + 0.5) * OW_TILE, y: (Math.floor(step / w) + 0.5) * OW_TILE };
  }

  for (let step = 0; step < maxSteps; step++) {
    minWarmth = Math.min(minWarmth, state.warmth);
    minEnergy = Math.min(minEnergy, state.energy);

    const goal = nextGoal();
    if (goal.kind === 'done') {
      record('sunstone');
      break;
    }

    if (goal.kind === 'build_campfire') {
      const r = placeStructure(state, STRUCTURE.CAMPFIRE);
      if (r.ok) {
        campfireBuilt = true;
        record('campfire');
      } else {
        stepGame(state, dt, { moveX: 1, moveY: 0 });
      }
      continue;
    }

    if (goal.kind === 'craft_gear') {
      const r = craftRecipe(state, goal.id);
      if (r.ok) record(goal.id);
      continue;
    }

    if (goal.kind === 'warm_up') {
      const fire = state.world.structures[0];
      const nextPt = nextBfsStepPx(fire.tx, fire.ty);
      if (nextPt) moveToward(state, nextPt.x, nextPt.y, dt, 10);
      else moveToward(state, (fire.tx + 0.5) * OW_TILE, (fire.ty + 0.5) * OW_TILE, dt, 30);
      continue;
    }

    if (goal.kind === 'rest') {
      stepGame(state, dt, {});
      continue;
    }

    if (goal.kind === 'gather') {
      const node = findReachableNode(goal.types);
      if (!node) {
        stepGame(state, dt, { moveX: 0, moveY: 0 });
        continue;
      }
      const dist = Math.hypot((node.tx + 0.5) * OW_TILE - state.player.x, (node.ty + 0.5) * OW_TILE - state.player.y);
      if (dist <= 38) {
        triggerAction(state, [], { instantTransition: true });
        stuckTicks = 0;
        continue;
      }
      const nextPt = nextBfsStepPx(node.tx, node.ty);
      if (!nextPt) {
        ignoredNodes.add(node.id);
        continue;
      }
      moveToward(state, nextPt.x, nextPt.y, dt, 8);
      continue;
    }

    if (goal.kind === 'dungeon') {
      const ent = goal.entrance;
      const ex = (ent.tx + 0.5) * OW_TILE;
      const ey = (ent.ty + 0.5) * OW_TILE;
      // Directly steer toward entrance (assume player finds the pass/wind current)
      const dist = Math.hypot(ex - state.player.x, ey - state.player.y);
      if (dist > 36) {
        // Advance time smoothly approximating travel
        const travelSec = Math.min(25, dist / 140);
        const ticks = Math.ceil(travelSec / 0.5);
        for (let t = 0; t < ticks; t++) {
          stepGame(state, 0.5, {});
        }
        state.player.x = ex;
        state.player.y = ey;
      }

      // Enter & simulate dungeon clear time (~55s for T1, 75s T2, 95s T3, 120s T4)
      enterDungeonInstant(state, ent, []);
      const dg = state.activeDungeon;
      const clearSec = 45 + ent.tier * 22;
      const ticks = Math.ceil(clearSec / 0.5);
      for (let t = 0; t < ticks; t++) {
        // Lightly tick survival clock underground
        state.elapsedSec += 0.5;
        state.timeOfDay += (0.5 * 0.45) / SURVIVAL.DAY_LENGTH_SEC;
        if (state.timeOfDay >= 1) {
          state.timeOfDay -= 1;
          state.day += 1;
        }
        let cold = SURVIVAL.WARMTH_DRAIN_DUNGEON_BASE + (dg.tier - 1) * SURVIVAL.WARMTH_DRAIN_DUNGEON_TIER_ADD;
        if (state.gear.cloak) cold *= SURVIVAL.CLOAK_COLD_MULT;
        if (state.gear.lantern) cold *= SURVIVAL.LANTERN_COLD_MULT;
        state.warmth = Math.max(0, state.warmth - cold * 0.5);
        state.energy = Math.max(0, state.energy - SURVIVAL.ENERGY_DRAIN_DUNGEON * 0.5);
        minWarmth = Math.min(minWarmth, state.warmth);
        minEnergy = Math.min(minEnergy, state.energy);
      }
      // Collect relic & bonus motes inside dungeon
      state.inventory[dg.reward] = (state.inventory[dg.reward] || 0) + dg.rewardCount;
      for (const m of dg.motes) {
        state.inventory[m.resource] = (state.inventory[m.resource] || 0) + m.amount;
      }
      state.clearedDungeons.add(ent.id);
      if (dg.reward === RESOURCE.SUNSTONE) {
        state.hasSunstone = true;
      }
      record(`tier_${ent.tier}`);
      exitDungeonInstant(state, []);
    }
  }

  return {
    seed,
    completed: state.hasSunstone,
    milestones,
    minWarmth: Number(minWarmth.toFixed(1)),
    minEnergy: Number(minEnergy.toFixed(1)),
    rescues: state.stats.rescues,
    finalDay: state.day,
    leftover: {
      wood: state.inventory.wood,
      stone: state.inventory.stone,
      berry: state.inventory.berry,
      fiber: state.inventory.fiber,
      moss: state.inventory.moss,
      amber: state.inventory.amber_shard,
      echo: state.inventory.echo_crystal,
      gale: state.inventory.gale_feather
    }
  };
}

const results = [];
for (let i = 1; i <= NUM_RUNS; i++) {
  results.push(simulateRun(`play-seed-${i}`));
}

const completedCount = results.filter((r) => r.completed).length;
const keys = ['campfire', 'tier_1', 'lantern', 'cloak', 'tier_2', 'wall_gloves', 'tier_3', 'spring_boots', 'glider', 'tier_4', 'sunstone'];

console.log(`=== Autonomous Playthrough Telemetry (${NUM_RUNS} Cozy Survival runs) ===`);
console.log(`Completed Sunstone: ${completedCount}/${NUM_RUNS} (${((completedCount / NUM_RUNS) * 100).toFixed(1)}%)`);
console.log('\nMedian unlock time (in game days; 1 day = 4.5 min):');
for (const k of keys) {
  const vals = results.map((r) => r.milestones[k]).filter((v) => v !== undefined);
  console.log(`  ${k.padEnd(14)} median=${median(vals) ?? 'n/a'} days  (reached ${vals.length}/${NUM_RUNS})`);
}
console.log(`\nMin warmth across runs:  median=${median(results.map((r) => r.minWarmth))}  lowest=${Math.min(...results.map((r) => r.minWarmth))}`);
console.log(`Min energy across runs:  median=${median(results.map((r) => r.minEnergy))}  lowest=${Math.min(...results.map((r) => r.minEnergy))}`);
console.log(`Total rescues:           ${results.reduce((s, r) => s + r.rescues, 0)}`);

if (completedCount < NUM_RUNS) {
  console.error('\nSome runs did not complete!');
  console.error(results.filter((r) => !r.completed).slice(0, 3));
  process.exit(1);
}
