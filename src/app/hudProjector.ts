/**
 * Projects simulation state into fine-grained reactive HUD / modal view models
 * and provides the single shared computeDashState() helper for input & UI.
 */

import { OW_PLAYER, RESOURCE, RESOURCE_META, STRUCTURE, WEATHER_TYPES } from '../core/constants.ts';
import { ISLAND_DEFS, ISLAND_ORDER } from '../core/islands.ts';
import { getBiomeAt, getDayPhase, isNearLitFire } from '../core/overworldSim.ts';
import { canAfford, getNextHearthUpgrade, RECIPE_BY_ID, RECIPES } from '../core/recipes.ts';
import { getAvailableChoices, getUnreadJournalCount } from '../core/storyEngine.ts';
import type { ActiveDialogueSession, DashVisualState, GameState, ResourceId } from '../core/types.ts';
import { getBiomeDef } from '../data/biomes.ts';
import { DIALOGUES } from '../data/story.ts';
import { formatCaveName, formatNumber, type MessageKey, t, tKey, tp } from '../i18n/core.ts';
import { i18n } from '../i18n/store.svelte.ts';
import type { InventoryPill, UiStore } from './uiStore.svelte.ts';

const INV_SHOW_ORDER: readonly ResourceId[] = [
  RESOURCE.WOOD,
  RESOURCE.STONE,
  RESOURCE.BERRY,
  RESOURCE.FIBER,
  RESOURCE.MOSS,
  RESOURCE.CRYSTAL,
  RESOURCE.AMBER_SHARD,
  RESOURCE.ECHO_CRYSTAL,
  RESOURCE.GALE_FEATHER,
  RESOURCE.SUNSTONE
];

const ALWAYS_SHOW_INV = new Set<ResourceId>([
  RESOURCE.WOOD,
  RESOURCE.STONE,
  RESOURCE.BERRY,
  RESOURCE.FIBER,
  RESOURCE.CRYSTAL
]);

const WEATHER_LABEL_KEYS: Partial<Record<string, MessageKey>> = {
  [WEATHER_TYPES.SUNBEAM]: 'weather.sunbeam',
  [WEATHER_TYPES.BREEZE]: 'weather.breeze',
  [WEATHER_TYPES.FIREFLIES]: 'weather.fireflies',
  [WEATHER_TYPES.STARFALL]: 'weather.starfall'
};

export function computeDashState(state: GameState, blocked: boolean, out?: DashVisualState): DashVisualState {
  const inCave = state.scene === 'dungeon';
  let cdFrac = 0;
  let ready = true;
  if (inCave && state.activeDungeon?.player) {
    const dp = state.activeDungeon.player;
    ready = (dp.pulseCooldown || 0) <= 0;
    cdFrac = dp.pulseCooldown > 0 ? Math.min(1, dp.pulseCooldown / Math.max(0.1, dp.pulseMaxCd || 1.4)) : 0;
  } else {
    const maxCd =
      OW_PLAYER.DASH_COOLDOWN *
      (state.gear.spring_boots ? OW_PLAYER.DASH_BOOT_CD_MULT : 1) *
      ((state.hearthLevel || 1) >= 3 ? OW_PLAYER.DASH_HEARTH3_CD_MULT : 1);
    ready = (state.player.dashCooldown || 0) <= 0;
    cdFrac =
      state.player.dashCooldown > 0 ? Math.min(1, state.player.dashCooldown / Math.max(0.1, maxCd)) : 0;
  }
  const isBlocked = blocked || Boolean(state.placementMode);
  if (out) {
    out.ready = ready;
    out.cdFrac = cdFrac;
    out.inCave = inCave;
    out.blocked = isBlocked;
    return out;
  }
  return { ready, cdFrac, inCave, blocked: isBlocked };
}

export function getIslandMasteryTotals(state: GameState): { stars: number; maxStars: number } {
  let stars = 0;
  const entrances = state.world?.entrances || [];
  const maxStars = entrances.length * 3;
  if (state.caveMastery) {
    for (const ent of entrances) {
      stars += state.caveMastery[ent.id]?.stars || 0;
    }
  }
  return { stars, maxStars };
}

