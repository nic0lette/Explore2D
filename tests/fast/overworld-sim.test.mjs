import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BIOME,
  OW_PLAYER,
  OW_TILE,
  RESOURCE,
  STRUCTURE,
  SURVIVAL,
  WEATHER_TYPES
} from '../../src/core/constants.ts';
import { createGameState, enterDungeonInstant, exitDungeonInstant } from '../../src/core/gameState.ts';
import {
  getDayPhase,
  getPlacementTile,
  performCozyRescue,
  stepOverworld
} from '../../src/core/overworldSim.ts';
import { tileIndex } from '../../src/core/worldGen.ts';

test('getPlacementTile bridge fallback picks the NEAREST bridgeable tile (not first in loop)', () => {
  const state = createGameState({ seed: 'bridge-spot-1' });
  const w = state.world;
  const cx = w.spawn.tx;
  const cy = w.spawn.ty;
  // Clear a 7x7 meadow around spawn
  for (let oy = -3; oy <= 3; oy++) {
    for (let ox = -3; ox <= 3; ox++) {
      w.tiles[tileIndex(cx + ox, cy + oy, w.size)] = BIOME.MEADOW;
    }
  }
  // Place a far water tile at (-2, -2) and a near water tile directly ahead at (+1, 0)
  w.tiles[tileIndex(cx - 2, cy - 2, w.size)] = BIOME.WATER;
  w.tiles[tileIndex(cx + 1, cy, w.size)] = BIOME.WATER;
  // Put player facing slightly down so the tile directly in front (+0, +1) is meadow, triggering fallback
  state.player.x = (cx + 0.5) * OW_TILE;
  state.player.y = (cy + 0.5) * OW_TILE;
  state.player.faceX = 0;
  state.player.faceY = 1;

  const spot = getPlacementTile(state, STRUCTURE.BRIDGE);
  assert.equal(spot.valid, true);
  assert.equal(spot.tx, cx + 1, `Expected nearest water tile (${cx + 1},${cy}), got (${spot.tx},${spot.ty})`);
  assert.equal(spot.ty, cy);
});

test('getPlacementTile rejects depleted resource nodes and Chime Shrine stone tiles', () => {
  const state = createGameState({ seed: 'place-reject-1' });
  const w = state.world;
  const node = w.nodes[0];
  assert.ok(node);
  node.depleted = true;
  w.depletedNodes.add(node);

  state.player.x = (node.tx - 0.65) * OW_TILE;
  state.player.y = (node.ty + 0.5) * OW_TILE;
  state.player.faceX = 1;
  state.player.faceY = 0;
  const nodeSpot = getPlacementTile(state, STRUCTURE.CAMPFIRE);
  assert.equal(nodeSpot.tx, node.tx);
  assert.equal(nodeSpot.ty, node.ty);
  assert.equal(nodeSpot.valid, false, 'Must not allow building on depleted resource node');

  const shStone = w.shrines[0]?.stones[0];
  assert.ok(shStone);
  state.player.x = (shStone.tx - 0.65) * OW_TILE;
  state.player.y = (shStone.ty + 0.5) * OW_TILE;
  state.player.faceX = 1;
  state.player.faceY = 0;
  const shrineSpot = getPlacementTile(state, STRUCTURE.CAMPFIRE);
  assert.equal(shrineSpot.tx, shStone.tx);
  assert.equal(shrineSpot.ty, shStone.ty);
  assert.equal(shrineSpot.valid, false, 'Must not allow building on Chime Shrine stone');
});

