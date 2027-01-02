/**
 * Versioned save payload migration pipeline and story-state sanitization.
 * Keeps legacy v1 saves upgrading cleanly to v2 while guarding against
 * corrupted or unsupported future save versions.
 */

import type { QuestStatus, SaveSlotId, StoryFlagValue, StoryQuestState, StoryState } from './types.ts';

export const CURRENT_SAVE_VERSION = 2;

export const SAVE_SLOTS: readonly SaveSlotId[] = ['slot-1', 'slot-2', 'slot-3'];

export function createEmptyStoryState(): StoryState {
  return {
    flags: {},
    quests: {},
    discoveredEntries: [],
    readEntries: [],
    seenDialogues: []
  };
}

function sanitizeUniqueStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function sanitizeStoryState(raw: unknown): StoryState {
  if (!raw || typeof raw !== 'object') return createEmptyStoryState();
  const src = raw as Record<string, unknown>;

  const flags: Record<string, StoryFlagValue> = {};
  if (src.flags && typeof src.flags === 'object') {
    for (const [k, v] of Object.entries(src.flags as Record<string, unknown>)) {
      if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string') {
        flags[k] = v;
      }
    }
  }

  const quests: Record<string, StoryQuestState> = {};
  if (src.quests && typeof src.quests === 'object') {
    for (const [k, v] of Object.entries(src.quests as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const q = v as Record<string, unknown>;
      const status: QuestStatus = q.status === 'completed' ? 'completed' : 'active';
      const stepIndex = Number.isFinite(Number(q.stepIndex)) ? Math.max(0, Math.floor(Number(q.stepIndex))) : 0;
      const record: StoryQuestState = { id: typeof q.id === 'string' && q.id ? q.id : k, status, stepIndex };
      if (Number.isFinite(Number(q.completedAtDay)) && Number(q.completedAtDay) >= 1) {
        record.completedAtDay = Math.floor(Number(q.completedAtDay));
      }
      quests[k] = record;
    }
  }

  return {
    flags,
    quests,
    discoveredEntries: sanitizeUniqueStrings(src.discoveredEntries),
    readEntries: sanitizeUniqueStrings(src.readEntries),
    seenDialogues: sanitizeUniqueStrings(src.seenDialogues)
  };
}

export function migrateSavePayload(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw as Record<string, unknown>;
  if (typeof input.seed !== 'string' || !input.seed.trim()) return null;

  const version = Number(input.version);
  if (!Number.isInteger(version) || version < 1 || version > CURRENT_SAVE_VERSION) {
    return null;
  }

  const data: Record<string, unknown> = { ...input };

  if (version === 1) {
    data.caveStyle = 'drift';
    const currentIslandId =
      typeof data.currentIslandId === 'string' && data.currentIslandId
        ? data.currentIslandId
        : 'hearth_isle';

    if (!data.islandDeltas || typeof data.islandDeltas !== 'object' || Array.isArray(data.islandDeltas)) {
      const legacyDelta: Record<string, unknown> = {};
      if (Array.isArray(data.placedStructures)) legacyDelta.placedStructures = data.placedStructures;
      if (Array.isArray(data.bridgeTiles)) legacyDelta.bridgeTiles = data.bridgeTiles;
      if (Array.isArray(data.droppedSatchels)) legacyDelta.droppedSatchels = data.droppedSatchels;
      if (typeof data.discoveredB64 === 'string') legacyDelta.discoveredB64 = data.discoveredB64;
      if (Array.isArray(data.discoveredArr)) legacyDelta.discoveredArr = data.discoveredArr;
      data.islandDeltas =
        Object.keys(legacyDelta).length > 0 ? { [currentIslandId]: legacyDelta } : {};
    }

    data.story = sanitizeStoryState(data.story);
    const savedAt = Number(data.savedAt);
    data.savedAt = Number.isFinite(savedAt) && savedAt > 0 ? savedAt : Date.now();
    data.version = 2;
  } else {
    data.story = sanitizeStoryState(data.story);
    const savedAt = Number(data.savedAt);
    if (!Number.isFinite(savedAt) || savedAt <= 0) {
      data.savedAt = Date.now();
    }
  }

  return data;
}
