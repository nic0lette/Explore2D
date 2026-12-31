/**
 * Floating Lantern Drift cavern generator & buoyant kinetic flow simulation.
 * Preserves 100% zero-gear horizontal-only solvability while adding:
 * - Lantern Pulse (buoyant directional air-burst + resonance ring)
 * - Sunbeam Hoops (tangent speed boost + combo + instant Pulse reset)
 * - Resonant Buds (bloom into 3 motes + temporary updraft when pulsed)
 * - Star Caches (risk-reward side alcoves with Quartz & bonus loot)
 * - Tier 2–4 identities: Drifting Jelly-Wisps, Rhythmic Cross-Gusts, Harmony Bell
 * - Lantern Surge (flow combo >= threshold) & 1–3 Star Cave Mastery ratings
 */

import { RESOURCE, TIER_INFO, SURVIVAL, DRIFT_TUNING } from './constants.js';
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
  const hoops = []; // golden Sunbeam Hoops along curved flow lines
  const buds = []; // Resonant Buds that bloom when pulsed
  const caches = []; // risk-reward Star Caches tucked off-centerline
  const wisps = []; // T2–T4 Drifting Jelly-Wisps
  const crossGusts = []; // T3–T4 Rhythmic Cross-Gusts
  const mistFlares = []; // temporary light clear flashes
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
    const ir = randRange(rng, 34, 58);
    const ix = randRange(rng, 30 + ir + 42, width - 30 - ir - 42);
    const iy = randRange(rng, 250, gateY - 190);
    if (distToCenterPath(ix, iy) < ir + 68) continue;
    if (islands.some((o) => Math.hypot(ix - o.x, iy - o.y) < ir + o.r + 42)) continue;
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
      spores.push({ id: `sp-${i}`, x: sx, y: sy, r: 22, pulse: 0, luminous: tier >= 2 });
      break;
    }
  }

  // Place Sunbeam Hoops along sweeping path tangents (above gate corridor)
  const hoopCount = 3 + tier;
  for (let i = 0; i < hoopCount; i++) {
    const frac = (i + 0.65) / (hoopCount + 0.35);
    const targetY = 210 + frac * (gateY - 400);
    // Interpolate along pathPoints
    let pt = pathPoints[1];
    let tx = 0;
    let ty = 1;
    for (let s = 0; s < pathPoints.length - 1; s++) {
      const a = pathPoints[s];
      const b = pathPoints[s + 1];
      if (targetY >= a.y && targetY <= b.y) {
        const f = (targetY - a.y) / Math.max(1, b.y - a.y);
        pt = { x: a.x + (b.x - a.x) * f, y: targetY };
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        tx = (b.x - a.x) / len;
        ty = (b.y - a.y) / len;
        break;
      }
    }
    const hx = Math.max(85, Math.min(width - 85, pt.x + (i % 2 === 0 ? 1 : -1) * randRange(rng, 10, 38)));
    if (islands.some((o) => Math.hypot(hx - o.x, pt.y - o.y) < o.r + 28)) continue;
    hoops.push({
      id: `hoop-${i + 1}`,
      x: hx,
      baseX: hx,
      y: pt.y,
      r: 36,
      tx,
      ty,
      angle: Math.atan2(ty, tx),
      triggered: false,
      flash: 0,
      cooldown: 0,
      driftAmp: tier === 4 ? randRange(rng, 28, 52) : 0,
      driftFreq: tier === 4 ? randRange(rng, 0.9, 1.4) : 0,
      phase: rng() * Math.PI * 2
    });
  }

  // Place Resonant Buds tucked near islands/flanks (pulse to bloom into 3 chimes + micro-updraft)
  const budCount = 3 + tier;
  for (let i = 0; i < budCount; i++) {
    const segIdx = Math.min(sporeSource.length - 1, Math.floor((i + 0.4) * (sporeSource.length / budCount)));
    const pt = sporeSource[segIdx];
    for (let attempt = 0; attempt < 10; attempt++) {
      const side = (i + attempt) % 2 === 0 ? 1 : -1;
      const bx = Math.max(92, Math.min(width - 92, pt.x + side * randRange(rng, 48, 120)));
      const by = Math.max(195, Math.min(gateY - 195, pt.y + randRange(rng, -55, 55)));
      if (islands.some((o) => Math.hypot(bx - o.x, by - o.y) < o.r + 56)) continue;
      if (spores.some((s) => Math.hypot(bx - s.x, by - s.y) < 52)) continue;
      if (buds.some((b) => Math.hypot(bx - b.x, by - b.y) < 92)) continue;
      buds.push({ id: `bud-${i + 1}`, x: bx, y: by, r: 20, bloomed: false, bloomAnim: 0, updraftTimer: 0, bumpCd: 0 });
      break;
    }
  }

  // Place Risk-Reward Star Caches off-centerline (never blocking main corridor)
  const cacheCount = tier === 4 ? 3 : 2;
  const cacheMinY = 260;
  const cacheMaxY = Math.max(cacheMinY + 120, gateY - 220);
  for (let i = 0; i < cacheCount; i++) {
    const cyTarget = cacheMinY + ((i + 0.5) / cacheCount) * (cacheMaxY - cacheMinY);
    const side = i % 2 === 0 ? 1 : -1;
    let cx = side > 0 ? width - 92 : 92;
    let cy = cyTarget;
    for (let tries = 0; tries < 14; tries++) {
      const testX = side > 0 ? randRange(rng, width - 135, width - 66) : randRange(rng, 66, 135);
      const testY = Math.max(cacheMinY, Math.min(cacheMaxY, cyTarget + randRange(rng, -70, 70)));
      if (islands.some((o) => Math.hypot(testX - o.x, testY - o.y) < o.r + 30)) continue;
      if (caches.some((c) => Math.hypot(testX - c.x, testY - c.y) < 160)) continue;
      cx = testX;
      cy = testY;
      break;
    }
    // Remove any island directly overlapping this cache alcove
    for (let j = islands.length - 1; j >= 0; j--) {
      if (Math.hypot(islands[j].x - cx, islands[j].y - cy) < islands[j].r + 36) {
        islands.splice(j, 1);
      }
    }
    caches.push({
      id: `cache-${i + 1}`,
      x: cx,
      y: cy,
      r: 23,
      opened: false,
      resource: tier >= 2 ? RESOURCE.CRYSTAL : RESOURCE.MOSS,
      amount: tier >= 2 ? 1 : 2,
      bonusResource: tier >= 3 ? RESOURCE.GALE_FEATHER : tier === 2 ? RESOURCE.ECHO_CRYSTAL : RESOURCE.BERRY,
      bonusAmount: 1,
      openAnim: 0
    });
  }

  // Tier 2–4: Drifting Jelly-Wisps (gentle horizontally oscillating bouncy lanterns)
  if (tier >= 2) {
    const wispCount = tier + 1;
    for (let i = 0; i < wispCount; i++) {
      const wy = 280 + ((i + 0.5) / wispCount) * Math.max(200, gateY - 490);
      const baseX = width * 0.5 + (i % 2 === 0 ? -1 : 1) * randRange(rng, 30, 95);
      wisps.push({
        id: `jw-${i + 1}`,
        baseX,
        x: baseX,
        y: wy,
        r: 18,
        amp: randRange(rng, 58, 98),
        freq: randRange(rng, 1.1, 1.85),
        phase: rng() * Math.PI * 2,
        pulse: 0,
        bounceCd: 0
      });
    }
  }

  // Tier 3–4: Rhythmic Cross-Gusts (lateral pulsing wind bands carrying players toward caches/hoops)
  if (tier >= 3) {
    const gustCount = tier;
    for (let i = 0; i < gustCount; i++) {
      const gy = 300 + ((i + 0.5) / gustCount) * Math.max(220, gateY - 520);
      crossGusts.push({
        id: `gust-${i + 1}`,
        y: gy,
        h: 112,
        dir: i % 2 === 0 ? 1 : -1,
        period: 3.2,
        phase: i * 1.1,
        strength: 165
      });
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
        collected: false,
        magnetTimer: 0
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

  // Optional Tier 3–4 Harmony Bell (bonus skill-shot reward; never locks gate-1!)
  let harmonyBell = null;
  if (tier >= 3) {
    harmonyBell = {
      x: width - bellX,
      y: gateY - 215,
      r: 22,
      rung: false,
      anim: 0
    };
  }

  // Safety filter: ensure nothing in the gate recovery corridor blocks or traps a rebounding player
  for (let i = islands.length - 1; i >= 0; i--) {
    if (islands[i].y + islands[i].r > gateY - 150) islands.splice(i, 1);
  }
  for (let i = spores.length - 1; i >= 0; i--) {
    if (spores[i].y + spores[i].r > gateY - 215) spores.splice(i, 1);
  }
  for (let i = currents.length - 1; i >= 0; i--) {
    if (currents[i].vy > 0 && currents[i].y + currents[i].r > gateY - 140) currents.splice(i, 1);
  }
  for (let i = wisps.length - 1; i >= 0; i--) {
    if (wisps[i].y + wisps[i].r > gateY - 165) wisps.splice(i, 1);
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
    isMasteryRun: false,
    islands,
    currents,
    spores,
    chimes,
    hoops,
    buds,
    caches,
    wisps,
    crossGusts,
    mistFlares,
    harmonyBell,
    gates,
    darkBands,
    pathPoints,
    simTime: 0,
    chimeSeq,
    player: {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 1,
      trail: [],
      chimeCombo: 0,
      chimeComboTimer: 0,
      flowCombo: 0,
      flowTimer: 0,
      peakCombo: 0,
      surgeActive: false,
      surgeTime: 0,
      lastMilestone: 0,
      pulseCooldown: 0,
      pulseMaxCd: DRIFT_TUNING.PULSE_CD_BASE,
      pulseWave: null,
      pulseResets: 0,
      wallKickCd: 0,
      elapsed: 0,
      motesCollected: 0,
      totalMotes: chimes.length,
      cachesOpened: 0,
      nearPortal: false,
      sway: 0,
      squash: 0,
      shake: 0
    }
  };
}

function addFlowCombo(state, cave, amount, events) {
  const p = cave.player;
  const prevSurge = p.surgeActive;
  p.flowCombo += amount;
  p.chimeCombo = Math.min(8, p.flowCombo);
  p.flowTimer = p.surgeActive ? Math.max(p.flowTimer, DRIFT_TUNING.SURGE_GRACE) : DRIFT_TUNING.COMBO_WINDOW;
  p.chimeComboTimer = p.flowTimer;
  if (p.flowCombo > p.peakCombo) p.peakCombo = p.flowCombo;

  if (!prevSurge && p.flowCombo >= DRIFT_TUNING.SURGE_THRESHOLD) {
    p.surgeActive = true;
    p.flowTimer = DRIFT_TUNING.SURGE_GRACE;
    events.push({ type: 'surge_start', combo: p.flowCombo, x: p.x, y: p.y });
  }

  // Every 5th combo grants a bonus biome resource!
  const milestone = Math.floor(p.flowCombo / 5);
  if (milestone > p.lastMilestone) {
    p.lastMilestone = milestone;
    const bonusRes = cave.tier >= 3 ? RESOURCE.CRYSTAL : cave.tier === 2 ? RESOURCE.FIBER : RESOURCE.MOSS;
    state.inventory[bonusRes] = (state.inventory[bonusRes] || 0) + 1;
    events.push({ type: 'pickup', resource: bonusRes, amount: 1, x: p.x, y: p.y, bonus: true });
  }
}

function bloomBud(cave, bud, events) {
  if (bud.bloomed) return;
  bud.bloomed = true;
  bud.bloomAnim = 1;
  bud.updraftTimer = DRIFT_TUNING.BUD_UPDRAFT_SEC;
  const bonusRes = cave.tier >= 2 ? RESOURCE.CRYSTAL : RESOURCE.MOSS;
  for (let k = 0; k < 3; k++) {
    const ang = -Math.PI * 0.8 + k * (Math.PI * 0.8) * 0.5 + (k - 1) * 0.25;
    cave.chimes.push({
      id: `ch-bud-${cave.chimeSeq++}`,
      x: Math.max(54, Math.min(cave.width - 54, bud.x + Math.cos(ang) * 34)),
      y: Math.max(80, Math.min(cave.height - 90, bud.y + Math.sin(ang) * 28)),
      resource: k === 1 ? bonusRes : RESOURCE.BERRY,
      amount: 1,
      collected: false,
      magnetTimer: 0.9
    });
  }
  cave.player.totalMotes = Math.max(cave.player.totalMotes, cave.chimes.length);
  cave.mistFlares.push({ x: bud.x, y: bud.y, r: 120, life: 3.5, maxLife: 3.5 });
  cave.player.pulseCooldown = 0;
  cave.player.pulseResets += 1;
  cave.player.shake = Math.max(cave.player.shake, 3);
  events.push({ type: 'bud_bloom', x: bud.x, y: bud.y });
}

function openCache(state, cave, cache, events) {
  if (cache.opened) return;
  cache.opened = true;
  cache.openAnim = 1;
  cave.player.cachesOpened += 1;
  state.inventory[cache.resource] = (state.inventory[cache.resource] || 0) + cache.amount;
  if (cache.bonusResource) {
    state.inventory[cache.bonusResource] = (state.inventory[cache.bonusResource] || 0) + (cache.bonusAmount || 1);
  }
  addFlowCombo(state, cave, 3, events);
  cave.player.pulseCooldown = 0;
  cave.player.pulseResets += 1;
  cave.player.shake = Math.max(cave.player.shake, 4.5);
  events.push({
    type: 'star_cache',
    resource: cache.resource,
    amount: cache.amount,
    bonusResource: cache.bonusResource,
    x: cache.x,
    y: cache.y
  });
}

function getPulseRadius(gear) {
  let r = DRIFT_TUNING.PULSE_RADIUS;
  if (gear.lantern) r *= DRIFT_TUNING.PULSE_LANTERN_MULT;
  if (gear.resonance_charm) r *= DRIFT_TUNING.PULSE_CHARM_MULT;
  return r;
}

function getPulseCooldown(gear, surgeActive) {
  if (surgeActive) return DRIFT_TUNING.PULSE_CD_SURGE;
  if (gear.glider) return DRIFT_TUNING.PULSE_CD_GLIDER;
  if (gear.cloak) return DRIFT_TUNING.PULSE_CD_CLOAK;
  return DRIFT_TUNING.PULSE_CD_BASE;
}

export function stepDriftCave(state, dt, input = {}, events = []) {
  const cave = state.activeDungeon;
  if (!cave || cave.style !== 'drift') return;
  const p = cave.player;
  const gear = state.gear || {};

  cave.simTime = (cave.simTime || 0) + dt;
  p.elapsed = (p.elapsed || 0) + dt;
  if (p.surgeActive) p.surgeTime = (p.surgeTime || 0) + dt;
  if (p.pulseCooldown > 0) p.pulseCooldown = Math.max(0, p.pulseCooldown - dt);
  if (p.wallKickCd > 0) p.wallKickCd = Math.max(0, p.wallKickCd - dt);
  if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 4.2);
  if (p.shake > 0) p.shake = Math.max(0, p.shake - dt * 16);

  // Decay active pulse wave
  if (p.pulseWave) {
    p.pulseWave.life -= dt;
    const prog = 1 - Math.max(0, p.pulseWave.life / p.pulseWave.maxLife);
    p.pulseWave.r = p.pulseWave.maxR * (0.25 + 0.75 * (1 - Math.pow(1 - prog, 2)));
    if (p.pulseWave.life <= 0) p.pulseWave = null;
  }

  // Decay mist flares
  for (let i = cave.mistFlares.length - 1; i >= 0; i--) {
    cave.mistFlares[i].life -= dt;
    if (cave.mistFlares[i].life <= 0) cave.mistFlares.splice(i, 1);
  }

  // Normalized steering input
  let ix = input.moveX || 0;
  let iy = input.moveY || 0;
  const mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
  }

  // Active Verb: Lantern Pulse (directional air-burst + radial resonance ring)
  const wantPulse = Boolean(input.pulsePressed || input.jumpPressed);
  if (wantPulse && p.pulseCooldown <= 0) {
    const pulseR = getPulseRadius(gear);
    const maxCd = getPulseCooldown(gear, p.surgeActive);
    p.pulseMaxCd = maxCd;
    p.pulseCooldown = maxCd;

    const kickSpeed = gear.glider ? DRIFT_TUNING.PULSE_SPEED + 55 : DRIFT_TUNING.PULSE_SPEED;
    if (mag > 0.12) {
      p.vx += (ix / mag) * kickSpeed;
      p.vy += (iy / mag) * kickSpeed * 0.92;
      if (iy < 0.25) p.vy = Math.min(p.vy, Math.max(-420, p.vy - 40));
    } else {
      p.vy = Math.min(p.vy + DRIFT_TUNING.PULSE_UP_VEL * 0.85, DRIFT_TUNING.PULSE_UP_VEL);
    }
    p.vy = Math.max(-440, p.vy);
    p.squash = 0.85;
    p.shake = Math.max(p.shake, 2.2);
    p.pulseWave = { x: p.x, y: p.y, r: 22, maxR: pulseR, life: 0.30, maxLife: 0.30 };
    cave.mistFlares.push({ x: p.x, y: p.y, r: pulseR * 1.15, life: 0.9, maxLife: 0.9 });
    events.push({ type: 'lantern_pulse', x: p.x, y: p.y, r: pulseR });

    // Immediate resonance interactions!
    for (const ch of cave.chimes) {
      if (!ch.collected && Math.hypot(ch.x - p.x, ch.y - p.y) <= pulseR * 1.25) {
        ch.magnetTimer = Math.max(ch.magnetTimer || 0, 0.55);
      }
    }
    for (const bud of cave.buds) {
      if (!bud.bloomed && Math.hypot(bud.x - p.x, bud.y - p.y) <= pulseR + bud.r) {
        bloomBud(cave, bud, events);
        addFlowCombo(state, cave, 2, events);
      }
    }
    for (const cache of cave.caches) {
      if (!cache.opened && Math.hypot(cache.x - p.x, cache.y - p.y) <= pulseR * 0.72 + cache.r) {
        openCache(state, cave, cache, events);
      }
    }
    for (const g of cave.gates) {
      if (!g.open && Math.hypot(g.bellX - p.x, g.bellY - p.y) <= pulseR + g.bellR + 28) {
        g.open = true;
        addFlowCombo(state, cave, 2, events);
        events.push({ type: 'switch', switchId: g.id, tx: g.bellX / 32, ty: g.bellY / 32, gateIds: [g.id], x: g.bellX, y: g.bellY });
      }
    }
    if (cave.harmonyBell && !cave.harmonyBell.rung && Math.hypot(cave.harmonyBell.x - p.x, cave.harmonyBell.y - p.y) <= pulseR + cave.harmonyBell.r + 32) {
      cave.harmonyBell.rung = true;
      cave.harmonyBell.anim = 1;
      state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 1;
      addFlowCombo(state, cave, 3, events);
      events.push({ type: 'star_cache', resource: RESOURCE.CRYSTAL, amount: 1, x: cave.harmonyBell.x, y: cave.harmonyBell.y, harmony: true });
    }
  }

  // Gravity-driven drift steering — brisk fall at first, progressive control from gear!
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

  // Lantern Surge grants crisper horizontal carving agility!
  if (p.surgeActive) {
    horizAccel *= 1.18;
    maxHoriz *= 1.18;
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

  // Resonant Bud temporary updrafts
  for (const bud of cave.buds) {
    if (bud.bloomAnim > 0) bud.bloomAnim = Math.max(0, bud.bloomAnim - dt * 2.2);
    if (bud.updraftTimer > 0) {
      bud.updraftTimer = Math.max(0, bud.updraftTimer - dt);
      const d = Math.hypot(p.x - bud.x, p.y - bud.y);
      if (d < DRIFT_TUNING.BUD_UPDRAFT_R) {
        inCurrent = true;
        const f = 1 - d / DRIFT_TUNING.BUD_UPDRAFT_R;
        p.vy += DRIFT_TUNING.BUD_UPDRAFT_VY * f * 2.1 * dt;
      }
    }
  }

  // T3–T4 Rhythmic Cross-Gusts
  for (const gust of cave.crossGusts) {
    if (p.y >= gust.y - gust.h * 0.5 && p.y <= gust.y + gust.h * 0.5) {
      const wave = Math.sin((cave.simTime * Math.PI * 2) / gust.period + gust.phase);
      if (wave > 0.15) {
        inCurrent = true;
        p.vx += gust.dir * gust.strength * wave * dt;
      }
    }
  }

  // Separate horizontal & vertical air damping
  p.vx *= Math.exp(-horizDrag * dt);
  p.vy *= Math.exp(-vertDrag * dt);

  const horizCap = inCurrent ? maxHoriz * 1.32 : maxHoriz;
  if (p.vx > horizCap) p.vx = horizCap;
  else if (p.vx < -horizCap) p.vx = -horizCap;

  const fallCap = iy > 0.35 ? maxFall * 1.25 : maxFall;
  if (p.vy > fallCap) p.vy = fallCap;
  else if (p.vy < -440) p.vy = -440;

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.sway += dt * 3;

  // Soft cavern wall cushions (Wall-Grip Gloves damp slides, refund 50% Pulse CD & +1 combo)
  const wallPad = 30 + DRIFT_RADIUS;
  if (p.x < wallPad) {
    p.x = wallPad;
    if (gear.wall_gloves) {
      if (p.vy > 80) p.vy *= 0.65;
      p.vx = Math.max(Math.abs(p.vx) * 0.7, 95);
      if (iy < -0.15) p.vy = Math.min(p.vy, -145);
      if (p.wallKickCd <= 0) {
        p.wallKickCd = 0.35;
        p.pulseCooldown *= 0.5;
        addFlowCombo(state, cave, 1, events);
      }
    } else {
      p.vx = Math.abs(p.vx) * 0.45;
    }
  } else if (p.x > cave.width - wallPad) {
    p.x = cave.width - wallPad;
    if (gear.wall_gloves) {
      if (p.vy > 80) p.vy *= 0.65;
      p.vx = -Math.max(Math.abs(p.vx) * 0.7, 95);
      if (iy < -0.15) p.vy = Math.min(p.vy, -145);
      if (p.wallKickCd <= 0) {
        p.wallKickCd = 0.35;
        p.pulseCooldown *= 0.5;
        addFlowCombo(state, cave, 1, events);
      }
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
        if (p.wallKickCd <= 0) {
          p.wallKickCd = 0.35;
          p.pulseCooldown *= 0.5;
          addFlowCombo(state, cave, 1, events);
        }
      }
    }
  }

  // Luminous bouncy spore pads (reset Pulse cooldown & add Flow Combo!)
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
      p.squash = 0.9;
      p.shake = Math.max(p.shake, 2.5);
      p.pulseCooldown = 0;
      p.pulseResets += 1;
      addFlowCombo(state, cave, 1, events);
      if (sp.luminous) {
        cave.mistFlares.push({ x: sp.x, y: sp.y, r: 150, life: 4.0, maxLife: 4.0 });
      }
      events.push({ type: 'spore_bounce', x: sp.x, y: sp.y });
    }
  }

  // T2–T4 Drifting Jelly-Wisps (elastic bouncy lanterns)
  for (const w of cave.wisps) {
    if (w.pulse > 0) w.pulse = Math.max(0, w.pulse - dt * 2.8);
    if (w.bounceCd > 0) w.bounceCd = Math.max(0, w.bounceCd - dt);
    w.x = Math.max(66, Math.min(cave.width - 66, w.baseX + Math.sin(cave.simTime * w.freq + w.phase) * w.amp));
    const dx = p.x - w.x;
    const dy = p.y - w.y;
    const d = Math.hypot(dx, dy);
    if (d < w.r + DRIFT_RADIUS && w.bounceCd <= 0 && d > 0.001) {
      const nx = dx / d;
      const ny = dy / d;
      w.bounceCd = 0.3;
      w.pulse = 1;
      p.vx = (Math.abs(nx) < 0.15 ? (p.x >= w.x ? 1 : -1) * 0.45 : nx) * 265;
      p.vy = ny * 210 - 60;
      p.pulseCooldown = 0;
      p.pulseResets += 1;
      addFlowCombo(state, cave, 1, events);
      cave.mistFlares.push({ x: w.x, y: w.y, r: 125, life: 3.0, maxLife: 3.0 });
      events.push({ type: 'spore_bounce', x: w.x, y: w.y, wisp: true });
    }
  }

  // Sunbeam Hoops (tangent speed boost + +2 combo + instant Pulse reset!)
  for (const h of cave.hoops) {
    if (h.flash > 0) h.flash = Math.max(0, h.flash - dt * 2.5);
    if (h.cooldown > 0) h.cooldown = Math.max(0, h.cooldown - dt);
    if (h.driftAmp > 0) {
      h.x = Math.max(85, Math.min(cave.width - 85, h.baseX + Math.sin(cave.simTime * h.driftFreq + h.phase) * h.driftAmp));
    }
    if (h.cooldown <= 0 && Math.hypot(p.x - h.x, p.y - h.y) <= h.r + DRIFT_RADIUS * 0.6) {
      h.triggered = true;
      h.flash = 1;
      h.cooldown = 1.6;
      const boost = DRIFT_TUNING.HOOP_BOOST * (gear.glider ? 1.15 : 1.0);
      p.vx += h.tx * boost * 0.65;
      p.vy += Math.max(40, h.ty * boost);
      p.pulseCooldown = 0;
      p.pulseResets += 1;
      p.squash = 0.7;
      p.shake = Math.max(p.shake, 2.0);
      addFlowCombo(state, cave, 2, events);
      events.push({ type: 'hoop', x: h.x, y: h.y, combo: p.flowCombo });
    }
  }

  // Resonant Buds proximity shimmer (non-solid so gliding stays silky-smooth; Pulse to bloom!)
  for (const bud of cave.buds) {
    if (bud.bumpCd > 0) bud.bumpCd = Math.max(0, bud.bumpCd - dt);
    if (bud.bloomed) continue;
    const d = Math.hypot(p.x - bud.x, p.y - bud.y);
    if (d < bud.r + DRIFT_RADIUS + 18) {
      bud.bloomAnim = Math.max(bud.bloomAnim, 0.55);
    }
  }

  // Star Caches (direct contact opens too!)
  for (const cache of cave.caches) {
    if (cache.openAnim > 0) cache.openAnim = Math.max(0, cache.openAnim - dt * 1.8);
    if (!cache.opened && Math.hypot(p.x - cache.x, p.y - cache.y) <= cache.r + DRIFT_RADIUS + 10) {
      openCache(state, cave, cache, events);
    }
  }

  // Optional Harmony Bell (T3–T4)
  if (cave.harmonyBell) {
    if (cave.harmonyBell.anim > 0) cave.harmonyBell.anim = Math.max(0, cave.harmonyBell.anim - dt * 2.0);
    if (!cave.harmonyBell.rung && Math.hypot(p.x - cave.harmonyBell.x, p.y - cave.harmonyBell.y) <= cave.harmonyBell.r + DRIFT_RADIUS + 14) {
      cave.harmonyBell.rung = true;
      cave.harmonyBell.anim = 1;
      state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 1;
      addFlowCombo(state, cave, 3, events);
      events.push({ type: 'star_cache', resource: RESOURCE.CRYSTAL, amount: 1, x: cave.harmonyBell.x, y: cave.harmonyBell.y, harmony: true });
    }
  }

  // Crystal bell & soft root curtain gate
  for (const g of cave.gates) {
    if (!g.open) {
      if (Math.hypot(p.x - g.bellX, p.y - g.bellY) <= g.bellR + DRIFT_RADIUS + 14) {
        g.open = true;
        addFlowCombo(state, cave, 2, events);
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

  // Flow combo / Lantern Surge decay
  if (p.flowTimer > 0) {
    p.flowTimer = Math.max(0, p.flowTimer - dt);
    p.chimeComboTimer = p.flowTimer;
    if (p.flowTimer <= 0) {
      p.flowCombo = 0;
      p.chimeCombo = 0;
      p.surgeActive = false;
      p.lastMilestone = 0;
    }
  }

  // Collectible floating chime motes with Surge & Pulse magnetism!
  const surgeMagnetR = p.surgeActive
    ? (gear.resonance_charm ? DRIFT_TUNING.SURGE_CHARM_MAGNET_R : DRIFT_TUNING.SURGE_MAGNET_R)
    : 0;
  for (const ch of cave.chimes) {
    if (ch.collected) continue;
    const dx = p.x - ch.x;
    const dy = p.y - ch.y;
    const d = Math.hypot(dx, dy);

    if (ch.magnetTimer > 0) {
      ch.magnetTimer = Math.max(0, ch.magnetTimer - dt);
      if (d > 1) {
        ch.x += (dx / d) * 340 * dt;
        ch.y += (dy / d) * 340 * dt;
      }
    } else if (surgeMagnetR > 0 && d < surgeMagnetR && d > 1) {
      ch.x += (dx / d) * 230 * dt;
      ch.y += (dy / d) * 230 * dt;
    }

    if (Math.hypot(p.x - ch.x, p.y - ch.y) <= DRIFT_RADIUS + 18) {
      ch.collected = true;
      p.motesCollected += 1;
      state.inventory[ch.resource] = (state.inventory[ch.resource] || 0) + ch.amount;
      addFlowCombo(state, cave, 1, events);
      events.push({
        type: 'chime',
        combo: p.chimeCombo,
        flowCombo: p.flowCombo,
        resource: ch.resource,
        amount: ch.amount,
        x: ch.x,
        y: ch.y
      });
    }
  }

  // Relic Sanctum claim & 1–3 Star Cave Mastery evaluation!
  if (!cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= DRIFT_RADIUS + 34) {
    cave.relicCollected = true;
    const moteRatio = p.totalMotes > 0 ? p.motesCollected / p.totalMotes : 0;
    const allCaches = cave.caches.length > 0 && p.cachesOpened >= cave.caches.length;
    let stars = 1;
    if (moteRatio >= 0.55 || p.cachesOpened >= 1 || p.peakCombo >= 6) stars = 2;
    if (allCaches && (p.peakCombo >= 8 || moteRatio >= 0.72)) stars = 3;

    if (!state.caveMastery) state.caveMastery = {};
    const prev = state.caveMastery[cave.entranceId] || { stars: 0, bestCombo: 0, bestMotes: 0, totalMotes: p.totalMotes, bestTime: Infinity, bonusClaimed: false };
    const isNewBest = stars > prev.stars;
    let masteryBonus = false;

    if (!cave.isMasteryRun) {
      state.inventory[cave.reward] = (state.inventory[cave.reward] || 0) + cave.rewardCount;
      if (cave.reward === RESOURCE.SUNSTONE) {
        state.hasSunstone = true;
      }
      state.clearedDungeons.add(cave.entranceId);
      state.stats.dungeonsCleared = state.clearedDungeons.size;
    }

    if (stars === 3 && !prev.bonusClaimed) {
      masteryBonus = true;
      state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 2;
      if (cave.reward !== RESOURCE.SUNSTONE) {
        state.inventory[cave.reward] = (state.inventory[cave.reward] || 0) + 1;
      }
    }

    state.caveMastery[cave.entranceId] = {
      stars: Math.max(prev.stars, stars),
      bestCombo: Math.max(prev.bestCombo, p.peakCombo),
      bestMotes: Math.max(prev.bestMotes, p.motesCollected),
      totalMotes: p.totalMotes,
      bestTime: Math.min(prev.bestTime || Infinity, Number(p.elapsed.toFixed(1))),
      bonusClaimed: prev.bonusClaimed || masteryBonus
    };

    events.push({
      type: 'relic',
      entranceId: cave.entranceId,
      tier: cave.tier,
      reward: cave.reward,
      rewardCount: cave.isMasteryRun ? 0 : cave.rewardCount,
      isMasteryRun: cave.isMasteryRun,
      stars,
      peakCombo: p.peakCombo,
      motesCollected: p.motesCollected,
      totalMotes: p.totalMotes,
      cachesOpened: p.cachesOpened,
      totalCaches: cave.caches.length,
      isNewBest,
      masteryBonus,
      x: cave.relicPos.x,
      y: cave.relicPos.y
    });
  }

  // Ribbon trail
  p.trail.push({ x: p.x, y: p.y, life: 0.45 });
  if (p.trail.length > (p.surgeActive ? 28 : 22)) p.trail.shift();
  for (let i = p.trail.length - 1; i >= 0; i--) {
    p.trail[i].life -= dt;
    if (p.trail[i].life <= 0) p.trail.splice(i, 1);
  }

  // Bottom-only exit portal (blooms at the Relic Sanctum once claimed)
  p.nearPortal = Boolean(cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= 64);

  // Gentle cozy survival clock (paused during Lantern Surge!)
  if (state.mode === 'cozy') {
    if (!p.surgeActive) {
      let coldDrain = SURVIVAL.WARMTH_DRAIN_DUNGEON_BASE * 0.55 + (cave.tier - 1) * 0.03;
      if (gear.cloak) coldDrain *= SURVIVAL.CLOAK_COLD_MULT;
      if (gear.lantern) coldDrain *= SURVIVAL.LANTERN_COLD_MULT;
      if ((state.buffs?.hearthBlessing || 0) > 0) coldDrain *= 0.75;
      if (state.hasSunstone) {
        state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_SUNSTONE * dt);
      } else {
        state.warmth = Math.max(0, state.warmth - coldDrain * dt);
      }
      state.energy = Math.max(0, state.energy - SURVIVAL.ENERGY_DRAIN_DUNGEON * 0.45 * dt);
    }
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
