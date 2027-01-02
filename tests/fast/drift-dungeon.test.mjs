import assert from 'node:assert/strict';
import test from 'node:test';
import { DRIFT_TUNING } from '../../src/core/constants.ts';
import { generateDriftCave, stepDriftCave } from '../../src/core/driftDungeon.ts';
import { createGameState, enterDungeonInstant } from '../../src/core/gameState.ts';

test('Drift spore pad contact triggers exactly 1 bounce across 30/60/120Hz (no multi-trigger exploit)', () => {
  for (const hz of [30, 60, 120]) {
    const state = createGameState({ seed: `spore-${hz}` });
    const cave = generateDriftCave(state.seed, 't1-1', 1);
    cave.islands = [];
    cave.currents = [];
    cave.wisps = [];
    cave.hoops = [];
    cave.chimes = [];
    const sp = {
      id: 'sp-test',
      x: 310,
      y: 300,
      r: 22,
      pulse: 0,
      luminous: false,
      bounceCd: 0
    };
    cave.spores = [sp];
    cave.player.x = 310;
    cave.player.y = 285; // overlapping top of spore
    cave.player.vx = 0;
    cave.player.vy = 120;
    state.activeDungeon = cave;
    state.scene = 'dungeon';

    const events = [];
    const dt = 1 / hz;
    const ticks = Math.round(hz * 0.25);
    for (let i = 0; i < ticks; i++) {
      stepDriftCave(state, dt, { moveX: 0, moveY: 0 }, events);
    }
    const bounces = events.filter((e) => e.type === 'spore_bounce').length;
    assert.equal(bounces, 1, `Expected 1 spore bounce at ${hz}Hz over 0.25s, got ${bounces}`);
  }
});

test('Harmony Bell never overlaps any solid rock island across 30 T3/T4 caves', () => {
  for (let s = 1; s <= 15; s++) {
    for (const tier of [3, 4]) {
      const cave = generateDriftCave(`bell-check-${s}`, `t${tier}-1`, tier);
      if (!cave.harmonyBell) continue;
      const b = cave.harmonyBell;
      for (const isl of cave.islands) {
        const d = Math.hypot(isl.x - b.x, isl.y - b.y);
        assert.ok(
          d >= isl.r + b.r,
          `seed=${s} tier=${tier}: harmonyBell overlaps island (d=${d.toFixed(1)} < ${(isl.r + b.r).toFixed(1)})`
        );
      }
    }
  }
});

