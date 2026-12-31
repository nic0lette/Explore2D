/**
 * Top-down 2D overworld simulation.
 * Handles movement, circle-vs-tile collision, contextual interaction,
 * structure placement, day/night warmth/energy, fog-of-war, and cozy rescues.
 */

import {
  WORLD_SIZE,
  OW_TILE,
  BIOME,
  OW_PLAYER,
  SURVIVAL,
  STRUCTURE,
  RESOURCE,
  TIER_INFO
} from './constants.js';
import { tileIndex, inBounds, isPassableOverworld } from './worldGen.js';

export function getDayPhase(timeOfDay) {
  // 0.0 midnight, 0.25 dawn/morning, 0.5 noon, 0.75 dusk, 1.0 midnight
  if (timeOfDay >= 0.22 && timeOfDay < 0.68) return 'day';
  if ((timeOfDay >= 0.68 && timeOfDay < 0.80) || (timeOfDay >= 0.16 && timeOfDay < 0.22)) return 'dusk';
  return 'night';
}

export function isNearLitFire(world, px, py, radiusTiles = SURVIVAL.FIRE_AURA_TILES) {
  const maxDistPx = radiusTiles * OW_TILE;
  for (const st of world.structures) {
    if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
      const fx = (st.tx + 0.5) * OW_TILE;
      const fy = (st.ty + 0.5) * OW_TILE;
      if (Math.hypot(px - fx, py - fy) <= maxDistPx) return st;
    }
  }
  return null;
}

export function revealFog(world, tx, ty, radius = OW_PLAYER.DISCOVER_RADIUS) {
  const r2 = radius * radius;
  const rCeil = Math.ceil(radius);
  for (let oy = -rCeil; oy <= rCeil; oy++) {
    for (let ox = -rCeil; ox <= rCeil; ox++) {
      if (ox * ox + oy * oy > r2) continue;
      const nx = tx + ox;
      const ny = ty + oy;
      if (inBounds(nx, ny)) {
        world.discovered[tileIndex(nx, ny)] = 1;
      }
    }
  }
}

export function getBiomeAt(world, px, py) {
  const tx = Math.floor(px / OW_TILE);
  const ty = Math.floor(py / OW_TILE);
  if (!inBounds(tx, ty)) return BIOME.CHASM;
  return world.tiles[tileIndex(tx, ty)];
}

export function canStandAtWorldPos(world, px, py, radius, gear) {
  const minTx = Math.floor((px - radius) / OW_TILE);
  const maxTx = Math.floor((px + radius) / OW_TILE);
  const minTy = Math.floor((py - radius) / OW_TILE);
  const maxTy = Math.floor((py + radius) / OW_TILE);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!inBounds(tx, ty)) return false;
      const idx = tileIndex(tx, ty);
      const biome = world.tiles[idx];
      if (!isPassableOverworld(biome, world.bridgeTiles.has(idx), gear)) {
        // Circle vs tile rect check for crisp sliding
        const rx = Math.max(tx * OW_TILE, Math.min(px, (tx + 1) * OW_TILE));
        const ry = Math.max(ty * OW_TILE, Math.min(py, (ty + 1) * OW_TILE));
        const dx = px - rx;
        const dy = py - ry;
        if (dx * dx + dy * dy < radius * radius - 0.01) {
          return false;
        }
      }
    }
  }
  return true;
}

