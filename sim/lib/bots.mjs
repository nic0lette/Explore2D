/**
 * Shared Drift Cave bot drivers for slow stress tests, playthrough sims, and tuning sweeps.
 * Archetypes:
 *   - 'passive': zero-gear horizontal steering only, never Pulses
 *   - 'active_base': steers + Pulses at Buds/Hoops/Bells
 *   - 'skilled': chases Star Caches, Hoops, Buds, Harmony Bell & Pulse-reset chains
 */

import { stepDriftCave } from '../../src/core/driftDungeon.ts';

export function tierGear(tier) {
  return {
    lantern: tier >= 2,
    cloak: tier >= 2,
    wall_gloves: tier >= 3,
    spring_boots: tier >= 3,
    glider: tier >= 4,
    resonance_charm: tier >= 3
  };
}

export function driveDriftCave(state, archetype = 'active_base', opts = {}) {
  const cave = state.activeDungeon;
  if (!cave) throw new Error('driveDriftCave requires state.activeDungeon to be set');

  const dt = opts.dt ?? 1 / 60;
  const maxTicks = opts.maxTicks ?? 4800;
  const tuningOverride = opts.tuningOverride;
  const g = cave.gates[0];

  let done = false;
  let maxY = 0;
  let stallTicks = 0;
  let dodgeTicks = 0;
  let dodgeDir = 1;
  let pulseCount = 0;
  let stars = 0;
  let minWarmth = state.warmth;
  let minEnergy = state.energy;
  let nanDetected = false;
  let reachedGateFloor = false;
  let gateOpened = false;
  let relicClaimed = Boolean(cave.relicCollected);
  const events = [];

  for (let tick = 0; tick < maxTicks; tick++) {
    const p = cave.player;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      nanDetected = true;
      break;
    }
    if (p.y >= g.y - 140) reachedGateFloor = true;
    if (g.open) gateOpened = true;

    let target =
      p.y < g.y - 140
        ? cave.pathPoints.find((pt) => pt.y > p.y + 45) ||
          (g.open ? cave.relicPos : { x: g.bellX, y: g.bellY })
        : g.open
          ? cave.relicPos
          : { x: g.bellX, y: g.bellY };

    let wantPulse = false;

    if (archetype === 'active_base' || archetype === 'skilled') {
      if (!g.open && p.y < g.y - 145) {
        if (archetype === 'skilled') {
          const cache =
            stallTicks < 50 && cave.caches.find((c) => !c.opened && c.y > p.y - 60 && c.y < p.y + 240);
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
        const bud =
          stallTicks < 40 &&
          cave.buds.find(
            (b) => !b.bloomed && Math.hypot(b.x - p.x, b.y - p.y) < (archetype === 'skilled' ? 115 : 92)
          );
        if (bud && p.pulseCooldown <= 0) {
          target = bud;
          wantPulse = true;
        }
        if (
          archetype === 'skilled' &&
          !wantPulse &&
          stallTicks < 20 &&
          tick < 900 &&
          p.pulseCooldown <= 0 &&
          tick % 35 === 0
        ) {
          wantPulse = true;
        }
      } else if (!g.open && p.y >= g.y - 170) {
        if (p.pulseCooldown <= 0 && Math.hypot(g.bellX - p.x, g.bellY - p.y) < 130) {
          wantPulse = true;
        }
      }
      if (
        archetype === 'skilled' &&
        !g.open &&
        cave.harmonyBell &&
        !cave.harmonyBell.rung &&
        Math.hypot(cave.harmonyBell.x - p.x, cave.harmonyBell.y - p.y) < 180
      ) {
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
      if (archetype === 'skilled') moveY = 0.25;
    } else {
      const dx = target.x - p.x;
      moveX = Math.abs(dx) < 6 ? 0 : Math.max(-1, Math.min(1, dx / 36));
      if (archetype !== 'passive') {
        moveY = Math.max(-1, Math.min(1, (target.y - p.y) / 90));
      }
    }

    if (wantPulse) pulseCount++;
    events.length = 0;
    stepDriftCave(state, dt, { moveX, moveY, pulsePressed: wantPulse }, events, tuningOverride);
    minWarmth = Math.min(minWarmth, state.warmth);
    minEnergy = Math.min(minEnergy, state.energy);

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'relic') {
        relicClaimed = true;
        stars = ev.stars;
      }
    }

    if (g.open && cave.relicCollected && p.nearPortal) {
      done = true;
      break;
    }
  }

  return {
    done,
    nanDetected,
    reachedGateFloor,
    gateOpened,
    relicClaimed,
    stars,
    pulseCount,
    elapsed: cave.player.elapsed,
    surgeRatio: cave.player.elapsed > 0 ? cave.player.surgeTime / cave.player.elapsed : 0,
    peakCombo: cave.player.peakCombo,
    resets: cave.player.pulseResets,
    motesCollected: cave.player.motesCollected,
    totalMotes: cave.player.totalMotes,
    minWarmth,
    minEnergy
  };
}