test('Overworld dash moves on standstill final tick and stays consistent across 30/60/120Hz', () => {
  const runStandstillDash = (hz) => {
    const s = createGameState({ seed: 'fps-dash-1' });
    const cx = s.world.spawn.tx;
    const cy = s.world.spawn.ty;
    for (let oy = -4; oy <= 4; oy++) {
      for (let ox = -4; ox <= 4; ox++) {
        s.world.tiles[tileIndex(cx + ox, cy + oy, s.world.size)] = BIOME.MEADOW;
      }
    }
    const startX = (cx + 0.5) * OW_TILE;
    s.player.x = startX;
    s.player.y = (cy + 0.5) * OW_TILE;
    s.player.facingX = 1;
    s.player.facingY = 0;
    const dt = 1 / hz;
    const steps = Math.round(hz * 0.4);
    for (let i = 0; i < steps; i++) {
      stepOverworld(s, dt, { jumpPressed: i === 0 }, []);
    }
    return s.player.x - startX;
  };

  const dx30 = runStandstillDash(30);
  const dx60 = runStandstillDash(60);
  const dx120 = runStandstillDash(120);
  assert.ok(
    Math.abs(dx30 - dx120) < 6,
    `Expected dash distance consistent across 30/60/120Hz, got 30=${dx30.toFixed(1)}, 60=${dx60.toFixed(1)}, 120=${dx120.toFixed(1)}`
  );
  assert.ok(
    Math.abs(dx60 - dx120) < 3,
    `Expected 60Hz vs 120Hz dash within 3px, got 60=${dx60.toFixed(1)}, 120=${dx120.toFixed(1)}`
  );

  // Explicit final-tick standstill dash movement & dash-harvest check
  const sf = createGameState({ seed: 'fps-dash-final' });
  const fx = sf.world.spawn.tx;
  const fy = sf.world.spawn.ty;
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      sf.world.tiles[tileIndex(fx + ox, fy + oy, sf.world.size)] = BIOME.MEADOW;
    }
  }
  const fStart = (fx + 0.5) * OW_TILE;
  sf.player.x = fStart;
  sf.player.y = (fy + 0.5) * OW_TILE;
  sf.player.dashTimer = 0.008;
  sf.player.dashDirX = 1;
  sf.player.dashDirY = 0;
  const harvestNode = {
    id: 'n-final-dash',
    type: RESOURCE.WOOD,
    tx: fx + 1,
    ty: fy,
    amount: 1,
    depleted: false,
    regrowTimer: 0,
    variant: 0
  };
  sf.world.nodes.push(harvestNode);
  sf.world.nodeAt.set(tileIndex(fx + 1, fy, sf.world.size), harvestNode);
  const fEvents = [];
  stepOverworld(sf, 1 / 60, { moveX: 0, moveY: 0 }, fEvents);
  assert.ok(
    sf.player.x > fStart,
    `Final dash tick must still move player from standstill, delta=${sf.player.x - fStart}`
  );
  assert.equal(harvestNode.depleted, true, 'Final dash tick must still dash-harvest adjacent node');
});

test('tryBrookHop does not trigger across bridged water tiles', () => {
  const s = createGameState({ seed: 'bridge-hop-1' });
  const w = s.world;
  const cx = w.spawn.tx;
  const cy = w.spawn.ty;
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 4; ox++) {
      w.tiles[tileIndex(cx + ox, cy + oy, w.size)] = BIOME.MEADOW;
    }
  }
  w.tiles[tileIndex(cx + 1, cy, w.size)] = BIOME.WATER;
  w.bridgeTiles.add(tileIndex(cx + 1, cy, w.size));
  s.gear.spring_boots = true;
  s.player.x = (cx + 0.5) * OW_TILE;
  s.player.y = (cy + 0.5) * OW_TILE;
  s.player.facingX = 1;
  s.player.facingY = 0;

  const events = [];
  stepOverworld(s, 1 / 60, { moveX: 1, jumpPressed: true }, events);
  assert.equal(
    events.some((e) => e.type === 'brook_hop'),
    false,
    'Should dash rather than slow brook-hop across a bridged tile'
  );
});

test('hasSunstone does not disable Hearth Lv 4 daytime energy regen or Hot Spring warmth regen', () => {
  // 1. Hearth Lv 4 daytime energy regen
  const s1 = createGameState({ seed: 'sunstone-hearth4' });
  s1.hasSunstone = true;
  s1.hearthLevel = 4;
  s1.timeOfDay = 0.5; // midday
  s1.energy = 50;
  s1.warmth = 90;
  // Move player away from fire aura so we isolate daytime passive regen
  s1.player.x = (s1.world.spawn.tx + 12) * OW_TILE;
  s1.player.y = (s1.world.spawn.ty + 12) * OW_TILE;
  for (let i = 0; i < 60; i++) stepOverworld(s1, 1 / 60, {}, []);
  assert.ok(
    s1.energy > 50.3,
    `Expected Hearth Lv 4 daytime energy regen even with Sunstone, got ${s1.energy.toFixed(2)}`
  );

  // 2. Hot Spring warmth regen
  const s2 = createGameState({ seed: 'sunstone-hotspring' });
  s2.hasSunstone = true;
  s2.warmth = 50;
  const cx = s2.world.spawn.tx + 10;
  const cy = s2.world.spawn.ty + 10;
  s2.world.tiles[tileIndex(cx, cy, s2.world.size)] = BIOME.HOT_SPRING;
  s2.player.x = (cx + 0.5) * OW_TILE;
  s2.player.y = (cy + 0.5) * OW_TILE;
  for (let i = 0; i < 60; i++) stepOverworld(s2, 1 / 60, {}, []);
  assert.ok(
    s2.warmth > 56,
    `Expected Hot Spring warmth regen (~+9/s) even with Sunstone, got ${s2.warmth.toFixed(2)}`
  );
});

