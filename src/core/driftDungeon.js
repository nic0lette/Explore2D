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
  const relicPos = { x: width * 0.5, y: height - 82 };
  const portalPos = { x: relicPos.x, y: relicPos.y };
  const gateY = height - 265;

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

  // Place gentle rounded stone islands outside the guaranteed clear center corridor & strictly above the gate corridor
  const islandCount = 12 + tier * 4;
  for (let tries = 0; tries < islandCount * 14 && islands.length < islandCount; tries++) {
    const ix = randRange(rng, 70, width - 70);
    const iy = randRange(rng, 250, gateY - 190);
    const ir = randRange(rng, 34, 62);
    if (distToCenterPath(ix, iy) < ir + 68) continue;
    if (islands.some((o) => Math.hypot(ix - o.x, iy - o.y) < ir + o.r + 36)) continue;
    islands.push({ x: ix, y: iy, r: ir });
  }

  // Place swirling wind currents guiding the flow down the cavern (strictly above gate corridor)
  for (let i = 1; i < pathPoints.length - 1; i++) {
    if (pathPoints[i].y > gateY - 150) continue;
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

  // Place luminous bouncy spore pads near corners/turns strictly above the gate corridor
  const upperPoints = pathPoints.filter((pt) => pt.y < gateY - 170 && pt.y > 160);
  const sporeSource = upperPoints.length > 0 ? upperPoints : pathPoints.slice(1, -1);
  const sporeCount = 6 + tier * 2;
  for (let i = 0; i < sporeCount; i++) {
    const segIdx = Math.min(sporeSource.length - 1, Math.floor((i + 0.5) * (sporeSource.length / sporeCount)));
    const pt = sporeSource[segIdx];
    for (let attempt = 0; attempt < 6; attempt++) {
      const side = (i + attempt) % 2 === 0 ? -1 : 1;
      const sx = Math.max(70, Math.min(width - 70, pt.x + side * randRange(rng, 58, 128)));
      const sy = Math.max(185, Math.min(gateY - 174, pt.y + randRange(rng, -55, 55)));
      if (islands.some((o) => Math.hypot(sx - o.x, sy - o.y) < o.r + 24)) continue;
      if (spores.some((s) => Math.hypot(sx - s.x, sy - s.y) < 44)) continue;
      spores.push({ id: `sp-${i}`, x: sx, y: sy, r: 22, pulse: 0 });
      break;
    }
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
  const bellX = Math.max(120, Math.min(width - 120, pathPoints[pathPoints.length - 2].x + (rng() < 0.5 ? -80 : 80)));
  const bellY = gateY - 82;
  gates.push({
    id: 'gate-1',
    y: gateY,
    bellX,
    bellY,
    bellR: 24,
    open: false,
    alpha: 1
  });

  // Safety filter: ensure nothing in the gate recovery corridor blocks or traps a rebounding player
  for (let i = islands.length - 1; i >= 0; i--) {
    if (islands[i].y + islands[i].r > gateY - 150) islands.splice(i, 1);
  }
  for (let i = spores.length - 1; i >= 0; i--) {
    if (spores[i].y + spores[i].r > gateY - 150) spores.splice(i, 1);
  }
  for (let i = currents.length - 1; i >= 0; i--) {
    if (currents[i].vy > 0 && currents[i].y + currents[i].r > gateY - 140) currents.splice(i, 1);
  }

  // Dedicated rising updraft directly beneath the crystal bell for guaranteed zero-gear recovery
  // (calms automatically once gate-1 opens so you glide smoothly into the Relic Sanctum)
  currents.push({
    id: 'cur-gate-bell',
    gateId: 'gate-1',
    x: bellX,
    y: gateY - 56,
    r: 105,
    vx: 0,
    vy: -320
  });

  // Add atmospheric mist bands (softened & widened by Moss Lantern)
  if (tier >= 2) {
    darkBands.push({ y0: height * 0.28, y1: height * 0.62 });
  } else {
    darkBands.push({ y0: height * 0.36, y1: height * 0.54 });
  }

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
      nearPortal: false,
      sway: 0
    }
  };
}

