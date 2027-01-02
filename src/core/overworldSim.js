/**
 * Top-down 2D overworld simulation.
 * Handles movement, Drift Dash, Brook-Hop, Harvest Sweep, Forage Streaks,
 * circle-vs-tile collision, contextual interaction, Wind Chime Posts,
 * Chime Shrines, roaming Ember/Guide Wisps, dynamic Weather & Starfall Night,
 * Hearth aura tiers, fog-of-war, and cozy rescues.
 */

import {
  WORLD_SIZE,
  OW_TILE,
  BIOME,
  OW_PLAYER,
  SURVIVAL,
  STRUCTURE,
  RESOURCE,
  RESOURCE_META,
  TIER_INFO,
  HEARTH_TIERS,
  WEATHER_TYPES
} from './constants.js';
import { getNextHearthUpgrade, canAfford } from './recipes.js';
import { ISLAND_DEFS } from './islands.js';
import { tileIndex, inBounds, isPassableOverworld } from './worldGen.js';
import { hashSeed, mulberry32 } from './prng.js';

export function getDayPhase(timeOfDay) {
  // 0.0 midnight, 0.25 dawn/morning, 0.5 noon, 0.75 dusk, 1.0 midnight
  if (timeOfDay >= 0.22 && timeOfDay < 0.68) return 'day';
  if ((timeOfDay >= 0.68 && timeOfDay < 0.80) || (timeOfDay >= 0.16 && timeOfDay < 0.22)) return 'dusk';
  return 'night';
}

export function isNearLitFire(world, px, py, hearthLevelOrRadius = null) {
  for (const st of world.structures) {
    if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
      let radiusTiles = SURVIVAL.FIRE_AURA_TILES;
      if (st.type === STRUCTURE.HEARTH && typeof hearthLevelOrRadius === 'number') {
        radiusTiles = HEARTH_TIERS[hearthLevelOrRadius]?.aura || HEARTH_TIERS[1].aura;
      } else if (typeof hearthLevelOrRadius === 'number' && hearthLevelOrRadius > 4.5) {
        radiusTiles = hearthLevelOrRadius;
      }
      const fx = (st.tx + 0.5) * OW_TILE;
      const fy = (st.ty + 0.5) * OW_TILE;
      if (Math.hypot(px - fx, py - fy) <= radiusTiles * OW_TILE) return st;
    }
  }
  // Solved Chime Shrines also radiate a gentle warm harmony aura
  if (world.shrines) {
    for (const sh of world.shrines) {
      if (!sh.solved) continue;
      const sx = (sh.tx + 0.5) * OW_TILE;
      const sy = (sh.ty + 0.5) * OW_TILE;
      if (Math.hypot(px - sx, py - sy) <= 3.5 * OW_TILE) return sh;
    }
  }
  return null;
}

export function revealFog(world, tx, ty, radius = OW_PLAYER.DISCOVER_RADIUS) {
  const size = world.size || WORLD_SIZE;
  const r2 = radius * radius;
  const rCeil = Math.ceil(radius);
  for (let oy = -rCeil; oy <= rCeil; oy++) {
    for (let ox = -rCeil; ox <= rCeil; ox++) {
      if (ox * ox + oy * oy > r2) continue;
      const nx = tx + ox;
      const ny = ty + oy;
      if (inBounds(nx, ny, size)) {
        const idx = tileIndex(nx, ny, size);
        if (world.discovered[idx] === 0) {
          world.discovered[idx] = 1;
          if (world.dirtyMapTiles) world.dirtyMapTiles.push(idx);
        }
      }
    }
  }
}

export function getBiomeAt(world, px, py) {
  const size = world.size || WORLD_SIZE;
  const tx = Math.floor(px / OW_TILE);
  const ty = Math.floor(py / OW_TILE);
  if (!inBounds(tx, ty, size)) return BIOME.CHASM;
  return world.tiles[tileIndex(tx, ty, size)];
}