export function getGlobalMasteryStars(state: GameState): number {
  let stars = 0;
  if (state.caveMastery) {
    for (const m of Object.values(state.caveMastery)) {
      if (m?.stars) stars += m.stars;
    }
  }
  return stars;
}

export function hasCraftableUpgrade(state: GameState): boolean {
  const hasHearthHere = state.world.structures.some((s) => s.type === STRUCTURE.HEARTH);
  const nextH = getNextHearthUpgrade(state);
  if (hasHearthHere && nextH?.affordable) return true;
  for (const r of RECIPES) {
    if (r.kind === 'gear' && !state.gear[r.id as keyof typeof state.gear] && canAfford(state.inventory, r)) {
      return true;
    }
  }
  return false;
}

export function createHudProjector(ui: UiStore) {
  let lastInvKey = '';
  const dashScratch: DashVisualState = { ready: true, cdFrac: 0, inCave: false, blocked: false };

  function syncCraftData(state: GameState): void {
    ui.craftData = {
      nextHearth: getNextHearthUpgrade(state),
      hasHearthHere: state.world.structures.some((s) => s.type === STRUCTURE.HEARTH),
      nearFire:
        state.scene === 'overworld' &&
        Boolean(isNearLitFire(state.world, state.player.x, state.player.y, state.hearthLevel || 1)),
      inOverworld: state.scene === 'overworld',
      inventory: { ...state.inventory },
      gear: { ...state.gear }
    };
  }

  function syncMapData(state: GameState): void {
    const mt = getIslandMasteryTotals(state);
    const islandCleared = state.world.entrances.filter((e) => state.clearedDungeons.has(e.id)).length;
    const shrineTotal = state.world.shrines?.length || 0;
    const shrineDone = (state.world.shrines || []).filter((sh) => sh.solved).length;
    const unlockedCount = state.unlockedIslands ? state.unlockedIslands.size : 1;
    ui.mapData = {
      title: state.world.islandNameKey ? tKey(state.world.islandNameKey) : t('map.titleFallback'),
      currentIslandId: state.currentIslandId || 'hearth_isle',
      unlockedIslands: Array.from(state.unlockedIslands || ['hearth_isle']),
      statsText: t('map.stats', {
        size: formatNumber(state.world.size),
        unlocked: formatNumber(unlockedCount),
        totalIslands: formatNumber(ISLAND_ORDER.length),
        islands: tp('stats.islands', ISLAND_ORDER.length),
        clearedCaves: formatNumber(islandCleared),
        totalCaves: formatNumber(state.world.entrances.length),
        caves: tp('stats.caves', state.world.entrances.length),
        solvedShrines: formatNumber(shrineDone),
        totalShrines: formatNumber(shrineTotal),
        shrines: tp('stats.shrines', shrineTotal),
        stars: formatNumber(mt.stars),
        maxStars: formatNumber(mt.maxStars)
      })
    };
  }

  function syncJournalData(state: GameState): void {
    const story = state.story;
    ui.journalData = {
      quests: { ...(story?.quests || {}) },
      discoveredEntries: [...(story?.discoveredEntries || [])],
      readEntries: [...(story?.readEntries || [])]
    };
  }

  function syncDialogueData(state: GameState, session: ActiveDialogueSession | null): void {
    if (!session) {
      ui.dialogueData = null;
      return;
    }
    const script = DIALOGUES[session.dialogueId];
    const node = script?.nodes[session.nodeId];
    if (!node) {
      ui.dialogueData = null;
      return;
    }
    ui.dialogueData = {
      session,
      speaker: tKey(node.speakerKey),
      speakerTitle: node.speakerTitleKey ? tKey(node.speakerTitleKey) : '',
      text: tKey(node.textKey),
      accent: session.accent,
      choices: getAvailableChoices(state, node).map((c) => ({
        id: c.id,
        label: tKey(c.labelKey)
      })),
      hasNext: Boolean(node.nextNodeId)
    };
  }

  function syncHud(state: GameState, force = false): void {
    if (ui.isTitle) return;
    const inCave = state.scene === 'dungeon';
    if (ui.scene !== state.scene) ui.scene = state.scene;
    if (ui.mode !== state.mode) ui.mode = state.mode;
    if (ui.seed !== state.seed) ui.seed = state.seed;

    const phase = getDayPhase(state.timeOfDay);
    const phaseLabel = t(`phase.${phase}` as MessageKey);
    const phaseStr = t('hud.dayPhase', { day: formatNumber(state.day), phase: phaseLabel });

    let biomeLabel: string;
    let dungeonTitle = ui.hud.dungeonTitle;
    let dungeonHint = ui.hud.dungeonHint;
    if (!inCave) {
      const b = getBiomeAt(state.world, state.player.x, state.player.y);
      const islandDef = ISLAND_DEFS[state.currentIslandId];
      const islandShort = islandDef ? tKey(islandDef.shortNameKey) : t('island.fallbackShort');
      const biomeDef = getBiomeDef(b);
      const biomeName = biomeDef ? tKey(biomeDef.nameKey) : t('biome.wilderness');
      biomeLabel = t('hud.islandBiome', { island: islandShort, biome: biomeName });
    } else {
      const dg = state.activeDungeon;
      biomeLabel = t('hud.tierVault', { tier: formatNumber(dg?.tier || 1) });
      dungeonTitle = dg ? formatCaveName(dg.nameKey, dg.nameParams, i18n.locale) : t('cave.fallbackTitle');
      dungeonHint = dg?.relicCollected
        ? t('hud.caveHint.portalOpen')
        : dg?.player?.surgeActive
          ? t('hud.caveHint.surge', { combo: formatNumber(dg.player.flowCombo) })
          : state.gear.glider
            ? t('hud.caveHint.glider')
            : t('hud.caveHint.default');
    }

    const badges: string[] = [];
    if (!inCave && state.player.forageStreak >= 2) {
      badges.push(t('hud.badge.streak', { count: formatNumber(state.player.forageStreak) }));
    }
    if (!inCave && state.weather?.type && state.weather.type !== WEATHER_TYPES.CALM) {
      const key = WEATHER_LABEL_KEYS[state.weather.type];
      if (key) badges.push(t(key));
    }
    if ((state.buffs?.tailwind || 0) > 0) {
      badges.push(t('hud.badge.tailwind', { seconds: formatNumber(Math.ceil(state.buffs.tailwind)) }));
    }
    if ((state.buffs?.flowElixir || 0) > 0) {
      badges.push(t('hud.badge.elixir', { seconds: formatNumber(Math.ceil(state.buffs.flowElixir)) }));
    }

    const ds = computeDashState(state, ui.isTitle || ui.anyModalOpen, dashScratch);
    const cdPct = Math.round(ds.cdFrac * 100);
    const cooling = ds.cdFrac > 0.02;

    let placementVisible = false;
    let placementText = ui.hud.placementText;
    let actionVisible = false;
    let actionLabel = ui.hud.actionLabel;
    if (state.placementMode) {
      placementVisible = true;
      const recipe = RECIPE_BY_ID[state.placementMode];
      const name = recipe ? tKey(recipe.nameKey) : state.placementMode.replace('_', ' ');
      placementText = t('hud.placePrompt', { name });
      actionVisible = true;
      actionLabel = t('action.place');
    } else if (inCave) {
      if (state.activeDungeon?.player?.nearPortal) {
        actionVisible = true;
        actionLabel = t('action.leave');
      }
    } else if (state.interactable) {
      actionVisible = true;
      const k = state.interactable.kind;
      actionLabel =
        k === 'entrance'
          ? state.interactable.cleared
            ? t('action.tierVault', { tier: formatNumber(state.interactable.target.tier) })
            : t('action.enterTier', { tier: formatNumber(state.interactable.target.tier) })
          : k === 'portal_repair'
            ? t('action.repair')
            : k === 'portal_travel'
              ? t('action.travel')
              : k === 'node'
                ? t('action.gather')
                : k === 'npc'
                  ? t('action.talk')
                  : k === 'lore'
                    ? t('action.read')
                    : k === 'waystone' || k === 'hearth_warp'
                      ? t('action.warp')
                      : k === 'hearth_upgrade'
                        ? t('action.upgrade')
                        : k === 'roast'
                          ? t('action.roast')
                          : t('action.take');
    }

    const berries = state.inventory[RESOURCE.BERRY] || 0;
    const eatVisible = berries > 0 && state.mode === 'cozy' && (state.energy < 90 || state.warmth < 90);
    const warmthPct = Math.round(Math.max(0, Math.min(100, state.warmth)) * 2) / 2;
    const energyPct = Math.round(Math.max(0, Math.min(100, state.energy)) * 2) / 2;
    const statusText = badges.join(' · ');
    const statusVisible = badges.length > 0;
    const pulseLabel = inCave ? t('hud.pulse') : t('hud.dash');
    const craftDot = hasCraftableUpgrade(state);
    const journalUnread = getUnreadJournalCount(state);

    // Fine-grained diff assignment avoids allocating a brand-new Svelte $state Proxy every 120ms
    const h = ui.hud;
    if (h.inCave !== inCave) h.inCave = inCave;
    if (h.phaseStr !== phaseStr) h.phaseStr = phaseStr;
    if (h.biomeLabel !== biomeLabel) h.biomeLabel = biomeLabel;
    if (h.warmthPct !== warmthPct) h.warmthPct = warmthPct;
    if (h.energyPct !== energyPct) h.energyPct = energyPct;
    if (h.statusText !== statusText) h.statusText = statusText;
    if (h.statusVisible !== statusVisible) h.statusVisible = statusVisible;
    if (h.dungeonTitle !== dungeonTitle) h.dungeonTitle = dungeonTitle;
    if (h.dungeonHint !== dungeonHint) h.dungeonHint = dungeonHint;
    if (h.pulseLabel !== pulseLabel) h.pulseLabel = pulseLabel;
    if (h.cdPct !== cdPct) h.cdPct = cdPct;
    if (h.cooling !== cooling) h.cooling = cooling;
    if (h.placementVisible !== placementVisible) h.placementVisible = placementVisible;
    if (h.placementText !== placementText) h.placementText = placementText;
    if (h.actionVisible !== actionVisible) h.actionVisible = actionVisible;
    if (h.actionLabel !== actionLabel) h.actionLabel = actionLabel;
    if (h.eatVisible !== eatVisible) h.eatVisible = eatVisible;
    if (h.berryCount !== berries) h.berryCount = berries;
    if (h.craftDot !== craftDot) h.craftDot = craftDot;
    if (h.journalUnread !== journalUnread) h.journalUnread = journalUnread;

    let invKey = `${i18n.locale}|`;
    for (const key of INV_SHOW_ORDER) {
      const amt = state.inventory[key] || 0;
      if (amt <= 0 && !ALWAYS_SHOW_INV.has(key)) continue;
      invKey += `${key}:${amt}|`;
    }
    if (force || invKey !== lastInvKey) {
      lastInvKey = invKey;
      const pills: InventoryPill[] = [];
      for (const key of INV_SHOW_ORDER) {
        const amt = state.inventory[key] || 0;
        if (amt <= 0 && !ALWAYS_SHOW_INV.has(key)) continue;
        const meta = RESOURCE_META[key];
        pills.push({ key, amount: amt, short: tKey(meta.shortKey), color: meta.color });
      }
      h.inventoryPills = pills;
    }
  }

  return {
    syncHud,
    syncCraftData,
    syncMapData,
    syncJournalData,
    syncDialogueData
  };
}