export function stepDriftCave(state, dt, input, events) {
  const cave = state.activeDungeon;
  if (!cave || cave.style !== 'drift') return;
  const p = cave.player;
  const gear = state.gear;

  // Gravity-driven drift steering — brisk fall at first, progressive control from gear!
  let ix = input.moveX || 0;
  let iy = input.moveY || 0;
  const mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
  }

  let gravity;
  let maxFall;
  let horizAccel;
  let maxHoriz;
  let horizDrag;
  let vertDrag;
  let upThrust;
  let downThrust;
  let currentMult;

  if (gear.glider) {
    gravity = 125;
    maxFall = 128;
    horizAccel = 560;
    maxHoriz = 265;
    horizDrag = 2.4;
    vertDrag = 1.8;
    upThrust = 360;
    downThrust = 220;
    currentMult = 2.6;
  } else if (gear.cloak) {
    gravity = 230;
    maxFall = 188;
    horizAccel = 445;
    maxHoriz = 215;
    horizDrag = 2.5;
    vertDrag = 1.0;
    upThrust = 210;
    downThrust = 190;
    currentMult = 1.9;
  } else {
    gravity = 320;
    maxFall = 255;
    horizAccel = 360;
    maxHoriz = 175;
    horizDrag = 2.6;
    vertDrag = 0.7;
    upThrust = 155;
    downThrust = 200;
    currentMult = 1.5;
  }

  p.vy += gravity * dt;

  if (Math.abs(ix) > 0.05) {
    p.vx += ix * horizAccel * dt;
    p.facing = ix > 0 ? 1 : -1;
  }
  if (iy < -0.05) {
    p.vy += iy * upThrust * dt;
  } else if (iy > 0.05) {
    p.vy += iy * downThrust * dt;
  }

  // Wind current influence
  let inCurrent = false;
  for (const c of cave.currents) {
    if (c.gateId && cave.gates.some((g) => g.id === c.gateId && g.open)) continue;
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d < c.r) {
      inCurrent = true;
      const strength = (1 - d / c.r) * currentMult;
      p.vx += c.vx * strength * dt;
      p.vy += c.vy * strength * dt;
    }
  }

  // Separate horizontal & vertical air damping
  p.vx *= Math.exp(-horizDrag * dt);
  p.vy *= Math.exp(-vertDrag * dt);

  const horizCap = inCurrent ? maxHoriz * 1.3 : maxHoriz;
  if (p.vx > horizCap) p.vx = horizCap;
  else if (p.vx < -horizCap) p.vx = -horizCap;

  const fallCap = iy > 0.35 ? maxFall * 1.25 : maxFall;
  if (p.vy > fallCap) p.vy = fallCap;
  else if (p.vy < -420) p.vy = -420;

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.sway += dt * 3;

  // Soft cavern wall cushions (Wall-Grip Gloves damp slides and give crisp kick-offs)
  const wallPad = 30 + DRIFT_RADIUS;
  if (p.x < wallPad) {
    p.x = wallPad;
    if (gear.wall_gloves) {
      if (p.vy > 80) p.vy *= 0.65;
      p.vx = Math.max(Math.abs(p.vx) * 0.7, 95);
      if (iy < -0.15) p.vy = Math.min(p.vy, -145);
    } else {
      p.vx = Math.abs(p.vx) * 0.45;
    }
  } else if (p.x > cave.width - wallPad) {
    p.x = cave.width - wallPad;
    if (gear.wall_gloves) {
      if (p.vy > 80) p.vy *= 0.65;
      p.vx = -Math.max(Math.abs(p.vx) * 0.7, 95);
      if (iy < -0.15) p.vy = Math.min(p.vy, -145);
    } else {
      p.vx = -Math.abs(p.vx) * 0.45;
    }
  }
  if (p.y < 52 + DRIFT_RADIUS) {
    p.y = 52 + DRIFT_RADIUS;
    p.vy = Math.abs(p.vy) * 0.4;
  } else if (p.y > cave.height - 46 - DRIFT_RADIUS) {
    p.y = cave.height - 46 - DRIFT_RADIUS;
    p.vy = -Math.max(45, Math.abs(p.vy) * 0.45);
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
      if (Math.abs(nx) < 0.12 && ny < -0.5) {
        p.vx += (p.x >= isl.x ? 1 : -1) * 55;
      }
      if (gear.wall_gloves && ny < -0.2) {
        p.vy = Math.min(p.vy, -135);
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
      const launch = gear.spring_boots ? 380 : 285;
      p.vx = nx * launch;
      p.vy = ny * launch - (gear.spring_boots ? 115 : 65);
      if (ny < 0.25) {
        p.vy = Math.min(p.vy, -(gear.spring_boots ? 360 : 275));
      }
      sp.pulse = 1;
      events.push({ type: 'spore_bounce', x: sp.x, y: sp.y });
    }
  }

  // Crystal bell & soft root curtain gate
  for (const g of cave.gates) {
    if (!g.open) {
      if (Math.hypot(p.x - g.bellX, p.y - g.bellY) <= g.bellR + DRIFT_RADIUS + 14) {
        g.open = true;
        events.push({ type: 'switch', switchId: g.id, tx: g.bellX / 32, ty: g.bellY / 32, gateIds: [g.id], x: g.bellX, y: g.bellY });
      } else if (p.y > g.y - DRIFT_RADIUS - 6) {
        p.y = g.y - DRIFT_RADIUS - 6;
        p.vy = -Math.max(380, Math.abs(p.vy) * 0.9);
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
  if (!cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= DRIFT_RADIUS + 34) {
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

  // Bottom-only exit portal (blooms at the Relic Sanctum once claimed)
  p.nearPortal = Boolean(cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= 64);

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