export function findNearestInteractable(state) {
  const { world, player } = state;
  const px = player.x;
  const py = player.y;
  const maxR = OW_PLAYER.INTERACT_RADIUS;

  let best = null;
  let bestDist = maxR;

  // 1. Dropped satchel (highest priority so recovery feels effortless)
  for (const s of world.droppedSatchels) {
    const sx = (s.tx + 0.5) * OW_TILE;
    const sy = (s.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - sx, py - sy);
    if (d < bestDist + 8) {
      bestDist = d;
      best = { kind: 'satchel', label: 'Collect Satchel', target: s, x: sx, y: sy, dist: d };
    }
  }
  if (best) return best;

  // 2. Dungeon entrances
  for (const e of world.entrances) {
    const ex = (e.tx + 0.5) * OW_TILE;
    const ey = (e.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - ex, py - ey);
    if (d < 40 && d < bestDist + 6) {
      const cleared = state.clearedDungeons.has(e.id);
      bestDist = d;
      best = {
        kind: 'entrance',
        label: cleared ? `Re-enter T${e.tier}` : `Enter ${TIER_INFO[e.tier].name}`,
        target: e,
        x: ex,
        y: ey,
        dist: d,
        cleared
      };
    }
  }
  if (best) return best;

  // 3. Resource nodes
  const ptx = Math.floor(px / OW_TILE);
  const pty = Math.floor(py / OW_TILE);
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      const tx = ptx + ox;
      const ty = pty + oy;
      if (!inBounds(tx, ty)) continue;
      const node = world.nodeAt.get(tileIndex(tx, ty));
      if (!node || node.depleted) continue;
      const nx = (node.tx + 0.5) * OW_TILE;
      const ny = (node.ty + 0.5) * OW_TILE;
      const d = Math.hypot(px - nx, py - ny);
      if (d < bestDist) {
        bestDist = d;
        const name = node.type[0].toUpperCase() + node.type.slice(1);
        best = { kind: 'node', label: `Gather ${name}`, target: node, x: nx, y: ny, dist: d };
      }
    }
  }
  if (best) return best;

  // 4. Waystones & Campfires/Hearth
  for (const st of world.structures) {
    const sx = (st.tx + 0.5) * OW_TILE;
    const sy = (st.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - sx, py - sy);
    if (d > maxR) continue;
    if (st.type === STRUCTURE.WAYSTONE && d < bestDist) {
      bestDist = d;
      best = { kind: 'waystone', label: 'Warp to Camp', target: st, x: sx, y: sy, dist: d };
    } else if ((st.type === STRUCTURE.CAMPFIRE || st.type === STRUCTURE.HEARTH) && d < bestDist) {
      if ((state.inventory[RESOURCE.BERRY] || 0) >= 2 && (state.warmth < 95 || state.energy < 95)) {
        bestDist = d;
        best = { kind: 'roast', label: 'Roast Berries', target: st, x: sx, y: sy, dist: d };
      }
    }
  }

  return best;
}

export function getPlacementTile(state, structureType) {
  const { world, player } = state;
  const fx = player.x + player.faceX * OW_TILE * 1.15;
  const fy = player.y + player.faceY * OW_TILE * 1.15;
  const tx = Math.max(1, Math.min(WORLD_SIZE - 2, Math.floor(fx / OW_TILE)));
  const ty = Math.max(1, Math.min(WORLD_SIZE - 2, Math.floor(fy / OW_TILE)));
  const idx = tileIndex(tx, ty);
  const biome = world.tiles[idx];

  let valid = false;
  if (structureType === STRUCTURE.BRIDGE) {
    valid = (biome === BIOME.WATER || biome === BIOME.CHASM) && !world.bridgeTiles.has(idx);
    // Fallback: search adjacent 8 tiles for water/chasm so mobile placement is effortless
    if (!valid) {
      const ptx = Math.floor(player.x / OW_TILE);
      const pty = Math.floor(player.y / OW_TILE);
      let bestD = 999;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const cx = ptx + ox;
          const cy = pty + oy;
          if (!inBounds(cx, cy)) continue;
          const cIdx = tileIndex(cx, cy);
          const cb = world.tiles[cIdx];
          if ((cb === BIOME.WATER || cb === BIOME.CHASM) && !world.bridgeTiles.has(cIdx)) {
            const d = Math.hypot(cx + 0.5 - player.x / OW_TILE, cy + 0.5 - player.y / OW_TILE);
            if (d < bestD) {
              bestD = d;
              return { tx: cx, ty: cy, valid: true, biome: cb };
            }
          }
        }
      }
    }
  } else {
    const isLand = biome === BIOME.MEADOW || biome === BIOME.GROVE || biome === BIOME.HIGHLANDS || biome === BIOME.DRIFT_ISLES;
    const hasStruct = world.structures.some((s) => s.tx === tx && s.ty === ty);
    const hasEnt = world.entrances.some((e) => Math.abs(e.tx - tx) <= 1 && Math.abs(e.ty - ty) <= 1);
    const hasNode = world.nodeAt.get(idx) && !world.nodeAt.get(idx).depleted;
    valid = isLand && !hasStruct && !hasEnt && !hasNode;
  }

  return { tx, ty, valid, biome };
}

