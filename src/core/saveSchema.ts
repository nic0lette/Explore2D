/**
 * Save schema constants and lightweight defensive sanitization for prototype saves.
 * During prototyping, keep SAVE_VERSION = 1 and bump only on breaking changes;
 * production can switch to a clean storage prefix starting at version 1.
 */

import type { QuestStatus, SaveSlotId, StoryFlagValue, StoryQuestState, StoryState } from './types.ts';

export const SAVE_VERSION = 1;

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

export function parseSavePayload(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  if (data.version !== SAVE_VERSION) return null;
  if (typeof data.seed !== 'string' || !data.seed.trim()) return null;
  return data;
}
