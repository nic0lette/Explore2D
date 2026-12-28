import assert from 'node:assert/strict';
import { DT, DG_TILE, DG_PHYS } from '../src/core/constants.js';
import { createGameState } from '../src/core/gameState.js';
import { createDungeonPlayer, stepDungeon } from '../src/core/dungeonSim.js';

function makeTestDungeon(w = 24, h = 14) {
  const tiles = new Uint8Array(w * h);
  tiles.fill(DT.EMPTY);
  // Floor at y = h - 2
  for (let x = 0; x < w; x++) {
    tiles[(h - 1) * w + x] = DT.SOLID;
    tiles[(h - 2) * w + x] = DT.SOLID;
    tiles[0 * w + x] = DT.SOLID;
  }
  for (let y = 0; y < h; y++) {
    tiles[y * w + 0] = DT.SOLID;
    tiles[y * w + (w - 1)] = DT.SOLID;
  }
  return {
    id: 'test-dg',
    worldSeed: 'test',
    entranceId: 'test',
    tier: 1,
    width: w,
    height: h,
    tiles,
    spawn: { tx: 3, ty: h - 3 },
    exitPos: { tx: 2, ty: h - 3 },
    vaultPortal: { tx: w - 3, ty: h - 3 },
    relicPos: { tx: w - 4, ty: h - 3 },
    relicCollected: false,
    switches: [],
    gates: [],
    checkpoints: [{ id: 'cp-1', tx: 3, ty: h - 3, activated: true }],
    activeCheckpoint: { tx: 3, ty: h - 3 },
    darkZones: [],
    motes: [],
    crumbleState: new Map(),
    bounceAnim: new Map()
  };
}

function setupSim(dg, gear = {}, mode = 'cozy') {
  const state = createGameState({ seed: 'test-phys', mode });
  state.scene = 'dungeon';
  state.gear = { ...state.gear, ...gear };
  state.activeDungeon = dg;
  state.dgPlayer = createDungeonPlayer(dg);
  return state;
}

function runSteps(state, count, inputFn) {
  const allEvents = [];
  for (let i = 0; i < count; i++) {
    const inp = typeof inputFn === 'function' ? inputFn(i) : inputFn;
    stepDungeon(state, DG_PHYS.FIXED_DT, inp, allEvents);
  }
  return allEvents;
}

let passed = 0;
function test(name, fn) {
  fn();
  console.log(`  PASS  ${name}`);
  passed++;
}

console.log('Running dungeon physics & mechanics tests...');

test('Variable jump height (short tap vs full hold)', () => {
  const dg1 = makeTestDungeon();
  const s1 = setupSim(dg1);
  let minShortY = s1.dgPlayer.y;
  runSteps(s1, 45, (i) => {
    const ev = { jumpPressed: i === 2, jumpHeld: i >= 2 && i < 6, jumpReleased: i === 6 };
    minShortY = Math.min(minShortY, s1.dgPlayer.y);
    return ev;
  });

  const dg2 = makeTestDungeon();
  const s2 = setupSim(dg2);
  let minFullY = s2.dgPlayer.y;
  runSteps(s2, 45, (i) => {
    const ev = { jumpPressed: i === 2, jumpHeld: i >= 2 && i < 35, jumpReleased: i === 35 };
    minFullY = Math.min(minFullY, s2.dgPlayer.y);
    return ev;
  });

  const shortRise = (dg1.spawn.ty + 1) * DG_TILE - DG_PHYS.PLAYER_H - minShortY;
  const fullRise = (dg2.spawn.ty + 1) * DG_TILE - DG_PHYS.PLAYER_H - minFullY;
  assert.ok(fullRise > shortRise + 18, `Expected full jump (${fullRise.toFixed(1)}) > short (${shortRise.toFixed(1)}) + 18px`);
  assert.ok(fullRise >= 65 && fullRise <= 90, `Full jump height ${fullRise.toFixed(1)}px out of expected range`);
});

