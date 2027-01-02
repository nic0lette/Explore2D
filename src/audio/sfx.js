/**
 * Gentle procedural Web Audio synthesizer for peaceful cozy sound effects.
 * Unlocked automatically on first user gesture; respects mute toggle.
 */

export function createAudio() {
  let ctx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, dur = 0.14, type = 'sine', gainVal = 0.08, slideTo = null, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const PENTATONIC = [392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

  function play(eventType, meta = {}) {
    if (muted) return;
    switch (eventType) {
      case 'gather':
      case 'pickup':
        tone(520 + Math.random() * 110, 0.11, 'triangle', 0.075, 760);
        break;
      case 'dig_dirt':
        tone(170 + Math.random() * 35, 0.075, 'triangle', 0.06, 115);
        break;
      case 'dig_stone':
        tone(280 + Math.random() * 40, 0.09, 'sine', 0.065, 190);
        break;
      case 'dig_moss':
        tone(440, 0.12, 'sine', 0.06, 620);
        break;
      case 'dig_crystal':
        tone(659.25, 0.15, 'triangle', 0.075, 987.77);
        break;
      case 'chime': {
        const idx = Math.max(0, Math.min(PENTATONIC.length - 1, (meta.combo || 1) - 1));
        tone(PENTATONIC[idx], 0.24, 'sine', 0.085);
        break;
      }
      case 'spore_bounce':
        tone(240, 0.18, 'sine', 0.09, 520);
        break;
      case 'splash':
        tone(340, 0.1, 'sine', 0.045, 220);
        break;
      case 'jump':
        tone(250, 0.12, 'sine', 0.06, 440);
        break;
      case 'doublejump':
        tone(340, 0.13, 'triangle', 0.07, 620);
        break;
      case 'walljump':
        tone(290, 0.11, 'sine', 0.065, 510);
        break;
      case 'bounce':
        tone(190, 0.24, 'sine', 0.11, 610);
        break;
      case 'crumble_start':
        tone(150, 0.09, 'triangle', 0.04, 115);
        break;
      case 'switch':
        tone(440, 0.18, 'triangle', 0.08);
        tone(554.37, 0.22, 'triangle', 0.07, null, 0.07);
        tone(659.25, 0.28, 'sine', 0.07, null, 0.14);
        break;
      case 'checkpoint':
        tone(523.25, 0.18, 'sine', 0.07);
        tone(659.25, 0.24, 'sine', 0.06, null, 0.08);
        break;
      case 'craft':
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
        tone(783.99, 0.24, 'triangle', 0.07, null, 0.10);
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
        tone(1318.5, 0.28, 'sine', 0.045, null, 0.10);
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
      case 'hazard_respawn':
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
    isMuted: () => muted,
    setMuted: (val) => {
      muted = Boolean(val);
      return muted;
    },
    toggleMute: () => {
      muted = !muted;
      return muted;
    }
  };
}