export function canStandAtWorldPos(world, px, py, radius, gear) {
  const size = world.size || WORLD_SIZE;
  const minTx = Math.floor((px - radius) / OW_TILE);
  const maxTx = Math.floor((px + radius) / OW_TILE);
  const minTy = Math.floor((py - radius) / OW_TILE);
  const maxTy = Math.floor((py + radius) / OW_TILE);

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      if (!inBounds(tx, ty, size)) return false;
      const idx = tileIndex(tx, ty, size);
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

export function isInsideSunbeam(state, px, py) {
  const beams = state.weather?.sunbeams;
  if (!beams || state.weather?.type !== WEATHER_TYPES.SUNBEAM) return false;
  for (const sb of beams) {
    if (Math.hypot(px - sb.x, py - sb.y) <= sb.r) return true;
  }
  return false;
}

export function getMasteryBonusSpeed(state) {
  if (!state.caveMastery) return 1.0;
  let threeStars = 0;
  for (const m of Object.values(state.caveMastery)) {
    if (m && m.stars >= 3) threeStars++;
  }
  return 1 + Math.min(0.15, threeStars * 0.015);
}

/**
 * Shared harvest function used by proximity auto-gather, manual action, and Dash Harvest Sweep.
 */
export function gatherNode(state, node, events = [], { fromDash = false } = {}) {
  const p = state.player;
  const nx = (node.tx + 0.5) * OW_TILE;
  const ny = (node.ty + 0.5) * OW_TILE;
  node.depleted = true;
  node.regrowTimer = SURVIVAL.RESOURCE_REGROW_SEC;
  if (state.world.depletedNodes) state.world.depletedNodes.add(node);

  let totalAmount = node.amount;
  const inBeam = isInsideSunbeam(state, nx, ny);
  if (inBeam) totalAmount *= 2;

  // Forage Streak progression
  const streakWin = OW_PLAYER.FORAGE_STREAK_WINDOW * (state.gear.resonance_charm ? OW_PLAYER.FORAGE_STREAK_CHARM_MULT : 1.0);
  p.forageStreak = (p.forageTimer > 0 ? p.forageStreak : 0) + 1;
  p.forageTimer = streakWin;
  p.streakGatherCount = (p.streakGatherCount || 0) + 1;
  if (state.stats && p.forageStreak > (state.stats.maxForageStreak || 0)) {
    state.stats.maxForageStreak = p.forageStreak;
  }

  let bonus = 0;
  const bonusEvery = (state.hearthLevel || 1) >= 4 ? 2 : 3;
  if (p.forageStreak >= 3 && p.streakGatherCount % bonusEvery === 0) {
    bonus = 1;
    totalAmount += 1;
    events.push({ type: 'forage_bonus', resource: node.type, amount: 1, streak: p.forageStreak, x: nx, y: ny });
  }

  if (p.forageStreak >= 5) {
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 6);
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 4);
  }
  if (fromDash) {
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 2);
  }

  state.inventory[node.type] = (state.inventory[node.type] || 0) + totalAmount;
  state.stats.gathered += totalAmount;
  p.squash = 0.45;
  events.push({
    type: 'gather',
    resource: node.type,
    amount: totalAmount,
    streak: p.forageStreak,
    fromDash,
    sunbeam: inBeam,
    bonus,
    x: nx,
    y: ny
  });
  return { resource: node.type, amount: totalAmount, streak: p.forageStreak, bonus };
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

  // 2. Dungeon entrances & 3. Resource nodes (pick whichever is genuinely closest!)
  let bestEnt = null;
  let bestEntDist = 40;
  for (const e of world.entrances) {
    const ex = (e.tx + 0.5) * OW_TILE;
    const ey = (e.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - ex, py - ey);
    if (d < bestEntDist) {
      bestEntDist = d;
      const cleared = state.clearedDungeons.has(e.id);
      bestEnt = {
        kind: 'entrance',
        label: cleared ? `Master T${e.tier}` : `Enter ${TIER_INFO[e.tier].name}`,
        target: e,
        x: ex,
        y: ey,
        dist: d,
        cleared
      };
    }
  }

  let bestNode = null;
  let bestNodeDist = maxR;
  const size = world.size || WORLD_SIZE;
  const ptx = Math.floor(px / OW_TILE);
  const pty = Math.floor(py / OW_TILE);
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      const tx = ptx + ox;
      const ty = pty + oy;
      if (!inBounds(tx, ty, size)) continue;
      const node = world.nodeAt.get(tileIndex(tx, ty, size));
      if (!node || node.depleted) continue;
      const nx = (node.tx + 0.5) * OW_TILE;
      const ny = (node.ty + 0.5) * OW_TILE;
      const d = Math.hypot(px - nx, py - ny);
      if (d < bestNodeDist) {
        bestNodeDist = d;
        const name = RESOURCE_META[node.type]?.label || node.type;
        bestNode = { kind: 'node', label: `Gather ${name}`, target: node, x: nx, y: ny, dist: d };
      }
    }
  }
  if (bestEnt && (!bestNode || bestEntDist <= bestNodeDist + 4)) return bestEnt;
  if (bestNode) return bestNode;

  // 3b. Ancient Portals (repair dormant portal or travel through active portal)
  if (world.portals) {
    let bestPortal = null;
    let bestPortalDist = 46;
    for (const pt of world.portals) {
      const px0 = (pt.tx + 0.5) * OW_TILE;
      const py0 = (pt.ty + 0.5) * OW_TILE;
      const d = Math.hypot(px - px0, py - py0);
      if (d < bestPortalDist) {
        bestPortalDist = d;
        const targetDef = ISLAND_DEFS[pt.targetIslandId];
        bestPortal = pt.repaired
          ? {
              kind: 'portal_travel',
              label: `To ${targetDef?.shortName || 'Island'}`,
              target: pt,
              x: px0,
              y: py0,
              dist: d
            }
          : {
              kind: 'portal_repair',
              label: 'Repair Portal',
              target: pt,
              x: px0,
              y: py0,
              dist: d,
              affordable: canAfford(state.inventory, pt.cost)
            };
      }
    }
    if (bestPortal) return bestPortal;
  }

  // 4. Waystones & Hearth/Campfires
  const waystoneCount = world.structures.filter((s) => s.type === STRUCTURE.WAYSTONE).length;
  for (const st of world.structures) {
    const sx = (st.tx + 0.5) * OW_TILE;
    const sy = (st.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - sx, py - sy);
    if (d > maxR) continue;
    if (st.type === STRUCTURE.WAYSTONE && d < bestDist) {
      bestDist = d;
      const net = (state.hearthLevel || 1) >= 3 && waystoneCount >= 2;
      best = { kind: 'waystone', label: net ? 'Cycle Waystone' : 'Warp to Camp', target: st, x: sx, y: sy, dist: d };
    } else if (st.type === STRUCTURE.HEARTH && d < bestDist) {
      const nextH = getNextHearthUpgrade(state);
      if (nextH && nextH.affordable) {
        bestDist = d;
        best = { kind: 'hearth_upgrade', label: `Upgrade Lv${nextH.level}`, target: st, x: sx, y: sy, dist: d };
      } else if ((state.hearthLevel || 1) >= 3 && waystoneCount > 0) {
        bestDist = d;
        best = { kind: 'hearth_warp', label: 'Warp Out', target: st, x: sx, y: sy, dist: d };
      } else if ((state.inventory[RESOURCE.BERRY] || 0) >= 2 && (state.warmth < 95 || state.energy < 95)) {
        bestDist = d;
        best = { kind: 'roast', label: 'Roast Berries', target: st, x: sx, y: sy, dist: d };
      }
    } else if (st.type === STRUCTURE.CAMPFIRE && d < bestDist) {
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
  const size = world.size || WORLD_SIZE;
  const fx = player.x + player.faceX * OW_TILE * 1.15;
  const fy = player.y + player.faceY * OW_TILE * 1.15;
  const tx = Math.max(1, Math.min(size - 2, Math.floor(fx / OW_TILE)));
  const ty = Math.max(1, Math.min(size - 2, Math.floor(fy / OW_TILE)));
  const idx = tileIndex(tx, ty, size);
  const biome = world.tiles[idx];

  let valid = false;
  if (structureType === STRUCTURE.BRIDGE) {
    valid = (biome === BIOME.WATER || biome === BIOME.CHASM) && !world.bridgeTiles.has(idx);
    if (!valid) {
      const ptx = Math.floor(player.x / OW_TILE);
      const pty = Math.floor(player.y / OW_TILE);
      let bestD = 999;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const cx = ptx + ox;
          const cy = pty + oy;
          if (!inBounds(cx, cy, size)) continue;
          const cIdx = tileIndex(cx, cy, size);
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
    const isLand =
      biome === BIOME.MEADOW ||
      biome === BIOME.GROVE ||
      biome === BIOME.HIGHLANDS ||
      biome === BIOME.DRIFT_ISLES ||
      biome === BIOME.DUNES ||
      biome === BIOME.CANYON ||
      biome === BIOME.OASIS ||
      biome === BIOME.TUNDRA ||
      biome === BIOME.TAIGA ||
      biome === BIOME.MIST_BOG;
    const hasStruct = world.structures.some((s) => s.tx === tx && s.ty === ty);
    const hasEnt = world.entrances.some((e) => Math.abs(e.tx - tx) <= 1 && Math.abs(e.ty - ty) <= 1);
    const hasPortal = (world.portals || []).some((p) => Math.abs(p.tx - tx) <= 1 && Math.abs(p.ty - ty) <= 1);
    const hasNode = world.nodeAt.get(idx) && !world.nodeAt.get(idx).depleted;
    valid = isLand && !hasStruct && !hasEnt && !hasPortal && !hasNode;
  }

  return { tx, ty, valid, biome };
}

function getDashCooldown(state) {
  let cd = OW_PLAYER.DASH_COOLDOWN;
  if (state.gear.spring_boots) cd *= OW_PLAYER.DASH_BOOT_CD_MULT;
  if ((state.hearthLevel || 1) >= 3) cd *= OW_PLAYER.DASH_HEARTH3_CD_MULT;
  return cd;
}

function tryBrookHop(state, dx, dy) {
  if (!state.gear.spring_boots) return null;
  const { world, player, gear } = state;
  // Probe slightly ahead to confirm we are facing water (NOT chasm/cliff/wind)
  const aheadX = player.x + dx * OW_TILE * 0.9;
  const aheadY = player.y + dy * OW_TILE * 0.9;
  if (getBiomeAt(world, aheadX, aheadY) !== BIOME.WATER) return null;

  for (let distTiles = 1.6; distTiles <= OW_PLAYER.BROOK_HOP_MAX_TILES; distTiles += 0.35) {
    const lx = player.x + dx * OW_TILE * distTiles;
    const ly = player.y + dy * OW_TILE * distTiles;
    if (canStandAtWorldPos(world, lx, ly, OW_PLAYER.RADIUS, gear)) {
      return { x: lx, y: ly };
    }
  }
  return null;
}

function lightShrineStone(state, shrine, stone, idx, events) {
  if (shrine.solved || stone.lit) return;
  stone.lit = true;
  if (shrine.activeTimer <= 0) {
    shrine.maxTimer = state.mode === 'explorer' ? 12.0 : 9.0;
    shrine.activeTimer = shrine.maxTimer;
  }
  const sx = (stone.tx + 0.5) * OW_TILE;
  const sy = (stone.ty + 0.5) * OW_TILE;
  const litCount = shrine.stones.filter((s) => s.lit).length;
  events.push({ type: 'shrine_stone', shrineId: shrine.id, stoneIndex: litCount, x: sx, y: sy });

  if (litCount >= shrine.stones.length) {
    shrine.solved = true;
    shrine.activeTimer = 0;
    if (state.solvedShrines) state.solvedShrines.add(shrine.id);
    if (state.stats) state.stats.shrinesSolved = (state.stats.shrinesSolved || 0) + 1;
    revealFog(state.world, shrine.tx, shrine.ty, 12);
    for (const [res, amt] of Object.entries(shrine.reward)) {
      state.inventory[res] = (state.inventory[res] || 0) + amt;
    }
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 20);
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 20);
    events.push({ type: 'shrine_complete', shrineId: shrine.id, reward: shrine.reward, x: sx, y: sy });
  }
}

