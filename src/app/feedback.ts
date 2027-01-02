/**
 * Maps simulation GameEvent streams to audio SFX, particles, floating callouts,
 * transient toasts, dirty-flag autosaves, and HUD/victory triggers.
 * Pure presentation layer: does NOT mutate GameState.
 */

import type { AudioSystem } from '../audio/audioTypes.ts';
import { OW_TILE, RESOURCE, RESOURCE_META, TIER_INFO, WEATHER_TYPES } from '../core/constants.ts';
import { getActivePlayerPos } from '../core/gameState.ts';
import { ISLAND_DEFS } from '../core/islands.ts';
import { RECIPE_BY_ID } from '../core/recipes.ts';
import type { GameEvent, GameState, ResourceId } from '../core/types.ts';
import { formatCaveName, formatNumber, type MessageKey, t, tKey } from '../i18n/core.ts';
import type { ParticleSystem } from '../render/renderTypes.ts';
import type { SavePriority } from './saveManager.ts';

export interface VictoryData {
  day: number;
  vaults: number;
  stars: number;
  rescues: number;
}

export interface FeedbackContext {
  state: GameState;
  audio: AudioSystem;
  particles: ParticleSystem;
  showToast: (msg: string, duration?: number) => void;
  markSaveDirty: (priority?: SavePriority) => void;
  onAutoInteract: () => void;
  onHudSync: () => void;
  onVictory: (data: VictoryData) => void;
  onOpenDialogue: (ev: Extract<GameEvent, { type: 'open_dialogue' }>) => void;
  getGlobalMasteryStars: () => number;
}

function formatStars(n: number): string {
  const s = Math.max(0, Math.min(3, n || 0));
  return '★'.repeat(s) + '☆'.repeat(3 - s);
}

function resourceLabel(res: ResourceId): string {
  const meta = RESOURCE_META[res];
  return meta ? tKey(meta.labelKey) : res;
}

const WEATHER_TOAST_KEYS: Partial<Record<string, MessageKey>> = {
  [WEATHER_TYPES.SUNBEAM]: 'toast.weather.sunbeam',
  [WEATHER_TYPES.BREEZE]: 'toast.weather.breeze',
  [WEATHER_TYPES.FIREFLIES]: 'toast.weather.fireflies',
  [WEATHER_TYPES.STARFALL]: 'toast.weather.starfall'
};

