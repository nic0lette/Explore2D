/**
 * Cozy Tap-to-Dig cross-section cave generator & step-based simulation.
 * Designed for zero-stress, one-thumb short work breaks:
 * tap adjacent tiles to hop/dig, tap farther to step toward them,
 * uncover glowing moss/amber pockets, bounce springs, and the Relic Vault.
 */

import { RESOURCE, TIER_INFO, SURVIVAL } from './constants.js';
import { mulberry32, hashSeed, randInt } from './prng.js';

export const DIG_TILE = 38;

export const DIG = {
  AIR: 0,
  DIRT: 1,
  STONE: 2,
  MOSS: 3,
  CRYSTAL: 4,
  BOUNCE: 5,
  BEDROCK: 6,
  PORTAL: 7,
  RELIC: 8,
  SHIMMER: 9, // revealed clearly through rock by Moss Lantern
  WATER: 10
};

export function generateDigCave(worldSeed, entranceId, tier = 1) {
  const seed = hashSeed(`${worldSeed}::dig::${entranceId}::t${tier}`);
  const rng = mulberry32(seed);
  const info = TIER_INFO[tier];

  const width = 13;
  const height = 22 + tier * 4; // T1=26, T2=30, T3=34, T4=38
  const tiles = new Uint8Array(width * height);
  const revealed = new Uint8Array(width * height);
  const dug = new Uint8Array(width * height);

  // Fill with organic dirt/stone strata
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
        tiles[idx] = DIG.BEDROCK;
        continue;
      }
      if (y <= 2) {
        tiles[idx] = DIG.AIR;
        continue;
      }
      const depth = y / height;
      const r = rng();
      const stoneChance = 0.08 + depth * 0.22 + (tier - 1) * 0.04;
      if (r < stoneChance) {
        tiles[idx] = DIG.STONE;
      } else if (r < stoneChance + 0.08) {
        tiles[idx] = tier >= 2 ? DIG.SHIMMER : DIG.MOSS;
      } else if (r < stoneChance + 0.13) {
        tiles[idx] = DIG.MOSS;
      } else if (r < stoneChance + 0.165) {
        tiles[idx] = DIG.CRYSTAL;
      } else {
        tiles[idx] = DIG.DIRT;
      }
    }
  }

  // Carve cozy entry vestibule at the top with return portal
  const spawnX = Math.floor(width / 2);
  const spawnY = 2;
  for (let x = spawnX - 2; x <= spawnX + 2; x++) {
    tiles[1 * width + x] = DIG.AIR;
    tiles[2 * width + x] = DIG.AIR;
  }
  const portalPos = { tx: spawnX, ty: 2 };
  tiles[portalPos.ty * width + portalPos.tx] = DIG.PORTAL;

  // Carve 2–4 small glowing secret air pockets along the descent (rewarding discovery!)
  const pocketCount = 2 + tier;
  for (let p = 0; p < pocketCount; p++) {
    const py = randInt(rng, 6, height - 8);
    const px = randInt(rng, 2, width - 3);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (Math.abs(ox) + Math.abs(oy) > 1 && rng() < 0.45) continue;
        const nx = px + ox;
        const ny = py + oy;
        if (nx > 0 && nx < width - 1 && ny > 2 && ny < height - 4) {
          tiles[ny * width + nx] = DIG.AIR;
        }
      }
    }
    // Put a joyful bounce mushroom or glowing water splash or moss inside each pocket
    const kind = rng();
    if (kind < 0.45 && py + 1 < height - 4) {
      tiles[(py + 1) * width + px] = DIG.BOUNCE;
      tiles[py * width + px] = DIG.AIR;
    } else if (kind < 0.72) {
      tiles[py * width + px] = DIG.CRYSTAL;
    } else {
      tiles[py * width + px] = DIG.WATER;
    }
  }

  // Guarantee a soft bounce spring slightly below the entry so climbing back up is effortless too
  if (height > 9) {
    tiles[5 * width + Math.max(2, spawnX - 2)] = DIG.BOUNCE;
    tiles[4 * width + Math.max(2, spawnX - 2)] = DIG.AIR;
  }

  // Carve the luminous Relic Vault sanctum near the bottom
  const vaultY = height - 4;
  const vaultX = randInt(rng, 3, width - 4);
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      const nx = vaultX + ox;
      const ny = vaultY + oy;
      if (nx > 0 && nx < width - 1 && ny > 2 && ny < height - 1) {
        tiles[ny * width + nx] = DIG.AIR;
      }
    }
  }
  // Ensure solid floor under sanctum
  for (let ox = -2; ox <= 2; ox++) {
    const nx = vaultX + ox;
    if (nx > 0 && nx < width - 1 && vaultY + 2 < height - 1) {
      tiles[(vaultY + 2) * width + nx] = DIG.STONE;
    }
  }
  const relicPos = { tx: vaultX, ty: vaultY + 1 };
  tiles[relicPos.ty * width + relicPos.tx] = DIG.RELIC;
  // Flanking shimmer/crystal treasure motes
  if (vaultX - 2 > 0) tiles[(vaultY + 1) * width + (vaultX - 2)] = DIG.CRYSTAL;
  if (vaultX + 2 < width - 1) tiles[(vaultY + 1) * width + (vaultX + 2)] = DIG.MOSS;

  // Reveal initial top area
  const cave = {
    style: 'dig',
    id: `${worldSeed}:dig:${entranceId}`,
    worldSeed,
    entranceId,
    tier,
    name: info.name,
    reward: info.reward,
    rewardCount: info.rewardCount,
    width,
    height,
    tiles,
    revealed,
    dug,
    portalPos,
    relicPos,
    relicCollected: false,
    spawn: { tx: spawnX, ty: spawnY },
    // Step animation state for smooth cozy movement
    player: {
      tx: spawnX,
      ty: spawnY,
      visX: (spawnX + 0.5) * DIG_TILE,
      visY: (spawnY + 0.5) * DIG_TILE,
      facing: 1,
      hopTimer: 0,
      targetQueue: [],
      stepCooldown: 0,
      fallTimer: 0,
      nearPortal: true,
      digCount: 0,
      bounceSquash: 0
    }
  };

  revealAround(cave, spawnX, spawnY, 3);
  return cave;
}