test('Coyote time allows jump shortly after walking off ledge', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  // Carve a pit from tx=6..12
  for (let x = 6; x <= 12; x++) {
    dg.tiles[yFloor * dg.width + x] = DT.EMPTY;
  }
  const s = setupSim(dg);
  s.dgPlayer.x = 6 * DG_TILE - 2;
  runSteps(s, 1, {}); // settle grounded on edge of tile 5
  assert.equal(s.dgPlayer.grounded, true, 'Player should start grounded');
  runSteps(s, 3, { moveX: 1 }); // step off edge into air
  assert.equal(s.dgPlayer.grounded, false, 'Player should be airborne after stepping off');
  const events = runSteps(s, 3, (i) => ({ moveX: 1, jumpPressed: i === 0, jumpHeld: true }));
  assert.ok(events.some((e) => e.type === 'jump'), 'Expected coyote jump to trigger');
});

test('Jump buffer fires jump on landing frame', () => {
  const dg = makeTestDungeon();
  const s = setupSim(dg);
  // Drop player slightly above floor
  s.dgPlayer.y -= 18;
  s.dgPlayer.vy = 160;
  s.dgPlayer.grounded = false;
  const events = runSteps(s, 14, (i) => ({ jumpPressed: i === 0, jumpHeld: true }));
  assert.ok(events.some((e) => e.type === 'jump'), 'Expected buffered jump on landing');
});

test('Bounce mushroom launches player significantly higher than normal jump', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  dg.tiles[yFloor * dg.width + 5] = DT.BOUNCE;
  const s = setupSim(dg);
  s.dgPlayer.x = 5 * DG_TILE + 6;
  s.dgPlayer.y = (yFloor - 1.5) * DG_TILE;
  s.dgPlayer.vy = 120;
  let minY = s.dgPlayer.y;
  const events = runSteps(s, 55, () => {
    minY = Math.min(minY, s.dgPlayer.y);
    return { jumpHeld: true };
  });
  const bounceRise = yFloor * DG_TILE - DG_PHYS.PLAYER_H - minY;
  assert.ok(events.some((e) => e.type === 'bounce'), 'Expected bounce event');
  assert.ok(bounceRise > 125, `Expected bounce rise > 125px, got ${bounceRise.toFixed(1)}px`);
});

test('Crumbling ledge shakes, breaks, and respawns', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  dg.tiles[(yFloor - 2) * dg.width + 5] = DT.CRUMBLE;
  const s = setupSim(dg);
  s.dgPlayer.x = 5 * DG_TILE + 6;
  s.dgPlayer.y = (yFloor - 2) * DG_TILE - s.dgPlayer.h;
  s.dgPlayer.grounded = true;
  const events = runSteps(s, Math.ceil((DG_PHYS.CRUMBLE_TIME + DG_PHYS.CRUMBLE_RESPAWN + 0.5) / DG_PHYS.FIXED_DT), () => ({}));
  assert.ok(events.some((e) => e.type === 'crumble_start'), 'Expected crumble_start');
  assert.ok(events.some((e) => e.type === 'crumble_break'), 'Expected crumble_break');
  assert.ok(events.some((e) => e.type === 'crumble_respawn'), 'Expected crumble_respawn');
});

test('Switch permanently unlocks linked gate', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  dg.tiles[(yFloor - 1) * dg.width + 5] = DT.SWITCH;
  dg.switches.push({ id: 'sw-1', tx: 5, ty: yFloor - 1, gateIds: ['g-1'], pressed: false });
  for (let y = yFloor - 4; y < yFloor; y++) {
    dg.tiles[y * dg.width + 9] = DT.GATE;
  }
  dg.gates.push({ id: 'g-1', tx: 9, ty: yFloor - 4, height: 4, switchId: 'sw-1', open: false });

  const s = setupSim(dg);
  const events = runSteps(s, 140, { moveX: 1 });
  assert.ok(events.some((e) => e.type === 'switch'), 'Expected switch activation event');
  assert.equal(dg.gates[0].open, true, 'Expected gate to open');
  assert.ok(s.dgPlayer.x > 10 * DG_TILE, `Expected player to walk through opened gate, x=${s.dgPlayer.x}`);
});

