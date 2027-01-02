/**
 * Maps simulation GameEvent streams to audio SFX, particles, floating callouts,
 * transient toasts, autosaves, and HUD/victory triggers.
 */

import { OW_TILE, RESOURCE, RESOURCE_META, TIER_INFO, WEATHER_TYPES } from '../core/constants.ts';
import { RECIPE_BY_ID } from '../core/recipes.ts';
import type { AudioSystem, GameEvent, GameState, ParticleSystem } from '../core/types.ts';

export interface FeedbackContext {
  state: GameState;
  audio: AudioSystem;
  particles: ParticleSystem;
  showToast: (msg: string, duration?: number) => void;
  saveGame: () => void;
  onAutoInteract: () => void;
  onHudSync: () => void;
  onVictory: (statsText: string) => void;
  getGlobalMasteryStars: () => number;
}

function formatStars(n: number): string {
  const s = Math.max(0, Math.min(3, n || 0));
  return '★'.repeat(s) + '☆'.repeat(3 - s);
}

const WEATHER_TOASTS: Partial<Record<string, string>> = {
  [WEATHER_TYPES.SUNBEAM]: 'Sunbeam Morning · 2× Gather in light!',
  [WEATHER_TYPES.BREEZE]: 'Breeze Gust · Faster tailwind dashes!',
  [WEATHER_TYPES.FIREFLIES]: 'Firefly Dusk · 2× Wisp rewards!',
  [WEATHER_TYPES.STARFALL]: 'Starfall Night · Follow gold edge pips!'
};

