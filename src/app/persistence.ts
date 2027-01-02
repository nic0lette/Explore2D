/**
 * Multi-slot local storage persistence under a prototype-namespaced key prefix
 * with safe URI parsing, history.replaceState, discriminated write results, and
 * corrupt-vs-empty slot differentiation.
 */

import { deserializeState, serializeState } from '../core/gameState.ts';
import { ISLAND_DEFS } from '../core/islands.ts';
import { parseSavePayload, SAVE_SLOTS, sanitizeStoryState } from '../core/saveSchema.ts';
import type { GameMode, GameState, IslandId, SaveSlotId, TouchConfig } from '../core/types.ts';
import { DEFAULT_TOUCH_CONFIG, normalizeTouchConfig } from '../input/inputManager.ts';

const ACTIVE_SLOT_KEY = 'explore2d_proto_active_slot';
const CONTROLS_KEY = 'explore2d_controls_v1';
const MUTE_KEY = 'explore2d_muted_v1';

const SLOT_STORAGE_KEYS: Record<SaveSlotId, string> = {
  'slot-1': 'explore2d_proto_slot_1',
  'slot-2': 'explore2d_proto_slot_2',
  'slot-3': 'explore2d_proto_slot_3'
};

export interface SavedSlotMeta {
  slotId: SaveSlotId;
  seed: string;
  day: number;
  mode: GameMode;
  islandId: IslandId;
  hearthLevel: number;
  hasSunstone: boolean;
  journalCount: number;
  savedAt: number;
}

export interface SaveSlotEntry {
  slotId: SaveSlotId;
  meta: SavedSlotMeta | null;
  corrupt?: boolean;
}

export type SaveWriteResult =
  { ok: true; savedAt: number } | { ok: false; error: 'quota' | 'security' | 'unknown' };

function isSlotId(val: unknown): val is SaveSlotId {
  return typeof val === 'string' && SAVE_SLOTS.includes(val as SaveSlotId);
}

export function getHashSeed(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.hash.match(/seed=([^&]+)/);
  if (!m?.[1]) return null;
  try {
    return decodeURIComponent(m[1]).slice(0, 28);
  } catch {
    return null;
  }
}

export function setHashSeed(seed: string): void {
  if (typeof window === 'undefined') return;
  const nextHash = `#seed=${encodeURIComponent(seed)}`;
  try {
    if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
      history.replaceState(null, '', nextHash);
      return;
    }
  } catch {}
  window.location.hash = nextHash;
}

export function getShareUrl(seed: string): string {
  return `${window.location.origin}${window.location.pathname}#seed=${encodeURIComponent(seed)}`;
}

export function getActiveSlotId(): SaveSlotId {
  try {
    const raw = localStorage.getItem(ACTIVE_SLOT_KEY);
    if (isSlotId(raw)) return raw;
  } catch {}
  return 'slot-1';
}

export function setActiveSlotId(slotId: SaveSlotId): void {
  try {
    localStorage.setItem(ACTIVE_SLOT_KEY, slotId);
  } catch {}
}

export function readSlotSavedAt(slotId: SaveSlotId): number {
  try {
    const raw = localStorage.getItem(SLOT_STORAGE_KEYS[slotId]);
    if (!raw) return 0;
    const data = JSON.parse(raw) as { savedAt?: unknown };
    return typeof data?.savedAt === 'number' && Number.isFinite(data.savedAt) ? data.savedAt : 0;
  } catch {
    return 0;
  }
}

export function readSlotMeta(slotId: SaveSlotId): SavedSlotMeta | null {
  try {
    const raw = localStorage.getItem(SLOT_STORAGE_KEYS[slotId]);
    if (!raw) return null;
    const data = parseSavePayload(JSON.parse(raw));
    if (!data || typeof data.seed !== 'string' || !data.seed) return null;
    const rawIsland = data.currentIslandId;
    const islandId: IslandId =
      typeof rawIsland === 'string' && Object.hasOwn(ISLAND_DEFS, rawIsland)
        ? (rawIsland as IslandId)
        : 'hearth_isle';
    const story = sanitizeStoryState(data.story);
    return {
      slotId,
      seed: data.seed,
      day: Math.max(1, Number(data.day) || 1),
      mode: data.mode === 'explorer' ? 'explorer' : 'cozy',
      islandId,
      hearthLevel: Math.max(1, Math.min(4, Number(data.hearthLevel) || 1)),
      hasSunstone: Boolean(data.hasSunstone),
      journalCount: story.discoveredEntries.length,
      savedAt: Number.isFinite(Number(data.savedAt)) ? Number(data.savedAt) : 0
    };
  } catch {
    return null;
  }
}

export function isSlotCorrupt(slotId: SaveSlotId): boolean {
  try {
    const raw = localStorage.getItem(SLOT_STORAGE_KEYS[slotId]);
    if (!raw) return false;
    return readSlotMeta(slotId) === null;
  } catch {
    return false;
  }
}

export function listSaveSlots(): SaveSlotEntry[] {
  return SAVE_SLOTS.map((slotId) => ({
    slotId,
    meta: readSlotMeta(slotId),
    corrupt: isSlotCorrupt(slotId)
  }));
}

export function loadSaveSlot(slotId: SaveSlotId): GameState | null {
  try {
    return deserializeState(localStorage.getItem(SLOT_STORAGE_KEYS[slotId]));
  } catch {
    return null;
  }
}

export function saveGameToSlot(slotId: SaveSlotId, state: GameState): SaveWriteResult {
  try {
    const payload = serializeState(state);
    localStorage.setItem(SLOT_STORAGE_KEYS[slotId], payload);
    const parsed = JSON.parse(payload) as { savedAt?: unknown };
    const savedAt = typeof parsed?.savedAt === 'number' ? parsed.savedAt : Date.now();
    return { ok: true, savedAt };
  } catch (err) {
    const name =
      err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return { ok: false, error: 'quota' };
    }
    if (name === 'SecurityError') {
      return { ok: false, error: 'security' };
    }
    return { ok: false, error: 'unknown' };
  }
}

export function deleteSaveSlot(slotId: SaveSlotId): void {
  try {
    localStorage.removeItem(SLOT_STORAGE_KEYS[slotId]);
  } catch {}
}

export function loadTouchConfig(): TouchConfig {
  try {
    const raw = localStorage.getItem(CONTROLS_KEY);
    if (!raw) return { ...DEFAULT_TOUCH_CONFIG };
    return normalizeTouchConfig(JSON.parse(raw) as Partial<Record<keyof TouchConfig, unknown>>);
  } catch {
    return { ...DEFAULT_TOUCH_CONFIG };
  }
}

export function saveTouchConfig(cfg: TouchConfig): void {
  try {
    localStorage.setItem(CONTROLS_KEY, JSON.stringify(normalizeTouchConfig(cfg)));
  } catch {}
}

export function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {}
}

export function fetchAppVersion(): Promise<string | null> {
  return fetch('./manifest.webmanifest', { cache: 'no-cache' })
    .then((res) => (res.ok ? (res.json() as Promise<{ version?: unknown }>) : null))
    .then((manifest) => {
      return typeof manifest?.version === 'string' && manifest.version.trim()
        ? manifest.version.trim()
        : null;
    })
    .catch(() => null);
}
