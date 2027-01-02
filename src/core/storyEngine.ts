/**
 * Pure story engine handling dialogue conditions/effects, quest progression,
 * mystery journal state, and deterministic NPC/lore POI placement.
 */

import { getBiomeDef } from '../data/biomes.ts';
import {
  DIALOGUES,
  JOURNAL_ENTRY_BY_ID,
  LORE_POI_SPECS,
  NPC_SPEC_BY_ID,
  NPC_SPECS,
  STORY_EVENT_TRIGGERS,
  STORY_QUEST_BY_ID
} from '../data/story.ts';
import { mulberry32, randRange } from './prng.ts';
import { createEmptyStoryState } from './saveSchema.ts';
import type {
  ActiveDialogueSession,
  DialogueChoice,
  DialogueNode,
  GameEvent,
  GameState,
  LorePoi,
  ResourceId,
  StoryCondition,
  StoryEffect,
  StoryState,
  WorldNpc,
  WorldState
} from './types.ts';
import { bfsReachable, inBounds, tileIndex } from './worldGen.ts';
import { finalizeNodeMap, removeNodesNear } from './worldGenHelpers.ts';

function ensureStory(state: GameState): StoryState {
  if (!state.story) {
    state.story = createEmptyStoryState();
  }
  return state.story;
}

export function evaluateCondition(state: GameState, cond?: StoryCondition): boolean {
  if (!cond) return true;
  const story = ensureStory(state);

  if (cond.flag !== undefined) {
    if (cond.flagEquals !== undefined) {
      if (story.flags[cond.flag] !== cond.flagEquals) return false;
    } else if (!story.flags[cond.flag]) {
      return false;
    }
  }
  if (cond.notFlag !== undefined && story.flags[cond.notFlag]) {
    return false;
  }
  if (cond.hasGear !== undefined && !state.gear[cond.hasGear]) {
    return false;
  }
  if (cond.minHearthLevel !== undefined && (state.hearthLevel || 1) < cond.minHearthLevel) {
    return false;
  }
  if (cond.hasSunstone !== undefined && Boolean(state.hasSunstone) !== cond.hasSunstone) {
    return false;
  }
  if (cond.unlockedIsland !== undefined && !state.unlockedIslands?.has(cond.unlockedIsland)) {
    return false;
  }
  if (cond.minClearedDungeons !== undefined && state.clearedDungeons.size < cond.minClearedDungeons) {
    return false;
  }
  if (cond.minShrinesSolved !== undefined && (state.solvedShrines?.size || 0) < cond.minShrinesSolved) {
    return false;
  }
  if (cond.hasEntry !== undefined && !story.discoveredEntries.includes(cond.hasEntry)) {
    return false;
  }
  if (
    cond.hasAnyEntry !== undefined &&
    !cond.hasAnyEntry.some((id) => story.discoveredEntries.includes(id))
  ) {
    return false;
  }
  if (
    cond.anyOf !== undefined &&
    cond.anyOf.length > 0 &&
    !cond.anyOf.some((sub) => evaluateCondition(state, sub))
  ) {
    return false;
  }
  if (cond.questStatus !== undefined) {
    const q = story.quests[cond.questStatus.id];
    if (!q || q.status !== cond.questStatus.status) return false;
  }
  return true;
}

function unlockEntry(
  state: GameState,
  entryId: string,
  events: GameEvent[],
  pos?: { x: number; y: number }
): boolean {
  const def = JOURNAL_ENTRY_BY_ID[entryId];
  if (!def) return false;
  const story = ensureStory(state);
  if (story.discoveredEntries.includes(entryId)) return false;
  story.discoveredEntries.push(entryId);
  events.push({
    type: 'journal_unlock',
    entryId,
    titleKey: def.titleKey,
    ...(pos !== undefined ? { x: pos.x, y: pos.y } : {})
  });
  return true;
}

function reconcileInitialStep(state: GameState, questId: string, maxStep: number): number {
  if (questId === 'quest-echoes') {
    if (state.unlockedIslands?.has('amber_atoll')) return Math.min(2, maxStep);
    if (state.clearedDungeons.size > 0) return Math.min(1, maxStep);
  }
  return 0;
}

