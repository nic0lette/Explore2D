import assert from 'node:assert/strict';
import {
  createGameState,
  deserializeState,
  serializeState
} from '../src/core/gameState.ts';
import { generateIsland, ISLAND_ORDER } from '../src/core/islands.ts';
import { bfsReachable, tileIndex } from '../src/core/worldGen.ts';
import { SAVE_VERSION, parseSavePayload } from '../src/core/saveSchema.ts';
import {
  advanceDialogueSession,
  getAvailableChoices,
  getUnreadJournalCount,
  markAllJournalRead,
  markJournalEntryRead,
  startDialogueSession,
  syncStoryProgressFromEvents
} from '../src/core/storyEngine.ts';
import { DIALOGUES } from '../src/data/story.ts';
import { RESOURCE } from '../src/core/constants.ts';

let passed = 0;
function test(name, fn) {
  fn();
  console.log(`  PASS  ${name}`);
  passed++;
}

console.log('Running story, NPC, journal & save schema tests...');

test('parseSavePayload enforces SAVE_VERSION and defaults missing additive story fields', () => {
  const valid = { version: SAVE_VERSION, seed: 'proto-hearth-42', mode: 'cozy', day: 2 };
  const parsed = parseSavePayload(valid);
  assert.ok(parsed, 'Expected current SAVE_VERSION payload to pass');
  assert.equal(parsed.version, 1);

  assert.equal(parseSavePayload({ version: 99, seed: 'future-save' }), null, 'Future versions must be rejected');
  assert.equal(parseSavePayload({ version: 2, seed: 'other-version' }), null, 'Mismatched versions must be rejected');
  assert.equal(parseSavePayload({ version: 0, seed: 'zero-save' }), null, 'Version 0 must be rejected');
  assert.equal(parseSavePayload({ version: SAVE_VERSION, seed: '' }), null, 'Empty seed must be rejected');
  assert.equal(parseSavePayload(null), null, 'Null must be rejected');

  // Additive missing story field defaults cleanly to an empty StoryState
  const restored = deserializeState(JSON.stringify(valid));
  assert.ok(restored, 'Expected save without story field to load cleanly');
  assert.deepEqual(restored.story.flags, {});
  assert.deepEqual(restored.story.quests, {});
  assert.deepEqual(restored.story.discoveredEntries, []);
  assert.deepEqual(restored.story.readEntries, []);
  assert.deepEqual(restored.story.seenDialogues, []);
});

test('NPCs and Lore POIs generate deterministically, reachably, and without overlaps across 20 seeds', () => {
  for (let s = 1; s <= 20; s++) {
    const seed = `story-seed-${s}`;
    for (const islandId of ISLAND_ORDER) {
      const worldA = generateIsland(seed, islandId);
      const worldB = generateIsland(seed, islandId);

      assert.ok(worldA.npcs.length === 1, `Expected 1 NPC on ${islandId}`);
      assert.ok(worldA.lorePois.length >= 1, `Expected >=1 Lore POI on ${islandId}`);
      assert.deepEqual(
        worldA.npcs.map((n) => [n.id, n.tx, n.ty]),
        worldB.npcs.map((n) => [n.id, n.tx, n.ty]),
        'NPC placement must be deterministic'
      );
      assert.deepEqual(
        worldA.lorePois.map((p) => [p.id, p.tx, p.ty]),
        worldB.lorePois.map((p) => [p.id, p.tx, p.ty]),
        'Lore POI placement must be deterministic'
      );

      const reach = bfsReachable(worldA.tiles, worldA.bridgeTiles, worldA.spawn.tx, worldA.spawn.ty, {}, worldA.size);
      const allPts = [...worldA.npcs, ...worldA.lorePois];
      for (const pt of allPts) {
        assert.equal(reach[tileIndex(pt.tx, pt.ty, worldA.size)], 1, `${pt.id} on ${islandId} (${seed}) must be BFS-reachable`);
        assert.ok(
          !worldA.entrances.some((e) => e.tx === pt.tx && e.ty === pt.ty),
          `${pt.id} must not overlap cave entrance`
        );
        assert.ok(
          !worldA.portals.some((p) => p.tx === pt.tx && p.ty === pt.ty),
          `${pt.id} must not overlap portal`
        );
      }
    }
  }
});

