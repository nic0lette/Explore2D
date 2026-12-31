/**
 * Floating Lantern Drift cavern generator & buoyant physics simulation.
 * Dreamy, zero-punishment vertical/winding cave gliding: press & drag anywhere
 * to steer your warm lantern-explorer through wind currents, bouncy spore pads,
 * chime motes, and root curtains guarding the Relic Sanctum.
 */

import { RESOURCE, TIER_INFO, SURVIVAL } from './constants.js';
import { mulberry32, hashSeed, randRange } from './prng.js';

export const DRIFT_RADIUS = 13;

export function generateDriftCave(worldSeed, entranceId, tier = 1) {
  const seed = hashSeed(`${worldSeed}::drift::${entranceId}::t${tier}`);
  const rng = mulberry32(seed);
  const info = TIER_INFO[tier];

  const width = 620;
  const height = 1480 + tier * 240; // rich vertical descent

  const islands = []; // soft rounded rock bumps to glide around/bounce softly off
  const currents = []; // gentle swirling wind current zones
  const spores = []; // glowing bouncy mushroom pads
  const chimes = []; // collectible musical motes
  const gates = []; // soft glowing root curtain unlocked by touching crystal bell
  const darkBands = []; // misty atmospheric bands widened by Moss Lantern

  const spawn = { x: width * 0.5, y: 110 };
  const portalPos = { x: width * 0.5, y: 100 };

  // Build organic winding path centerline so every cavern is effortlessly navigable
  const pathPoints = [];
  const segments = 7 + tier;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const py = 120 + t * (height - 260);
    const sway = Math.sin(t * Math.PI * (2 + tier * 0.35) + seed * 0.01) * 145;
    const px = i === 0 || i === segments ? width * 0.5 : Math.max(130, Math.min(width - 130, width * 0.5 + sway));
    pathPoints.push({ x: px, y: py });
  }

  function distToCenterPath(x, y) {
    let best = Infinity;
    for (let i = 0; i < pathPoints.length - 1; i++) {
      const a = pathPoints[i];
      const b = pathPoints[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (len2 || 1)));
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      best = Math.min(best, Math.hypot(x - cx, y - cy));
    }
    return best;
  }

  // Place gentle rounded stone islands outside the guaranteed clear center corridor
  const islandCount = 12 + tier * 4;
  for (let tries = 0; tries < islandCount * 14 && islands.length < islandCount; tries++) {
    const ix = randRange(rng, 70, width - 70);
    const iy = randRange(rng, 250, height - 240);
    const ir = randRange(rng, 34, 62);
    if (distToCenterPath(ix, iy) < ir + 68) continue;
    if (islands.some((o) => Math.hypot(ix - o.x, iy - o.y) < ir + o.r + 36)) continue;
    islands.push({ x: ix, y: iy, r: ir });
  }

  // Place swirling wind currents guiding the flow down the cavern!
  for (let i = 1; i < pathPoints.length - 1; i++) {
    const a = pathPoints[i - 1];
    const b = pathPoints[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    currents.push({
      id: `cur-${i}`,
      x: pathPoints[i].x,
      y: pathPoints[i].y,
      r: 76,
      vx: ((b.x - a.x) / len) * 120,
      vy: ((b.y - a.y) / len) * 120
    });
  }

  // Place luminous bouncy spore pads near corners/turns
  const sporeCount = 6 + tier * 2;
  for (let i = 0; i < sporeCount; i++) {
    const segIdx = Math.min(pathPoints.length - 1, Math.floor((i + 0.5) * (pathPoints.length / sporeCount)));
    const pt = pathPoints[segIdx];
    const side = i % 2 === 0 ? -1 : 1;
    const sx = Math.max(70, Math.min(width - 70, pt.x + side * randRange(rng, 58, 118)));
    const sy = pt.y + randRange(rng, -35, 35);
    if (islands.some((o) => Math.hypot(sx - o.x, sy - o.y) < o.r + 24)) continue;
    spores.push({ id: `sp-${i}`, x: sx, y: sy, r: 22, pulse: 0 });
  }

  // Place floating musical chime motes along joyful arcs
  const bonusRes = tier === 1 ? RESOURCE.MOSS : tier === 2 ? RESOURCE.FIBER : tier === 3 ? RESOURCE.CRYSTAL : RESOURCE.MOSS;
  let chimeSeq = 1;
  for (let i = 0; i < pathPoints.length - 1; i++) {
    const a = pathPoints[i];
    const b = pathPoints[i + 1];
    for (let s = 1; s <= 2; s++) {
      const f = s / 3;
      const cx = a.x + (b.x - a.x) * f + randRange(rng, -28, 28);
      const cy = a.y + (b.y - a.y) * f;
      chimes.push({
        id: `ch-${chimeSeq++}`,
        x: Math.max(60, Math.min(width - 60, cx)),
        y: cy,
        resource: s === 1 ? bonusRes : i % 2 === 0 ? RESOURCE.BERRY : RESOURCE.MOSS,
        amount: 1,
        collected: false
      });
    }
  }

  // Add 1 serene crystal bell chime unlocking a glowing root curtain above the sanctum
  const gateY = height - 265;
  const bellX = Math.max(120, Math.min(width - 120, pathPoints[pathPoints.length - 2].x + (rng() < 0.5 ? -80 : 80)));
  const bellY = gateY - 120;
  gates.push({
    id: 'gate-1',
    y: gateY,
    bellX,
    bellY,
    bellR: 20,
    open: false,
    alpha: 1
  });

  // Add atmospheric mist bands (softened & widened by Moss Lantern)
  if (tier >= 2) {
    darkBands.push({ y0: height * 0.28, y1: height * 0.62 });
  } else {
    darkBands.push({ y0: height * 0.36, y1: height * 0.54 });
  }

  const relicPos = { x: width * 0.5, y: height - 125 };

  return {
    style: 'drift',
    id: `${worldSeed}:drift:${entranceId}`,
    worldSeed,
    entranceId,
    tier,
    name: info.name,
    reward: info.reward,
    rewardCount: info.rewardCount,
    width,
    height,
    spawn,
    portalPos,
    relicPos,
    relicCollected: false,
    islands,
    currents,
    spores,
    chimes,
    gates,
    darkBands,
    pathPoints,
    player: {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 1,
      trail: [],
      chimeCombo: 0,
      chimeComboTimer: 0,
      nearPortal: true,
      sway: 0
    }
  };
}