function startQuest(state: GameState, questId: string, events: GameEvent[]): boolean {
  const def = STORY_QUEST_BY_ID[questId];
  if (!def) return false;
  const story = ensureStory(state);
  if (story.quests[questId]) return false;
  const stepIndex = reconcileInitialStep(state, questId, Math.max(0, def.steps.length - 1));
  story.quests[questId] = { id: questId, status: 'active', stepIndex };
  events.push({
    type: 'quest_update',
    questId,
    titleKey: def.titleKey,
    status: 'active'
  });
  return true;
}

function advanceQuest(state: GameState, questId: string, stepIndex: number): boolean {
  const def = STORY_QUEST_BY_ID[questId];
  if (!def) return false;
  const story = ensureStory(state);
  const q = story.quests[questId];
  if (!q || q.status === 'completed') return false;
  const clamped = Math.max(0, Math.min(def.steps.length - 1, stepIndex));
  if (clamped <= q.stepIndex) return false;
  q.stepIndex = clamped;
  return true;
}

function completeQuest(state: GameState, questId: string, events: GameEvent[]): boolean {
  const def = STORY_QUEST_BY_ID[questId];
  if (!def) return false;
  const story = ensureStory(state);
  const existing = story.quests[questId];
  if (existing?.status === 'completed') return false;
  // Do not fire phantom "Quest Complete" toasts for quests the player never started
  if (!existing) return false;
  story.quests[questId] = {
    id: questId,
    status: 'completed',
    stepIndex: def.steps.length - 1,
    completedAtDay: state.day
  };
  events.push({
    type: 'quest_update',
    questId,
    titleKey: def.titleKey,
    status: 'completed'
  });
  return true;
}

export function applyStoryEffects(
  state: GameState,
  effects: readonly StoryEffect[] | undefined,
  events: GameEvent[],
  pos?: { x: number; y: number }
): void {
  if (!effects || effects.length === 0) return;
  const story = ensureStory(state);

  for (const fx of effects) {
    if (fx.setFlag) {
      story.flags[fx.setFlag.key] = fx.setFlag.value;
    }
    if (fx.unlockEntry) {
      unlockEntry(state, fx.unlockEntry, events, pos);
    }
    if (fx.startQuest) {
      startQuest(state, fx.startQuest, events);
    }
    if (fx.advanceQuest) {
      advanceQuest(state, fx.advanceQuest.id, fx.advanceQuest.stepIndex);
    }
    if (fx.completeQuest) {
      completeQuest(state, fx.completeQuest, events);
    }
    if (fx.grantResource) {
      for (const [res, amt] of Object.entries(fx.grantResource) as Array<[ResourceId, number]>) {
        if (amt > 0) {
          state.inventory[res] = (state.inventory[res] || 0) + amt;
          events.push({
            type: 'pickup',
            resource: res,
            amount: amt,
            x: pos?.x ?? state.player.x,
            y: pos?.y ?? state.player.y,
            bonus: true
          });
        }
      }
    }
  }
}

export function getAvailableChoices(state: GameState, node: DialogueNode): DialogueChoice[] {
  if (!node.choices || node.choices.length === 0) return [];
  return node.choices.filter((c) => evaluateCondition(state, c.condition));
}

export function startDialogueSession(
  state: GameState,
  dialogueId: string,
  sourceKind: 'npc' | 'lore',
  sourceId: string,
  accent: string,
  events: GameEvent[]
): ActiveDialogueSession | null {
  const script = DIALOGUES[dialogueId];
  if (!script) return null;
  const entry = script.entryNodes.find((e) => evaluateCondition(state, e.condition));
  if (!entry) return null;
  const node = script.nodes[entry.nodeId];
  if (!node) return null;

  const story = ensureStory(state);
  if (!story.seenDialogues.includes(dialogueId)) {
    story.seenDialogues.push(dialogueId);
  }
  applyStoryEffects(state, node.effects, events, { x: state.player.x, y: state.player.y });

  return {
    dialogueId,
    nodeId: node.id,
    sourceKind,
    sourceId,
    accent
  };
}

export function advanceDialogueSession(
  state: GameState,
  session: ActiveDialogueSession,
  choiceId: string | null,
  events: GameEvent[]
): ActiveDialogueSession | null {
  const script = DIALOGUES[session.dialogueId];
  if (!script) return null;
  const node = script.nodes[session.nodeId];
  if (!node) return null;

  let nextNodeId: string | null = null;
  if (choiceId !== null) {
    const choice = getAvailableChoices(state, node).find((c) => c.id === choiceId);
    if (!choice) return null;
    applyStoryEffects(state, choice.effects, events, { x: state.player.x, y: state.player.y });
    nextNodeId = choice.nextNodeId;
  } else {
    nextNodeId = node.nextNodeId ?? null;
  }

  if (!nextNodeId) return null;
  const nextNode = script.nodes[nextNodeId];
  if (!nextNode) return null;

  applyStoryEffects(state, nextNode.effects, events, { x: state.player.x, y: state.player.y });
  return {
    ...session,
    nodeId: nextNode.id
  };
}