export function stepOverworld(state, dt, input, events) {
  const { world, player, gear } = state;

  // Update resource regrowth
  for (const n of world.nodes) {
    if (n.depleted) {
      n.regrowTimer -= dt;
      if (n.regrowTimer <= 0) {
        n.depleted = false;
        n.regrowTimer = 0;
      }
    }
  }

  // Movement input (normalized analog vector)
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

  const curBiome = getBiomeAt(world, player.x, player.y);
  const gliding = curBiome === BIOME.WIND_CHASM && gear.glider;
  const climbing = curBiome === BIOME.CLIFF_LEDGE && gear.wall_gloves;

  let speed = OW_PLAYER.SPEED;
  if (gear.spring_boots) speed *= OW_PLAYER.BOOT_SPEED_MULT;
  if (gliding) speed *= OW_PLAYER.GLIDE_SPEED_MULT;
  if (climbing) speed *= 0.85;

  player.moving = mag >= 0.08;
  player.gliding = gliding;
  player.climbing = climbing;

  if (player.moving) {
    player.faceX = ix / Math.max(0.001, Math.hypot(ix, iy));
    player.faceY = iy / Math.max(0.001, Math.hypot(ix, iy));
    player.walkPhase += dt * (gliding ? 5 : 10);

    const dx = ix * speed * dt;
    const dy = iy * speed * dt;

    // Axis-separated sliding collision
    const nextX = player.x + dx;
    if (canStandAtWorldPos(world, nextX, player.y, OW_PLAYER.RADIUS, gear)) {
      player.x = nextX;
    }
    const nextY = player.y + dy;
    if (canStandAtWorldPos(world, player.x, nextY, OW_PLAYER.RADIUS, gear)) {
      player.y = nextY;
    }

    // Clamp to world bounds safely
    player.x = Math.max(OW_TILE * 1.5, Math.min((WORLD_SIZE - 1.5) * OW_TILE, player.x));
    player.y = Math.max(OW_TILE * 1.5, Math.min((WORLD_SIZE - 1.5) * OW_TILE, player.y));

    const ntx = Math.floor(player.x / OW_TILE);
    const nty = Math.floor(player.y / OW_TILE);
    if (ntx !== player.lastTx || nty !== player.lastTy) {
      player.lastTx = ntx;
      player.lastTy = nty;
      revealFog(world, ntx, nty, gear.lantern ? OW_PLAYER.DISCOVER_RADIUS + 2 : OW_PLAYER.DISCOVER_RADIUS);
    }
  }

  // Advance day/night clock & survival stats
  const prevPhase = getDayPhase(state.timeOfDay);
  state.timeOfDay += dt / SURVIVAL.DAY_LENGTH_SEC;
  if (state.timeOfDay >= 1) {
    state.timeOfDay -= 1;
    state.day += 1;
    events.push({ type: 'new_day', day: state.day });
  }
  const phase = getDayPhase(state.timeOfDay);
  if (phase !== prevPhase) {
    events.push({ type: 'phase_change', phase });
  }

  const nearFire = isNearLitFire(world, player.x, player.y);
  player.nearFire = Boolean(nearFire);

  if (state.mode === 'cozy') {
    let coldDrain =
      phase === 'day'
        ? SURVIVAL.WARMTH_DRAIN_DAY
        : phase === 'dusk'
          ? SURVIVAL.WARMTH_DRAIN_DUSK
          : SURVIVAL.WARMTH_DRAIN_NIGHT;

    const biomeNow = getBiomeAt(world, player.x, player.y);
    if (biomeNow === BIOME.HIGHLANDS) coldDrain *= SURVIVAL.WARMTH_DRAIN_HIGHLANDS_MULT;
    if (biomeNow === BIOME.DRIFT_ISLES || biomeNow === BIOME.WIND_CHASM) coldDrain *= SURVIVAL.WARMTH_DRAIN_DRIFT_MULT;
    if (gear.cloak) coldDrain *= SURVIVAL.CLOAK_COLD_MULT;
    if (gear.lantern) coldDrain *= SURVIVAL.LANTERN_COLD_MULT;

    if (nearFire) {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_FIRE * dt);
      state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + SURVIVAL.ENERGY_REGEN_FIRE * dt);
    } else if (state.hasSunstone) {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_SUNSTONE * dt);
      state.energy = Math.max(0, state.energy - (player.moving ? SURVIVAL.ENERGY_DRAIN_MOVE * 0.5 : SURVIVAL.ENERGY_DRAIN_IDLE) * dt);
    } else {
      state.warmth = Math.max(0, state.warmth - coldDrain * dt);
      const eDrain = player.moving ? SURVIVAL.ENERGY_DRAIN_MOVE : SURVIVAL.ENERGY_DRAIN_IDLE;
      state.energy = Math.max(0, state.energy - (state.warmth <= 1 ? eDrain * 3.5 : eDrain) * dt);
    }

    // Gentle peaceful rescue if totally chilled/exhausted (never lose gear or relics!)
    if (state.warmth <= 0 || state.energy <= 0) {
      performCozyRescue(state, events, 'dozed_off');
    }
  } else {
    // Explorer mode keeps warmth/energy comfortably topped up
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 20 * dt);
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 20 * dt);
  }

  state.interactable = findNearestInteractable(state);

  // Cozy Vampire Survivors / Brotato-style proximity auto-gather & auto-enter!
  const lock = player.autoExitLock;
  if (lock) {
    if (Math.hypot(player.x - lock.x, player.y - lock.y) >= OW_PLAYER.REENTER_CLEAR_DIST) {
      player.autoExitLock = null;
    }
  }
  const inter = state.interactable;
  const entranceLocked = inter?.kind === 'entrance' && player.autoExitLock?.entranceId === inter.target.id;
  const allowAuto =
    !state.placementMode &&
    inter &&
    (inter.kind === 'node' || inter.kind === 'satchel' || (inter.kind === 'entrance' && !entranceLocked));

  if (allowAuto) {
    const key = inter.kind === 'entrance' ? `ent:${inter.target.id}` : inter.kind === 'node' ? `node:${inter.target.id}` : `sat:${inter.target.id}`;
    const duration =
      inter.kind === 'satchel'
        ? OW_PLAYER.AUTO_SATCHEL_SEC
        : inter.kind === 'node'
          ? OW_PLAYER.AUTO_GATHER_SEC
          : OW_PLAYER.AUTO_ENTER_SEC;
    if (!player.autoInteract || player.autoInteract.key !== key) {
      player.autoInteract = { key, progress: 0, x: inter.x, y: inter.y, kind: inter.kind };
    }
    player.autoInteract.x = inter.x;
    player.autoInteract.y = inter.y;
    player.autoInteract.progress += dt / duration;
    if (player.autoInteract.progress >= 1) {
      player.autoInteract = null;
      events.push({ type: 'auto_interact', kind: inter.kind, x: inter.x, y: inter.y });
    }
  } else {
    player.autoInteract = null;
  }
}