export function revealAround(cave, cx, cy, radius) {
  const rCeil = Math.ceil(radius);
  const r2 = radius * radius;
  for (let oy = -rCeil; oy <= rCeil; oy++) {
    for (let ox = -rCeil; ox <= rCeil; ox++) {
      if (ox * ox + oy * oy > r2) continue;
      const nx = cx + ox;
      const ny = cy + oy;
      if (nx >= 0 && ny >= 0 && nx < cave.width && ny < cave.height) {
        cave.revealed[ny * cave.width + nx] = 1;
      }
    }
  }
}

function isSolidDigTile(t) {
  return t === DIG.DIRT || t === DIG.STONE || t === DIG.MOSS || t === DIG.CRYSTAL || t === DIG.SHIMMER || t === DIG.BEDROCK;
}

export function queueDigTarget(state, targetTx, targetTy) {
  const cave = state.activeDungeon;
  if (!cave || cave.style !== 'dig') return false;
  const tx = Math.max(1, Math.min(cave.width - 2, Math.round(targetTx)));
  const ty = Math.max(1, Math.min(cave.height - 2, Math.round(targetTy)));
  if (tx === cave.player.tx && ty === cave.player.ty) return false;
  cave.player.targetQueue = [{ tx, ty }];
  return true;
}

function tryStepInto(state, nx, ny, events) {
  const cave = state.activeDungeon;
  const p = cave.player;
  const gear = state.gear;

  if (nx < 1 || ny < 1 || nx >= cave.width - 1 || ny >= cave.height - 1) return false;
  const idx = ny * cave.width + nx;
  const tile = cave.tiles[idx];
  if (tile === DIG.BEDROCK) return false;

  // Update facing
  if (nx !== p.tx) p.facing = nx > p.tx ? 1 : -1;

  // Vertical climb rules (gentle & forgiving!):
  // Going UP is always allowed when digging a block above, onto a bounce pad,
  // adjacent to any wall (you can scramble 1 tile!), or with wall_gloves / spring_boots.
  const dy = ny - p.ty;
  if (dy < 0 && tile === DIG.AIR) {
    const leftSolid = isSolidDigTile(cave.tiles[p.ty * cave.width + (p.tx - 1)]);
    const rightSolid = isSolidDigTile(cave.tiles[p.ty * cave.width + (p.tx + 1)]);
    const belowSolid = isSolidDigTile(cave.tiles[(p.ty + 1) * cave.width + p.tx]) || cave.tiles[(p.ty + 1) * cave.width + p.tx] === DIG.BOUNCE;
    const canClimb = gear.wall_gloves || gear.spring_boots || leftSolid || rightSolid || belowSolid || ny <= 2;
    if (!canClimb) return false;
  }

  // Digging solid earth/stone/vein
  if (isSolidDigTile(tile)) {
    cave.tiles[idx] = DIG.AIR;
    cave.dug[idx] = 1;
    p.digCount += 1;

    const wx = (nx + 0.5) * DIG_TILE;
    const wy = (ny + 0.5) * DIG_TILE;

    if (tile === DIG.DIRT) {
      if (p.digCount % 3 === 0) {
        state.inventory[RESOURCE.FIBER] = (state.inventory[RESOURCE.FIBER] || 0) + 1;
        events.push({ type: 'pickup', resource: RESOURCE.FIBER, amount: 1, x: wx, y: wy });
      } else if (p.digCount % 5 === 0) {
        state.inventory[RESOURCE.WOOD] = (state.inventory[RESOURCE.WOOD] || 0) + 1;
        events.push({ type: 'pickup', resource: RESOURCE.WOOD, amount: 1, x: wx, y: wy });
      }
      events.push({ type: 'dig_dirt', tx: nx, ty: ny, x: wx, y: wy });
    } else if (tile === DIG.STONE) {
      state.inventory[RESOURCE.STONE] = (state.inventory[RESOURCE.STONE] || 0) + 1;
      events.push({ type: 'dig_stone', tx: nx, ty: ny, x: wx, y: wy });
      events.push({ type: 'pickup', resource: RESOURCE.STONE, amount: 1, x: wx, y: wy });
    } else if (tile === DIG.MOSS) {
      state.inventory[RESOURCE.MOSS] = (state.inventory[RESOURCE.MOSS] || 0) + 1;
      events.push({ type: 'dig_moss', tx: nx, ty: ny, x: wx, y: wy });
      events.push({ type: 'pickup', resource: RESOURCE.MOSS, amount: 1, x: wx, y: wy });
    } else if (tile === DIG.CRYSTAL || tile === DIG.SHIMMER) {
      const res = tile === DIG.SHIMMER && cave.tier >= 2 ? RESOURCE.CRYSTAL : RESOURCE.CRYSTAL;
      const amt = tile === DIG.SHIMMER ? 2 : 1;
      state.inventory[res] = (state.inventory[res] || 0) + amt;
      events.push({ type: 'dig_crystal', tx: nx, ty: ny, x: wx, y: wy });
      events.push({ type: 'pickup', resource: res, amount: amt, x: wx, y: wy });
    }

    // Move into the freshly dug tile smoothly!
    p.tx = nx;
    p.ty = ny;
    p.hopTimer = 0.16;
    revealAround(cave, nx, ny, gear.lantern ? 4.4 : 2.9);
    return true;
  }

  // Move freely into open air, portal, relic, water, bounce pad
  p.tx = nx;
  p.ty = ny;
  p.hopTimer = 0.14;
  revealAround(cave, nx, ny, gear.lantern ? 4.4 : 2.9);

  if (tile === DIG.BOUNCE) {
    // Joyful upward bounce spring!
    const boost = gear.spring_boots ? 3 : 2;
    let targetY = p.ty;
    for (let s = 1; s <= boost; s++) {
      const upY = p.ty - s;
      if (upY < 1) break;
      if (isSolidDigTile(cave.tiles[upY * cave.width + p.tx])) break;
      targetY = upY;
    }
    p.ty = targetY;
    p.bounceSquash = 1;
    p.targetQueue = [];
    events.push({ type: 'bounce', x: (p.tx + 0.5) * DIG_TILE, y: (ny + 0.5) * DIG_TILE });
  } else if (tile === DIG.RELIC && !cave.relicCollected) {
    cave.relicCollected = true;
    cave.tiles[idx] = DIG.AIR;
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
      x: (nx + 0.5) * DIG_TILE,
      y: (ny + 0.5) * DIG_TILE
    });
  } else if (tile === DIG.WATER) {
    events.push({ type: 'splash', x: (nx + 0.5) * DIG_TILE, y: (ny + 0.5) * DIG_TILE });
  }

  return true;
}