export function handleGameEvents(events: readonly GameEvent[], ctx: FeedbackContext): void {
  const { state, audio, particles, showToast, markSaveDirty } = ctx;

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
      const tag = ev.sunbeam ? ' ☀' : ev.streak >= 3 ? ` ×${formatNumber(ev.streak)}` : '';
      particles.addCallout(
        ev.x,
        ev.y - 10,
        t('callout.gather', { amount: formatNumber(ev.amount), resource: resourceLabel(ev.resource), tag }),
        '#fff6da'
      );
      markSaveDirty('normal');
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
      particles.emit(ev.x, ev.y, {
        count: 12,
        color: '#9ee6ff',
        speed: 80,
        life: 0.45,
        ring: true,
        size: 14
      });
      particles.addCallout(ev.x, ev.y - 14, t('callout.hop'), '#ccf4ff');
    } else if (ev.type === 'wind_chime') {
      particles.emit(ev.x, ev.y, {
        count: 10,
        color: '#78f5e1',
        speed: 75,
        life: 0.45,
        ring: true,
        size: 16
      });
      particles.addCallout(ev.x, ev.y - 16, t('callout.tailwind'), '#a8fff2');
    } else if (ev.type === 'wisp_catch') {
      particles.emit(ev.x, ev.y, {
        count: 14,
        color: ev.kind === 'guide' ? '#72f7e4' : '#ffdb73',
        speed: 95,
        life: 0.55
      });
      particles.addCallout(
        ev.x,
        ev.y - 14,
        t('callout.wispCatch', { amount: formatNumber(ev.amount), resource: resourceLabel(ev.resource) }),
        '#fff3b8'
      );
      markSaveDirty('normal');
    } else if (ev.type === 'shrine_stone') {
      particles.emit(ev.x, ev.y, { count: 12, color: '#cfa8ff', speed: 88, life: 0.5, ring: true, size: 14 });
      particles.addCallout(
        ev.x,
        ev.y - 14,
        t('callout.shrineStone', { index: formatNumber(ev.stoneIndex) }),
        '#e6d1ff'
      );
    } else if (ev.type === 'shrine_complete') {
      particles.emit(ev.x, ev.y, { count: 24, color: '#ffe07a', speed: 120, life: 0.8 });
      showToast(t('toast.shrineComplete'), 3.0);
      markSaveDirty('immediate');
    } else if (ev.type === 'starfall_pickup') {
      particles.emit(ev.x, ev.y, { count: 18, color: '#fff39e', speed: 110, life: 0.65, streak: true });
      particles.addCallout(
        ev.x,
        ev.y - 14,
        t('callout.starfall', { quartz: resourceLabel(RESOURCE.CRYSTAL) }),
        '#fff5b8'
      );
      markSaveDirty('normal');
    } else if (ev.type === 'hearth_upgrade') {
      particles.emit(ev.x, ev.y, { count: 26, color: '#ffd65c', speed: 125, life: 0.85 });
      showToast(t('toast.hearthUpgrade', { level: formatNumber(ev.level), name: tKey(ev.nameKey) }), 3.2);
      markSaveDirty('immediate');
    } else if (ev.type === 'weather_change') {
      const key = WEATHER_TOAST_KEYS[ev.weather];
      if (key) showToast(t(key), 2.8);
    } else if (ev.type === 'lantern_pulse') {
      particles.emit(ev.x, ev.y, {
        count: 10,
        color: state.gear.lantern ? '#78f5e1' : '#ffe285',
        speed: 95,
        life: 0.35,
        streak: true
      });
    } else if (ev.type === 'hoop') {
      particles.emit(ev.x, ev.y, {
        count: 14,
        color: '#ffd966',
        speed: 105,
        life: 0.5,
        ring: true,
        size: 16
      });
      particles.addCallout(ev.x, ev.y - 12, t('callout.hoop', { combo: formatNumber(ev.combo) }), '#fff0a3');
    } else if (ev.type === 'bud_bloom') {
      particles.emit(ev.x, ev.y, { count: 16, color: '#78f5e1', speed: 105, life: 0.6 });
      particles.addCallout(ev.x, ev.y - 12, t('callout.budBloom'), '#a8fff2');
    } else if (ev.type === 'star_cache') {
      particles.emit(ev.x, ev.y, { count: 20, color: '#ffd966', speed: 120, life: 0.7 });
      const baseLabel = ev.harmony
        ? t('callout.harmonyBell', { quartz: resourceLabel(RESOURCE.CRYSTAL) })
        : t('callout.starCache', { amount: formatNumber(ev.amount), resource: resourceLabel(ev.resource) });
      const label =
        ev.bonusResource && !ev.harmony
          ? `${baseLabel} · +${formatNumber(1)} ${resourceLabel(ev.bonusResource)}`
          : baseLabel;
      particles.addCallout(ev.x, ev.y - 14, label, '#fff0a3');
      markSaveDirty('normal');
    } else if (ev.type === 'surge_start') {
      particles.emit(ev.x, ev.y, {
        count: 18,
        color: '#ffd65c',
        speed: 115,
        life: 0.6,
        ring: true,
        size: 18
      });
      showToast(t('toast.surgeStart'), 2.2);
    } else if (ev.type === 'pickup_satchel') {
      particles.emit(ev.x, ev.y, { count: 12, color: '#ffe8a3', speed: 70, life: 0.48 });
      markSaveDirty('normal');
    } else if (ev.type === 'pickup') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: 9, color: col, speed: 62, life: 0.42 });
      const key = ev.bonus ? 'callout.pickupBonus' : 'callout.pickup';
      particles.addCallout(
        ev.x,
        ev.y - 8,
        t(key, { amount: formatNumber(ev.amount), resource: resourceLabel(ev.resource) }),
        col
      );
      markSaveDirty('normal');
    } else if (ev.type === 'chime') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: 12, color: col, speed: 75, life: 0.5, ring: true, size: 12 });
      particles.addCallout(
        ev.x,
        ev.y - 12,
        t('callout.pickup', { amount: formatNumber(ev.amount), resource: resourceLabel(ev.resource) }),
        col
      );
      markSaveDirty('normal');
    } else if (ev.type === 'spore_bounce') {
      particles.emit(ev.x, ev.y, {
        count: 10,
        color: ev.wisp ? '#88f5ff' : '#ffae94',
        speed: 80,
        life: 0.45,
        ring: true,
        size: 14
      });
    } else if (ev.type === 'switch') {
      particles.emit(ev.x, ev.y, { count: 16, color: '#69f2df', speed: 100, life: 0.55 });
      showToast(t('toast.rootCurtainOpen'));
    } else if (ev.type === 'relic') {
      particles.emit(ev.x, ev.y, { count: 26, color: '#ffdf6b', speed: 130, life: 0.85 });
      const starStr = formatStars(ev.stars || 1);
      const base = ev.isMasteryRun
        ? t('toast.relicMastery', { stars: starStr })
        : t('toast.relicClaim', {
            stars: starStr,
            count: formatNumber(ev.rewardCount),
            resource: resourceLabel(ev.reward)
          });
      showToast(
        ev.masteryBonus ? t('toast.relicWithBonus', { base, quartz: resourceLabel(RESOURCE.CRYSTAL) }) : base,
        3.2
      );
      markSaveDirty('immediate');
      if (ev.reward === RESOURCE.SUNSTONE && !ev.isMasteryRun) {
        ctx.onVictory({
          day: state.day,
          vaults: state.clearedDungeons.size,
          stars: ctx.getGlobalMasteryStars(),
          rescues: state.stats.rescues
        });
      }
    } else if (ev.type === 'gear_crafted') {
      const pos = getActivePlayerPos(state);
      showToast(t('toast.gearCrafted', { name: tKey(ev.nameKey) }), 2.6);
      particles.emit(pos.x, pos.y, { count: 20, color: '#78f5e1', speed: 95, life: 0.6 });
      markSaveDirty('immediate');
    } else if (ev.type === 'structure_placed') {
      const recipe = RECIPE_BY_ID[ev.structureType];
      const builtLabel = recipe ? tKey(recipe.nameKey) : ev.structureType.replace('_', ' ');
      showToast(t('toast.structurePlaced', { name: builtLabel }), 2.0);
      particles.emit((ev.tx + 0.5) * OW_TILE, (ev.ty + 0.5) * OW_TILE, {
        count: 14,
        color: '#ffd27a',
        speed: 72,
        life: 0.5
      });
      markSaveDirty('immediate');
    } else if (ev.type === 'rescue') {
      showToast(t('toast.rescue'), 3.2);
      particles.clear();
      markSaveDirty('immediate');
    } else if (ev.type === 'warp_home') {
      particles.emit(ev.x, ev.y, { count: 16, color: '#78f5e1', speed: 80, life: 0.5 });
      markSaveDirty('normal');
    } else if (ev.type === 'enter_dungeon') {
      particles.clear();
      const tierName = formatCaveName(
        ev.entrance.nameKey || TIER_INFO[ev.entrance.tier].nameKey,
        ev.entrance.nameParams
      );
      showToast(ev.isMasteryRun ? t('toast.enterMastery', { name: tierName }) : tierName, 2.2);
      markSaveDirty('immediate');
      ctx.onHudSync();
    } else if (ev.type === 'exit_dungeon') {
      particles.clear();
      markSaveDirty('immediate');
      ctx.onHudSync();
    } else if (ev.type === 'consume' || ev.type === 'eat') {
      const pos = getActivePlayerPos(state);
      particles.emit(pos.x, pos.y, { count: 10, color: '#ff9fa6', speed: 48, life: 0.5 });
      const msg =
        ev.type === 'consume' && ev.recipeId === 'sunbeam_brew'
          ? t('callout.sunbeamBrew')
          : ev.type === 'consume'
            ? t('callout.warmTreat')
            : t('callout.eatBerry');
      particles.addCallout(pos.x, pos.y - 16, msg, '#ffd6a1');
      markSaveDirty('normal');
    } else if (ev.type === 'portal_repaired') {
      particles.emit(ev.x, ev.y, {
        count: 28,
        color: '#5ef2db',
        speed: 130,
        life: 0.9,
        ring: true,
        size: 18
      });
      particles.emit(ev.x, ev.y, { count: 20, color: '#ffe07a', speed: 110, life: 0.75 });
      const targetDef = ISLAND_DEFS[ev.targetIslandId];
      const targetName = targetDef ? tKey(targetDef.nameKey) : ev.targetIslandId;
      showToast(t('toast.portalRepaired', { island: targetName }), 3.4);
      ctx.onHudSync();
      markSaveDirty('immediate');
    } else if (ev.type === 'portal_need_resources') {
      const needStr = Object.entries(ev.missing || {})
        .map(([res, amt]) =>
          t('toast.portalNeedItem', {
            amount: formatNumber(amt),
            resource: resourceLabel(res as ResourceId)
          })
        )
        .join(', ');
      showToast(
        needStr ? t('toast.portalNeedResources', { items: needStr }) : t('toast.portalNeedMore'),
        2.8
      );
    } else if (ev.type === 'island_travel') {
      particles.clear();
      const targetDef = ISLAND_DEFS[ev.islandId];
      const islandName = targetDef ? tKey(targetDef.nameKey) : ev.islandId;
      const climateLabel = targetDef ? tKey(targetDef.climateKey) : ev.climate;
      showToast(t('toast.islandTravel', { island: islandName, climate: climateLabel }), 2.8);
      ctx.onHudSync();
      markSaveDirty('immediate');
    } else if (ev.type === 'new_day') {
      showToast(t('toast.newDay', { day: formatNumber(ev.day) }), 2.0);
      markSaveDirty('normal');
    } else if (ev.type === 'open_dialogue') {
      ctx.onOpenDialogue(ev);
    } else if (ev.type === 'journal_unlock') {
      if (ev.x !== undefined && ev.y !== undefined) {
        particles.emit(ev.x, ev.y, { count: 14, color: '#d2a8ff', speed: 82, life: 0.55 });
      }
      showToast(t('toast.journalUnlocked', { title: tKey(ev.titleKey) }), 2.8);
      ctx.onHudSync();
      markSaveDirty('normal');
    } else if (ev.type === 'quest_update') {
      showToast(
        t(ev.status === 'completed' ? 'toast.questCompleted' : 'toast.questStarted', {
          title: tKey(ev.titleKey)
        }),
        3.0
      );
      ctx.onHudSync();
      markSaveDirty('normal');
    }
  }
}
