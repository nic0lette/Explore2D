/**
 * Fixed-timestep side-scrolling puzzle-platformer simulation.
 * Runs identically in browser Canvas loop and Node.js headless tests.
 * Includes coyote time, jump buffering, variable jump height, asymmetric gravity,
 * auto-ledge-mantle, upward corner nudge, wall-slide/wall-jump, double jump,
 * gliding & updraft soaring, crumbling ledges, bounce mushrooms, switches/gates,
 * checkpoints, shimmer platforms (lantern), and soft checkpoint respawns.
 */

import { DT, DG_TILE, DG_PHYS, SURVIVAL } from './constants.js';

export function createDungeonPlayer(dungeon) {
  const spawnX = (dungeon.spawn.tx + 0.5) * DG_TILE;
  const spawnY = (dungeon.spawn.ty + 1) * DG_TILE - DG_PHYS.PLAYER_H;
  return {
    x: spawnX - DG_PHYS.PLAYER_W / 2,
    y: spawnY,
    vx: 0,
    vy: 0,
    w: DG_PHYS.PLAYER_W,
    h: DG_PHYS.PLAYER_H,
    facing: 1,
    grounded: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    jumpsLeft: 1,
    wallDir: 0, // -1 touching wall left, +1 touching wall right
    wallCoyoteTimer: 0,
    wallCoyoteDir: 0,
    wallJumpLock: 0,
    wallSliding: false,
    gliding: false,
    inUpdraft: false,
    invulnTimer: 0,
    squashX: 1,
    squashY: 1,
    runPhase: 0,
    nearPortal: false,
    portalPos: null
  };
}

function getTile(dg, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= dg.width || ty >= dg.height) return DT.SOLID;
  return dg.tiles[ty * dg.width + tx];
}

function isGateOpen(dg, tx, ty) {
  for (const g of dg.gates) {
    if (g.tx === tx && ty >= g.ty && ty < g.ty + g.height) {
      return g.open;
    }
  }
  return false;
}

function isCrumbleGone(dg, tx, ty) {
  const entry = dg.crumbleState.get(`${tx},${ty}`);
  return entry ? entry.state === 'gone' : false;
}

function isSolidForMove(dg, tx, ty) {
  const t = getTile(dg, tx, ty);
  if (t === DT.SOLID || t === DT.CLIMB_WALL) return true;
  if (t === DT.GATE && !isGateOpen(dg, tx, ty)) return true;
  return false;
}

function isOneWaySolid(dg, tx, ty, gear) {
  const t = getTile(dg, tx, ty);
  if (t === DT.SEMISOLID || t === DT.BOUNCE) return true;
  if (t === DT.CRUMBLE) return !isCrumbleGone(dg, tx, ty);
  if (t === DT.SHIMMER) return Boolean(gear.lantern);
  return false;
}

function triggerCrumble(dg, tx, ty, events) {
  const key = `${tx},${ty}`;
  if (dg.crumbleState.has(key)) return;
  dg.crumbleState.set(key, { state: 'shaking', timer: DG_PHYS.CRUMBLE_TIME });
  events.push({ type: 'crumble_start', tx, ty });
}