test('caveMastery.totalMotes never drops below bestMotes across Mastery Runs or bud blooms', () => {
  const state = createGameState({ seed: 'mastery-motes-1' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  assert.ok(ent);

  // First run: high mote count (e.g. from blooming buds)
  enterDungeonInstant(state, ent, []);
  const c1 = state.activeDungeon;
  c1.gates[0].open = true;
  c1.gates[0].alpha = 0;
  c1.player.motesCollected = 25;
  c1.player.totalMotes = 30;
  c1.player.x = c1.relicPos.x;
  c1.player.y = c1.relicPos.y;
  stepDriftCave(state, 1 / 60, {}, []);

  // Second run: fewer motes collected & fewer totalMotes in cave
  enterDungeonInstant(state, ent, []);
  const c2 = state.activeDungeon;
  c2.gates[0].open = true;
  c2.gates[0].alpha = 0;
  c2.player.motesCollected = 10;
  c2.player.totalMotes = 18;
  c2.player.x = c2.relicPos.x;
  c2.player.y = c2.relicPos.y;
  stepDriftCave(state, 1 / 60, {}, []);

  const rec = state.caveMastery[ent.id];
  assert.ok(rec);
  assert.ok(
    rec.bestMotes <= rec.totalMotes,
    `Expected bestMotes <= totalMotes, got ${rec.bestMotes}/${rec.totalMotes}`
  );
});

test('stepDriftCave decays state.buffs and supports non-mutating tuning override', () => {
  const state = createGameState({ seed: 'drift-buffs-1' });
  const ent = state.world.entrances.find((e) => e.tier === 1);
  enterDungeonInstant(state, ent, []);
  state.buffs.tailwind = 5.0;
  const origSurge = DRIFT_TUNING.SURGE_THRESHOLD;

  stepDriftCave(state, 0.5, {}, [], { SURGE_THRESHOLD: 2 });
  assert.ok(
    state.buffs.tailwind < 5.0,
    `Expected tailwind buff to decay in cave, got ${state.buffs.tailwind}`
  );
  assert.equal(DRIFT_TUNING.SURGE_THRESHOLD, origSurge, 'DRIFT_TUNING global must never be mutated');
});

test('Drift cave uses bottom-only exit, gravity progression, and non-softlocking gate bounce', () => {
  const makeRun = (gear = {}) => {
    const s = createGameState({ seed: 'drift-prog' });
    Object.assign(s.gear, gear);
    const ent = s.world.entrances.find((e) => e.tier === 1);
    enterDungeonInstant(s, ent, []);
    s.activeDungeon.currents = [];
    s.activeDungeon.islands = [];
    s.activeDungeon.spores = [];
    return s;
  };

  const baseFall = makeRun();
  const cloakFall = makeRun({ cloak: true });
  const gliderFall = makeRun({ glider: true });
  for (let i = 0; i < 60; i++) {
    stepDriftCave(baseFall, 1 / 60, {}, []);
    stepDriftCave(cloakFall, 1 / 60, {}, []);
    stepDriftCave(gliderFall, 1 / 60, {}, []);
  }
  const dyBase = baseFall.activeDungeon.player.y - baseFall.activeDungeon.spawn.y;
  const dyCloak = cloakFall.activeDungeon.player.y - cloakFall.activeDungeon.spawn.y;
  const dyGlider = gliderFall.activeDungeon.player.y - gliderFall.activeDungeon.spawn.y;
  assert.ok(dyBase > dyCloak + 20);
  assert.ok(dyCloak > dyGlider + 20);

  const bounceRun = makeRun();
  const bc = bounceRun.activeDungeon;
  const g = bc.gates[0];
  bc.player.x = g.bellX;
  bc.player.y = g.y - 5;
  bc.player.vy = 180;
  let minY = bc.player.y;
  for (let i = 0; i < 90; i++) {
    stepDriftCave(bounceRun, 1 / 60, {}, []);
    minY = Math.min(minY, bc.player.y);
  }
  assert.ok(minY <= g.bellY + 20);
});

test('Drift combo milestone bonus resources are capped per run (no infinite farm)', () => {
  const state = createGameState({ seed: 'combo-cap-1' });
  const cave = generateDriftCave(state.seed, 't3-1', 3);
  cave.islands = [];
  cave.currents = [];
  cave.wisps = [];
  cave.spores = [];
  cave.hoops = [];
  cave.chimes = [];
  state.activeDungeon = cave;
  state.scene = 'dungeon';
  state.gear.wall_gloves = true;
  state.inventory.crystal = 0;

  // Trigger 40 consecutive wall-kicks (would be 8 uncapped milestones)
  const events = [];
  for (let i = 0; i < 40; i++) {
    cave.player.x = 34;
    cave.player.y = 300;
    cave.player.vx = -60;
    cave.player.wallKickCd = 0;
    stepDriftCave(state, 1 / 60, { moveX: -1 }, events);
  }
  const bonusPickups = events.filter((e) => e.type === 'pickup' && e.bonus);
  assert.ok(
    bonusPickups.length <= DRIFT_TUNING.MAX_COMBO_REWARDS,
    `Expected <= ${DRIFT_TUNING.MAX_COMBO_REWARDS} combo milestone bonuses per run, got ${bonusPickups.length}`
  );
});
