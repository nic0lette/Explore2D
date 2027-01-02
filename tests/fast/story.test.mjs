import assert from 'node:assert/strict';
import test from 'node:test';
import { RESOURCE } from '../../src/core/constants.ts';
import { createGameState } from '../../src/core/gameState.ts';
import { generateIsland } from '../../src/core/islands.ts';
import {
  advanceDialogueSession,
  hasNpcNewDialogue,
  isLorePoiRead,
  startDialogueSession,
  syncStoryProgressFromEvents
} from '../../src/core/storyEngine.ts';
import { NPC_SPECS, STORY_EVENT_TRIGGERS } from '../../src/data/story.ts';
import { formatCaveName } from '../../src/i18n/core.ts';

test('Out-of-order portal repair or Sunstone before meeting Rowan never locks entry-sleeping-lanterns or ! badge', () => {
  // Case A: Repair Amber Atoll portal before talking to Rowan
  const s1 = createGameState({ seed: 'story-ooo-1' });
  s1.unlockedIslands.add('amber_atoll');
  const rowan = s1.world.npcs.find((n) => n.id === 'npc-rowan');
  assert.ok(rowan);
  assert.equal(hasNpcNewDialogue(s1, rowan), true);
  const evs1 = [];
  const sess1 = startDialogueSession(s1, rowan.dialogueId, 'npc', rowan.id, rowan.accent, evs1);
  assert.ok(sess1);
  assert.equal(s1.story.flags.met_rowan, true, 'met_rowan must be set even on portal_lit branch');
  assert.equal(
    s1.story.discoveredEntries.includes('entry-sleeping-lanterns'),
    true,
    'entry-sleeping-lanterns must NEVER be permanently locked'
  );
  assert.equal(hasNpcNewDialogue(s1, rowan), false, 'Rowan ! badge must clear after portal_lit intro');

  // Case B: Claim Sunstone before talking to Rowan
  const s2 = createGameState({ seed: 'story-ooo-2' });
  s2.hasSunstone = true;
  const rowan2 = s2.world.npcs.find((n) => n.id === 'npc-rowan');
  assert.ok(rowan2);
  startDialogueSession(s2, rowan2.dialogueId, 'npc', rowan2.id, rowan2.accent, []);
  assert.equal(s2.story.flags.met_rowan, true, 'met_rowan must be set on sunstone branch');
  assert.equal(s2.story.discoveredEntries.includes('entry-sleeping-lanterns'), true);
  assert.equal(hasNpcNewDialogue(s2, rowan2), false, 'Rowan ! badge must clear after sunstone branch');
});

test('Meeting Talia or Soren after Sunstone sets metFlag and clears ! badge', () => {
  const sAmber = createGameState({ seed: 'story-talia-1', islandId: 'amber_atoll' });
  sAmber.hasSunstone = true;
  const talia = sAmber.world.npcs.find((n) => n.id === 'npc-talia');
  assert.ok(talia);
  startDialogueSession(sAmber, talia.dialogueId, 'npc', talia.id, talia.accent, []);
  assert.equal(sAmber.story.flags.met_talia, true);
  assert.equal(hasNpcNewDialogue(sAmber, talia), false);

  const sRime = createGameState({ seed: 'story-soren-1', islandId: 'rime_crag' });
  sRime.hasSunstone = true;
  const soren = sRime.world.npcs.find((n) => n.id === 'npc-soren');
  assert.ok(soren);
  startDialogueSession(sRime, soren.dialogueId, 'npc', soren.id, soren.accent, []);
  assert.equal(sRime.story.flags.met_soren, true);
  assert.equal(hasNpcNewDialogue(sRime, soren), false);
});

test('completeQuest does not emit phantom Quest Complete events for unstarted quests', () => {
  const s = createGameState({ seed: 'story-phantom-1' });
  // Claim Sunstone without ever speaking to Rowan or Soren
  const evs = syncStoryProgressFromEvents(s, [
    {
      type: 'relic',
      entranceId: 't4-1',
      tier: 4,
      reward: RESOURCE.SUNSTONE,
      rewardCount: 1,
      isMasteryRun: false,
      stars: 2,
      peakCombo: 5,
      motesCollected: 5,
      totalMotes: 10,
      cachesOpened: 0,
      totalCaches: 2,
      isNewBest: true,
      masteryBonus: false,
      x: 0,
      y: 0
    }
  ]);
  const completedToasts = evs.filter((e) => e.type === 'quest_update' && e.status === 'completed');
  assert.equal(
    completedToasts.length,
    0,
    `Must not fire phantom Quest Complete toasts for unstarted quests, got ${JSON.stringify(completedToasts)}`
  );
});

