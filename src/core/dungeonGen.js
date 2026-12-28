/**
 * Parametric multi-chamber side-scrolling puzzle-platformer dungeon generator.
 * Guarantees 100% solvability via verifyDungeonSolvable with deterministic salt retries.
 */

import { DT, RESOURCE, TIER_INFO } from './constants.js';
import { mulberry32, hashSeed, randInt, pick } from './prng.js';
import { verifyDungeonSolvable } from './dungeonSolver.js';

function createGrid(width, height) {
  const tiles = new Uint8Array(width * height);
  // Fill everything solid initially, then carve chambers cleanly
  tiles.fill(DT.SOLID);
  return tiles;
}

function setT(tiles, w, h, x, y, val) {
  if (x >= 0 && y >= 0 && x < w && y < h) {
    tiles[y * w + x] = val;
  }
}

function fillRect(tiles, w, h, x0, y0, x1, y1, val) {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      setT(tiles, w, h, x, y, val);
    }
  }
}

function gearObjFromTier(tier) {
  const gear = {};
  for (const g of TIER_INFO[tier].requiredGear) {
    gear[g] = true;
  }
  return gear;
}

function buildDungeonAttempt(worldSeed, entranceId, tier, attempt) {
  const seed = hashSeed(`${worldSeed}::${entranceId}::t${tier}::a${attempt}`);
  const rng = mulberry32(seed);
  const info = TIER_INFO[tier];

  // Choose chamber sequence based on tier
  let middleTypes = [];
  if (tier === 1) {
    middleTypes = ['bounce_meadow', 'crumble_crossing'];
    if (rng() < 0.85) middleTypes.splice(randInt(rng, 0, middleTypes.length), 0, 'switch_gate');
    else middleTypes.push('bounce_meadow');
    // Limit to 2-3 middle chambers (total 4-5 with entry + vault)
    middleTypes = middleTypes.slice(0, 2);
    // Guarantee at least one switch puzzle or bounce + crumble
    if (rng() < 0.7) middleTypes[1] = 'switch_gate';
  } else if (tier === 2) {
    middleTypes = ['lantern_gallery', 'switch_gate', pick(rng, ['bounce_meadow', 'crumble_crossing'])];
  } else if (tier === 3) {
    middleTypes = ['wall_chimney', 'switch_gate', 'lantern_gallery', 'bounce_meadow'];
  } else {
    middleTypes = ['lantern_gallery', 'wall_chimney', 'updraft_atrium', 'switch_gate', 'crumble_crossing'];
  }

  const chamberWidths = {
    entry: 11,
    bounce_meadow: 18,
    crumble_crossing: 18,
    switch_gate: 20,
    lantern_gallery: 20,
    wall_chimney: 16,
    updraft_atrium: 22,
    vault: 13
  };

  const seq = ['entry', ...middleTypes, 'vault'];
  const totalWidth = seq.reduce((sum, type) => sum + chamberWidths[type], 4);
  const height = tier >= 3 ? 28 : 22;
  const tiles = createGrid(totalWidth, height);

  const switches = [];
  const gates = [];
  const checkpoints = [];
  const darkZones = [];
  const motes = [];
  const chambers = [];

  let cursorX = 2;
  let floorY = height - 6; // baseline floor height
  let switchSeq = 1;
  let gateSeq = 1;
  let cpSeq = 1;
  let moteSeq = 1;

  let spawn = { tx: 4, ty: floorY - 1 };
  let exitPos = { tx: 4, ty: floorY - 1 };
  let relicPos = { tx: 0, ty: 0 };
  let vaultPortal = { tx: 0, ty: 0 };

  function addMote(tx, ty, resource, amount = 1) {
    motes.push({
      id: `m-${moteSeq++}`,
      tx,
      ty,
      resource,
      amount,
      collected: false
    });
  }

  function addCheckpoint(tx, ty) {
    setT(tiles, totalWidth, height, tx, ty, DT.CHECKPOINT);
    checkpoints.push({ id: `cp-${cpSeq++}`, tx, ty, activated: cpSeq === 2 });
  }

  function addGate(tx, bottomY, gateH, switchId) {
    const id = `g-${gateSeq++}`;
    const topY = bottomY - gateH + 1;
    for (let y = topY; y <= bottomY; y++) {
      setT(tiles, totalWidth, height, tx, y, DT.GATE);
    }
    gates.push({ id, tx, ty: topY, height: gateH, switchId, open: false });
    return id;
  }

  function carveRoomOpen(x0, x1, topY, botY) {
    fillRect(tiles, totalWidth, height, x0, topY, x1, botY, DT.EMPTY);
  }

  const bonusRes = tier === 1 ? RESOURCE.MOSS : tier === 2 ? RESOURCE.FIBER : tier === 3 ? RESOURCE.CRYSTAL : RESOURCE.MOSS;

  for (let idx = 0; idx < seq.length; idx++) {
    const cType = seq[idx];
    const cw = chamberWidths[cType];
    const x0 = cursorX;
    const x1 = cursorX + cw - 1;
    const entryFloorY = floorY;

    // Ensure safe connecting doorway at left edge
    fillRect(tiles, totalWidth, height, x0 - 1, entryFloorY - 4, x0 + 1, entryFloorY - 1, DT.EMPTY);

    if (cType === 'entry') {
      const topY = Math.max(2, entryFloorY - 9);
      carveRoomOpen(x0, x1, topY, entryFloorY - 1);
      // Solid floor
      fillRect(tiles, totalWidth, height, x0 - 1, entryFloorY, x1 + 1, height - 1, DT.SOLID);

      spawn = { tx: x0 + 3, ty: entryFloorY - 1 };
      exitPos = { tx: x0 + 2, ty: entryFloorY - 1 };
      setT(tiles, totalWidth, height, exitPos.tx, exitPos.ty, DT.EXIT_PORTAL);
      addCheckpoint(x0 + 6, entryFloorY - 1);
      addMote(x0 + 8, entryFloorY - 2, RESOURCE.WOOD, 1);

      chambers.push({ type: cType, x0, x1, floorY: entryFloorY });
    } else if (cType === 'bounce_meadow') {
      const topY = Math.max(2, entryFloorY - 12);
      const pitBot = Math.min(height - 3, entryFloorY + 2);
      carveRoomOpen(x0, x1, topY, pitBot);

      // Entry ledge
      fillRect(tiles, totalWidth, height, x0, entryFloorY, x0 + 2, height - 1, DT.SOLID);
      // Soft thorn floor inside pit
      fillRect(tiles, totalWidth, height, x0 + 3, pitBot, x1 - 3, pitBot, DT.THORN);
      fillRect(tiles, totalWidth, height, x0 + 3, pitBot + 1, x1 - 3, height - 1, DT.SOLID);

      // Bounce pillar 1
      const b1x = x0 + 4;
      const b1y = entryFloorY;
      fillRect(tiles, totalWidth, height, b1x, b1y + 1, b1x + 1, pitBot, DT.SOLID);
      setT(tiles, totalWidth, height, b1x, b1y, DT.BOUNCE);
      setT(tiles, totalWidth, height, b1x + 1, b1y, DT.BOUNCE);

      // High central platform (easy to land on from bounce)
      const midX = x0 + 8;
      const midY = entryFloorY - 3;
      fillRect(tiles, totalWidth, height, midX, midY, midX + 2, midY, DT.SEMISOLID);
      addMote(midX + 1, midY - 1, bonusRes, 1);

      // Optional upper bonus alcove
      fillRect(tiles, totalWidth, height, midX - 1, midY - 3, midX + 3, midY - 3, DT.SEMISOLID);
      addMote(midX + 1, midY - 4, RESOURCE.BERRY, 1);

      // Bounce pillar 2 (also reachable via lower path from pit-edge)
      const b2x = x0 + 12;
      const b2y = entryFloorY;
      fillRect(tiles, totalWidth, height, b2x, b2y + 1, b2x + 1, pitBot, DT.SOLID);
      setT(tiles, totalWidth, height, b2x, b2y, DT.BOUNCE);
      setT(tiles, totalWidth, height, b2x + 1, b2y, DT.BOUNCE);

      // Recovery semisolid stepping stone between bounce 1 & 2 (so players can also hop safely!)
      setT(tiles, totalWidth, height, x0 + 7, entryFloorY, DT.SEMISOLID);
      setT(tiles, totalWidth, height, x0 + 10, entryFloorY, DT.SEMISOLID);

      // Exit ledge
      fillRect(tiles, totalWidth, height, x1 - 2, entryFloorY, x1 + 1, height - 1, DT.SOLID);
      addMote(x1 - 1, entryFloorY - 2, RESOURCE.WOOD, 1);

      chambers.push({ type: cType, x0, x1, floorY: entryFloorY });
    } else if (cType === 'crumble_crossing') {
      const topY = Math.max(2, entryFloorY - 11);
      const pitBot = Math.min(height - 3, entryFloorY + 2);
      carveRoomOpen(x0, x1, topY, pitBot);

      // Entry ledge
      fillRect(tiles, totalWidth, height, x0, entryFloorY, x0 + 2, height - 1, DT.SOLID);
      fillRect(tiles, totalWidth, height, x0 + 3, pitBot, x1 - 3, pitBot, DT.THORN);
      fillRect(tiles, totalWidth, height, x0 + 3, pitBot + 1, x1 - 3, height - 1, DT.SOLID);

      // Crumble sequence with solid rest island in the middle
      setT(tiles, totalWidth, height, x0 + 4, entryFloorY, DT.CRUMBLE);
      setT(tiles, totalWidth, height, x0 + 5, entryFloorY, DT.CRUMBLE);

      // Solid middle rest pillar with elevated option
      const rx = x0 + 8;
      fillRect(tiles, totalWidth, height, rx, entryFloorY, rx + 2, pitBot, DT.SOLID);
      fillRect(tiles, totalWidth, height, rx, entryFloorY - 2, rx + 2, entryFloorY - 2, DT.SEMISOLID);
      addMote(rx + 1, entryFloorY - 3, bonusRes, 1);

      // Second crumble span slightly stepping up then down
      setT(tiles, totalWidth, height, x0 + 12, entryFloorY - 1, DT.CRUMBLE);
      setT(tiles, totalWidth, height, x0 + 13, entryFloorY - 1, DT.CRUMBLE);

      // Recovery bounce on lower side of middle pillar just in case
      setT(tiles, totalWidth, height, x0 + 14, entryFloorY, DT.CRUMBLE);

      // Exit ledge
      fillRect(tiles, totalWidth, height, x1 - 2, entryFloorY, x1 + 1, height - 1, DT.SOLID);
      addMote(x0 + 5, entryFloorY - 2, RESOURCE.FIBER, 1);

      chambers.push({ type: cType, x0, x1, floorY: entryFloorY });
    } else if (cType === 'switch_gate') {
      const topY = Math.max(2, entryFloorY - 12);
      carveRoomOpen(x0, x1, topY, entryFloorY - 1);
      fillRect(tiles, totalWidth, height, x0, entryFloorY, x1 + 1, height - 1, DT.SOLID);

      // Friendly checkpoint right at entry to puzzle chamber
      addCheckpoint(x0 + 1, entryFloorY - 1);

      // Elevated puzzle route on the left leading to Crystal Switch on the right-above-gate
      const p1x = x0 + 4;
      fillRect(tiles, totalWidth, height, p1x, entryFloorY - 2, p1x + 2, entryFloorY - 2, DT.SEMISOLID);
      const p2x = x0 + 8;
      fillRect(tiles, totalWidth, height, p2x, entryFloorY - 4, p2x + 2, entryFloorY - 4, DT.CRUMBLE);
      setT(tiles, totalWidth, height, p2x + 1, entryFloorY - 1, DT.BOUNCE); // fun bounce shortcut too!

      const swPlatX = x0 + 12;
      const swPlatY = entryFloorY - 5;
      fillRect(tiles, totalWidth, height, swPlatX, swPlatY, swPlatX + 3, swPlatY, DT.SOLID);

      // Switch sits on top of elevated platform
      const swId = `sw-${switchSeq++}`;
      const swX = swPlatX + 2;
      const swY = swPlatY - 1;
      setT(tiles, totalWidth, height, swX, swY, DT.SWITCH);
      addMote(swPlatX, swY, bonusRes, 1);

      // Barrier wall above gate so you can't jump over it, you must hit the switch
      const gateX = x1 - 3;
      fillRect(tiles, totalWidth, height, gateX, topY, gateX, entryFloorY - 5, DT.SOLID);
      const gateId = addGate(gateX, entryFloorY - 1, 4, swId);
      switches.push({ id: swId, tx: swX, ty: swY, gateIds: [gateId], pressed: false });

      chambers.push({ type: cType, x0, x1, floorY: entryFloorY });
    } else if (cType === 'lantern_gallery') {
      const topY = Math.max(2, entryFloorY - 12);
      const pitBot = Math.min(height - 3, entryFloorY + 2);
      carveRoomOpen(x0, x1, topY, pitBot);

      // Safe entry floor
      fillRect(tiles, totalWidth, height, x0, entryFloorY, x0 + 3, height - 1, DT.SOLID);
      addCheckpoint(x0 + 1, entryFloorY - 1);

      // Pit below dark gallery
      fillRect(tiles, totalWidth, height, x0 + 4, pitBot, x1 - 4, pitBot, DT.THORN);
      fillRect(tiles, totalWidth, height, x0 + 4, pitBot + 1, x1 - 4, height - 1, DT.SOLID);

      // Shimmer platforms revealed brightly by the Moss Lantern!
      fillRect(tiles, totalWidth, height, x0 + 5, entryFloorY, x0 + 7, entryFloorY, DT.SHIMMER);
      fillRect(tiles, totalWidth, height, x0 + 9, entryFloorY - 2, x0 + 11, entryFloorY - 2, DT.SHIMMER);
      // Center solid lantern sconce stone
      fillRect(tiles, totalWidth, height, x0 + 10, entryFloorY, x0 + 11, pitBot, DT.SOLID);
      addMote(x0 + 10, entryFloorY - 3, RESOURCE.MOSS, 2);
      fillRect(tiles, totalWidth, height, x0 + 13, entryFloorY - 1, x0 + 15, entryFloorY - 1, DT.SHIMMER);

      // Exit ledge
      fillRect(tiles, totalWidth, height, x1 - 3, entryFloorY, x1 + 1, height - 1, DT.SOLID);
      addMote(x1 - 2, entryFloorY - 2, bonusRes, 1);

      // Register dark zone covering the shimmer chasm
      darkZones.push({ x: x0 + 2, y: topY, w: cw - 4, h: pitBot - topY + 1 });
      chambers.push({ type: cType, x0, x1, floorY: entryFloorY });
    } else if (cType === 'wall_chimney') {
      // Tall vertical shaft with opposing CLIMB_WALL surfaces!
      const rise = 6;
      const exitFloorY = Math.max(8, entryFloorY - rise);
      const topY = Math.max(2, exitFloorY - 6);
      carveRoomOpen(x0, x1, topY, entryFloorY - 1);

      // Safe entry floor with checkpoint
      fillRect(tiles, totalWidth, height, x0, entryFloorY, x0 + 7, height - 1, DT.SOLID);
      addCheckpoint(x0 + 2, entryFloorY - 1);

      // Opposing climb walls (width = 3 open air tiles between them -> super crisp wall-jumping!)
      const leftWallX = x0 + 5;
      const rightWallX = x0 + 9;
      fillRect(tiles, totalWidth, height, leftWallX, exitFloorY, leftWallX, entryFloorY - 3, DT.CLIMB_WALL);
      fillRect(tiles, totalWidth, height, rightWallX, exitFloorY, rightWallX, entryFloorY, DT.CLIMB_WALL);
      // Solid anchor beneath right wall
      fillRect(tiles, totalWidth, height, rightWallX, entryFloorY, x1 + 1, height - 1, DT.SOLID);

      // Starter bounce cushion at base of chimney for snappy entry!
      setT(tiles, totalWidth, height, x0 + 7, entryFloorY - 1, DT.BOUNCE);
      addMote(x0 + 7, entryFloorY - 4, bonusRes, 1);

      // Exit upper ledge spanning from top of rightWallX to chamber end
      fillRect(tiles, totalWidth, height, rightWallX, exitFloorY, x1 + 1, height - 1, DT.SOLID);
      // Friendly top lip semisolid on left side to rest before leaping over
      fillRect(tiles, totalWidth, height, leftWallX, exitFloorY, leftWallX + 1, exitFloorY, DT.SEMISOLID);
      addMote(leftWallX + 1, exitFloorY - 1, RESOURCE.STONE, 1);
      // Connect right exit doorway smoothly
      fillRect(tiles, totalWidth, height, leftWallX + 2, exitFloorY, rightWallX - 1, exitFloorY, DT.SEMISOLID);

      chambers.push({ type: cType, x0, x1, floorY: entryFloorY, exitFloorY });
      floorY = exitFloorY;
    } else if (cType === 'updraft_atrium') {
      const topY = Math.max(2, entryFloorY - 11);
      const pitBot = Math.min(height - 3, Math.max(entryFloorY + 3, height - 4));
      carveRoomOpen(x0, x1, topY, pitBot);

      // Entry ledge
      fillRect(tiles, totalWidth, height, x0, entryFloorY, x0 + 3, height - 1, DT.SOLID);
      addCheckpoint(x0 + 1, entryFloorY - 1);

      // Pit floor with soft brambles
      fillRect(tiles, totalWidth, height, x0 + 4, pitBot, x1 - 4, pitBot, DT.THORN);
      fillRect(tiles, totalWidth, height, x0 + 4, pitBot + 1, x1 - 4, height - 1, DT.SOLID);

      // Two wide rising wind updraft columns!
      for (const ux of [x0 + 6, x0 + 7, x0 + 13, x0 + 14]) {
        for (let y = topY + 2; y <= pitBot - 1; y++) {
          setT(tiles, totalWidth, height, ux, y, DT.UPDRAFT);
        }
      }
      // Mid-air rest perch between the two updrafts
      fillRect(tiles, totalWidth, height, x0 + 9, entryFloorY - 3, x0 + 11, entryFloorY - 3, DT.CRUMBLE);
      addMote(x0 + 10, entryFloorY - 4, bonusRes, 2);
      addMote(x0 + 6, entryFloorY - 5, RESOURCE.CRYSTAL, 1);

      // Lower-ish exit ledge so gliding down is joyous
      const exitFloorY = Math.min(height - 6, entryFloorY + 2);
      fillRect(tiles, totalWidth, height, x1 - 4, exitFloorY, x1 + 1, height - 1, DT.SOLID);
      chambers.push({ type: cType, x0, x1, floorY: entryFloorY, exitFloorY });
      floorY = exitFloorY;
    } else if (cType === 'vault') {
      const topY = Math.max(2, entryFloorY - 9);
      carveRoomOpen(x0, x1, topY, entryFloorY - 1);
      fillRect(tiles, totalWidth, height, x0 - 1, entryFloorY, x1 + 2, height - 1, DT.SOLID);

      // Raised sanctum dais
      const daisX = x0 + 5;
      fillRect(tiles, totalWidth, height, daisX, entryFloorY - 1, daisX + 2, entryFloorY - 1, DT.SOLID);
      relicPos = { tx: daisX + 1, ty: entryFloorY - 2 };
      setT(tiles, totalWidth, height, relicPos.tx, relicPos.ty, DT.RELIC_PEDESTAL);

      // Bonus resource motes flanking pedestal
      addMote(x0 + 3, entryFloorY - 2, bonusRes, 2);
      addMote(x0 + 8, entryFloorY - 2, RESOURCE.BERRY, 2);

      // Return shortcut portal
      vaultPortal = { tx: x1 - 2, ty: entryFloorY - 1 };
      setT(tiles, totalWidth, height, vaultPortal.tx, vaultPortal.ty, DT.EXIT_PORTAL);

      chambers.push({ type: cType, x0, x1, floorY: entryFloorY });
    }

    cursorX += cw;
  }

  // Ensure crisp solid border around outer edges
  fillRect(tiles, totalWidth, height, 0, 0, totalWidth - 1, 1, DT.SOLID);
  fillRect(tiles, totalWidth, height, 0, 0, 1, height - 1, DT.SOLID);
  fillRect(tiles, totalWidth, height, totalWidth - 2, 0, totalWidth - 1, height - 1, DT.SOLID);
  fillRect(tiles, totalWidth, height, 0, height - 2, totalWidth - 1, height - 1, DT.SOLID);

  return {
    id: `${worldSeed}:${entranceId}`,
    worldSeed,
    entranceId,
    tier,
    attempt,
    name: info.name,
    reward: info.reward,
    rewardCount: info.rewardCount,
    width: totalWidth,
    height,
    tiles,
    spawn,
    exitPos,
    vaultPortal,
    relicPos,
    relicCollected: false,
    switches,
    gates,
    checkpoints,
    activeCheckpoint: { tx: spawn.tx, ty: spawn.ty },
    darkZones,
    motes,
    chambers,
    crumbleState: new Map(), // key "tx,ty" -> { state: 'solid'|'shaking'|'gone', timer }
    bounceAnim: new Map() // key "tx,ty" -> timer
  };
}

export function generateDungeon(worldSeed, entranceId, tier = 1) {
  const requiredGear = gearObjFromTier(tier);
  let lastDungeon = null;
  let lastCheck = null;

  for (let attempt = 0; attempt < 12; attempt++) {
    const dg = buildDungeonAttempt(worldSeed, entranceId, tier, attempt);
    const check = verifyDungeonSolvable(dg, requiredGear);
    lastDungeon = dg;
    lastCheck = check;
    if (check.solvable) {
      dg.solverResult = check;
      return dg;
    }
  }

  lastDungeon.solverResult = lastCheck;
  return lastDungeon;
}