export function stepDriftCave(state, dt, input, events) {
  const cave = state.activeDungeon;
  if (!cave || cave.style !== 'drift') return;
  const p = cave.player;
  const gear = state.gear;

  // Dreamy buoyant steering — press & drag anywhere (or WASD/Arrows)
  let ix = input.moveX || 0;
  let iy = input.moveY || 0;
  const mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
  }

  const accel = gear.glider ? 520 : 410;
  const maxSpeed = gear.glider ? 255 : 210;
  const drag = gear.glider ? 2.4 : 2.1;

  if (mag > 0.08) {
    p.vx += ix * accel * dt;
    p.vy += iy * accel * dt;
    if (Math.abs(ix) > 0.1) p.facing = ix > 0 ? 1 : -1;
  } else {
    // Gentle paper-lantern downward float when idle (super soothing!)
    p.vy += 26 * dt;
  }

  // Wind current influence
  let inCurrent = false;
  for (const c of cave.currents) {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d < c.r) {
      inCurrent = true;
      const strength = (1 - d / c.r) * (gear.glider ? 2.8 : 1.7);
      p.vx += c.vx * strength * dt;
      p.vy += c.vy * strength * dt;
    }
  }

  // Soft air damping
  const damp = Math.exp(-drag * dt);
  p.vx *= damp;
  p.vy *= damp;

  const spd = Math.hypot(p.vx, p.vy);
  const cap = inCurrent ? maxSpeed * 1.35 : maxSpeed;
  if (spd > cap) {
    p.vx = (p.vx / spd) * cap;
    p.vy = (p.vy / spd) * cap;
  }

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.sway += dt * 3;

  // Soft cavern wall cushions
  const wallPad = 30 + DRIFT_RADIUS;
  if (p.x < wallPad) {
    p.x = wallPad;
    p.vx = Math.abs(p.vx) * (gear.wall_gloves ? 0.65 : 0.45);
  } else if (p.x > cave.width - wallPad) {
    p.x = cave.width - wallPad;
    p.vx = -Math.abs(p.vx) * (gear.wall_gloves ? 0.65 : 0.45);
  }
  if (p.y < 52 + DRIFT_RADIUS) {
    p.y = 52 + DRIFT_RADIUS;
    p.vy = Math.abs(p.vy) * 0.4;
  } else if (p.y > cave.height - 46 - DRIFT_RADIUS) {
    p.y = cave.height - 46 - DRIFT_RADIUS;
    p.vy = -Math.abs(p.vy) * 0.4;
  }

  // Soft stone island bounces (impossible to get stuck!)
  for (const isl of cave.islands) {
    const dx = p.x - isl.x;
    const dy = p.y - isl.y;
    const d = Math.hypot(dx, dy);
    const minDist = isl.r + DRIFT_RADIUS;
    if (d < minDist && d > 0.001) {
      const nx = dx / d;
      const ny = dy / d;
      p.x = isl.x + nx * minDist;
      p.y = isl.y + ny * minDist;
      const vn = p.vx * nx + p.vy * ny;
      if (vn < 0) {
        const bounce = gear.wall_gloves ? 1.35 : 1.2;
        p.vx -= bounce * vn * nx;
        p.vy -= bounce * vn * ny;
      }
    }
  }

  // Luminous bouncy spore pads!
  for (const sp of cave.spores) {
    if (sp.pulse > 0) sp.pulse = Math.max(0, sp.pulse - dt * 2.8);
    const dx = p.x - sp.x;
    const dy = p.y - sp.y;
    const d = Math.hypot(dx, dy);
    if (d < sp.r + DRIFT_RADIUS && d > 0.001) {
      const nx = dx / d;
      const ny = dy / d;
      const launch = gear.spring_boots ? 340 : 265;
      p.vx = nx * launch;
      p.vy = ny * launch - 40;
      sp.pulse = 1;
      events.push({ type: 'spore_bounce', x: sp.x, y: sp.y });
    }
  }

  // Crystal bell & soft root curtain gate
  for (const g of cave.gates) {
    if (!g.open) {
      if (Math.hypot(p.x - g.bellX, p.y - g.bellY) <= g.bellR + DRIFT_RADIUS + 8) {
        g.open = true;
        events.push({ type: 'switch', switchId: g.id, tx: g.bellX / 32, ty: g.bellY / 32, gateIds: [g.id], x: g.bellX, y: g.bellY });
      } else if (p.y > g.y - DRIFT_RADIUS - 6 && p.y < g.y + 18) {
        p.y = g.y - DRIFT_RADIUS - 6;
        p.vy = -Math.max(95, Math.abs(p.vy) * 0.65);
        events.push({ type: 'spore_bounce', x: p.x, y: g.y });
      }
    } else if (g.alpha > 0) {
      g.alpha = Math.max(0, g.alpha - dt * 2.2);
    }
  }

  // Collectible floating chime motes with ascending combo pitch!
  if (p.chimeComboTimer > 0) {
    p.chimeComboTimer = Math.max(0, p.chimeComboTimer - dt);
    if (p.chimeComboTimer <= 0) p.chimeCombo = 0;
  }
  for (const ch of cave.chimes) {
    if (ch.collected) continue;
    if (Math.hypot(p.x - ch.x, p.y - ch.y) <= DRIFT_RADIUS + 18) {
      ch.collected = true;
      p.chimeCombo = Math.min(8, p.chimeCombo + 1);
      p.chimeComboTimer = 2.6;
      state.inventory[ch.resource] = (state.inventory[ch.resource] || 0) + ch.amount;
      events.push({
        type: 'chime',
        combo: p.chimeCombo,
        resource: ch.resource,
        amount: ch.amount,
        x: ch.x,
        y: ch.y
      });
    }
  }

  // Relic Sanctum claim!
  if (!cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= DRIFT_RADIUS + 26) {
    cave.relicCollected = true;
    state.inventory[cave.reward] = (state.inventory[cave.reward] || 0) + cave.rewardCount;
    if (cave.reward === RESOURCE.SUNSTONE) {
      state.hasSunstone = true;
    }
    state.clearedDungeons.add(cave.entranceId);
    state.stats.dungeonsCleared = state.clearedDungeons.size;
    events.push({
      type: 'relic',
      entranceId: cave.entranceId,
      tier: cave.tier,
      reward: cave.reward,
      rewardCount: cave.rewardCount,
      x: cave.relicPos.x,
      y: cave.relicPos.y
    });
  }

  // Ribbon trail
  p.trail.push({ x: p.x, y: p.y, life: 0.45 });
  if (p.trail.length > 22) p.trail.shift();
  for (let i = p.trail.length - 1; i >= 0; i--) {
    p.trail[i].life -= dt;
    if (p.trail[i].life <= 0) p.trail.splice(i, 1);
  }

  // Near top entry portal OR claimed-relic sanctum portal
  const nearEntry = Math.hypot(p.x - cave.portalPos.x, p.y - cave.portalPos.y) <= 44;
  const nearRelicPortal = cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= 50;
  p.nearPortal = nearEntry || nearRelicPortal;

  // Gentle cozy survival clock
  if (state.mode === 'cozy') {
    let coldDrain = SURVIVAL.WARMTH_DRAIN_DUNGEON_BASE * 0.55 + (cave.tier - 1) * 0.03;
    if (gear.cloak) coldDrain *= SURVIVAL.CLOAK_COLD_MULT;
    if (gear.lantern) coldDrain *= SURVIVAL.LANTERN_COLD_MULT;
    if (state.hasSunstone) {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_SUNSTONE * dt);
    } else {
      state.warmth = Math.max(0, state.warmth - coldDrain * dt);
    }
    state.energy = Math.max(0, state.energy - SURVIVAL.ENERGY_DRAIN_DUNGEON * 0.45 * dt);
    if (state.warmth <= 0 || state.energy <= 0) {
      events.push({ type: 'dungeon_rescue' });
    }
  } else {
    state.warmth = SURVIVAL.MAX_WARMTH;
    state.energy = SURVIVAL.MAX_ENERGY;
  }

  state.timeOfDay += (dt * 0.35) / SURVIVAL.DAY_LENGTH_SEC;
  if (state.timeOfDay >= 1) {
    state.timeOfDay -= 1;
    state.day += 1;
    events.push({ type: 'new_day', day: state.day });
  }
}