function updateWeather(state, dt, phase, events) {
  if (!state.weather) {
    state.weather = { type: WEATHER_TYPES.CALM, timer: 32, windX: 0.8, windY: -0.6, starfalls: [], sunbeams: [] };
  }
  const w = state.weather;
  w.timer -= dt;

  // Move sunbeams softly
  if (w.type === WEATHER_TYPES.SUNBEAM && w.sunbeams) {
    for (let i = 0; i < w.sunbeams.length; i++) {
      const sb = w.sunbeams[i];
      sb.x += Math.cos(state.elapsedSec * 0.25 + i * 2) * 14 * dt;
      sb.y += Math.sin(state.elapsedSec * 0.21 + i * 2) * 10 * dt;
    }
  }

  // Clear starfalls at dawn
  if (phase !== 'night' && w.starfalls && w.starfalls.length > 0) {
    w.starfalls.length = 0;
  }

  if (w.timer > 0) return;

  const rng = mulberry32(hashSeed(`${state.seed}::weather::d${state.day}::${Math.floor(state.elapsedSec)}`));

  if (w.type !== WEATHER_TYPES.CALM) {
    w.type = WEATHER_TYPES.CALM;
    w.timer = 55 + rng() * 25;
    w.sunbeams = [];
    // Despawn temporary firefly dusk wisps
    if (state.world.wisps) {
      state.world.wisps = state.world.wisps.filter((ws) => !ws.temp);
    }
    return;
  }

  // Start a phase-appropriate dynamic sky event!
  if (phase === 'night') {
    const size = state.world.size || WORLD_SIZE;
    w.type = WEATHER_TYPES.STARFALL;
    w.timer = 52;
    w.starfalls = [];
    const count = 3;
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < 50; tries++) {
        const ang = rng() * Math.PI * 2;
        const dTiles = 6 + rng() * 14;
        const tx = Math.round(state.player.x / OW_TILE + Math.cos(ang) * dTiles);
        const ty = Math.round(state.player.y / OW_TILE + Math.sin(ang) * dTiles);
        if (!inBounds(tx, ty, size)) continue;
        const idx = tileIndex(tx, ty, size);
        if (!isPassableOverworld(state.world.tiles[idx], state.world.bridgeTiles.has(idx), state.gear)) continue;
        w.starfalls.push({
          id: `sf-${state.day}-${i}`,
          tx,
          ty,
          x: (tx + 0.5) * OW_TILE,
          y: (ty + 0.5) * OW_TILE,
          fallProgress: 0,
          collected: false
        });
        break;
      }
    }
    events.push({ type: 'weather_change', weather: WEATHER_TYPES.STARFALL });
  } else if (phase === 'dusk') {
    const size = state.world.size || WORLD_SIZE;
    w.type = WEATHER_TYPES.FIREFLIES;
    w.timer = 42;
    if (state.world.wisps) {
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + rng() * 0.4;
        const d = 110 + rng() * 180;
        const wx = Math.max(OW_TILE * 3, Math.min((size - 3) * OW_TILE, state.player.x + Math.cos(ang) * d));
        const wy = Math.max(OW_TILE * 3, Math.min((size - 3) * OW_TILE, state.player.y + Math.sin(ang) * d));
        state.world.wisps.push({
          id: `temp-wisp-${state.day}-${i}`,
          kind: 'ember',
          x: wx,
          y: wy,
          homeX: wx,
          homeY: wy,
          vx: 0,
          vy: 0,
          phase: rng() * Math.PI * 2,
          respawnTimer: 0,
          temp: true
        });
      }
    }
    events.push({ type: 'weather_change', weather: WEATHER_TYPES.FIREFLIES });
  } else {
    if (rng() < 0.5) {
      w.type = WEATHER_TYPES.SUNBEAM;
      w.timer = 44;
      w.sunbeams = [];
      for (let i = 0; i < 3; i++) {
        const ang = rng() * Math.PI * 2;
        const d = i === 0 ? 70 : 160 + rng() * 150;
        w.sunbeams.push({
          x: state.player.x + Math.cos(ang) * d,
          y: state.player.y + Math.sin(ang) * d,
          r: 82
        });
      }
      events.push({ type: 'weather_change', weather: WEATHER_TYPES.SUNBEAM });
    } else {
      const ang = rng() * Math.PI * 2;
      w.type = WEATHER_TYPES.BREEZE;
      w.timer = 44;
      w.windX = Math.cos(ang);
      w.windY = Math.sin(ang);
      events.push({ type: 'weather_change', weather: WEATHER_TYPES.BREEZE });
    }
  }
}

