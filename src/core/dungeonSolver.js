/**
 * Physics-aware reachability verifier for side-scrolling dungeons.
 * Derives jump/bounce/wall-jump/double-jump/glide envelopes from DG_PHYS
 * with a conservative 0.85 safety margin so generated levels are always
 * comfortably playable on mobile touch controls.
 */

import { DT, DG_TILE, DG_PHYS } from './constants.js';

function isSolidTile(t, gateOpen) {
  if (t === DT.SOLID || t === DT.CLIMB_WALL) return true;
  if (t === DT.GATE && !gateOpen) return true;
  return false;
}

function isPassableBody(t, gateOpen) {
  if (t === DT.SOLID || t === DT.CLIMB_WALL || t === DT.THORN) return false;
  if (t === DT.GATE && !gateOpen) return false;
  return true;
}

function isStandableSurface(t, gateOpen, hasLantern) {
  if (t === DT.SOLID || t === DT.SEMISOLID || t === DT.CRUMBLE || t === DT.BOUNCE || t === DT.CLIMB_WALL) {
    return true;
  }
  if (t === DT.SHIMMER) {
    return hasLantern;
  }
  if (t === DT.GATE && !gateOpen) return true;
  return false;
}

export function getJumpEnvelope(gear = {}) {
  const safety = 0.86;
  const vJump = Math.abs(DG_PHYS.JUMP_VEL);
  const tUp = vJump / DG_PHYS.GRAVITY_UP;
  const maxRisePx = (vJump * vJump) / (2 * DG_PHYS.GRAVITY_UP) + DG_PHYS.LEDGE_MANTLE_PX;
  const tDown = Math.sqrt((2 * maxRisePx) / DG_PHYS.GRAVITY_DOWN);
  const maxHorizPx = DG_PHYS.MAX_RUN * (tUp + tDown);

  const singleRise = (maxRisePx / DG_TILE) * safety;
  const singleHoriz = (maxHorizPx / DG_TILE) * safety;

  const vBounce = Math.abs(gear.spring_boots ? DG_PHYS.BOUNCE_BOOST_VY : DG_PHYS.BOUNCE_VY);
  const bounceRisePx = (vBounce * vBounce) / (2 * DG_PHYS.GRAVITY_UP) + DG_PHYS.LEDGE_MANTLE_PX;
  const bounceAir = vBounce / DG_PHYS.GRAVITY_UP + Math.sqrt((2 * bounceRisePx) / DG_PHYS.GRAVITY_DOWN);
  const bounceRise = (bounceRisePx / DG_TILE) * safety;
  const bounceHoriz = ((DG_PHYS.MAX_RUN * bounceAir) / DG_TILE) * safety;

  const doubleExtraRise = gear.spring_boots
    ? (((DG_PHYS.DOUBLE_JUMP_VEL * DG_PHYS.DOUBLE_JUMP_VEL) / (2 * DG_PHYS.GRAVITY_UP)) / DG_TILE) * safety
    : 0;
  const doubleExtraHoriz = gear.spring_boots ? 2.4 : 0;

  return {
    singleRise,
    singleHoriz,
    jumpRise: singleRise + doubleExtraRise,
    jumpHoriz: singleHoriz + doubleExtraHoriz,
    bounceRise,
    bounceHoriz,
    hasDouble: Boolean(gear.spring_boots),
    hasWall: Boolean(gear.wall_gloves),
    hasGlide: Boolean(gear.glider),
    hasLantern: Boolean(gear.lantern)
  };
}