test('performCozyRescue from dungeon clears activeEntrance, preserves items via satchel, and avoids water traps', () => {
  const s = createGameState({ seed: 'rescue-dungeon-1' });
  const ent = s.world.entrances.find((e) => e.tier === 1);
  assert.ok(ent);
  enterDungeonInstant(s, ent, []);
  s.inventory[RESOURCE.WOOD] = 8;
  s.inventory[RESOURCE.BERRY] = 5;

  // Put water directly south of spawn hearth to verify safe landing resolver
  const sx = s.world.spawn.tx;
  const sy = s.world.spawn.ty;
  s.world.tiles[tileIndex(sx, sy + 1, s.world.size)] = BIOME.WATER;

  const events = [];
  performCozyRescue(s, events, 'exhausted_in_dungeon');

  assert.equal(s.scene, 'overworld');
  assert.equal(s.activeDungeon, null);
  assert.equal(s.activeEntrance, null, 'activeEntrance must be cleared on dungeon rescue');
  const landTx = Math.floor(s.player.x / OW_TILE);
  const landTy = Math.floor(s.player.y / OW_TILE);
  assert.notEqual(
    s.world.tiles[tileIndex(landTx, landTy, s.world.size)],
    BIOME.WATER,
    'Rescue must never place player in WATER'
  );
  // Either items weren't lost OR a satchel holds the dropped items
  const woodInSatchel = s.world.droppedSatchels.reduce((sum, st) => sum + (st.items[RESOURCE.WOOD] || 0), 0);
  assert.equal(
    s.inventory[RESOURCE.WOOD] + woodInSatchel,
    8,
    'Dungeon rescue must not silently delete wood without dropping a satchel'
  );
});

test('Weather resets STARFALL when night ends and dawn maps to dawn phase', () => {
  assert.equal(getDayPhase(0.19), 'dawn', 'timeOfDay 0.19 should be dawn, not dusk');
  assert.equal(getDayPhase(0.5), 'day');
  assert.equal(getDayPhase(0.74), 'dusk');
  assert.equal(getDayPhase(0.95), 'night');

  const s = createGameState({ seed: 'weather-reset-1' });
  s.timeOfDay = 0.25; // daytime
  s.weather.type = WEATHER_TYPES.STARFALL;
  s.weather.timer = 40;
  s.weather.starfalls.push({ id: 'sf-1', x: 100, y: 100, fallProgress: 1, pulse: 0 });
  stepOverworld(s, 1 / 60, {}, []);
  assert.equal(s.weather.type, WEATHER_TYPES.CALM, 'STARFALL must reset to CALM when night ends');
  assert.equal(s.weather.starfalls.length, 0);
});

test('Auto-gather/enter are deliberate and exited cave stays locked until walking away', () => {
  const state = createGameState({ seed: 'lock-test' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  enterDungeonInstant(state, ent, []);
  exitDungeonInstant(state, []);

  assert.ok(state.player.autoExitLock, 'Expected autoExitLock right after exiting');
  const eventsStay = [];
  for (let i = 0; i < 300; i++) stepOverworld(state, 1 / 60, {}, eventsStay);
  assert.ok(!eventsStay.some((e) => e.type === 'auto_interact' && e.kind === 'entrance'));

  state.player.x = (ent.tx + 0.5) * OW_TILE + OW_PLAYER.REENTER_CLEAR_DIST + 8;
  state.player.y = (ent.ty + 0.5) * OW_TILE;
  stepOverworld(state, 1 / 60, {}, []);
  assert.equal(state.player.autoExitLock, null);

  state.player.x = (ent.tx + 0.5) * OW_TILE;
  state.player.y = (ent.ty + 1.1) * OW_TILE;
  const eventsEarly = [];
  for (let i = 0; i < 54; i++) stepOverworld(state, 1 / 60, {}, eventsEarly);
  assert.ok(!eventsEarly.some((e) => e.type === 'auto_interact' && e.kind === 'entrance'));

  const eventsFull = [];
  for (let i = 0; i < 50; i++) stepOverworld(state, 1 / 60, {}, eventsFull);
  assert.ok(eventsFull.some((e) => e.type === 'auto_interact' && e.kind === 'entrance'));
});

test('Depleted resource nodes regrow after RESOURCE_REGROW_SEC', () => {
  const state = createGameState({ seed: 'regrow-fast-1' });
  const node = state.world.nodes.find((n) => !n.depleted);
  assert.ok(node);
  node.depleted = true;
  node.regrowTimer = 0.5;
  state.world.depletedNodes.add(node);
  stepOverworld(state, 0.3, {}, []);
  assert.equal(node.depleted, true);
  stepOverworld(state, 0.3, {}, []);
  assert.equal(node.depleted, false);
  assert.equal(state.world.depletedNodes.has(node), false);
  assert.ok(SURVIVAL.RESOURCE_REGROW_SEC > 0);
});