test('dlg-talia acknowledges poi-amber-lantern (entry-portal-smiths) and keeps ask_oases available on return', () => {
  const s = createGameState({ seed: 'story-talia-lore', islandId: 'amber_atoll' });
  const talia = s.world.npcs.find((n) => n.id === 'npc-talia');
  assert.ok(talia);
  // Read lantern post lore
  s.story.discoveredEntries.push('entry-portal-smiths');
  const sess1 = startDialogueSession(s, talia.dialogueId, 'npc', talia.id, talia.accent, []);
  assert.ok(sess1);
  assert.equal(sess1.nodeId, 'lore_found', 'Talia should trigger lore_found for entry-portal-smiths');
  assert.equal(s.story.flags.talia_acknowledged_lore, true);

  // Subsequent visit returns to return node with ask_oases still available
  const sess2 = startDialogueSession(s, talia.dialogueId, 'npc', talia.id, talia.accent, []);
  assert.ok(sess2);
  assert.equal(
    sess2.nodeId,
    'return',
    'After lore_found acknowledgement, Talia should return to return node'
  );
  const afterChoice = advanceDialogueSession(s, sess2, 'ask_oases', []);
  assert.ok(afterChoice && afterChoice.nodeId === 'about_oases');
});

test('isLorePoiRead tracks poi_read_* flag rather than entry-drifting-caverns auto-unlock', () => {
  const s = createGameState({ seed: 'story-cairn-1' });
  const cairn = s.world.lorePois.find((p) => p.id === 'poi-hearth-cairn');
  assert.ok(cairn);
  assert.equal(typeof isLorePoiRead, 'function', 'Expected isLorePoiRead export');
  s.story.discoveredEntries.push('entry-drifting-caverns');
  assert.equal(isLorePoiRead(s, cairn), false, 'Entering a cave must not mark Whispering Cairn as read');
  s.story.flags['poi_read_poi-hearth-cairn'] = true;
  assert.equal(isLorePoiRead(s, cairn), true);
});

test('Starting quest-echoes retroactively reconciles stepIndex from clearedDungeons and unlockedIslands', () => {
  const s = createGameState({ seed: 'story-retro-1' });
  s.clearedDungeons.add('t1-1');
  s.unlockedIslands.add('amber_atoll');
  const rowan = s.world.npcs.find((n) => n.id === 'npc-rowan');
  assert.ok(rowan);
  startDialogueSession(s, rowan.dialogueId, 'npc', rowan.id, rowan.accent, []);
  assert.equal(
    s.story.quests['quest-echoes']?.stepIndex,
    2,
    'quest-echoes should advance retroactively to step 2'
  );
});

test('Declarative STORY_EVENT_TRIGGERS and NpcSpec.celebratedFlag exist', () => {
  assert.ok(Array.isArray(STORY_EVENT_TRIGGERS) && STORY_EVENT_TRIGGERS.length >= 4);
  for (const spec of NPC_SPECS) {
    assert.equal(typeof spec.celebratedFlag, 'string', `NpcSpec ${spec.id} must declare celebratedFlag`);
    assert.ok(spec.celebratedFlag.length > 0);
  }
});

test('placeIslandStoryPois enforces inter-POI spacing >= 2.2 tiles across 10 seeds', () => {
  for (let i = 1; i <= 10; i++) {
    for (const isl of ['hearth_isle', 'amber_atoll', 'rime_crag']) {
      const world = generateIsland(`poi-space-${i}`, isl);
      const all = [...world.npcs, ...world.lorePois];
      for (let a = 0; a < all.length; a++) {
        for (let b = a + 1; b < all.length; b++) {
          const d = Math.hypot(all[a].tx - all[b].tx, all[a].ty - all[b].ty);
          assert.ok(
            d >= 2.2,
            `${isl} poi-space-${i}: ${all[a].id} and ${all[b].id} too close (d=${d.toFixed(2)} < 2.2)`
          );
        }
      }
      for (const npc of world.npcs) {
        for (const n of world.nodes) {
          assert.ok(
            Math.hypot(n.tx - npc.tx, n.ty - npc.ty) >= 1.5,
            `${isl} poi-space-${i}: node ${n.id} spawned too close to NPC ${npc.id}`
          );
        }
      }
    }
  }
});

test('formatCaveName formats nameParams with cave.namedWithSuffix', () => {
  assert.equal(formatCaveName('tier.1.name', { dirKey: 'cave.dir.east' }), 'Meadow Burrow East');
  assert.equal(formatCaveName('tier.2.name', { numeral: 'II' }), 'Dim Grotto II');
  assert.equal(formatCaveName('tier.4.name'), 'Sky Vault');
});