export function stepDigCave(state, dt, input, events) {
  const cave = state.activeDungeon;
  if (!cave || cave.style !== 'dig') return;
  const p = cave.player;
  const gear = state.gear;

  // Smoothly interpolate visual position toward current grid cell
  const targetX = (p.tx + 0.5) * DIG_TILE;
  const targetY = (p.ty + 0.5) * DIG_TILE;
  const followRate = gear.glider ? 12 : 15;
  p.visX += (targetX - p.visX) * Math.min(1, dt * followRate);
  p.visY += (targetY - p.visY) * Math.min(1, dt * followRate);
  if (p.hopTimer > 0) p.hopTimer = Math.max(0, p.hopTimer - dt);
  if (p.bounceSquash > 0) p.bounceSquash = Math.max(0, p.bounceSquash - dt * 3.5);
  if (p.stepCooldown > 0) p.stepCooldown = Math.max(0, p.stepCooldown - dt);

  p.nearPortal = Math.hypot(p.tx - cave.portalPos.tx, p.ty - cave.portalPos.ty) <= 1.1;

  // Process directional input (drag or keyboard) or queued tap-target
  if (p.stepCooldown <= 0) {
    const mx = input.moveX || 0;
    const my = input.moveY || 0;
    if (Math.hypot(mx, my) > 0.35) {
      // Cancel any tap queue when player drags/uses keys directly
      p.targetQueue = [];
      let dx = 0;
      let dy = 0;
      if (Math.abs(mx) >= Math.abs(my)) dx = mx > 0 ? 1 : -1;
      else dy = my > 0 ? 1 : -1;
      if (tryStepInto(state, p.tx + dx, p.ty + dy, events)) {
        p.stepCooldown = 0.165;
      }
    } else if (p.targetQueue.length > 0) {
      const tgt = p.targetQueue[0];
      if (p.tx === tgt.tx && p.ty === tgt.ty) {
        p.targetQueue.shift();
      } else {
        const dx = tgt.tx - p.tx;
        const dy = tgt.ty - p.ty;
        const stepX = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : 0;
        const stepY = stepX === 0 ? Math.sign(dy) : 0;
        const moved = tryStepInto(state, p.tx + stepX, p.ty + stepY, events);
        if (!moved && stepX !== 0 && dy !== 0) {
          if (tryStepInto(state, p.tx, p.ty + Math.sign(dy), events)) {
            p.stepCooldown = 0.15;
          } else {
            p.targetQueue.shift();
          }
        } else if (!moved && stepY !== 0 && dx !== 0) {
          if (tryStepInto(state, p.tx + Math.sign(dx), p.ty, events)) {
            p.stepCooldown = 0.15;
          } else {
            p.targetQueue.shift();
          }
        } else if (moved) {
          p.stepCooldown = 0.145;
        } else {
          p.targetQueue.shift();
        }
      }
    }
  }

  // Gentle Cozy gravity: only softly settle when NOT actively holding Up/climbing/targeting higher
  const belowIdx = (p.ty + 1) * cave.width + p.tx;
  const belowTile = p.ty + 1 < cave.height ? cave.tiles[belowIdx] : DIG.BEDROCK;
  const activelyClimbing = (input.moveY || 0) < -0.35 || (p.targetQueue.length > 0 && p.targetQueue[0].ty <= p.ty);
  if (p.stepCooldown <= 0 && !activelyClimbing && belowTile === DIG.AIR) {
    // Allow clinging safely next to wall with wall_gloves when player paused horizontally
    const leftSolid = isSolidDigTile(cave.tiles[p.ty * cave.width + (p.tx - 1)]);
    const rightSolid = isSolidDigTile(cave.tiles[p.ty * cave.width + (p.tx + 1)]);
    const shouldHold = gear.wall_gloves && (leftSolid || rightSolid) && p.targetQueue.length === 0 && Math.abs(input.moveX || 0) < 0.2;
    if (!shouldHold) {
      p.fallTimer += dt;
      const fallStepSec = gear.glider ? 0.28 : 0.16;
      if (p.fallTimer >= fallStepSec) {
        p.fallTimer = 0;
        p.ty += 1;
        revealAround(cave, p.tx, p.ty, gear.lantern ? 4.4 : 2.9);
      }
    }
  } else {
    p.fallTimer = 0;
  }

  // Gentle Cozy survival pacing underground (slower than surface night!)
  if (state.mode === 'cozy') {
    let coldDrain = SURVIVAL.WARMTH_DRAIN_DUNGEON_BASE * 0.65 + (cave.tier - 1) * 0.03;
    if (gear.cloak) coldDrain *= SURVIVAL.CLOAK_COLD_MULT;
    if (gear.lantern) coldDrain *= SURVIVAL.LANTERN_COLD_MULT;
    if (state.hasSunstone) {
      state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + SURVIVAL.WARMTH_REGEN_SUNSTONE * dt);
    } else {
      state.warmth = Math.max(0, state.warmth - coldDrain * dt);
    }
    state.energy = Math.max(0, state.energy - SURVIVAL.ENERGY_DRAIN_DUNGEON * 0.5 * dt);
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

export function verifyDigCaveSolvable(cave) {
  const { width, height, tiles, spawn, relicPos, portalPos } = cave;
  const visited = new Uint8Array(width * height);
  const queue = [spawn.ty * width + spawn.tx];
  visited[queue[0]] = 1;
  let head = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % width;
    const cy = Math.floor(cur / width);
    for (const [ox, oy] of dirs) {
      const nx = cx + ox;
      const ny = cy + oy;
      if (nx < 1 || ny < 1 || nx >= width - 1 || ny >= height - 1) continue;
      const ni = ny * width + nx;
      if (visited[ni] || tiles[ni] === DIG.BEDROCK) continue;
      visited[ni] = 1;
      queue.push(ni);
    }
  }
  return {
    solvable: Boolean(visited[relicPos.ty * width + relicPos.tx] && visited[portalPos.ty * width + portalPos.tx])
  };
}
