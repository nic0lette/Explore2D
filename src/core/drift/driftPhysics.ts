import { DRIFT_TUNING, RESOURCE, SURVIVAL } from '../constants.ts';
import type {
  DriftBud,
  DriftCache,
  DriftCave,
  GameEvent,
  GameState,
  GearState,
  InputSnapshot,
  ResourceId
} from '../types.ts';
import { DRIFT_RADIUS } from './driftGen.ts';
import { addFlowCombo, claimRelicMastery, type DriftTuning } from './driftMastery.ts';

function bloomBud(cave: DriftCave, bud: DriftBud, events: GameEvent[], tuning: DriftTuning): void {
  if (bud.bloomed) return;
  bud.bloomed = true;
  bud.bloomAnim = 1;
  bud.updraftTimer = tuning.BUD_UPDRAFT_SEC;
  const bonusRes: ResourceId = cave.tier >= 2 ? RESOURCE.CRYSTAL : RESOURCE.MOSS;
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
  // Bud chimes act as bonus motes without penalizing totalMotes denominator
  cave.mistFlares.push({ x: bud.x, y: bud.y, r: 120, life: 3.5, maxLife: 3.5 });
  cave.player.pulseCooldown = 0;
  cave.player.pulseResets += 1;
  cave.player.shake = Math.max(cave.player.shake, 3);
  events.push({ type: 'bud_bloom', x: bud.x, y: bud.y });
}

