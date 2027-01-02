/**
 * Local storage persistence, URL seed hash helpers, and manifest version loader.
 */

import { deserializeState, serializeState } from '../core/gameState.ts';
import type { GameMode, GameState, TouchConfig } from '../core/types.ts';
import { DEFAULT_TOUCH_CONFIG, normalizeTouchConfig } from '../input/inputManager.ts';

const SAVE_KEY = 'explore2d_save_v1';
const CONTROLS_KEY = 'explore2d_controls_v1';
const MUTE_KEY = 'explore2d_muted_v1';

export interface SavedMeta {
  seed: string;
  day: number;
  mode: GameMode;
}

export function getHashSeed(): string | null {
  const m = window.location.hash.match(/seed=([^&]+)/);
  return m ? decodeURIComponent(m[1]).slice(0, 28) : null;
}

export function setHashSeed(seed: string): void {
  window.location.hash = `seed=${encodeURIComponent(seed)}`;
}

export function getShareUrl(seed: string): string {
  return `${window.location.origin}${window.location.pathname}#seed=${encodeURIComponent(seed)}`;
}

export function readSavedMeta(): SavedMeta | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { version?: unknown; seed?: unknown; day?: unknown; mode?: unknown } | null;
    if (!data || data.version !== 1 || typeof data.seed !== 'string' || !data.seed) return null;
    return {
      seed: data.seed,
      day: Number(data.day) || 1,
      mode: data.mode === 'explorer' ? 'explorer' : 'cozy'
    };
  } catch {
    return null;
  }
}

export function loadSavedGame(): GameState | null {
  try {
    return deserializeState(localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

export function saveGameState(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serializeState(state));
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