export function stepDungeon(state, dt, input, events) {
  const dg = state.activeDungeon;
  const p = state.dgPlayer;
  const gear = state.gear;
  if (!dg || !p) return;

  // Update timers for crumbling ledges & bounce pads
  for (const [key, entry] of dg.crumbleState.entries()) {
    entry.timer -= dt;
    if (entry.state === 'shaking' && entry.timer <= 0) {
      entry.state = 'gone';
      entry.timer = DG_PHYS.CRUMBLE_RESPAWN;
      const [tx, ty] = key.split(',').map(Number);
      events.push({ type: 'crumble_break', tx, ty });
    } else if (entry.state === 'gone' && entry.timer <= 0) {
      dg.crumbleState.delete(key);
      const [tx, ty] = key.split(',').map(Number);
      events.push({ type: 'crumble_respawn', tx, ty });
    }
  }
  for (const [key, timer] of dg.bounceAnim.entries()) {
    if (timer - dt <= 0) dg.bounceAnim.delete(key);
    else dg.bounceAnim.set(key, timer - dt);
  }

  // Smooth squash & stretch recovery
  p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
  p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);

  if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
  if (p.wallJumpLock > 0) p.wallJumpLock = Math.max(0, p.wallJumpLock - dt);
  if (p.shimmerHintCooldown > 0) p.shimmerHintCooldown = Math.max(0, p.shimmerHintCooldown - dt);

  // Input reading
  const moveX = Math.max(-1, Math.min(1, input.moveX || 0));
  const jumpHeld = Boolean(input.jumpHeld);
  const jumpPressed = Boolean(input.jumpPressed);
  const jumpReleased = Boolean(input.jumpReleased);

  if (jumpPressed) {
    p.jumpBufferTimer = DG_PHYS.JUMP_BUFFER;
  } else {
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
  }

  if (p.grounded) {
    p.coyoteTimer = DG_PHYS.COYOTE_TIME;
    p.jumpsLeft = gear.spring_boots ? 2 : 1;
  } else {
    p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  }

  // Horizontal velocity
  if (p.wallJumpLock <= 0) {
    const maxSpeed = DG_PHYS.MAX_RUN * (p.gliding ? DG_PHYS.GLIDE_RUN_MULT : 1);
    const targetVx = Math.abs(moveX) > 0.08 ? moveX * maxSpeed : 0;
    const accel = p.grounded
      ? targetVx !== 0
        ? DG_PHYS.GROUND_ACCEL
        : DG_PHYS.GROUND_DECEL
      : targetVx !== 0
        ? DG_PHYS.AIR_ACCEL
        : DG_PHYS.AIR_DECEL;

    if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
    else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);

    if (Math.abs(moveX) > 0.08) {
      p.facing = moveX > 0 ? 1 : -1;
    }
  }

  // Check if overlapping an updraft column
  const centerTx = Math.floor((p.x + p.w * 0.5) / DG_TILE);
  const centerTy = Math.floor((p.y + p.h * 0.5) / DG_TILE);
  p.inUpdraft = getTile(dg, centerTx, centerTy) === DT.UPDRAFT || getTile(dg, centerTx, Math.floor((p.y + p.h - 2) / DG_TILE)) === DT.UPDRAFT;

  // Check wall contact (for wall-slide & wall-jump with wall_gloves)
  p.wallDir = 0;
  if (!p.grounded && gear.wall_gloves) {
    const topTy = Math.floor((p.y + 4) / DG_TILE);
    const botTy = Math.floor((p.y + p.h - 4) / DG_TILE);
    const leftTx = Math.floor((p.x - 2) / DG_TILE);
    const rightTx = Math.floor((p.x + p.w + 2) / DG_TILE);
    if (getTile(dg, leftTx, topTy) === DT.CLIMB_WALL || getTile(dg, leftTx, botTy) === DT.CLIMB_WALL) {
      p.wallDir = -1;
    } else if (getTile(dg, rightTx, topTy) === DT.CLIMB_WALL || getTile(dg, rightTx, botTy) === DT.CLIMB_WALL) {
      p.wallDir = 1;
    }
  }

  if (p.wallDir !== 0) {
    p.wallCoyoteTimer = 0.12;
    p.wallCoyoteDir = p.wallDir;
  } else {
    p.wallCoyoteTimer = Math.max(0, p.wallCoyoteTimer - dt);
  }

  // Execute jump / wall-jump / double-jump from jump buffer
  if (p.jumpBufferTimer > 0) {
    if (p.coyoteTimer > 0) {
      p.vy = DG_PHYS.JUMP_VEL;
      p.grounded = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
      p.jumpsLeft = gear.spring_boots ? 1 : 0;
      p.squashX = 0.78;
      p.squashY = 1.24;
      events.push({ type: 'jump', x: p.x + p.w / 2, y: p.y + p.h });
    } else if (gear.wall_gloves && p.wallCoyoteTimer > 0) {
      const kickDir = -p.wallCoyoteDir;
      p.vx = kickDir * DG_PHYS.WALL_JUMP_VX;
      p.vy = DG_PHYS.WALL_JUMP_VY;
      p.facing = kickDir;
      p.wallJumpLock = DG_PHYS.WALL_JUMP_LOCK;
      p.wallCoyoteTimer = 0;
      p.jumpBufferTimer = 0;
      p.jumpsLeft = gear.spring_boots ? 1 : 0;
      p.squashX = 0.76;
      p.squashY = 1.25;
      events.push({ type: 'walljump', x: p.x + p.w / 2, y: p.y + p.h / 2, dir: kickDir });
    } else if (gear.spring_boots && p.jumpsLeft > 0) {
      p.vy = DG_PHYS.DOUBLE_JUMP_VEL;
      p.jumpsLeft -= 1;
      p.jumpBufferTimer = 0;
      p.squashX = 0.8;
      p.squashY = 1.22;
      events.push({ type: 'doublejump', x: p.x + p.w / 2, y: p.y + p.h });
    }
  }

  // Variable jump height cut
  if (jumpReleased && p.vy < -60) {
    p.vy *= DG_PHYS.JUMP_CUT;
  }

  // Gravity, wall-slide, updraft, and gliding
  p.wallSliding = gear.wall_gloves && !p.grounded && p.wallDir !== 0 && p.vy > 0 && moveX * p.wallDir >= -0.05;
  p.gliding = gear.glider && !p.grounded && !p.wallSliding && jumpHeld && (p.vy > -10 || p.inUpdraft);

  if (p.inUpdraft && p.gliding) {
    p.vy += (DG_PHYS.UPDRAFT_VY - p.vy) * Math.min(1, dt * 6.5);
  } else {
    const grav = p.vy < 0 ? DG_PHYS.GRAVITY_UP : DG_PHYS.GRAVITY_DOWN;
    p.vy += grav * dt;
    if (p.wallSliding && p.vy > DG_PHYS.WALL_SLIDE_MAX) {
      p.vy = DG_PHYS.WALL_SLIDE_MAX;
    } else if (p.gliding && p.vy > DG_PHYS.GLIDE_FALL_MAX) {
      p.vy = DG_PHYS.GLIDE_FALL_MAX;
    } else if (p.vy > DG_PHYS.MAX_FALL) {
      p.vy = DG_PHYS.MAX_FALL;
    }
  }

  // --- Horizontal movement & solid collision (with Auto-Ledge-Mantle!) ---
  const prevBottom = p.y + p.h;
  p.x += p.vx * dt;

  if (p.vx !== 0) {
    const dir = p.vx > 0 ? 1 : -1;
    const edgeX = dir > 0 ? p.x + p.w : p.x;
    const tx = Math.floor(edgeX / DG_TILE);
    const minTy = Math.floor((p.y + 1) / DG_TILE);
    const maxTy = Math.floor((p.y + p.h - 1) / DG_TILE);

    let hitWall = false;
    let lowestBlockTop = Infinity;
    for (let ty = minTy; ty <= maxTy; ty++) {
      if (isSolidForMove(dg, tx, ty)) {
        hitWall = true;
        lowestBlockTop = Math.min(lowestBlockTop, ty * DG_TILE);
      }
    }

    if (hitWall) {
      // Auto-ledge-mantle: if feet are within LEDGE_MANTLE_PX of block top and headroom is clear
      const stepHeight = p.y + p.h - lowestBlockTop;
      const topTileY = Math.floor(lowestBlockTop / DG_TILE);
      const canMantle =
        stepHeight > 0 &&
        stepHeight <= DG_PHYS.LEDGE_MANTLE_PX &&
        !isSolidForMove(dg, tx, topTileY - 1) &&
        !isSolidForMove(dg, tx, topTileY - 2) &&
        p.vy >= -120;

      if (canMantle) {
        p.y = lowestBlockTop - p.h - 0.1;
        p.vy = Math.min(0, p.vy);
        p.grounded = true;
        events.push({ type: 'mantle', x: p.x + p.w / 2, y: lowestBlockTop });
      } else {
        if (dir > 0) p.x = tx * DG_TILE - p.w;
        else p.x = (tx + 1) * DG_TILE;
        p.vx = 0;
      }
    }
  }

  // --- Vertical movement & collision ---
  const wasGrounded = p.grounded;
  p.grounded = false;
  p.y += p.vy * dt;

  const minTx = Math.floor((p.x + 1) / DG_TILE);
  const maxTx = Math.floor((p.x + p.w - 1) / DG_TILE);

  if (p.vy > 0) {
    // Moving downward: check solid + one-way tops
    const footTy = Math.floor((p.y + p.h) / DG_TILE);
    let landedTop = null;
    let landedTileType = null;
    let landedCoords = null;

    for (let tx = minTx; tx <= maxTx; tx++) {
      const t = getTile(dg, tx, footTy);
      const solidHit = isSolidForMove(dg, tx, footTy);
      const oneWayHit =
        !solidHit &&
        isOneWaySolid(dg, tx, footTy, gear) &&
        prevBottom <= footTy * DG_TILE + 6;

      if (!solidHit && !oneWayHit && t === DT.SHIMMER && !gear.lantern && (p.shimmerHintCooldown || 0) <= 0) {
        p.shimmerHintCooldown = 3.5;
        events.push({ type: 'shimmer_hint', tx, ty: footTy });
      }

      if (solidHit || oneWayHit) {
        const topPx = footTy * DG_TILE;
        if (landedTop === null || topPx < landedTop) {
          landedTop = topPx;
          landedTileType = t;
          landedCoords = { tx, ty: footTy };
        }
      }
    }

    if (landedTop !== null) {
      if (landedTileType === DT.BOUNCE) {
        p.y = landedTop - p.h;
        p.vy = jumpHeld || gear.spring_boots ? DG_PHYS.BOUNCE_BOOST_VY : DG_PHYS.BOUNCE_VY;
        p.grounded = false;
        p.jumpsLeft = gear.spring_boots ? 1 : 0;
        p.squashX = 0.72;
        p.squashY = 1.32;
        dg.bounceAnim.set(`${landedCoords.tx},${landedCoords.ty}`, 0.25);
        events.push({ type: 'bounce', x: p.x + p.w / 2, y: landedTop });
      } else {
        const impactVy = p.vy;
        p.y = landedTop - p.h;
        p.vy = 0;
        p.grounded = true;
        p.jumpsLeft = gear.spring_boots ? 2 : 1;
        if (!wasGrounded && impactVy > 110) {
          p.squashX = 1.24;
          p.squashY = 0.78;
          events.push({ type: 'land', x: p.x + p.w / 2, y: landedTop, intensity: Math.min(1, impactVy / 450) });
        }
        // Trigger crumble if standing on crumbling ledge
        for (let tx = minTx; tx <= maxTx; tx++) {
          if (getTile(dg, tx, footTy) === DT.CRUMBLE && !isCrumbleGone(dg, tx, footTy)) {
            triggerCrumble(dg, tx, footTy, events);
          }
        }
      }
    }
  } else if (p.vy < 0) {
    // Moving upward: check ceiling collision + Corner Nudge!
    const headTy = Math.floor(p.y / DG_TILE);
    let hits = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (isSolidForMove(dg, tx, headTy)) {
        hits.push(tx);
      }
    }

    if (hits.length > 0) {
      let nudged = false;
      if (hits.length === 1) {
        const htx = hits[0];
        const blockLeft = htx * DG_TILE;
        const blockRight = (htx + 1) * DG_TILE;
        const overlapRight = p.x + p.w - blockLeft;
        const overlapLeft = blockRight - p.x;
        if (overlapRight > 0 && overlapRight <= DG_PHYS.CORNER_NUDGE_PX && !isSolidForMove(dg, htx - 1, headTy)) {
          p.x = blockLeft - p.w - 0.1;
          nudged = true;
        } else if (overlapLeft > 0 && overlapLeft <= DG_PHYS.CORNER_NUDGE_PX && !isSolidForMove(dg, htx + 1, headTy)) {
          p.x = blockRight + 0.1;
          nudged = true;
        }
      }
      if (!nudged) {
        p.y = (headTy + 1) * DG_TILE;
        p.vy = 0;
      }
    }
  }

  // Also trigger crumble if gently resting on crumble ledge
  if (p.grounded) {
    const footTy = Math.floor((p.y + p.h + 1) / DG_TILE);
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (getTile(dg, tx, footTy) === DT.CRUMBLE && !isCrumbleGone(dg, tx, footTy)) {
        triggerCrumble(dg, tx, footTy, events);
      }
    }
    if (Math.abs(p.vx) > 15) {
      p.runPhase += dt * (Math.abs(p.vx) / 20);
    }
  }

  // --- Interactive tile overlaps ---
  const pMinTx = Math.floor((p.x + 2) / DG_TILE);
  const pMaxTx = Math.floor((p.x + p.w - 2) / DG_TILE);
  const pMinTy = Math.floor((p.y + 2) / DG_TILE);
  const pMaxTy = Math.floor((p.y + p.h - 2) / DG_TILE);

  p.nearPortal = false;
  p.portalPos = null;
  let hitHazard = false;

  for (let ty = pMinTy; ty <= pMaxTy; ty++) {
    for (let tx = pMinTx; tx <= pMaxTx; tx++) {
      const t = getTile(dg, tx, ty);
      if (t === DT.THORN) {
        hitHazard = true;
      } else if (t === DT.SWITCH) {
        const sw = dg.switches.find((s) => s.tx === tx && s.ty === ty);
        if (sw && !sw.pressed) {
          sw.pressed = true;
          for (const g of dg.gates) {
            if (g.switchId === sw.id) g.open = true;
          }
          events.push({ type: 'switch', switchId: sw.id, tx, ty, gateIds: sw.gateIds });
        }
      } else if (t === DT.CHECKPOINT) {
        const cp = dg.checkpoints.find((c) => c.tx === tx && c.ty === ty);
        if (cp && !cp.activated) {
          cp.activated = true;
          dg.activeCheckpoint = { tx: cp.tx, ty: cp.ty };
          events.push({ type: 'checkpoint', id: cp.id, tx, ty });
        } else if (cp && (dg.activeCheckpoint.tx !== cp.tx || dg.activeCheckpoint.ty !== cp.ty)) {
          dg.activeCheckpoint = { tx: cp.tx, ty: cp.ty };
        }
      } else if (t === DT.RELIC_PEDESTAL && !dg.relicCollected) {
        dg.relicCollected = true;
        state.inventory[dg.reward] = (state.inventory[dg.reward] || 0) + dg.rewardCount;
        if (dg.reward === 'sunstone') {
          state.hasSunstone = true;
        }
        state.clearedDungeons.add(dg.entranceId);
        state.stats.dungeonsCleared = state.clearedDungeons.size;
        events.push({
          type: 'relic',
          entranceId: dg.entranceId,
          tier: dg.tier,
          reward: dg.reward,
          rewardCount: dg.rewardCount,
          x: (tx + 0.5) * DG_TILE,
          y: (ty + 0.5) * DG_TILE
        });
      } else if (t === DT.EXIT_PORTAL) {
        p.nearPortal = true;
        p.portalPos = { tx, ty };
      }
    }
  }

  // Collectible resource/spark motes
  const pcx = p.x + p.w / 2;
  const pcy = p.y + p.h / 2;
  for (const m of dg.motes) {
    if (m.collected) continue;
    const mx = (m.tx + 0.5) * DG_TILE;
    const my = (m.ty + 0.5) * DG_TILE;
    if (Math.hypot(pcx - mx, pcy - my) <= 22) {
      m.collected = true;
      state.inventory[m.resource] = (state.inventory[m.resource] || 0) + m.amount;
      events.push({ type: 'pickup', resource: m.resource, amount: m.amount, x: mx, y: my });
    }
  }

  // Out-of-bounds fall safety
  if (p.y > dg.height * DG_TILE) hitHazard = true;

  if (hitHazard && p.invulnTimer <= 0) {
    if (state.mode === 'cozy') {
      state.energy = Math.max(0, state.energy - SURVIVAL.HAZARD_ENERGY_PENALTY);
    }
    const cp = dg.activeCheckpoint;
    p.x = (cp.tx + 0.5) * DG_TILE - p.w / 2;
    p.y = (cp.ty + 1) * DG_TILE - p.h;
    p.vx = 0;
    p.vy = 0;
    p.invulnTimer = DG_PHYS.RESPAWN_INVULN;
    events.push({ type: 'hazard_respawn', x: p.x + p.w / 2, y: p.y + p.h / 2 });

    if (state.mode === 'cozy' && state.energy <= 0) {
      events.push({ type: 'dungeon_rescue' });
      return;
    }
  }

  // Gentle survival drain while exploring underground (Cozy mode)
  if (state.mode === 'cozy') {
    let coldDrain = SURVIVAL.WARMTH_DRAIN_DUNGEON_BASE + (dg.tier - 1) * SURVIVAL.WARMTH_DRAIN_DUNGEON_TIER_ADD;
    if (gear.cloak) coldDrain *= SURVIVAL.CLOAK_COLD_MULT;
    if (gear.lantern) coldDrain *= SURVIVAL.LANTERN_COLD_MULT;

    if (state.hasSunstone) {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_SUNSTONE * dt);
    } else {
      state.warmth = Math.max(0, state.warmth - coldDrain * dt);
    }
    state.energy = Math.max(0, state.energy - SURVIVAL.ENERGY_DRAIN_DUNGEON * dt);

    if (state.warmth <= 0 || state.energy <= 0) {
      events.push({ type: 'dungeon_rescue' });
    }
  } else {
    state.warmth = SURVIVAL.MAX_WARMTH;
    state.energy = SURVIVAL.MAX_ENERGY;
  }

  // Advance ambient overworld time slowly even while delving
  state.timeOfDay += (dt * 0.45) / SURVIVAL.DAY_LENGTH_SEC;
  if (state.timeOfDay >= 1) {
    state.timeOfDay -= 1;
    state.day += 1;
    events.push({ type: 'new_day', day: state.day });
  }
}