function openCache(
  state: GameState,
  cave: DriftCave,
  cache: DriftCache,
  events: GameEvent[],
  tuning: DriftTuning
): void {
  if (cache.opened) return;
  cache.opened = true;
  cache.openAnim = 1;
  cave.player.cachesOpened += 1;
  state.inventory[cache.resource] = (state.inventory[cache.resource] || 0) + cache.amount;
  if (cache.bonusResource) {
    // On Mastery Run re-entries, avoid re-minting tier progression boss relics from caches
    const isProgressionRelic =
      cave.isMasteryRun &&
      (cache.bonusResource === RESOURCE.ECHO_CRYSTAL || cache.bonusResource === RESOURCE.GALE_FEATHER);
    const bonusRes = isProgressionRelic ? RESOURCE.MOSS : cache.bonusResource;
    state.inventory[bonusRes] = (state.inventory[bonusRes] || 0) + (cache.bonusAmount || 1);
  }
  addFlowCombo(state, cave, 3, events, tuning);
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

function getPulseRadius(gear: Partial<GearState>, tuning: DriftTuning): number {
  let r = tuning.PULSE_RADIUS;
  if (gear.lantern) r *= tuning.PULSE_LANTERN_MULT;
  if (gear.resonance_charm) r *= tuning.PULSE_CHARM_MULT;
  return r;
}

function getPulseCooldown(gear: Partial<GearState>, surgeActive: boolean, tuning: DriftTuning): number {
  if (surgeActive) return tuning.PULSE_CD_SURGE;
  if (gear.glider) return tuning.PULSE_CD_GLIDER;
  if (gear.cloak) return tuning.PULSE_CD_CLOAK;
  return tuning.PULSE_CD_BASE;
}

export function stepDriftCave(
  state: GameState,
  dt: number,
  input: InputSnapshot = {},
  events: GameEvent[] = [],
  tuningOverride?: Partial<DriftTuning>
): void {
  const cave = state.activeDungeon;
  if (cave?.style !== 'drift') return;
  const tuning: DriftTuning = tuningOverride ? { ...DRIFT_TUNING, ...tuningOverride } : DRIFT_TUNING;
  const p = cave.player;
  const gear = state.gear || {};

  // Decay active buffs consistently while delving
  if (state.buffs) {
    if (state.buffs.hearthBlessing > 0)
      state.buffs.hearthBlessing = Math.max(0, state.buffs.hearthBlessing - dt);
    if (state.buffs.tailwind > 0) state.buffs.tailwind = Math.max(0, state.buffs.tailwind - dt);
    if (state.buffs.flowElixir > 0) state.buffs.flowElixir = Math.max(0, state.buffs.flowElixir - dt);
  }

  cave.simTime = (cave.simTime || 0) + dt;
  p.elapsed = (p.elapsed || 0) + dt;
  if (p.surgeActive) p.surgeTime = (p.surgeTime || 0) + dt;
  if (p.pulseCooldown > 0) p.pulseCooldown = Math.max(0, p.pulseCooldown - dt);
  if (p.wallKickCd > 0) p.wallKickCd = Math.max(0, p.wallKickCd - dt);
  if ((p.impulseTimer ?? 0) > 0) p.impulseTimer = Math.max(0, (p.impulseTimer ?? 0) - dt);
  if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 4.2);
  if (p.shake > 0) p.shake = Math.max(0, p.shake - dt * 16);

  if (p.pulseWave) {
    p.pulseWave.life -= dt;
    const prog = 1 - Math.max(0, p.pulseWave.life / p.pulseWave.maxLife);
    p.pulseWave.r = p.pulseWave.maxR * (0.25 + 0.75 * (1 - (1 - prog) ** 2));
    if (p.pulseWave.life <= 0) p.pulseWave = null;
  }

  for (let i = cave.mistFlares.length - 1; i >= 0; i--) {
    cave.mistFlares[i].life -= dt;
    if (cave.mistFlares[i].life <= 0) cave.mistFlares.splice(i, 1);
  }

  let ix = input.moveX || 0;
  let iy = input.moveY || 0;
  const mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
  }

  const wantPulse = Boolean(input.pulsePressed || input.jumpPressed);
  if (wantPulse && p.pulseCooldown <= 0) {
    const pulseR = getPulseRadius(gear, tuning);
    const maxCd = getPulseCooldown(gear, p.surgeActive, tuning);
    p.pulseMaxCd = maxCd;
    p.pulseCooldown = maxCd;

    const kickSpeed = gear.glider ? tuning.PULSE_SPEED + 55 : tuning.PULSE_SPEED;
    if (mag > 0.12) {
      p.vx += (ix / mag) * kickSpeed;
      p.vy += (iy / mag) * kickSpeed * 0.92;
      if (iy < 0.25) p.vy = Math.min(p.vy, Math.max(-420, p.vy - 40));
    } else {
      p.vy = Math.min(p.vy + tuning.PULSE_UP_VEL * 0.85, tuning.PULSE_UP_VEL);
    }
    p.vy = Math.max(-440, p.vy);
    p.squash = 0.85;
    p.shake = Math.max(p.shake, 2.2);
    p.pulseWave = { x: p.x, y: p.y, r: 22, maxR: pulseR, life: 0.3, maxLife: 0.3 };
    cave.mistFlares.push({ x: p.x, y: p.y, r: pulseR * 1.15, life: 0.9, maxLife: 0.9 });
    events.push({ type: 'lantern_pulse', x: p.x, y: p.y, r: pulseR });

    for (const ch of cave.chimes) {
      if (!ch.collected && Math.hypot(ch.x - p.x, ch.y - p.y) <= pulseR * 1.25) {
        ch.magnetTimer = Math.max(ch.magnetTimer || 0, 0.55);
      }
    }
    for (const bud of cave.buds) {
      if (!bud.bloomed && Math.hypot(bud.x - p.x, bud.y - p.y) <= pulseR + bud.r) {
        bloomBud(cave, bud, events, tuning);
        addFlowCombo(state, cave, 2, events, tuning);
      }
    }
    for (const cache of cave.caches) {
      if (!cache.opened && Math.hypot(cache.x - p.x, cache.y - p.y) <= pulseR * 0.72 + cache.r) {
        openCache(state, cave, cache, events, tuning);
      }
    }
    for (const g of cave.gates) {
      if (!g.open && Math.hypot(g.bellX - p.x, g.bellY - p.y) <= pulseR + g.bellR + 28) {
        g.open = true;
        addFlowCombo(state, cave, 2, events, tuning);
        events.push({
          type: 'switch',
          switchId: g.id,
          tx: g.bellX / 32,
          ty: g.bellY / 32,
          gateIds: [g.id],
          x: g.bellX,
          y: g.bellY
        });
      }
    }
    if (
      cave.harmonyBell &&
      !cave.harmonyBell.rung &&
      Math.hypot(cave.harmonyBell.x - p.x, cave.harmonyBell.y - p.y) <= pulseR + cave.harmonyBell.r + 32
    ) {
      cave.harmonyBell.rung = true;
      cave.harmonyBell.anim = 1;
      state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 1;
      addFlowCombo(state, cave, 3, events, tuning);
      events.push({
        type: 'star_cache',
        resource: RESOURCE.CRYSTAL,
        amount: 1,
        x: cave.harmonyBell.x,
        y: cave.harmonyBell.y,
        harmony: true
      });
    }
  }

  let gravity: number;
  let maxFall: number;
  let horizAccel: number;
  let maxHoriz: number;
  let horizDrag: number;
  let vertDrag: number;
  let upThrust: number;
  let downThrust: number;
  let currentMult: number;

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

  for (const bud of cave.buds) {
    if (bud.bloomAnim > 0) bud.bloomAnim = Math.max(0, bud.bloomAnim - dt * 2.2);
    if (bud.updraftTimer > 0) {
      bud.updraftTimer = Math.max(0, bud.updraftTimer - dt);
      const d = Math.hypot(p.x - bud.x, p.y - bud.y);
      if (d < tuning.BUD_UPDRAFT_R) {
        inCurrent = true;
        const f = 1 - d / tuning.BUD_UPDRAFT_R;
        p.vy += tuning.BUD_UPDRAFT_VY * f * 2.1 * dt;
      }
    }
  }

  for (const gust of cave.crossGusts) {
    if (p.y >= gust.y - gust.h * 0.5 && p.y <= gust.y + gust.h * 0.5) {
      const wave = Math.sin((cave.simTime * Math.PI * 2) / gust.period + gust.phase);
      if (wave > 0.15) {
        inCurrent = true;
        p.vx += gust.dir * gust.strength * wave * dt;
      }
    }
  }

  p.vx *= Math.exp(-horizDrag * dt);
  p.vy *= Math.exp(-vertDrag * dt);

  const horizCap = inCurrent
    ? maxHoriz * 1.32
    : (p.impulseTimer ?? 0) > 0
      ? Math.max(maxHoriz, 380)
      : maxHoriz;
  if (p.vx > horizCap) p.vx = horizCap;
  else if (p.vx < -horizCap) p.vx = -horizCap;

  const fallCap = iy > 0.35 ? maxFall * 1.25 : maxFall;
  if (p.vy > fallCap) p.vy = fallCap;
  else if (p.vy < -440) p.vy = -440;

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.sway += dt * 3;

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
        addFlowCombo(state, cave, 1, events, tuning);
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
        addFlowCombo(state, cave, 1, events, tuning);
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

  for (const isl of cave.islands) {
    const dx = p.x - isl.x;
    const dy = p.y - isl.y;
    const d = Math.hypot(dx, dy);
    const minDist = isl.r + DRIFT_RADIUS;
    if (d < minDist) {
      const nx = d > 0.001 ? dx / d : 0;
      const ny = d > 0.001 ? dy / d : -1;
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
          addFlowCombo(state, cave, 1, events, tuning);
        }
      }
    }
  }

  for (const sp of cave.spores) {
    if (sp.pulse > 0) sp.pulse = Math.max(0, sp.pulse - dt * 2.8);
    if ((sp.bounceCd ?? 0) > 0) sp.bounceCd = Math.max(0, (sp.bounceCd ?? 0) - dt);
    const dx = p.x - sp.x;
    const dy = p.y - sp.y;
    const d = Math.hypot(dx, dy);
    if (d < sp.r + DRIFT_RADIUS && (sp.bounceCd ?? 0) <= 0) {
      const nx = d > 0.001 ? dx / d : 0;
      const ny = d > 0.001 ? dy / d : -1;
      // Push player clear of spore pad and apply per-spore cooldown (fixes multi-bounce exploit)
      p.x = sp.x + nx * (sp.r + DRIFT_RADIUS + 1);
      p.y = sp.y + ny * (sp.r + DRIFT_RADIUS + 1);
      sp.bounceCd = 0.25;
      p.impulseTimer = 0.2;
      const launch = gear.spring_boots ? 340 : 285;
      p.vx = nx * launch;
      p.vy = ny * launch - (gear.spring_boots ? 90 : 65);
      if (ny < 0.25) {
        const upBounce = gear.glider ? 240 : gear.spring_boots ? 305 : 275;
        p.vy = Math.min(p.vy, -upBounce);
      }
      sp.pulse = 1;
      p.squash = 0.9;
      p.shake = Math.max(p.shake, 2.5);
      p.pulseCooldown = 0;
      p.pulseResets += 1;
      addFlowCombo(state, cave, 1, events, tuning);
      if (sp.luminous) {
        cave.mistFlares.push({ x: sp.x, y: sp.y, r: 150, life: 4.0, maxLife: 4.0 });
      }
      events.push({ type: 'spore_bounce', x: sp.x, y: sp.y });
    }
  }

  for (const w of cave.wisps) {
    if (w.pulse > 0) w.pulse = Math.max(0, w.pulse - dt * 2.8);
    if (w.bounceCd > 0) w.bounceCd = Math.max(0, w.bounceCd - dt);
    w.x = Math.max(
      66,
      Math.min(cave.width - 66, w.baseX + Math.sin(cave.simTime * w.freq + w.phase) * w.amp)
    );
    const dx = p.x - w.x;
    const dy = p.y - w.y;
    const d = Math.hypot(dx, dy);
    if (d < w.r + DRIFT_RADIUS && w.bounceCd <= 0) {
      const nx = d > 0.001 ? dx / d : 0;
      const ny = d > 0.001 ? dy / d : -1;
      p.x = w.x + nx * (w.r + DRIFT_RADIUS + 1);
      p.y = w.y + ny * (w.r + DRIFT_RADIUS + 1);
      w.bounceCd = 0.3;
      w.pulse = 1;
      p.impulseTimer = 0.22;
      p.vx = (Math.abs(nx) < 0.15 ? (p.x >= w.x ? 1 : -1) * 0.45 : nx) * 265;
      p.vy = ny * 210 - 60;
      p.pulseCooldown = 0;
      p.pulseResets += 1;
      addFlowCombo(state, cave, 1, events, tuning);
      cave.mistFlares.push({ x: w.x, y: w.y, r: 125, life: 3.0, maxLife: 3.0 });
      events.push({ type: 'spore_bounce', x: w.x, y: w.y, wisp: true });
    }
  }

  for (const h of cave.hoops) {
    if (h.flash > 0) h.flash = Math.max(0, h.flash - dt * 2.5);
    if (h.cooldown > 0) h.cooldown = Math.max(0, h.cooldown - dt);
    if (h.driftAmp > 0) {
      h.x = Math.max(
        85,
        Math.min(cave.width - 85, h.baseX + Math.sin(cave.simTime * h.driftFreq + h.phase) * h.driftAmp)
      );
    }
    if (h.cooldown <= 0 && Math.hypot(p.x - h.x, p.y - h.y) <= h.r + DRIFT_RADIUS * 0.6) {
      h.triggered = true;
      h.flash = 1;
      h.cooldown = 1.6;
      const boost = tuning.HOOP_BOOST * (gear.glider ? 1.15 : 1.0);
      p.vx += h.tx * boost * 0.65;
      p.vy += Math.max(40, h.ty * boost);
      p.pulseCooldown = 0;
      p.pulseResets += 1;
      p.squash = 0.7;
      p.shake = Math.max(p.shake, 2.0);
      addFlowCombo(state, cave, 2, events, tuning);
      events.push({ type: 'hoop', x: h.x, y: h.y, combo: p.flowCombo });
    }
  }

  for (const bud of cave.buds) {
    if (bud.bloomed) continue;
    const d = Math.hypot(p.x - bud.x, p.y - bud.y);
    if (d < bud.r + DRIFT_RADIUS + 18) {
      bud.bloomAnim = Math.max(bud.bloomAnim, 0.55);
    }
  }

  for (const cache of cave.caches) {
    if (cache.openAnim > 0) cache.openAnim = Math.max(0, cache.openAnim - dt * 1.8);
    if (!cache.opened && Math.hypot(p.x - cache.x, p.y - cache.y) <= cache.r + DRIFT_RADIUS + 10) {
      openCache(state, cave, cache, events, tuning);
    }
  }

  if (cave.harmonyBell) {
    if (cave.harmonyBell.anim > 0) cave.harmonyBell.anim = Math.max(0, cave.harmonyBell.anim - dt * 2.0);
    if (
      !cave.harmonyBell.rung &&
      Math.hypot(p.x - cave.harmonyBell.x, p.y - cave.harmonyBell.y) <= cave.harmonyBell.r + DRIFT_RADIUS + 14
    ) {
      cave.harmonyBell.rung = true;
      cave.harmonyBell.anim = 1;
      state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 1;
      addFlowCombo(state, cave, 3, events, tuning);
      events.push({
        type: 'star_cache',
        resource: RESOURCE.CRYSTAL,
        amount: 1,
        x: cave.harmonyBell.x,
        y: cave.harmonyBell.y,
        harmony: true
      });
    }
  }

  for (const g of cave.gates) {
    if (!g.open) {
      if (Math.hypot(p.x - g.bellX, p.y - g.bellY) <= g.bellR + DRIFT_RADIUS + 14) {
        g.open = true;
        addFlowCombo(state, cave, 2, events, tuning);
        events.push({
          type: 'switch',
          switchId: g.id,
          tx: g.bellX / 32,
          ty: g.bellY / 32,
          gateIds: [g.id],
          x: g.bellX,
          y: g.bellY
        });
      } else if (p.y > g.y - DRIFT_RADIUS - 6) {
        p.y = g.y - DRIFT_RADIUS - 6;
        p.vy = -Math.max(380, Math.abs(p.vy) * 0.9);
        events.push({ type: 'spore_bounce', x: p.x, y: g.y });
      }
    } else if (g.alpha > 0) {
      g.alpha = Math.max(0, g.alpha - dt * 2.2);
    }
  }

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

  const surgeMagnetR = p.surgeActive
    ? gear.resonance_charm
      ? tuning.SURGE_CHARM_MAGNET_R
      : tuning.SURGE_MAGNET_R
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
      addFlowCombo(state, cave, 1, events, tuning);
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

  if (!cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= DRIFT_RADIUS + 34) {
    claimRelicMastery(state, cave, events);
  }

  // Time-based trail pruning (consistent visual duration across 30/60/120Hz)
  const trailLife = 0.45;
  p.trail.push({ x: p.x, y: p.y, life: trailLife });
  for (let i = p.trail.length - 1; i >= 0; i--) {
    p.trail[i].life -= dt;
    if (p.trail[i].life <= 0) p.trail.splice(i, 1);
  }
  const maxTrailPts = p.surgeActive ? 60 : 48;
  if (p.trail.length > maxTrailPts) p.trail.splice(0, p.trail.length - maxTrailPts);

  p.nearPortal = Boolean(
    cave.relicCollected && Math.hypot(p.x - cave.relicPos.x, p.y - cave.relicPos.y) <= 64
  );

  if (state.mode === 'cozy') {
    if (!p.surgeActive) {
      let coldDrain =
        SURVIVAL.WARMTH_DRAIN_DUNGEON_BASE * 0.55 + (cave.tier - 1) * tuning.WARMTH_DRAIN_TIER_ADD;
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