test('Rowan dialogue branches, grants one-time supplies, starts quest, and updates journal unread count', () => {
  const state = createGameState({ seed: 'dialogue-test-1' });
  const startWood = state.inventory[RESOURCE.WOOD];
  const startBerry = state.inventory[RESOURCE.BERRY];
  const evs = [];

  // First meeting with Rowan
  let session = startDialogueSession(state, 'dlg-rowan', 'npc', 'npc-rowan', '#f5ba52', evs);
  assert.ok(session, 'Expected active dialogue session');
  assert.equal(session.nodeId, 'intro');
  assert.equal(state.story.flags.met_rowan, true);
  assert.equal(state.story.quests['quest-echoes']?.status, 'active');
  assert.ok(state.story.discoveredEntries.includes('entry-sleeping-lanterns'));
  assert.equal(getUnreadJournalCount(state), 1);

  const introChoices = getAvailableChoices(state, DIALOGUES['dlg-rowan'].nodes[session.nodeId]);
  assert.ok(introChoices.some((c) => c.id === 'accept_supplies'), 'Expected one-time supply choice on first talk');

  // Accept supplies
  const next = advanceDialogueSession(state, session, 'accept_supplies', evs);
  assert.ok(next && next.nodeId === 'supplies');
  assert.equal(state.story.flags.rowan_gift_given, true);
  assert.equal(state.inventory[RESOURCE.WOOD], startWood + 2);
  assert.equal(state.inventory[RESOURCE.BERRY], startBerry + 2);

  // Returning to Rowan should NOT offer supplies a second time
  const returnSession = startDialogueSession(state, 'dlg-rowan', 'npc', 'npc-rowan', '#f5ba52', []);
  assert.equal(returnSession.nodeId, 'return');
  const returnChoices = getAvailableChoices(state, DIALOGUES['dlg-rowan'].nodes[returnSession.nodeId]);
  assert.ok(!returnChoices.some((c) => c.id === 'accept_supplies'), 'Supply gift must be one-time only');

  // Sunstone branch overrides greeting
  state.hasSunstone = true;
  const sunSession = startDialogueSession(state, 'dlg-rowan', 'npc', 'npc-rowan', '#f5ba52', []);
  assert.equal(sunSession.nodeId, 'sunstone');
  assert.equal(state.story.flags.rowan_celebrated_sunstone, true);

  // Read tracking
  assert.equal(markJournalEntryRead(state, 'entry-sleeping-lanterns'), true);
  assert.equal(getUnreadJournalCount(state), 0);
  assert.equal(markJournalEntryRead(state, 'entry-sleeping-lanterns'), false);
});

test('Story progress syncs automatically from game events and round-trips through v2 saves', () => {
  const state = createGameState({ seed: 'event-story-test' });
  const startEvs = [];
  startDialogueSession(state, 'dlg-rowan', 'npc', 'npc-rowan', '#f5ba52', startEvs);
  startDialogueSession(state, 'dlg-talia', 'npc', 'npc-talia', '#f0a83f', startEvs);
  startDialogueSession(state, 'dlg-soren', 'npc', 'npc-soren', '#86c8ff', startEvs);

  const syntheticEvents = [
    { type: 'enter_dungeon', entrance: state.world.entrances[0], dungeon: null, style: 'drift', isMasteryRun: false },
    { type: 'shrine_complete', shrineId: 'sh-1', reward: {}, x: 100, y: 100 },
    { type: 'portal_repaired', portal: state.world.portals[0], targetIslandId: 'amber_atoll', x: 120, y: 120 },
    { type: 'relic', entranceId: 't4-1', tier: 4, reward: RESOURCE.SUNSTONE, rewardCount: 1, isMasteryRun: false, stars: 3, peakCombo: 40, motesCollected: 10, totalMotes: 10, cachesOpened: 2, totalCaches: 2, isNewBest: true, masteryBonus: false, x: 200, y: 200 }
  ];
  const unlocked = syncStoryProgressFromEvents(state, syntheticEvents);
  assert.ok(unlocked.some((e) => e.type === 'journal_unlock' && e.entryId === 'entry-drifting-caverns'));
  assert.ok(unlocked.some((e) => e.type === 'journal_unlock' && e.entryId === 'entry-chime-shrines'));
  assert.ok(unlocked.some((e) => e.type === 'journal_unlock' && e.entryId === 'entry-sea-chart'));
  assert.ok(unlocked.some((e) => e.type === 'journal_unlock' && e.entryId === 'entry-sunstone-awakened'));
  assert.equal(state.story.quests['quest-echoes'].status, 'completed');
  assert.equal(state.story.quests['quest-skyward-beacon'].status, 'completed');

  // Amber stele POI completes quest-amber-archive
  startDialogueSession(state, 'dlg-poi-amber-stele', 'lore', 'poi-amber-stele', '#f5ba52', []);
  assert.equal(state.story.quests['quest-amber-archive'].status, 'completed');
  assert.ok(state.story.discoveredEntries.includes('entry-amber-tides'));

  // Serialize & restore preserves full story state
  const raw = serializeState(state);
  const parsed = JSON.parse(raw);
  assert.equal(parsed.version, SAVE_VERSION);
  const restored = deserializeState(raw);
  assert.ok(restored);
  assert.deepEqual(restored.story.flags, state.story.flags);
  assert.deepEqual(restored.story.quests, state.story.quests);
  assert.deepEqual(restored.story.discoveredEntries, state.story.discoveredEntries);

  markAllJournalRead(restored);
  assert.equal(getUnreadJournalCount(restored), 0);
});

console.log(`\nAll ${passed} story & save schema tests passed!`);
