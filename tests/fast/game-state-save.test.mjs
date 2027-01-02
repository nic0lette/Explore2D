import assert from 'node:assert/strict';
import test from 'node:test';
import { BIOME, OW_TILE, RESOURCE, STRUCTURE, WEATHER_TYPES } from '../../src/core/constants.ts';
import {
  craftRecipe,
  createGameState,
  deserializeState,
  enterDungeonInstant,
  exitDungeonInstant,
  repairPortal,
  serializeState,
  stepGame,
  travelToIsland,
  triggerAction,
  upgradeHearth
} from '../../src/core/gameState.ts';
import { parseSavePayload, sanitizeStoryState } from '../../src/core/saveSchema.ts';
import { tileIndex } from '../../src/core/worldGen.ts';
import { JOURNAL_ENTRY_BY_ID } from '../../src/data/story.ts';

test('travelToIsland Hearth Isle -> Rime Crag spawns at repaired arrival-rime portal and resets weather', () => {
  const s = createGameState({ seed: 'travel-rime-1' });
  s.unlockedIslands.add('rime_crag');
  s.weather.type = WEATHER_TYPES.FIREFLIES;
  s.player.hopActive = true;
  s.player.dashTimer = 0.2;

  const res = travelToIsland(s, 'rime_crag', [], { instant: true });
  assert.equal(res.ok, true);
  assert.equal(s.weather.type, WEATHER_TYPES.CALM, 'Weather must reset on island travel');
  assert.equal(s.player.hopActive, false, 'hopActive must reset on island travel');
  assert.equal(s.player.dashTimer, 0, 'dashTimer must reset on island travel');

  const arrival = s.world.portals.find((p) => p.id === 'arrival-rime');
  assert.ok(arrival);
  const d = Math.hypot(s.player.x / OW_TILE - (arrival.tx + 0.5), s.player.y / OW_TILE - (arrival.ty + 1.45));
  assert.ok(d < 3, `Expected player near arrival-rime, got distance ${d.toFixed(1)} tiles`);
});

test('craftRecipe and upgradeHearth enforce scene === overworld', () => {
  const s = createGameState({ seed: 'cave-craft-guard' });
  s.inventory[RESOURCE.WOOD] = 50;
  s.inventory[RESOURCE.STONE] = 50;
  s.inventory[RESOURCE.BERRY] = 50;
  s.inventory[RESOURCE.AMBER_SHARD] = 10;
  const ent = s.world.entrances.find((e) => e.tier === 1);
  enterDungeonInstant(s, ent, []);

  assert.equal(craftRecipe(s, 'warm_treat', []).ok, false, 'Must not cook inside a dungeon');
  assert.equal(
    craftRecipe(s, 'campfire', []).ok,
    false,
    'Must not start structure placement inside a dungeon'
  );
  assert.equal(upgradeHearth(s, []).ok, false, 'Must not upgrade Hearth inside a dungeon');
});

test('waystone warp and dungeon exit reset transient motion and never trap player in water', () => {
  const s = createGameState({ seed: 'safe-warp-1' });
  const w = s.world;
  const wsTx = w.spawn.tx + 6;
  const wsTy = w.spawn.ty;
  w.tiles[tileIndex(wsTx, wsTy, w.size)] = BIOME.MEADOW;
  w.tiles[tileIndex(wsTx, wsTy + 1, w.size)] = BIOME.WATER;
  w.structures.push({ id: 'ws-1', type: STRUCTURE.WAYSTONE, tx: wsTx, ty: wsTy, placedAt: 1 });
  s.hearthLevel = 3;
  s.player.hopActive = true;
  s.player.dashTimer = 0.2;
  s.player.x = (w.spawn.tx + 0.5) * OW_TILE;
  s.player.y = (w.spawn.ty + 0.5) * OW_TILE;
  s.interactable = {
    kind: 'hearth_warp',
    id: 'hearth-spawn',
    labelKey: 'action.warp',
    tx: w.spawn.tx,
    ty: w.spawn.ty,
    x: s.player.x,
    y: s.player.y
  };

  triggerAction(s, []);
  assert.equal(s.player.hopActive, false);
  assert.equal(s.player.dashTimer, 0);
  const tx = Math.floor(s.player.x / OW_TILE);
  const ty = Math.floor(s.player.y / OW_TILE);
  assert.notEqual(w.tiles[tileIndex(tx, ty, w.size)], BIOME.WATER, 'Warp must never place player in WATER');

  const ent = w.entrances[0];
  enterDungeonInstant(s, ent, []);
  s.player.hopActive = true;
  exitDungeonInstant(s, []);
  assert.equal(s.player.hopActive, false);
});