export function verifyDungeonSolvable(dungeon, gear = {}) {
  const { width, height, tiles, spawn, relicPos, vaultPortal, exitPos, switches, gates } = dungeon;
  const env = getJumpEnvelope(gear);

  // Build map from gate tile index -> switchId
  const gateSwitchByIdx = new Map();
  for (const g of gates || []) {
    for (let dy = 0; dy < g.height; dy++) {
      gateSwitchByIdx.set((g.ty + dy) * width + g.tx, g.switchId);
    }
  }

  const switchByTile = new Map();
  for (const s of switches || []) {
    switchByTile.set(s.ty * width + s.tx, s.id);
  }

  const idxOf = (tx, ty) => ty * width + tx;
  const inB = (tx, ty) => tx >= 0 && ty >= 0 && tx < width && ty < height;

  function buildStandableNodes(openSwitches) {
    const isGateOpen = (tx, ty) => {
      const sid = gateSwitchByIdx.get(idxOf(tx, ty));
      return sid ? openSwitches.has(sid) : false;
    };

    const standable = new Uint8Array(width * height);
    const updrafts = [];
    const climbCols = new Map();

    for (let ty = 1; ty < height - 1; ty++) {
      for (let tx = 1; tx < width - 1; tx++) {
        const i = idxOf(tx, ty);
        const t = tiles[i];
        const below = tiles[idxOf(tx, ty + 1)];
        const passBody = isPassableBody(t, isGateOpen(tx, ty));
        const passHead = isPassableBody(tiles[idxOf(tx, ty - 1)], isGateOpen(tx, ty - 1));
        if (passBody && passHead && isStandableSurface(below, isGateOpen(tx, ty + 1), env.hasLantern)) {
          standable[i] = 1;
        }
        if (t === DT.UPDRAFT && passBody) {
          updrafts.push(i);
        }
        if (t === DT.CLIMB_WALL) {
          // Record open air cells adjacent to climb walls
          if (tx > 1 && isPassableBody(tiles[idxOf(tx - 1, ty)], isGateOpen(tx - 1, ty))) {
            const key = idxOf(tx - 1, ty);
            climbCols.set(key, true);
          }
          if (tx < width - 2 && isPassableBody(tiles[idxOf(tx + 1, ty)], isGateOpen(tx + 1, ty))) {
            const key = idxOf(tx + 1, ty);
            climbCols.set(key, true);
          }
        }
      }
    }

    return { standable, updrafts, climbCols, isGateOpen };
  }

  function hasClearLine(ax, ay, bx, by, isGateOpen) {
    // Coarse segment check to ensure we don't teleport through solid walls or closed gates
    const dx = bx - ax;
    const dy = by - ay;
    const steps = Math.max(2, Math.ceil(Math.hypot(dx, dy) * 2));
    // Test arc peaked slightly upward for jumps
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const px = Math.round(ax + dx * t);
      const py = Math.round(ay + dy * t - Math.sin(t * Math.PI) * 0.45);
      if (!inB(px, py)) return false;
      const tile = tiles[idxOf(px, py)];
      if (isSolidTile(tile, isGateOpen(px, py))) return false;
    }
    return true;
  }

  const openSwitches = new Set();
  let lastReachable = new Uint8Array(width * height);
  let switchCountPrev = -1;
  let iterations = 0;

  while (switchCountPrev !== openSwitches.size && iterations < 12) {
    iterations++;
    switchCountPrev = openSwitches.size;

    const { standable, climbCols, isGateOpen } = buildStandableNodes(openSwitches);
    const visited = new Uint8Array(width * height);
    const queue = [];

    const push = (tx, ty) => {
      if (!inB(tx, ty)) return;
      const i = idxOf(tx, ty);
      if (visited[i]) return;
      visited[i] = 1;
      queue.push(i);
    };

    // Start from spawn (or drop down slightly to nearest standable)
    let sx = spawn.tx;
    let sy = spawn.ty;
    for (let dy = 0; dy <= 3 && sy + dy < height - 1; dy++) {
      if (standable[idxOf(sx, sy + dy)]) {
        sy += dy;
        break;
      }
    }
    push(sx, sy);

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const cx = cur % width;
      const cy = Math.floor(cur / width);
      const curTile = tiles[cur];
      const belowTile = cy + 1 < height ? tiles[idxOf(cx, cy + 1)] : DT.EMPTY;

      // Trigger switch if overlapping or adjacent
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const ntx = cx + ox;
          const nty = cy + oy;
          if (!inB(ntx, nty)) continue;
          const sid = switchByTile.get(idxOf(ntx, nty));
          if (sid) openSwitches.add(sid);
        }
      }

      // 1. Walk left/right on standable tiles (and climb updrafts)
      const isUpdraft = curTile === DT.UPDRAFT;
      const isClimbAir = env.hasWall && climbCols.has(cur);

      if (standable[cur]) {
        // Horizontal step
        for (const ox of [-1, 1]) {
          const nx = cx + ox;
          if (!inB(nx, cy)) continue;
          const ni = idxOf(nx, cy);
          if (standable[ni]) {
            push(nx, cy);
          } else if (isPassableBody(tiles[ni], isGateOpen(nx, cy))) {
            // Walk off ledge into updraft or climb or fall straight down
            if (tiles[ni] === DT.UPDRAFT && env.hasGlide) push(nx, cy);
            if (env.hasWall && climbCols.has(ni)) push(nx, cy);
            // Fall vertically down onto standable tile (with optional horizontal drift)
            for (let drop = 1; drop <= 14; drop++) {
              const fy = cy + drop;
              if (!inB(nx, fy)) break;
              const fi = idxOf(nx, fy);
              if (!isPassableBody(tiles[fi], isGateOpen(nx, fy))) break;
              if (standable[fi]) {
                push(nx, fy);
                break;
              }
              if (tiles[fi] === DT.UPDRAFT && env.hasGlide) push(nx, fy);
              if (env.hasWall && climbCols.has(fi)) push(nx, fy);
            }
          }
        }

        // Enter updraft directly above/same cell
        if (isUpdraft && env.hasGlide) {
          push(cx, cy - 1);
        }

        // Jump / Bounce / Double-jump reach
        const isBounce = belowTile === DT.BOUNCE;
        const maxRise = isBounce ? env.bounceRise : env.jumpRise;
        const maxHorizBase = isBounce ? env.bounceHoriz : env.jumpHoriz;
        const rUp = Math.ceil(maxRise);
        const rDown = env.hasGlide ? 10 : 7;
        const rSide = Math.ceil(maxHorizBase + (env.hasGlide ? 5 : 2));

        for (let oy = -rUp; oy <= rDown; oy++) {
          const dyUp = -oy; // positive means target is higher
          let allowedHoriz = maxHorizBase;
          if (dyUp > 0) {
            if (dyUp > maxRise + 0.15) continue;
            // Slightly tighter horizontal reach when jumping high
            const frac = dyUp / (maxRise + 0.2);
            allowedHoriz = maxHorizBase * (1 - 0.35 * frac);
          } else {
            const dropTiles = -dyUp;
            allowedHoriz = maxHorizBase + (env.hasGlide ? dropTiles * 2.4 : Math.sqrt(dropTiles) * 0.9);
          }

          const maxOx = Math.min(rSide, Math.floor(allowedHoriz));
          for (let ox = -maxOx; ox <= maxOx; ox++) {
            if (ox === 0 && oy === 0) continue;
            const nx = cx + ox;
            const ny = cy + oy;
            if (!inB(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            if (visited[ni]) continue;

            const isTargetStand = standable[ni] === 1;
            const isTargetUpdraft = env.hasGlide && tiles[ni] === DT.UPDRAFT && isPassableBody(tiles[ni], isGateOpen(nx, ny));
            const isTargetClimb = env.hasWall && climbCols.has(ni);

            if (!isTargetStand && !isTargetUpdraft && !isTargetClimb) continue;
            if (!hasClearLine(cx, cy, nx, ny, isGateOpen)) continue;
            push(nx, ny);
          }
        }
      }

      // 2. Updraft soaring (when holding glider)
      if (isUpdraft && env.hasGlide) {
        // Rise up the wind column
        for (const oy of [-1, 1]) {
          const ny = cy + oy;
          if (inB(cx, ny) && isPassableBody(tiles[idxOf(cx, ny)], isGateOpen(cx, ny))) {
            if (tiles[idxOf(cx, ny)] === DT.UPDRAFT || standable[idxOf(cx, ny)]) {
              push(cx, ny);
            }
          }
        }
        // Glide left/right off any part of the wind column
        for (let ox = -9; ox <= 9; ox++) {
          if (ox === 0) continue;
          const nx = cx + ox;
          if (!inB(nx, cy)) continue;
          for (let oy = -1; oy <= 6; oy++) {
            const ny = cy + oy;
            if (!inB(nx, ny)) continue;
            // Glide ratio ~2.2:1 horizontal to vertical drop
            if (oy >= 0 && Math.abs(ox) > oy * 2.4 + 2.6) continue;
            if (oy < 0 && Math.abs(ox) > 3) continue;
            const ni = idxOf(nx, ny);
            if (visited[ni]) continue;
            if (standable[ni] || tiles[ni] === DT.UPDRAFT || (env.hasWall && climbCols.has(ni))) {
              if (hasClearLine(cx, cy, nx, ny, isGateOpen)) {
                push(nx, ny);
              }
            }
          }
        }
      }

      // 3. Wall-jump / Wall-climb air cells (with wall_gloves)
      if (isClimbAir) {
        // Slide down or move to neighboring air/ledge
        for (const oy of [-2, -1, 0, 1]) {
          for (let ox = -4; ox <= 4; ox++) {
            if (ox === 0 && oy === 0) continue;
            const nx = cx + ox;
            const ny = cy + oy;
            if (!inB(nx, ny)) continue;
            const ni = idxOf(nx, ny);
            if (visited[ni]) continue;
            // From a wall cell, you can kick diagonally up/across to another wall or ledge
            const isCloseWallJump = Math.abs(ox) <= 4 && oy >= -2 && oy <= 1;
            if (!isCloseWallJump) continue;
            // Can't climb straight up the same wall without kicking off (allow vertical 1 only when adjacent to another wall within 4 tiles, or onto ledge right beside)
            if (ox === 0 && oy < 0) continue;
            if (standable[ni] || climbCols.has(ni) || (env.hasGlide && tiles[ni] === DT.UPDRAFT)) {
              if (hasClearLine(cx, cy, nx, ny, isGateOpen)) {
                push(nx, ny);
              }
            }
          }
        }
      }
    }

    lastReachable = visited;
  }

  function isNearReachable(pos, radius = 1) {
    if (!pos) return false;
    for (let oy = -radius; oy <= radius; oy++) {
      for (let ox = -radius; ox <= radius; ox++) {
        const tx = pos.tx + ox;
        const ty = pos.ty + oy;
        if (inB(tx, ty) && lastReachable[idxOf(tx, ty)]) return true;
      }
    }
    return false;
  }

  const vaultReachable = isNearReachable(relicPos, 1);
  const vaultPortalReachable = vaultPortal ? isNearReachable(vaultPortal, 1) : true;
  const exitReachable = isNearReachable(exitPos, 1);
  const reachableSwitches = Array.from(openSwitches);
  const allSwitches = (switches || []).map((s) => s.id);
  const solvable = vaultReachable && vaultPortalReachable && exitReachable;

  return {
    solvable,
    vaultReachable,
    vaultPortalReachable,
    exitReachable,
    reachableSwitches,
    totalSwitches: allSwitches.length,
    diagnostics: {
      iterations,
      gearUsed: Object.keys(gear).filter((k) => gear[k]),
      missingSwitches: allSwitches.filter((id) => !openSwitches.has(id))
    }
  };
}