test('Wall-jump works with wall_gloves and is disabled without', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  for (let y = yFloor - 7; y <= yFloor; y++) {
    dg.tiles[y * dg.width + 6] = DT.CLIMB_WALL;
  }

  const sNoGloves = setupSim(dg, { wall_gloves: false });
  sNoGloves.dgPlayer.x = 6 * DG_TILE - sNoGloves.dgPlayer.w - 1;
  sNoGloves.dgPlayer.y = (yFloor - 3) * DG_TILE;
  sNoGloves.dgPlayer.vy = 20;
  const evNo = runSteps(sNoGloves, 10, (i) => ({ moveX: 1, jumpPressed: i === 2, jumpHeld: true }));
  assert.ok(!evNo.some((e) => e.type === 'walljump'), 'Should not wall-jump without wall_gloves');

  const sGloves = setupSim(dg, { wall_gloves: true });
  sGloves.dgPlayer.x = 6 * DG_TILE - sGloves.dgPlayer.w - 1;
  sGloves.dgPlayer.y = (yFloor - 3) * DG_TILE;
  sGloves.dgPlayer.vy = 20;
  const evYes = runSteps(sGloves, 10, (i) => ({ moveX: 1, jumpPressed: i === 2, jumpHeld: true }));
  assert.ok(evYes.some((e) => e.type === 'walljump'), 'Expected wall-jump with wall_gloves');
});

test('Double jump works with spring_boots', () => {
  const dg = makeTestDungeon();
  const s = setupSim(dg, { spring_boots: true });
  const events = runSteps(s, 36, (i) => ({
    jumpPressed: i === 2 || i === 18,
    jumpHeld: i >= 2
  }));
  assert.ok(events.some((e) => e.type === 'jump'), 'Expected first jump');
  assert.ok(events.some((e) => e.type === 'doublejump'), 'Expected double jump');
});

test('Glider rides updraft column upward', () => {
  const dg = makeTestDungeon(20, 18);
  const yFloor = dg.height - 2;
  for (let y = 4; y < yFloor; y++) {
    dg.tiles[y * dg.width + 6] = DT.UPDRAFT;
  }
  const s = setupSim(dg, { glider: true });
  s.dgPlayer.x = 6 * DG_TILE + 6;
  const startY = s.dgPlayer.y;
  runSteps(s, 60, (i) => ({ jumpPressed: i === 1, jumpHeld: true }));
  assert.ok(s.dgPlayer.y < startY - 3 * DG_TILE, `Expected player to rise >=3 tiles in updraft, rose ${(startY - s.dgPlayer.y).toFixed(1)}px`);
});

test('Auto-ledge-mantle snaps feet up onto low step', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  // Place a 1-tile block slightly higher than feet when player is slightly airborne
  dg.tiles[(yFloor - 1) * dg.width + 5] = DT.SOLID;
  const s = setupSim(dg);
  s.dgPlayer.x = 5 * DG_TILE - s.dgPlayer.w - 2;
  s.dgPlayer.y = (yFloor - 1) * DG_TILE - s.dgPlayer.h + 6; // 6px below block top (<= LEDGE_MANTLE_PX=10)
  s.dgPlayer.vy = 10;
  const events = runSteps(s, 8, { moveX: 1 });
  assert.ok(events.some((e) => e.type === 'mantle'), 'Expected auto-ledge-mantle event');
  assert.ok(s.dgPlayer.y <= (yFloor - 1) * DG_TILE - s.dgPlayer.h + 0.5, 'Expected player on top of ledge');
});

test('Soft hazard respawns at checkpoint and drains energy in Cozy mode', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  dg.tiles[(yFloor - 1) * dg.width + 5] = DT.THORN;
  const s = setupSim(dg, {}, 'cozy');
  const startE = s.energy;
  const events = runSteps(s, 80, { moveX: 1 });
  assert.ok(events.some((e) => e.type === 'hazard_respawn'), 'Expected hazard_respawn');
  assert.equal(s.energy < startE, true, 'Expected Cozy energy penalty');
});

test('Explorer mode takes zero energy penalty on hazard', () => {
  const dg = makeTestDungeon();
  const yFloor = dg.height - 2;
  dg.tiles[(yFloor - 1) * dg.width + 5] = DT.THORN;
  const s = setupSim(dg, {}, 'explorer');
  const events = runSteps(s, 80, { moveX: 1 });
  assert.ok(events.some((e) => e.type === 'hazard_respawn'), 'Expected hazard_respawn');
  assert.equal(s.energy, 100, 'Expected Explorer energy untouched');
});

console.log(`\nAll ${passed} physics tests passed!`);