test('deserializeState and sanitizeStoryState reject prototype keys, cap worldSize, and sanitize corrupt fields', () => {
  // 1. sanitizeStoryState prototype pollution + stale entry filtering
  const rawStory = JSON.parse(
    '{"flags":{"ok":true},"quests":{"__proto__":{"polluted":true},"quest-echoes":{"id":"quest-echoes","status":"active","stepIndex":99}},"discoveredEntries":["entry-sleeping-lanterns","stale-ghost-entry"],"readEntries":["stale-ghost-entry","entry-chime-shrines"]}'
  );
  const cleanStory = sanitizeStoryState(rawStory);
  assert.equal({}.polluted, undefined, 'Object.prototype must not be polluted');
  assert.equal(Object.hasOwn(cleanStory.quests, '__proto__'), false);
  assert.equal(
    cleanStory.discoveredEntries.every((id) => Boolean(JOURNAL_ENTRY_BY_ID[id])),
    true,
    'Stale journal entries must be filtered out'
  );
  assert.equal(
    cleanStory.readEntries.every((id) => cleanStory.discoveredEntries.includes(id)),
    true,
    'readEntries must be a subset of discoveredEntries'
  );

  // 2. deserializeState security & bounds checks
  const base = JSON.parse(serializeState(createGameState({ seed: 'sec-save-1' })));
  base.currentIslandId = 'toString';
  base.unlockedIslands = ['constructor', 'hearth_isle'];
  base.worldSize = 100000;
  base.timeOfDay = 99;
  base.warmth = -50;
  base.energy = 9999;
  base.day = -3;
  base.caveMastery = {
    't1-1': {
      stars: '3',
      bestTime: null,
      bestMotes: '5',
      totalMotes: 10,
      bestCombo: 4,
      bestCaches: 0,
      totalCaches: 2,
      clears: 1
    }
  };
  base.islandDeltas = {
    hearth_isle: {
      placedStructures: [null, { id: 'bad' }],
      droppedSatchels: [{ id: 's1', x: 10, y: 10, items: null }],
      discoveredB64: '!!!NOT_BASE64!!!'
    }
  };
  const restored = deserializeState(JSON.stringify(base));
  assert.ok(restored, 'Save with recoverable corrupt subfields should still deserialize safely');
  assert.equal(restored.currentIslandId, 'hearth_isle');
  assert.equal(restored.unlockedIslands.has('constructor'), false);
  assert.ok(restored.world.size <= 256, `worldSize must be capped <= 256, got ${restored.world.size}`);
  assert.ok(restored.timeOfDay >= 0 && restored.timeOfDay < 1);
  assert.ok(restored.warmth >= 0 && restored.warmth <= 100);
  assert.ok(restored.energy >= 0 && restored.energy <= 100);
  assert.ok(restored.day >= 1);
  assert.equal(typeof restored.caveMastery['t1-1'].stars, 'number');
  assert.equal(typeof restored.caveMastery['t1-1'].bestTime, 'number');
  assert.equal(parseSavePayload({ version: 999, seed: 'x' }), null);
});