export function stepOverworld(state, dt, input = {}, events = []) {
  const { world, player, gear } = state;

  // Decay buffs & player timers
  if (!state.buffs) state.buffs = { hearthBlessing: 0, tailwind: 0, flowElixir: 0 };
  if (state.buffs.hearthBlessing > 0) state.buffs.hearthBlessing = Math.max(0, state.buffs.hearthBlessing - dt);
  if (state.buffs.tailwind > 0) state.buffs.tailwind = Math.max(0, state.buffs.tailwind - dt);
  if (state.buffs.flowElixir > 0) state.buffs.flowElixir = Math.max(0, state.buffs.flowElixir - dt);
  if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
  if (player.pingTimer > 0) player.pingTimer = Math.max(0, player.pingTimer - dt);
  if (player.squash > 0) player.squash = Math.max(0, player.squash - dt * 4.5);
  if (player.forageTimer > 0) {
    player.forageTimer = Math.max(0, player.forageTimer - dt);
    if (player.forageTimer <= 0) {
      player.forageStreak = 0;
      player.streakGatherCount = 0;
    }
  }

  // Update resource regrowth (active-set only for O(depleted) 60Hz cost)
  if (world.depletedNodes) {
    for (const n of world.depletedNodes) {
      if (!n.depleted) {
        world.depletedNodes.delete(n);
        continue;
      }
      n.regrowTimer -= dt;
      if (n.regrowTimer <= 0) {
        n.depleted = false;
        n.regrowTimer = 0;
        world.depletedNodes.delete(n);
      }
    }
  } else {
    for (const n of world.nodes) {
      if (n.depleted) {
        n.regrowTimer -= dt;
        if (n.regrowTimer <= 0) {
          n.depleted = false;
          n.regrowTimer = 0;
        }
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

  // Handle active Brook-Hop arc interpolation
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
  } else {
    // Active Verb: Drift Dash (+ Brook-Hop + Resonance Ping + Instant Harvest Sweep!)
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

      let pingR = OW_PLAYER.PING_RADIUS;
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

      // Resonance Ping interacts with nearby Shrines & wakes Guide Wisps!
      if (world.shrines) {
        for (const sh of world.shrines) {
          if (sh.solved) continue;
          for (let si = 0; si < sh.stones.length; si++) {
            const st = sh.stones[si];
            if (st.lit) continue;
            const sx = (st.tx + 0.5) * OW_TILE;
            const sy = (st.ty + 0.5) * OW_TILE;
            if (Math.hypot(sx - player.x, sy - player.y) <= pingR * 0.72) {
              lightShrineStone(state, sh, st, si, events);
            }
          }
        }
      }
      if (world.wisps) {
        for (const ws of world.wisps) {
          if (ws.kind === 'guide' && ws.respawnTimer <= 0 && Math.hypot(ws.x - player.x, ws.y - player.y) <= pingR * 1.35) {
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
    if (curBiome === BIOME.MIST_BOG && player.dashTimer <= 0 && state.buffs.tailwind <= 0) {
      speed *= SURVIVAL.BOG_SPEED_MULT;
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

    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
      const frac = player.dashTimer / OW_PLAYER.DASH_DURATION;
      let dSpd = OW_PLAYER.DASH_SPEED * (0.45 + 0.85 * frac);
      if (gliding) dSpd *= OW_PLAYER.GLIDER_DASH_MULT;
      if (state.weather?.type === WEATHER_TYPES.BREEZE) {
        const dot = player.dashDirX * state.weather.windX + player.dashDirY * state.weather.windY;
        if (dot > 0.25) dSpd *= 1.55;
      }
      vx = player.dashDirX * dSpd;
      vy = player.dashDirY * dSpd;
    }

    player.moving = mag >= 0.08 || player.dashTimer > 0;
    player.gliding = gliding;
    player.climbing = climbing;

    if (player.moving) {
      if (player.dashTimer <= 0 && mag >= 0.08) {
        player.faceX = ix / mag;
        player.faceY = iy / mag;
      }
      player.walkPhase += dt * (gliding ? 5 : 10);

      const nextX = player.x + vx * dt;
      if (canStandAtWorldPos(world, nextX, player.y, OW_PLAYER.RADIUS, gear)) {
        player.x = nextX;
      }
      const nextY = player.y + vy * dt;
      if (canStandAtWorldPos(world, player.x, nextY, OW_PLAYER.RADIUS, gear)) {
        player.y = nextY;
      }

      const size = world.size || WORLD_SIZE;
      player.x = Math.max(OW_TILE * 1.5, Math.min((size - 1.5) * OW_TILE, player.x));
      player.y = Math.max(OW_TILE * 1.5, Math.min((size - 1.5) * OW_TILE, player.y));

      const ntx = Math.floor(player.x / OW_TILE);
      const nty = Math.floor(player.y / OW_TILE);
      if (ntx !== player.lastTx || nty !== player.lastTy) {
        player.lastTx = ntx;
        player.lastTy = nty;
        let discoverR = gear.lantern ? OW_PLAYER.DISCOVER_RADIUS + 2 : OW_PLAYER.DISCOVER_RADIUS;
        if (state.weather?.type === WEATHER_TYPES.BREEZE) discoverR += 2;
        revealFog(world, ntx, nty, discoverR);
      }

      // Instant Harvest Sweep during Drift Dash!
      if (player.dashTimer > 0) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const tx = ntx + ox;
            const ty = nty + oy;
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
  }

  // Wind Chime Post tailwind + instant dash reset
  for (const st of world.structures) {
    if (st.type !== STRUCTURE.WIND_CHIME) continue;
    if (st.chimeCd > 0) st.chimeCd = Math.max(0, st.chimeCd - dt);
    const sx = (st.tx + 0.5) * OW_TILE;
    const sy = (st.ty + 0.5) * OW_TILE;
    if (st.chimeCd <= 0 && Math.hypot(player.x - sx, player.y - sy) <= OW_PLAYER.WIND_CHIME_RADIUS_TILES * OW_TILE) {
      st.chimeCd = 3.2;
      state.buffs.tailwind = OW_PLAYER.TAILWIND_DURATION;
      player.dashCooldown = 0;
      events.push({ type: 'wind_chime', x: sx, y: sy });
    }
  }

  // Update Chime Shrines (touching lights stones; timer resets gently if expired)
  if (world.shrines) {
    for (const sh of world.shrines) {
      if (sh.solved) continue;
      if (sh.activeTimer > 0) {
        sh.activeTimer -= dt;
        if (sh.activeTimer <= 0) {
          sh.activeTimer = 0;
          for (const st of sh.stones) st.lit = false;
        }
      }
      for (let si = 0; si < sh.stones.length; si++) {
        const st = sh.stones[si];
        if (st.lit) continue;
        const sx = (st.tx + 0.5) * OW_TILE;
        const sy = (st.ty + 0.5) * OW_TILE;
        if (Math.hypot(player.x - sx, player.y - sy) <= 28) {
          lightShrineStone(state, sh, st, si, events);
        }
      }
    }
  }

  // Update roaming Wisps (Ember + Guide Wisps)
  if (world.wisps) {
    for (const ws of world.wisps) {
      if (ws.respawnTimer > 0) {
        ws.respawnTimer -= dt;
        continue;
      }
      ws.phase += dt * 2.2;
      let targetX = ws.homeX + Math.sin(ws.phase * 0.7) * 52;
      let targetY = ws.homeY + Math.cos(ws.phase * 0.55) * 44;

      if (ws.kind === 'guide' && (ws.guideTimer > 0 || Math.hypot(player.x - ws.x, player.y - ws.y) < 120)) {
        if (ws.guideTimer > 0) ws.guideTimer = Math.max(0, ws.guideTimer - dt);
        // Point toward nearest undiscovered cave, unsolved shrine, or starfall shard
        let best = null;
        let bestD = Infinity;
        for (const e of world.entrances) {
          if (state.clearedDungeons.has(e.id)) continue;
          const d = Math.hypot((e.tx + 0.5) * OW_TILE - ws.x, (e.ty + 0.5) * OW_TILE - ws.y);
          if (d < bestD && d > 80) { bestD = d; best = { x: (e.tx + 0.5) * OW_TILE, y: (e.ty + 0.5) * OW_TILE }; }
        }
        if (world.shrines) {
          for (const sh of world.shrines) {
            if (sh.solved) continue;
            const d = Math.hypot((sh.tx + 0.5) * OW_TILE - ws.x, (sh.ty + 0.5) * OW_TILE - ws.y);
            if (d < bestD && d > 80) { bestD = d; best = { x: (sh.tx + 0.5) * OW_TILE, y: (sh.ty + 0.5) * OW_TILE }; }
          }
        }
        if (world.portals) {
          for (const pt of world.portals) {
            if (pt.repaired) continue;
            const d = Math.hypot((pt.tx + 0.5) * OW_TILE - ws.x, (pt.ty + 0.5) * OW_TILE - ws.y);
            if (d < bestD && d > 80) { bestD = d; best = { x: (pt.tx + 0.5) * OW_TILE, y: (pt.ty + 0.5) * OW_TILE }; }
          }
        }
        if (best) {
          const dx = best.x - ws.x;
          const dy = best.y - ws.y;
          const d = Math.hypot(dx, dy) || 1;
          targetX = ws.x + (dx / d) * 140;
          targetY = ws.y + (dy / d) * 140;
        }
      }

      ws.x += (targetX - ws.x) * Math.min(1, dt * 1.4);
      ws.y += (targetY - ws.y) * Math.min(1, dt * 1.4);

      const catchR = player.dashTimer > 0 ? 34 : 23;
      if (Math.hypot(player.x - ws.x, player.y - ws.y) <= catchR) {
        const mult = state.weather?.type === WEATHER_TYPES.FIREFLIES ? 2 : 1;
        state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 12 * mult);
        state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 14 * mult);
        const res = ws.kind === 'guide' ? RESOURCE.CRYSTAL : (state.weather?.type === WEATHER_TYPES.FIREFLIES ? RESOURCE.MOSS : RESOURCE.BERRY);
        state.inventory[res] = (state.inventory[res] || 0) + 1;
        if (player.forageTimer > 0) player.forageTimer = Math.max(player.forageTimer, OW_PLAYER.FORAGE_STREAK_WINDOW);
        if (state.stats) state.stats.wispsCaught = (state.stats.wispsCaught || 0) + 1;
        events.push({ type: 'wisp_catch', kind: ws.kind, resource: res, amount: 1, x: ws.x, y: ws.y });
        if (ws.temp) {
          ws.respawnTimer = 9999;
        } else {
          ws.respawnTimer = 35;
          ws.x = ws.homeX;
          ws.y = ws.homeY;
        }
      }
    }
  }

  // Update Starfall Shards
  if (state.weather?.starfalls) {
    for (const sf of state.weather.starfalls) {
      if (sf.collected) continue;
      if (sf.fallProgress < 1) {
        sf.fallProgress = Math.min(1, sf.fallProgress + dt * 0.65);
        continue;
      }
      const catchR = player.dashTimer > 0 ? 36 : 26;
      if (Math.hypot(player.x - sf.x, player.y - sf.y) <= catchR) {
        sf.collected = true;
        state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 1;
        state.inventory[RESOURCE.MOSS] = (state.inventory[RESOURCE.MOSS] || 0) + 1;
        state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 25);
        if (state.stats) state.stats.starfallsCollected = (state.stats.starfallsCollected || 0) + 1;
        events.push({ type: 'starfall_pickup', resource: RESOURCE.CRYSTAL, amount: 1, x: sf.x, y: sf.y });
      }
    }
  }

  // Advance day/night clock & weather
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
  updateWeather(state, dt, phase, events);

  const nearFire = isNearLitFire(world, player.x, player.y, state.hearthLevel || 1);
  if (nearFire && (state.hearthLevel || 1) >= 2) {
    state.buffs.hearthBlessing = 60;
  }
  player.nearFire = Boolean(nearFire);

  if (state.mode === 'cozy') {
    let coldDrain =
      phase === 'day'
        ? SURVIVAL.WARMTH_DRAIN_DAY
        : phase === 'dusk'
          ? SURVIVAL.WARMTH_DRAIN_DUSK
          : SURVIVAL.WARMTH_DRAIN_NIGHT;

    const biomeNow = getBiomeAt(world, player.x, player.y);
    const size = world.size || WORLD_SIZE;
    const ptx = Math.floor(player.x / OW_TILE);
    const pty = Math.floor(player.y / OW_TILE);
    let nearHotSpring = biomeNow === BIOME.HOT_SPRING;
    if (!nearHotSpring) {
      for (let oy = -1; oy <= 1 && !nearHotSpring; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = ptx + ox;
          const ty = pty + oy;
          if (inBounds(tx, ty, size) && world.tiles[tileIndex(tx, ty, size)] === BIOME.HOT_SPRING) {
            nearHotSpring = true;
            break;
          }
        }
      }
    }

    if (biomeNow === BIOME.HIGHLANDS) coldDrain *= SURVIVAL.WARMTH_DRAIN_HIGHLANDS_MULT;
    else if (biomeNow === BIOME.DRIFT_ISLES || biomeNow === BIOME.WIND_CHASM) coldDrain *= SURVIVAL.WARMTH_DRAIN_DRIFT_MULT;
    else if (biomeNow === BIOME.TUNDRA) coldDrain *= SURVIVAL.WARMTH_DRAIN_TUNDRA_MULT;
    else if (biomeNow === BIOME.TAIGA) coldDrain *= SURVIVAL.WARMTH_DRAIN_TAIGA_MULT;
    else if (biomeNow === BIOME.MIST_BOG) coldDrain *= SURVIVAL.WARMTH_DRAIN_BOG_MULT;
    else if ((biomeNow === BIOME.DUNES || biomeNow === BIOME.CANYON) && phase === 'day') coldDrain *= SURVIVAL.WARMTH_DRAIN_HOT_DAY_MULT;
    if (gear.cloak) coldDrain *= SURVIVAL.CLOAK_COLD_MULT;
    if (gear.lantern) coldDrain *= SURVIVAL.LANTERN_COLD_MULT;
    if (state.buffs.hearthBlessing > 0) coldDrain *= 0.75;

    const hearthRegenMult = HEARTH_TIERS[state.hearthLevel || 1]?.regenMult || 1.0;

    if (nearFire) {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_FIRE * hearthRegenMult * dt);
      state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + SURVIVAL.ENERGY_REGEN_FIRE * hearthRegenMult * dt);
    } else if (state.hasSunstone) {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_SUNSTONE * dt);
      state.energy = Math.max(0, state.energy - (player.moving ? SURVIVAL.ENERGY_DRAIN_MOVE * 0.5 : SURVIVAL.ENERGY_DRAIN_IDLE) * dt);
    } else {
      if (nearHotSpring) {
        state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_HOT_SPRING * dt);
      } else if (isInsideSunbeam(state, player.x, player.y)) {
        state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 4.0 * dt);
      } else {
        state.warmth = Math.max(0, state.warmth - coldDrain * dt);
      }
      let eDrain = player.moving ? SURVIVAL.ENERGY_DRAIN_MOVE : SURVIVAL.ENERGY_DRAIN_IDLE;
      if ((biomeNow === BIOME.DUNES || biomeNow === BIOME.CANYON) && phase === 'day') {
        eDrain *= SURVIVAL.HEAT_ENERGY_DRAIN_MULT;
      } else if (biomeNow === BIOME.OASIS) {
        eDrain *= SURVIVAL.OASIS_ENERGY_MULT;
      }
      if (state.buffs.hearthBlessing > 0) eDrain *= 0.75;
      if ((state.hearthLevel || 1) >= 4 && phase === 'day') {
        state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 0.6 * dt);
      } else {
        state.energy = Math.max(0, state.energy - (state.warmth <= 1 ? eDrain * 3.5 : eDrain) * dt);
      }
    }

    // Gentle peaceful rescue if totally chilled/exhausted (never lose gear or relics!)
    if (state.warmth <= 0 || state.energy <= 0) {
      performCozyRescue(state, events, 'dozed_off');
    }
  } else {
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 20 * dt);
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 20 * dt);
  }

  state.interactable = findNearestInteractable(state);

  // Cozy proximity auto-gather & auto-enter (halves gather wait during Forage Streak!)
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
          ? (player.forageStreak > 0 ? OW_PLAYER.STREAK_GATHER_SEC : OW_PLAYER.AUTO_GATHER_SEC)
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
    const satId = (state.nextEntityId = (state.nextEntityId || 1) + 1);
    world.droppedSatchels.push({
      id: `sat-${satId}`,
      tx: Math.floor(player.x / OW_TILE),
      ty: Math.floor(player.y / OW_TILE),
      items: dropped
    });
  }

  let nearestFire = null;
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
  const rescueTx = nearestFire ? nearestFire.tx : world.spawn.tx;
  const rescueTy = nearestFire ? nearestFire.ty : world.spawn.ty;

  state.scene = 'overworld';
  state.activeDungeon = null;
  player.x = (rescueTx + 0.5) * OW_TILE;
  player.y = (rescueTy + 1.15) * OW_TILE;
  player.autoExitLock = null;
  player.autoInteract = null;
  player.dashTimer = 0;
  player.hopActive = false;
  state.warmth = SURVIVAL.RESCUE_WARMTH;
  state.energy = SURVIVAL.RESCUE_ENERGY;
  state.stats.rescues += 1;
  events.push({ type: 'rescue', reason, x: player.x, y: player.y, dropped });
}