export function syncStoryProgressFromEvents(state: GameState, events: readonly GameEvent[]): GameEvent[] {
  const out: GameEvent[] = [];
  for (const ev of events) {
    for (const trig of STORY_EVENT_TRIGGERS) {
      if (trig.eventType !== ev.type) continue;
      if (trig.targetIslandId && (!('targetIslandId' in ev) || ev.targetIslandId !== trig.targetIslandId))
        continue;
      if (trig.islandId && (!('islandId' in ev) || ev.islandId !== trig.islandId)) continue;
      if (trig.reward && (!('reward' in ev) || ev.reward !== trig.reward)) continue;
      const pos =
        trig.includePos && 'x' in ev && 'y' in ev && typeof ev.x === 'number' && typeof ev.y === 'number'
          ? { x: ev.x, y: ev.y }
          : undefined;
      if (trig.unlockEntry) unlockEntry(state, trig.unlockEntry, out, pos);
      if (trig.advanceQuest) advanceQuest(state, trig.advanceQuest.id, trig.advanceQuest.stepIndex);
      if (trig.completeQuest) completeQuest(state, trig.completeQuest, out);
    }
  }
  return out;
}

export function isLorePoiRead(state: GameState, poi: Pick<LorePoi, 'id'>): boolean {
  return Boolean(state.story?.flags?.[`poi_read_${poi.id}`]);
}

export function markJournalEntryRead(state: GameState, entryId: string): boolean {
  const story = ensureStory(state);
  if (!story.discoveredEntries.includes(entryId)) return false;
  if (story.readEntries.includes(entryId)) return false;
  story.readEntries.push(entryId);
  return true;
}

export function markAllJournalRead(state: GameState): void {
  const story = ensureStory(state);
  const readSet = new Set(story.readEntries);
  for (const id of story.discoveredEntries) {
    if (!readSet.has(id)) {
      readSet.add(id);
      story.readEntries.push(id);
    }
  }
}

export function getUnreadJournalCount(state: GameState): number {
  const story = ensureStory(state);
  const readSet = new Set(story.readEntries);
  let unread = 0;
  for (const id of story.discoveredEntries) {
    if (!readSet.has(id)) unread++;
  }
  return unread;
}

export function hasNpcNewDialogue(state: GameState, npc: WorldNpc): boolean {
  const story = ensureStory(state);
  const spec = NPC_SPEC_BY_ID[npc.id];
  if (!spec) return false;
  if (!story.flags[spec.metFlag]) return true;
  if (state.hasSunstone && !story.flags[spec.celebratedFlag]) return true;
  return false;
}

function isCleanStoryTile(
  world: WorldState,
  reach: Uint8Array,
  placed: ReadonlyArray<{ tx: number; ty: number }>,
  tx: number,
  ty: number,
  nodeClearance: 'wide' | 'tile' | 'none'
): boolean {
  const size = world.size;
  if (!inBounds(tx, ty, size) || tx < 4 || ty < 4 || tx > size - 5 || ty > size - 5) return false;
  const idx = tileIndex(tx, ty, size);
  if (!reach[idx]) return false;
  if (!getBiomeDef(world.tiles[idx])?.buildable) return false;
  if (placed.some((p) => Math.hypot(p.tx - tx, p.ty - ty) < 2.2)) return false;
  if (world.structures.some((s) => Math.hypot(s.tx - tx, s.ty - ty) < 2.2)) return false;
  if (world.entrances.some((e) => Math.hypot(e.tx - tx, e.ty - ty) < 2.8)) return false;
  if ((world.portals || []).some((p) => Math.hypot(p.tx - tx, p.ty - ty) < 2.4)) return false;
  if ((world.shrines || []).some((sh) => sh.stones.some((st) => Math.hypot(st.tx - tx, st.ty - ty) < 2.2))) {
    return false;
  }
  if (nodeClearance === 'wide') {
    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        if (Math.hypot(ox, oy) >= 2.2) continue;
        const nx = tx + ox;
        const ny = ty + oy;
        if (inBounds(nx, ny, size) && world.nodeAt.get(tileIndex(nx, ny, size))) {
          return false;
        }
      }
    }
  } else if (nodeClearance === 'tile' && world.nodeAt.get(idx)) {
    return false;
  }
  return true;
}