export function handleGameEvents(events: readonly GameEvent[], ctx: FeedbackContext): void {
  const { state, audio, particles, showToast, saveGame } = ctx;

  for (const ev of events) {
    audio.play(
      ev.type,
      ev.type === 'chime' || ev.type === 'hoop'
        ? { combo: ev.combo }
        : ev.type === 'shrine_stone'
          ? { stoneIndex: ev.stoneIndex }
          : ev.type === 'forage_bonus'
            ? { streak: ev.streak }
            : undefined
    );

    if (ev.type === 'auto_interact') {
      ctx.onAutoInteract();
    } else if (ev.type === 'gather') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, {
        count: ev.fromDash ? 12 : 10,
        color: col,
        speed: ev.fromDash ? 88 : 68,
        life: 0.45,
        streak: ev.fromDash
      });
      const tag = ev.sunbeam ? ' ☀' : ev.streak >= 3 ? ` ×${ev.streak}` : '';
      particles.addCallout(ev.x, ev.y - 10, `+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}${tag}`, '#fff6da');
      saveGame();
    } else if (ev.type === 'forage_bonus') {
      particles.emit(ev.x, ev.y, { count: 10, color: '#ffdf6b', speed: 92, life: 0.5, ring: true, size: 12 });
    } else if (ev.type === 'dash') {
      particles.emit(ev.x, ev.y, {
        count: 8,
        color: '#ffe8a3',
        speed: 85,
        life: 0.3,
        angle: Math.atan2(-ev.dy, -ev.dx),
        spread: 1.0,
        streak: true
      });
    } else if (ev.type === 'brook_hop') {
      particles.emit(ev.x, ev.y, { count: 12, color: '#9ee6ff', speed: 80, life: 0.45, ring: true, size: 14 });
      particles.addCallout(ev.x, ev.y - 14, 'Hop!', '#ccf4ff');
    } else if (ev.type === 'wind_chime') {
      particles.emit(ev.x, ev.y, { count: 10, color: '#78f5e1', speed: 75, life: 0.45, ring: true, size: 16 });
      particles.addCallout(ev.x, ev.y - 16, 'Tailwind!', '#a8fff2');
    } else if (ev.type === 'wisp_catch') {
      particles.emit(ev.x, ev.y, { count: 14, color: ev.kind === 'guide' ? '#72f7e4' : '#ffdb73', speed: 95, life: 0.55 });
      particles.addCallout(ev.x, ev.y - 14, `+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource} · Warmth`, '#fff3b8');
      saveGame();
    } else if (ev.type === 'shrine_stone') {
      particles.emit(ev.x, ev.y, { count: 12, color: '#cfa8ff', speed: 88, life: 0.5, ring: true, size: 14 });
      particles.addCallout(ev.x, ev.y - 14, `Chime ${ev.stoneIndex}/3`, '#e6d1ff');
    } else if (ev.type === 'shrine_complete') {
      particles.emit(ev.x, ev.y, { count: 24, color: '#ffe07a', speed: 120, life: 0.8 });
      showToast('Chime Shrine Harmonized! +Quartz & Harmony Aura', 3.0);
      saveGame();
    } else if (ev.type === 'starfall_pickup') {
      particles.emit(ev.x, ev.y, { count: 18, color: '#fff39e', speed: 110, life: 0.65, streak: true });
      particles.addCallout(ev.x, ev.y - 14, '+1 Quartz · +25 Warmth', '#fff5b8');
      saveGame();
    } else if (ev.type === 'hearth_upgrade') {
      particles.emit(ev.x, ev.y, { count: 26, color: '#ffd65c', speed: 125, life: 0.85 });
      showToast(`Hearth Upgraded: Lv ${ev.level} ${ev.name}!`, 3.2);
      saveGame();
    } else if (ev.type === 'weather_change') {
      const msg = WEATHER_TOASTS[ev.weather];
      if (msg) showToast(msg, 2.8);
    } else if (ev.type === 'lantern_pulse') {
      particles.emit(ev.x, ev.y, { count: 10, color: state.gear.lantern ? '#78f5e1' : '#ffe285', speed: 95, life: 0.35, streak: true });
    } else if (ev.type === 'hoop') {
      particles.emit(ev.x, ev.y, { count: 14, color: '#ffd966', speed: 105, life: 0.5, ring: true, size: 16 });
      particles.addCallout(ev.x, ev.y - 12, `Boost! ×${ev.combo}`, '#fff0a3');
    } else if (ev.type === 'bud_bloom') {
      particles.emit(ev.x, ev.y, { count: 16, color: '#78f5e1', speed: 105, life: 0.6 });
      particles.addCallout(ev.x, ev.y - 12, 'Bloom! +Updraft', '#a8fff2');
    } else if (ev.type === 'star_cache') {
      particles.emit(ev.x, ev.y, { count: 20, color: '#ffd966', speed: 120, life: 0.7 });
      const label = ev.harmony ? 'Harmony Bell! +1 Quartz' : `Cache! +${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}`;
      particles.addCallout(ev.x, ev.y - 14, label, '#fff0a3');
      saveGame();
    } else if (ev.type === 'surge_start') {
      particles.emit(ev.x, ev.y, { count: 18, color: '#ffd65c', speed: 115, life: 0.6, ring: true, size: 18 });
      showToast('LANTERN SURGE! Warmth paused & magnet active!', 2.2);
    } else if (ev.type === 'pickup_satchel') {
      particles.emit(ev.x, ev.y, { count: 12, color: '#ffe8a3', speed: 70, life: 0.48 });
      saveGame();
    } else if (ev.type === 'pickup') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: 9, color: col, speed: 62, life: 0.42 });
      particles.addCallout(ev.x, ev.y - 8, `${ev.bonus ? 'Bonus ' : ''}+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}`, col);
      saveGame();
    } else if (ev.type === 'chime') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: 12, color: col, speed: 75, life: 0.5, ring: true, size: 12 });
      particles.addCallout(ev.x, ev.y - 12, `+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}`, col);
      saveGame();
    } else if (ev.type === 'spore_bounce') {
      particles.emit(ev.x, ev.y, { count: 10, color: ev.wisp ? '#88f5ff' : '#ffae94', speed: 80, life: 0.45, ring: true, size: 14 });
    } else if (ev.type === 'switch') {
      particles.emit(ev.x, ev.y, { count: 16, color: '#69f2df', speed: 100, life: 0.55 });
      showToast('Root Curtain Opened!');
    } else if (ev.type === 'relic') {
      const label = RESOURCE_META[ev.reward]?.label || ev.reward;
      particles.emit(ev.x, ev.y, { count: 26, color: '#ffdf6b', speed: 130, life: 0.85 });
      const starStr = formatStars(ev.stars || 1);
      const base = ev.isMasteryRun ? `Mastery ${starStr}` : `${starStr} · +${ev.rewardCount}× ${label}`;
      showToast(ev.masteryBonus ? `${base} · 3★ Bonus +2 Quartz!` : base, 3.2);
      saveGame();
      if (ev.reward === RESOURCE.SUNSTONE && !state.victoryShown) {
        state.victoryShown = true;
        const statsText = `Day ${state.day} · ${state.clearedDungeons.size} Vaults · ★ ${ctx.getGlobalMasteryStars()} · ${state.stats.rescues} Rescues`;
        ctx.onVictory(statsText);
      }
    } else if (ev.type === 'gear_crafted') {
      showToast(`Crafted ${ev.name}!`, 2.6);
      particles.emit(state.player.x, state.player.y, { count: 20, color: '#78f5e1', speed: 95, life: 0.6 });
      saveGame();
    } else if (ev.type === 'structure_placed') {
      const builtLabel = RECIPE_BY_ID[ev.structureType]?.name || ev.structureType.replace('_', ' ');
      showToast(`Built ${builtLabel}!`, 2.0);
      particles.emit((ev.tx + 0.5) * OW_TILE, (ev.ty + 0.5) * OW_TILE, { count: 14, color: '#ffd27a', speed: 72, life: 0.5 });
      saveGame();
    } else if (ev.type === 'rescue') {
      showToast('Warm breeze carried you back to camp.', 3.2);
      particles.clear();
      saveGame();
    } else if (ev.type === 'warp_home') {
      particles.emit(ev.x, ev.y, { count: 16, color: '#78f5e1', speed: 80, life: 0.5 });
      saveGame();
    } else if (ev.type === 'enter_dungeon') {
      particles.clear();
      showToast(ev.isMasteryRun ? `${TIER_INFO[ev.entrance.tier].name} (Mastery Run)` : TIER_INFO[ev.entrance.tier].name, 2.2);
      saveGame();
      ctx.onHudSync();
    } else if (ev.type === 'exit_dungeon') {
      particles.clear();
      saveGame();
      ctx.onHudSync();
    } else if (ev.type === 'consume' || ev.type === 'eat') {
      particles.emit(state.player.x, state.player.y, { count: 10, color: '#ff9fa6', speed: 48, life: 0.5 });
      const msg = ev.type === 'consume' && ev.recipeId === 'sunbeam_brew'
        ? '+60 Warmth & Flow Elixir!'
        : ev.type === 'consume'
          ? '+45 Warmth & Energy'
          : '+Warmth';
      particles.addCallout(state.player.x, state.player.y - 16, msg, '#ffd6a1');
      saveGame();
    } else if (ev.type === 'portal_repaired') {
      particles.emit(ev.x, ev.y, { count: 28, color: '#5ef2db', speed: 130, life: 0.9, ring: true, size: 18 });
      particles.emit(ev.x, ev.y, { count: 20, color: '#ffe07a', speed: 110, life: 0.75 });
      showToast(`Portal Repaired! ${ev.targetName} linked to Sea Chart!`, 3.4);
      ctx.onHudSync();
      saveGame();
    } else if (ev.type === 'portal_need_resources') {
      const needStr = Object.entries(ev.missing || {})
        .map(([res, amt]) => `${amt} ${RESOURCE_META[res as keyof typeof RESOURCE_META]?.label || res}`)
        .join(', ');
      showToast(needStr ? `Need ${needStr} to repair portal` : 'Need more resources to repair portal', 2.8);
    } else if (ev.type === 'island_travel') {
      particles.clear();
      showToast(`Arrived at ${ev.islandName} (${ev.climateLabel})`, 2.8);
      ctx.onHudSync();
      saveGame();
    } else if (ev.type === 'new_day') {
      showToast(`Day ${ev.day} begins`, 2.0);
      saveGame();
    }
  }
}
