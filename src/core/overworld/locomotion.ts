import { getBiomeDef } from '../../data/biomes.ts';
import { BIOME, OW_PLAYER, OW_TILE, STRUCTURE, WEATHER_TYPES, WORLD_SIZE } from '../constants.ts';
import type { GameEvent, GameState, InputSnapshot } from '../types.ts';
import { inBounds, tileIndex } from '../worldGen.ts';
import { canStandAtWorldPos, getBiomeAt, revealFog } from './collision.ts';
import { gatherNode } from './interactions.ts';
import { lightShrineStone } from './shrinesWisps.ts';
import { isInsideSunbeam } from './weather.ts';

export function getDashCooldown(state: GameState): number {
  let cd: number = OW_PLAYER.DASH_COOLDOWN;
  if (state.gear.spring_boots) cd *= OW_PLAYER.DASH_BOOT_CD_MULT;
  if ((state.hearthLevel || 1) >= 3) cd *= OW_PLAYER.DASH_HEARTH3_CD_MULT;
  return cd;
}

export function getMasteryBonusSpeed(state: GameState): number {
  if (!state.caveMastery) return 1.0;
  let threeStars = 0;
  for (const m of Object.values(state.caveMastery)) {
    if (m && m.stars >= 3) threeStars++;
  }
  return 1 + Math.min(0.15, threeStars * 0.015);
}

function tryBrookHop(state: GameState, dx: number, dy: number): { x: number; y: number } | null {
  if (!state.gear.spring_boots) return null;
  const { world, player, gear } = state;
  const size = world.size || WORLD_SIZE;
  const aheadX = player.x + dx * OW_TILE * 0.9;
  const aheadY = player.y + dy * OW_TILE * 0.9;
  const aheadTx = Math.floor(aheadX / OW_TILE);
  const aheadTy = Math.floor(aheadY / OW_TILE);
  if (!inBounds(aheadTx, aheadTy, size)) return null;
  const aheadIdx = tileIndex(aheadTx, aheadTy, size);
  // Bridged water tiles should allow a normal Drift Dash, not a slow brook hop
  if (world.bridgeTiles.has(aheadIdx)) return null;
  if (world.tiles[aheadIdx] !== BIOME.WATER) return null;

  for (let distTiles = 1.6; distTiles <= OW_PLAYER.BROOK_HOP_MAX_TILES; distTiles += 0.35) {
    const lx = player.x + dx * OW_TILE * distTiles;
    const ly = player.y + dy * OW_TILE * distTiles;
    if (canStandAtWorldPos(world, lx, ly, OW_PLAYER.RADIUS, gear)) {
      return { x: lx, y: ly };
    }
  }
  return null;
}