export function performCozyRescue(state, events, reason = 'dozed_off') {
  const { world, player } = state;
  // Drop a small cozy satchel of raw wood/berry if carrying plenty (easy to pick back up)
  const dropped = {};
  if ((state.inventory[RESOURCE.WOOD] || 0) >= 6) {
    dropped[RESOURCE.WOOD] = 2;
    state.inventory[RESOURCE.WOOD] -= 2;
  }
  if ((state.inventory[RESOURCE.BERRY] || 0) >= 4) {
    dropped[RESOURCE.BERRY] = 1;
    state.inventory[RESOURCE.BERRY] -= 1;
  }
  if (Object.keys(dropped).length > 0 && state.scene === 'overworld') {
    world.droppedSatchels.push({
      id: `sat-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      tx: Math.floor(player.x / OW_TILE),
      ty: Math.floor(player.y / OW_TILE),
      items: dropped
    });
  }

  // Return to nearest campfire or starter hearth
  let nearestFire = world.structures[0];
  let bestD = Infinity;
  for (const st of world.structures) {
    if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
      const d = Math.hypot(player.x - (st.tx + 0.5) * OW_TILE, player.y - (st.ty + 0.5) * OW_TILE);
      if (d < bestD) {
        bestD = d;
        nearestFire = st;
      }
    }
  }

  state.scene = 'overworld';
  state.activeDungeon = null;
  player.x = (nearestFire.tx + 0.5) * OW_TILE;
  player.y = (nearestFire.ty + 1.15) * OW_TILE;
  player.autoExitLock = null;
  player.autoInteract = null;
  state.warmth = SURVIVAL.RESCUE_WARMTH;
  state.energy = SURVIVAL.RESCUE_ENERGY;
  state.stats.rescues += 1;
  events.push({ type: 'rescue', reason, x: player.x, y: player.y, dropped });
}