test('depleted nodes, wisp respawn timers, and weather persist across save/reload and island travel', () => {
  const s = createGameState({ seed: 'persist-delta-1' });
  const node = s.world.nodes.find((n) => !n.depleted);
  assert.ok(node);
  node.depleted = true;
  node.regrowTimer = 42.5;
  s.world.depletedNodes.add(node);

  const wisp = s.world.wisps[0];
  assert.ok(wisp);
  wisp.respawnTimer = 33.0;

  s.weather.type = WEATHER_TYPES.BREEZE;
  s.weather.timer = 19.5;

  const restored = deserializeState(serializeState(s));
  assert.ok(restored);
  const rNode = restored.world.nodes.find((n) => n.id === node.id);
  assert.equal(rNode?.depleted, true, 'Depleted node must persist across reload');
  assert.ok(Math.abs((rNode?.regrowTimer ?? 0) - 42.5) < 0.2);
  const rWisp = restored.world.wisps.find((w) => w.id === wisp.id);
  assert.ok((rWisp?.respawnTimer ?? 0) > 30, 'Wisp respawn timer must persist across reload');
  assert.equal(restored.weather.type, WEATHER_TYPES.BREEZE, 'Active weather must persist across reload');

  // Island hop round-trip preserves depleted node state
  s.unlockedIslands.add('amber_atoll');
  travelToIsland(s, 'amber_atoll', [], { instant: true });
  travelToIsland(s, 'hearth_isle', [], { instant: true });
  const backNode = s.world.nodes.find((n) => n.id === node.id);
  assert.equal(backNode?.depleted, true, 'Depleted node must persist across island hop');
});

test('portal repair, craft error paths, and Hearth upgrade validation', () => {
  const s = createGameState({ seed: 'craft-errors-1' });
  assert.equal(craftRecipe(s, 'nonexistent', []).ok, false);
  assert.equal(craftRecipe(s, 'lantern', []).ok, false);
  s.gear.lantern = true;
  assert.equal(craftRecipe(s, 'lantern', []).ok, false);

  const portal = s.world.portals.find((p) => p.id === 'portal-amber');
  assert.ok(portal);
  assert.equal(repairPortal(s, portal, []).ok, false);
  Object.assign(s.inventory, portal.cost);
  assert.equal(repairPortal(s, portal, []).ok, true);
  assert.equal(s.unlockedIslands.has('amber_atoll'), true);
});

test('stepGame handles input.actionPressed for NPC dialogue and lore POIs and ignores it when paused', () => {
  const s = createGameState({ seed: 'action-press-1' });
  const npc = s.world.npcs[0];
  assert.ok(npc, 'expected Rowan NPC');
  s.player.x = (npc.tx + 0.5) * OW_TILE;
  s.player.y = (npc.ty + 0.5) * OW_TILE;

  // Paused state must ignore actionPressed
  s.paused = true;
  const pausedEvs = stepGame(s, 1 / 60, { actionPressed: true });
  assert.equal(
    pausedEvs.some((e) => e.type === 'open_dialogue'),
    false,
    'stepGame must not trigger action while paused'
  );

  // Unpaused state must open dialogue with NPC
  s.paused = false;
  const npcEvs = stepGame(s, 1 / 60, { actionPressed: true });
  assert.ok(
    npcEvs.some((e) => e.type === 'open_dialogue' && e.sourceKind === 'npc' && e.sourceId === npc.id),
    `Expected open_dialogue for ${npc.id}, got ${JSON.stringify(npcEvs)}`
  );

  // Lore inscription reading via actionPressed
  const poi = s.world.lorePois[0];
  assert.ok(poi, 'expected lore POI');
  s.player.x = (poi.tx + 0.5) * OW_TILE;
  s.player.y = (poi.ty + 0.5) * OW_TILE;
  const loreEvs = stepGame(s, 1 / 60, { actionPressed: true });
  assert.ok(
    loreEvs.some((e) => e.type === 'open_dialogue' && e.sourceKind === 'lore' && e.sourceId === poi.id),
    `Expected open_dialogue for ${poi.id}, got ${JSON.stringify(loreEvs)}`
  );
});