export function stepOverworldLocomotion(
  state: GameState,
  dt: number,
  input: InputSnapshot,
  events: GameEvent[]
): void {
  const { world, player, gear } = state;

  let ix = input.moveX || 0;
  let iy = input.moveY || 0;
  const mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
  } else if (mag < 0.08) {
    ix = 0;
    iy = 0;
  }

  if (player.hopActive) {
    player.hopProgress += dt / 0.34;
    const t = Math.min(1, player.hopProgress);
    player.x = player.hopFromX + (player.hopToX - player.hopFromX) * t;
    player.y = player.hopFromY + (player.hopToY - player.hopFromY) * t;
    if (t >= 1) {
      player.hopActive = false;
      player.hopProgress = 0;
      player.squash = 0.7;
      const ntx = Math.floor(player.x / OW_TILE);
      const nty = Math.floor(player.y / OW_TILE);
      if (ntx !== player.lastTx || nty !== player.lastTy) {
        player.lastTx = ntx;
        player.lastTy = nty;
        revealFog(world, ntx, nty, gear.lantern ? OW_PLAYER.DISCOVER_RADIUS + 2 : OW_PLAYER.DISCOVER_RADIUS);
      }
    }
    return;
  }

  const wantDash = Boolean(input.pulsePressed || input.jumpPressed);
  if (wantDash && !state.placementMode && (player.dashCooldown || 0) <= 0) {
    let dx = mag >= 0.08 ? ix / mag : player.faceX || 0;
    let dy = mag >= 0.08 ? iy / mag : player.faceY || 1;
    const dLen = Math.hypot(dx, dy) || 1;
    dx /= dLen;
    dy /= dLen;
    player.faceX = dx;
    player.faceY = dy;
    player.dashCooldown = getDashCooldown(state);
    if (state.stats) state.stats.dashes = (state.stats.dashes || 0) + 1;

    let pingR: number = OW_PLAYER.PING_RADIUS;
    if (gear.lantern) pingR *= OW_PLAYER.PING_LANTERN_MULT;
    if (gear.resonance_charm) pingR *= OW_PLAYER.PING_CHARM_MULT;
    player.pingX = player.x;
    player.pingY = player.y;
    player.pingRadius = pingR;
    player.pingTimer = 0.38;

    const hopTarget = tryBrookHop(state, dx, dy);
    if (hopTarget) {
      player.hopActive = true;
      player.hopFromX = player.x;
      player.hopFromY = player.y;
      player.hopToX = hopTarget.x;
      player.hopToY = hopTarget.y;
      player.hopProgress = 0;
      events.push({ type: 'brook_hop', x: player.x, y: player.y, toX: hopTarget.x, toY: hopTarget.y });
    } else {
      player.dashTimer = OW_PLAYER.DASH_DURATION;
      player.dashDirX = dx;
      player.dashDirY = dy;
      player.squash = 0.75;
      events.push({ type: 'dash', x: player.x, y: player.y, dx, dy, pingR });
    }

    if (world.shrines) {
      for (const sh of world.shrines) {
        if (sh.solved) continue;
        for (const st of sh.stones) {
          if (st.lit) continue;
          const sx = (st.tx + 0.5) * OW_TILE;
          const sy = (st.ty + 0.5) * OW_TILE;
          if (Math.hypot(sx - player.x, sy - player.y) <= pingR * 0.72) {
            lightShrineStone(state, sh, st, events);
          }
        }
      }
    }
    if (world.wisps) {
      for (const ws of world.wisps) {
        if (
          ws.kind === 'guide' &&
          ws.respawnTimer <= 0 &&
          Math.hypot(ws.x - player.x, ws.y - player.y) <= pingR * 1.35
        ) {
          ws.guideTimer = 6.0;
        }
      }
    }
  }

  const curBiome = getBiomeAt(world, player.x, player.y);
  const gliding = curBiome === BIOME.WIND_CHASM && gear.glider;
  const climbing = curBiome === BIOME.CLIFF_LEDGE && gear.wall_gloves;

  let speed = OW_PLAYER.SPEED * getMasteryBonusSpeed(state);
  if (gear.spring_boots) speed *= OW_PLAYER.BOOT_SPEED_MULT;
  if (gliding) speed *= OW_PLAYER.GLIDE_SPEED_MULT;
  if (climbing) speed *= 0.85;
  const curDef = getBiomeDef(curBiome);
  if (curDef?.speedMult && curDef.speedMult < 1 && player.dashTimer <= 0 && state.buffs.tailwind <= 0) {
    speed *= curDef.speedMult;
  }
  if (player.forageStreak > 0) speed *= 1 + Math.min(0.21, player.forageStreak * 0.07);
  if (state.buffs.tailwind > 0) speed *= OW_PLAYER.TAILWIND_SPEED_MULT;
  if (state.buffs.flowElixir > 0) speed *= 1.15;
  if (isInsideSunbeam(state, player.x, player.y)) speed *= 1.2;

  if (state.weather?.type === WEATHER_TYPES.BREEZE && mag >= 0.08) {
    const dot = (ix * state.weather.windX + iy * state.weather.windY) / mag;
    if (dot > 0.35) speed *= 1.18;
  }

  let vx = ix * speed;
  let vy = iy * speed;

  // Capture dashing state BEFORE decrementing dashTimer so final tick still moves & harvests consistently
  const wasDashing = player.dashTimer > 0;
  let moveDt = dt;
  if (wasDashing) {
    const dashStep = Math.min(dt, player.dashTimer);
    const midTimer = player.dashTimer - dashStep * 0.5;
    player.dashTimer = Math.max(0, player.dashTimer - dt);
    const frac = midTimer / OW_PLAYER.DASH_DURATION;
    let dSpd = OW_PLAYER.DASH_SPEED * (0.45 + 0.85 * frac);
    if (gliding) dSpd *= OW_PLAYER.GLIDER_DASH_MULT;
    if (state.weather?.type === WEATHER_TYPES.BREEZE) {
      const dot = player.dashDirX * state.weather.windX + player.dashDirY * state.weather.windY;
      if (dot > 0.25) dSpd *= 1.55;
    }
    const dashWeight = dashStep / Math.max(dt, 1e-6);
    vx = player.dashDirX * dSpd * dashWeight + ix * speed * (1 - dashWeight);
    vy = player.dashDirY * dSpd * dashWeight + iy * speed * (1 - dashWeight);
    moveDt = dt;
  }

  player.moving = mag >= 0.08 || wasDashing;
  player.gliding = gliding;
  player.climbing = climbing;

  if (player.moving) {
    if (!wasDashing && mag >= 0.08) {
      player.faceX = ix / mag;
      player.faceY = iy / mag;
    }
    player.walkPhase += dt * (gliding ? 5 : 10);

    // Substep fast displacements (> RADIUS * 0.5) to prevent tunneling across 1-tile barriers
    const totalDisp = Math.hypot(vx * moveDt, vy * moveDt);
    const substeps = Math.max(1, Math.ceil(totalDisp / (OW_PLAYER.RADIUS * 0.5)));
    const subDt = moveDt / substeps;
    const size = world.size || WORLD_SIZE;

    for (let s = 0; s < substeps; s++) {
      const nextX = player.x + vx * subDt;
      if (canStandAtWorldPos(world, nextX, player.y, OW_PLAYER.RADIUS, gear)) {
        player.x = nextX;
      }
      const nextY = player.y + vy * subDt;
      if (canStandAtWorldPos(world, player.x, nextY, OW_PLAYER.RADIUS, gear)) {
        player.y = nextY;
      }
      player.x = Math.max(OW_TILE * 1.5, Math.min((size - 1.5) * OW_TILE, player.x));
      player.y = Math.max(OW_TILE * 1.5, Math.min((size - 1.5) * OW_TILE, player.y));

      if (wasDashing) {
        const stx = Math.floor(player.x / OW_TILE);
        const sty = Math.floor(player.y / OW_TILE);
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const tx = stx + ox;
            const ty = sty + oy;
            if (!inBounds(tx, ty, size)) continue;
            const node = world.nodeAt.get(tileIndex(tx, ty, size));
            if (!node || node.depleted) continue;
            const nx = (node.tx + 0.5) * OW_TILE;
            const ny = (node.ty + 0.5) * OW_TILE;
            if (Math.hypot(player.x - nx, player.y - ny) <= OW_PLAYER.DASH_HARVEST_RADIUS) {
              gatherNode(state, node, events, { fromDash: true });
            }
          }
        }
      }
    }

    const ntx = Math.floor(player.x / OW_TILE);
    const nty = Math.floor(player.y / OW_TILE);
    if (ntx !== player.lastTx || nty !== player.lastTy) {
      player.lastTx = ntx;
      player.lastTy = nty;
      let discoverR: number = gear.lantern ? OW_PLAYER.DISCOVER_RADIUS + 2 : OW_PLAYER.DISCOVER_RADIUS;
      if (state.weather?.type === WEATHER_TYPES.BREEZE) discoverR += 2;
      revealFog(world, ntx, nty, discoverR);
    }
  }

  for (const st of world.structures) {
    if (st.type !== STRUCTURE.WIND_CHIME) continue;
    if ((st.chimeCd || 0) > 0) st.chimeCd = Math.max(0, (st.chimeCd || 0) - dt);
    const sx = (st.tx + 0.5) * OW_TILE;
    const sy = (st.ty + 0.5) * OW_TILE;
    if (
      (st.chimeCd || 0) <= 0 &&
      Math.hypot(player.x - sx, player.y - sy) <= OW_PLAYER.WIND_CHIME_RADIUS_TILES * OW_TILE
    ) {
      st.chimeCd = 3.2;
      state.buffs.tailwind = OW_PLAYER.TAILWIND_DURATION;
      player.dashCooldown = 0;
      events.push({ type: 'wind_chime', x: sx, y: sy });
    }
  }
}