function pickStorySpot(
  world: WorldState,
  reach: Uint8Array,
  placed: ReadonlyArray<{ tx: number; ty: number }>,
  rng: () => number,
  minDist: number,
  maxDist: number
): { tx: number; ty: number } {
  const sx = world.spawn.tx;
  const sy = world.spawn.ty;

  for (const clearance of ['wide', 'tile'] as const) {
    for (let tries = 0; tries < 220; tries++) {
      const ang = rng() * Math.PI * 2;
      const d = randRange(rng, minDist, maxDist);
      const tx = Math.round(sx + Math.cos(ang) * d);
      const ty = Math.round(sy + Math.sin(ang) * d);
      if (isCleanStoryTile(world, reach, placed, tx, ty, clearance)) {
        return { tx, ty };
      }
    }
  }

  // Deterministic spiral fallback around spawn on BFS-reachable terrain
  for (let r = 2; r <= 28; r++) {
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        if (Math.abs(ox) !== r && Math.abs(oy) !== r) continue;
        const tx = sx + ox;
        const ty = sy + oy;
        if (isCleanStoryTile(world, reach, placed, tx, ty, 'none')) {
          return { tx, ty };
        }
      }
    }
  }

  // Last-resort reachable tile search honoring inter-POI spacing
  for (let ty = 4; ty < world.size - 4; ty++) {
    for (let tx = 4; tx < world.size - 4; tx++) {
      const idx = tileIndex(tx, ty, world.size);
      if (
        reach[idx] &&
        getBiomeDef(world.tiles[idx])?.buildable &&
        placed.every((p) => Math.hypot(p.tx - tx, p.ty - ty) >= 2.2)
      ) {
        return { tx, ty };
      }
    }
  }
  return { tx: sx, ty: sy };
}

export function placeIslandStoryPois(world: WorldState, precomputedReach?: Uint8Array): void {
  const rng = mulberry32(world.seedNum ^ 0x6b7c8d9e);
  const reach =
    precomputedReach && precomputedReach.length >= world.size * world.size
      ? precomputedReach
      : bfsReachable(world.tiles, world.bridgeTiles, world.spawn.tx, world.spawn.ty, {}, world.size);
  const placed: Array<{ tx: number; ty: number }> = [{ tx: world.spawn.tx, ty: world.spawn.ty }];

  const npcs: WorldNpc[] = [];
  const lorePois: LorePoi[] = [];
  let removedNode = false;

  for (const spec of NPC_SPECS) {
    if (spec.islandId !== world.islandId) continue;
    const spot = pickStorySpot(world, reach, placed, rng, spec.minDist, spec.maxDist);
    placed.push(spot);
    const beforeCount = world.nodes.length;
    removeNodesNear(world.nodes, spot.tx, spot.ty, 1.6);
    if (world.nodes.length !== beforeCount) removedNode = true;
    npcs.push({
      id: spec.id,
      role: spec.role,
      nameKey: spec.nameKey,
      titleKey: spec.titleKey,
      tx: spot.tx,
      ty: spot.ty,
      islandId: spec.islandId,
      accent: spec.accent,
      cloakColor: spec.cloakColor,
      dialogueId: spec.dialogueId
    });
  }

  for (const spec of LORE_POI_SPECS) {
    if (spec.islandId !== world.islandId) continue;
    const spot = pickStorySpot(world, reach, placed, rng, spec.minDist, spec.maxDist);
    placed.push(spot);
    const beforeCount = world.nodes.length;
    removeNodesNear(world.nodes, spot.tx, spot.ty, 1.6);
    if (world.nodes.length !== beforeCount) removedNode = true;
    lorePois.push({
      id: spec.id,
      kind: spec.kind,
      titleKey: spec.titleKey,
      entryId: spec.entryId,
      dialogueId: spec.dialogueId,
      tx: spot.tx,
      ty: spot.ty,
      islandId: spec.islandId,
      accent: spec.accent
    });
  }

  if (removedNode) {
    world.nodeAt = finalizeNodeMap(world.nodes, world.size);
  }
  world.npcs = npcs;
  world.lorePois = lorePois;
}
