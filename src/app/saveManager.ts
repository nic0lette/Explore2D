/**
 * Debounced/coalesced autosave manager with storage error surfacing
 * and cross-tab savedAt conflict detection.
 */

import type { GameState, SaveSlotId } from '../core/types.ts';
import type { SaveWriteResult } from './persistence.ts';

export type SavePriority = 'normal' | 'immediate';

export interface SaveManagerOptions {
  write: (slotId: SaveSlotId, state: GameState) => SaveWriteResult;
  readSavedAt: (slotId: SaveSlotId) => number;
  getSlotId?: () => SaveSlotId;
  getState?: () => GameState;
  onError?: (err: 'quota' | 'security' | 'unknown') => void;
  onConflict?: () => void;
  debounceMs?: number;
}

export function createSaveManager(opts: SaveManagerOptions) {
  const debounceSec = opts.debounceMs ?? 1.5;
  let dirty = false;
  let dirtyTimer = 0;
  let conflictNotified = false;
  const lastWrittenAt = new Map<SaveSlotId, number>();

  function getSlot(): SaveSlotId {
    return opts.getSlotId ? opts.getSlotId() : 'slot-1';
  }

  function flush(): SaveWriteResult | null {
    const slotId = getSlot();
    const state = opts.getState ? opts.getState() : (undefined as unknown as GameState);

    const prevWritten = lastWrittenAt.get(slotId) ?? 0;
    const diskSavedAt = opts.readSavedAt(slotId);
    if (prevWritten > 0 && diskSavedAt > prevWritten) {
      if (!conflictNotified) {
        conflictNotified = true;
        opts.onConflict?.();
      }
      dirty = false;
      dirtyTimer = 0;
      return null;
    }

    const res = opts.write(slotId, state);
    dirty = false;
    dirtyTimer = 0;
    if (res.ok) {
      lastWrittenAt.set(slotId, res.savedAt);
    } else {
      opts.onError?.(res.error);
    }
    return res;
  }

  function markDirty(priority: SavePriority = 'normal'): void {
    dirty = true;
    if (priority === 'immediate') {
      flush();
    } else if (dirtyTimer <= 0) {
      dirtyTimer = debounceSec;
    }
  }

  function tick(dt: number, paused = false): void {
    if (!dirty || paused) return;
    dirtyTimer -= dt;
    if (dirtyTimer <= 0) {
      flush();
    }
  }

  function resetSlotTracking(slotId: SaveSlotId, savedAt = 0): void {
    conflictNotified = false;
    dirty = false;
    dirtyTimer = 0;
    if (savedAt > 0) lastWrittenAt.set(slotId, savedAt);
    else lastWrittenAt.delete(slotId);
  }

  return {
    markDirty,
    flush,
    tick,
    resetSlotTracking,
    isDirty: () => dirty
  };
}

export type SaveManager = ReturnType<typeof createSaveManager>;
