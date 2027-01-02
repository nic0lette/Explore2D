/**
 * Save schema constants and lightweight defensive sanitization for prototype saves.
 * During prototyping, keep SAVE_VERSION = 1 and bump only on breaking changes;
 * production can switch to a clean storage prefix starting at version 1.
 */

import { JOURNAL_ENTRY_BY_ID, STORY_QUEST_BY_ID } from '../data/story.ts';
import type { QuestStatus, SaveSlotId, StoryFlagValue, StoryQuestState, StoryState } from './types.ts';

export const SAVE_VERSION = 1;

export const SAVE_SLOTS: readonly SaveSlotId[] = ['slot-1', 'slot-2', 'slot-3'];

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function createEmptyStoryState(): StoryState {
  return {
    flags: {},
    quests: {},
    discoveredEntries: [],
    readEntries: [],
    seenDialogues: []
  };
}

function sanitizeUniqueStrings(raw: unknown, allowlist?: Record<string, unknown>): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    if (allowlist && !Object.hasOwn(allowlist, item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function sanitizeStoryState(raw: unknown): StoryState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return createEmptyStoryState();
  const src = raw as Record<string, unknown>;

  const flags: Record<string, StoryFlagValue> = {};
  if (src.flags && typeof src.flags === 'object' && !Array.isArray(src.flags)) {
    for (const [k, v] of Object.entries(src.flags as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string') {
        flags[k] = v;
      }
    }
  }

  const quests: Record<string, StoryQuestState> = {};
  if (src.quests && typeof src.quests === 'object' && !Array.isArray(src.quests)) {
    for (const [k, v] of Object.entries(src.quests as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const q = v as Record<string, unknown>;
      const def = Object.hasOwn(STORY_QUEST_BY_ID, k) ? STORY_QUEST_BY_ID[k] : null;
      const status: QuestStatus = q.status === 'completed' ? 'completed' : 'active';
      const maxStep = def ? Math.max(0, def.steps.length - 1) : 99;
      const rawStep = Number(q.stepIndex);
      const stepIndex = Number.isFinite(rawStep) ? Math.max(0, Math.min(maxStep, Math.floor(rawStep))) : 0;
      const record: StoryQuestState = {
        id: typeof q.id === 'string' && q.id && !FORBIDDEN_KEYS.has(q.id) ? q.id : k,
        status,
        stepIndex
      };
      const completedAtDay = Number(q.completedAtDay);
      if (Number.isFinite(completedAtDay) && completedAtDay >= 1) {
        record.completedAtDay = Math.floor(completedAtDay);
      }
      quests[k] = record;
    }
  }

  const discoveredEntries = sanitizeUniqueStrings(src.discoveredEntries, JOURNAL_ENTRY_BY_ID);
  const discoveredSet = new Set(discoveredEntries);
  const readEntries = sanitizeUniqueStrings(src.readEntries).filter((id) => discoveredSet.has(id));

  return {
    flags,
    quests,
    discoveredEntries,
    readEntries,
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
