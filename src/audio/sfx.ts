/**
 * Gentle procedural Web Audio synthesizer for peaceful cozy sound effects.
 * Handles iOS Safari 'interrupted' state, master gain + DynamicsCompressorNode,
 * voice capping, event throttling, clean node disconnection, and teardown.
 */

import type { AudioSystem } from './audioTypes.ts';

type AudioWindow = typeof window & {
  webkitAudioContext?: typeof AudioContext;
};

const MAX_ACTIVE_VOICES = 20;
const THROTTLED_EVENTS = new Map<string, number>([
  ['gather', 35],
  ['pickup', 35],
  ['chime', 35]
]);

export function createAudio(): AudioSystem {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let muted = false;
  let activeVoices = 0;
  const lastPlayedMs = new Map<string, number>();

  function buildGraph(c: AudioContext): void {
    masterGain = c.createGain();
    masterGain.gain.value = muted ? 0 : 0.85;
    if (typeof c.createDynamicsCompressor === 'function') {
      compressor = c.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;
      masterGain.connect(compressor);
      compressor.connect(c.destination);
    } else {
      masterGain.connect(c.destination);
    }
  }

  function ensureCtx(): AudioContext | null {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const win = window as AudioWindow;
      const AudioCtx = window.AudioContext || win.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
        buildGraph(ctx);
      }
    }
    // Resume from both 'suspended' AND WebKit's iOS Safari 'interrupted' state
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function syncMasterGain(): void {
    if (!masterGain) return;
    const target = muted ? 0 : 0.85;
    if (ctx && ctx.state === 'running') {
      masterGain.gain.cancelScheduledValues?.(ctx.currentTime);
      masterGain.gain.setValueAtTime(target, ctx.currentTime);
    } else {
      masterGain.gain.value = target;
    }
  }

  function tone(
    freq: number,
    dur = 0.14,
    type: OscillatorType = 'sine',
    gainVal = 0.08,
    slideTo: number | null = null,
    delay = 0
  ): void {
    const c = ensureCtx();
    // Never schedule oscillators onto a suspended/interrupted/closed AudioContext (prevents loud burst on unlock)
    if (c?.state !== 'running' || !masterGain) return;
    if (activeVoices >= MAX_ACTIVE_VOICES) return;

    const now = c.currentTime + delay;
    const attack = Math.min(0.015, dur * 0.35);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(masterGain);

    activeVoices++;
    osc.onended = () => {
      activeVoices = Math.max(0, activeVoices - 1);
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };

    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const PENTATONIC = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  function play(
    eventType: string,
    meta: { combo?: number; streak?: number; stoneIndex?: number } = {}
  ): void {
    if (muted) return;
    const minInterval = THROTTLED_EVENTS.get(eventType);
    if (minInterval !== undefined) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const prev = lastPlayedMs.get(eventType) ?? -Infinity;
      if (nowMs - prev < minInterval) return;
      lastPlayedMs.set(eventType, nowMs);
    }

    switch (eventType) {
      case 'gather':
      case 'pickup':
        tone(520 + Math.random() * 110, 0.11, 'triangle', 0.075, 760);
        break;
      case 'pickup_satchel':
        tone(440, 0.14, 'triangle', 0.07, 659.25);
        tone(659.25, 0.18, 'sine', 0.06, null, 0.06);
        break;
      case 'eat':
      case 'consume':
        tone(440, 0.12, 'sine', 0.06, 523.25);
        tone(587.33, 0.18, 'triangle', 0.055, null, 0.06);
        break;
      case 'chime': {
        const idx = Math.max(0, Math.min(PENTATONIC.length - 1, (meta.combo || 1) - 1));
        tone(PENTATONIC[idx], 0.24, 'sine', 0.085);
        break;
      }
      case 'spore_bounce':
        tone(240, 0.18, 'sine', 0.09, 520);
        break;
      case 'switch':
        tone(440, 0.18, 'triangle', 0.08);
        tone(554.37, 0.22, 'triangle', 0.07, null, 0.07);
        tone(659.25, 0.28, 'sine', 0.07, null, 0.14);
        break;
      case 'gear_crafted':
      case 'structure_placed':
        tone(392, 0.16, 'triangle', 0.08);
        tone(523.25, 0.2, 'triangle', 0.08, null, 0.07);
        tone(783.99, 0.28, 'sine', 0.07, null, 0.15);
        break;
      case 'relic':
        tone(523.25, 0.22, 'triangle', 0.09, null, 0);
        tone(659.25, 0.22, 'triangle', 0.09, null, 0.09);
        tone(783.99, 0.25, 'triangle', 0.09, null, 0.18);
        tone(1046.5, 0.5, 'sine', 0.1, null, 0.28);
        break;
      case 'enter_dungeon':
        tone(320, 0.28, 'sine', 0.07, 190);
        break;
      case 'exit_dungeon':
        tone(220, 0.26, 'sine', 0.07, 380);
        break;
      case 'warp_home':
        tone(523.25, 0.18, 'sine', 0.065, 783.99);
        tone(659.25, 0.26, 'triangle', 0.055, 1046.5, 0.07);
        break;
      case 'new_day':
        tone(392.0, 0.24, 'sine', 0.055);
        tone(523.25, 0.32, 'sine', 0.05, null, 0.12);
        break;
      case 'weather_change':
        tone(329.63, 0.28, 'sine', 0.035, 392.0);
        break;
      case 'dash':
        tone(220, 0.14, 'triangle', 0.055, 420);
        break;
      case 'brook_hop':
        tone(260, 0.18, 'sine', 0.075, 580);
        tone(340, 0.12, 'triangle', 0.045, 220, 0.14);
        break;
      case 'lantern_pulse':
        tone(392, 0.22, 'sine', 0.075, 587.33);
        tone(587.33, 0.28, 'triangle', 0.05, 783.99, 0.04);
        break;
      case 'hoop': {
        const idx = Math.max(0, Math.min(PENTATONIC.length - 1, (meta.combo || 2) % PENTATONIC.length));
        tone(PENTATONIC[idx], 0.18, 'triangle', 0.085, PENTATONIC[idx] * 1.25);
        tone(PENTATONIC[Math.min(PENTATONIC.length - 1, idx + 2)], 0.26, 'sine', 0.065, null, 0.06);
        break;
      }
      case 'bud_bloom':
        tone(523.25, 0.16, 'sine', 0.075);
        tone(659.25, 0.18, 'sine', 0.075, null, 0.05);
        tone(783.99, 0.24, 'triangle', 0.07, null, 0.1);
        break;
      case 'star_cache':
        tone(523.25, 0.18, 'triangle', 0.08);
        tone(659.25, 0.2, 'triangle', 0.08, null, 0.06);
        tone(987.77, 0.34, 'sine', 0.085, null, 0.13);
        break;
      case 'surge_start':
        tone(392.0, 0.32, 'sine', 0.085, 587.33);
        tone(587.33, 0.42, 'triangle', 0.065, 783.99, 0.08);
        break;
      case 'forage_bonus': {
        const idx = Math.max(0, Math.min(PENTATONIC.length - 1, (meta.streak || 3) - 1));
        tone(PENTATONIC[idx], 0.16, 'triangle', 0.08);
        tone(PENTATONIC[idx] * 1.25, 0.22, 'sine', 0.065, null, 0.06);
        break;
      }
      case 'wisp_catch':
        tone(659.25, 0.15, 'sine', 0.07, 880);
        tone(987.77, 0.24, 'sine', 0.06, 1174.66, 0.06);
        break;
      case 'shrine_stone': {
        const pitches = [392.0, 523.25, 659.25];
        const f = pitches[Math.max(0, Math.min(2, (meta.stoneIndex || 1) - 1))];
        tone(f, 0.32, 'triangle', 0.085);
        break;
      }
      case 'shrine_complete':
        tone(392.0, 0.24, 'triangle', 0.08);
        tone(523.25, 0.26, 'triangle', 0.08, null, 0.08);
        tone(659.25, 0.28, 'triangle', 0.085, null, 0.16);
        tone(783.99, 0.46, 'sine', 0.095, null, 0.24);
        break;
      case 'starfall_pickup':
        tone(783.99, 0.18, 'sine', 0.08, 1046.5);
        tone(1174.66, 0.32, 'triangle', 0.07, null, 0.07);
        break;
      case 'wind_chime':
        tone(880, 0.2, 'sine', 0.055);
        tone(1046.5, 0.24, 'sine', 0.05, null, 0.05);
        tone(1318.5, 0.28, 'sine', 0.045, null, 0.1);
        break;
      case 'hearth_upgrade':
        tone(329.63, 0.24, 'triangle', 0.085);
        tone(440.0, 0.26, 'triangle', 0.085, null, 0.09);
        tone(523.25, 0.28, 'triangle', 0.09, null, 0.18);
        tone(659.25, 0.48, 'sine', 0.1, null, 0.27);
        break;
      case 'portal_repaired':
        tone(392.0, 0.24, 'triangle', 0.085);
        tone(493.88, 0.26, 'triangle', 0.085, null, 0.08);
        tone(587.33, 0.28, 'triangle', 0.09, null, 0.16);
        tone(783.99, 0.36, 'sine', 0.095, null, 0.24);
        tone(1046.5, 0.52, 'sine', 0.09, null, 0.32);
        break;
      case 'island_travel':
        tone(261.63, 0.26, 'sine', 0.07, 523.25);
        tone(392.0, 0.32, 'triangle', 0.065, 783.99, 0.08);
        tone(659.25, 0.44, 'sine', 0.06, 987.77, 0.16);
        break;
      case 'portal_need_resources':
        tone(240, 0.11, 'triangle', 0.055, 200);
        tone(190, 0.14, 'triangle', 0.05, 165, 0.09);
        break;
      case 'open_dialogue':
        tone(440, 0.12, 'sine', 0.055, 523.25);
        break;
      case 'journal_unlock':
        tone(523.25, 0.15, 'triangle', 0.07);
        tone(659.25, 0.18, 'triangle', 0.07, null, 0.06);
        tone(783.99, 0.24, 'sine', 0.075, null, 0.13);
        break;
      case 'quest_update':
        tone(392.0, 0.18, 'triangle', 0.075);
        tone(523.25, 0.24, 'sine', 0.08, null, 0.08);
        break;
      case 'rescue':
        tone(280, 0.25, 'sine', 0.06, 170);
        break;
      default:
        break;
    }
  }

  return {
    play,
    unlock: ensureCtx,
    suspend: () => {
      if (ctx && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      }
    },
    destroy: () => {
      if (ctx && ctx.state !== 'closed') {
        ctx.close().catch(() => {});
      }
      ctx = null;
      masterGain = null;
      compressor = null;
      activeVoices = 0;
    },
    isMuted: () => muted,
    setMuted: (val: boolean) => {
      muted = Boolean(val);
      if (!muted) ensureCtx();
      syncMasterGain();
      return muted;
    },
    toggleMute: () => {
      muted = !muted;
      if (!muted) ensureCtx();
      syncMasterGain();
      return muted;
    }
  };
}
