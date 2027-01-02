/**
 * Game runtime controller coordinating simulation loop, canvas rendering,
 * multi-touch input, persistence, PWA registration, and reactive UI store updates.
 */

import {
  FIXED_DT,
  OW_PLAYER,
  OW_TILE,
  RESOURCE,
  RESOURCE_META,
  STRUCTURE,
  WEATHER_TYPES
} from '../core/constants.ts';
import { RECIPES, RECIPE_BY_ID, canAfford, getNextHearthUpgrade } from '../core/recipes.ts';
import { makeSeedString } from '../core/prng.ts';
import { BIOME_DEFS } from '../data/biomes.ts';
import { formatNumber, t, tKey, tp, type MessageKey } from '../i18n/core.ts';
import { i18n } from '../i18n/store.svelte.ts';
import {
  createGameState,
  stepGame,
  triggerAction,
  craftRecipe,
  upgradeHearth,
  eatBerry,
  exitDungeonInstant,
  travelToIsland
} from '../core/gameState.ts';
import { ISLAND_ORDER, ISLAND_DEFS } from '../core/islands.ts';
import { getBiomeAt, getDayPhase, isNearLitFire } from '../core/overworldSim.ts';
import {
  advanceDialogueSession,
  getAvailableChoices,
  getUnreadJournalCount,
  markAllJournalRead as markAllJournalReadCore,
  markJournalEntryRead as markJournalEntryReadCore,
  startDialogueSession
} from '../core/storyEngine.ts';
import { DIALOGUES } from '../data/story.ts';
import type {
  ActiveDialogueSession,
  GameEvent,
  GameMode,
  GameState,
  IslandId,
  ResourceId,
  SaveSlotId,
  TouchConfig
} from '../core/types.ts';
import { createParticleSystem } from '../render/particles.ts';
import { createOverworldRenderer } from '../render/overworldRenderer.ts';
import { createDriftRenderer } from '../render/driftRenderer.ts';
import { renderWorldMap } from '../render/minimapRenderer.ts';
import { createAudio } from '../audio/sfx.ts';
import {
  createInputManager,
  DEFAULT_TOUCH_CONFIG,
  type InputManager
} from '../input/inputManager.ts';
import {
  deleteSaveSlot,
  fetchAppVersion,
  getActiveSlotId,
  getHashSeed,
  getShareUrl,
  listSaveSlots,
  loadMuted,
  loadSaveSlot,
  loadTouchConfig,
  readSlotMeta,
  saveGameToSlot,
  saveMuted,
  saveTouchConfig,
  setActiveSlotId,
  setHashSeed
} from './persistence.ts';
import { handleGameEvents } from './feedback.ts';
import { createUiStore, type InventoryPill, type ModalId, type UiStore } from './uiStore.svelte.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

export interface MountRefs {
  canvas: HTMLCanvasElement;
  minimapCanvas: HTMLCanvasElement;
  stickZone: HTMLElement;
  stickBase: HTMLElement;
  stickRing: HTMLElement;
  stickKnob: HTMLElement;
  btnPulse: HTMLElement;
  btnAction: HTMLElement;
  hudEl: HTMLElement;
  invStripEl: HTMLElement;
}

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

export interface GameController {
  ui: UiStore;
  mount: (refs: MountRefs) => () => void;
  setSeedInput: (val: string) => void;
  rollSeed: () => void;
  selectSaveSlot: (slotId: SaveSlotId) => void;
  continueSlot: (slotId?: SaveSlotId) => void;
  continueJourney: () => void;
  requestDeleteSlot: (slotId: SaveSlotId) => void;
  startGame: (mode: GameMode) => void;
  eatBerry: () => void;
  confirmPlace: () => void;
  cancelPlace: () => void;
  toggleModal: (id: Exclude<ModalId, 'victory' | 'confirm' | 'dialogue'>) => void;
  closeAllModals: () => void;
  popModal: () => void;
  confirmModalOk: () => void;
  craft: (recipeId: string) => void;
  upgradeHearth: () => void;
  travelIsland: (id: IslandId) => void;
  chooseDialogueOption: (choiceId: string) => void;
  advanceDialogue: () => void;
  closeDialogue: () => void;
  markJournalEntryRead: (entryId: string) => void;
  markAllJournalRead: () => void;
  toggleMode: () => void;
  setLocale: (code: string) => void;
  updateTouchConfig: (patch: Partial<TouchConfig>) => void;
  resetTouchConfig: () => void;
  copyShareLink: () => Promise<void>;
  installPwa: () => Promise<void>;
  requestNewWorld: () => void;
  leaveDungeon: () => void;
  returnToTitle: () => void;
  toggleMute: () => void;
  renderBigMap: (canvasEl: HTMLCanvasElement | null) => void;
}

export function createGameController(): GameController {
  const initialSlots = listSaveSlots();
  let activeSlotId: SaveSlotId = getActiveSlotId();
  const curSlotMeta = initialSlots.find((s) => s.slotId === activeSlotId)?.meta ?? null;
  if (!curSlotMeta) {
    const newest = initialSlots
      .filter((s) => s.meta !== null)
      .sort((a, b) => (b.meta?.savedAt || 0) - (a.meta?.savedAt || 0))[0];
    if (newest) {
      activeSlotId = newest.slotId;
      setActiveSlotId(activeSlotId);
    }
  }
  const savedMeta = initialSlots.find((s) => s.slotId === activeSlotId)?.meta ?? null;
  const initialSeed = getHashSeed() || savedMeta?.seed || makeSeedString();
  const initialTouchConfig = loadTouchConfig();
  const initialMuted = loadMuted();

  const ui = createUiStore(initialSeed, activeSlotId, initialSlots, initialTouchConfig, initialMuted);

  const particles = createParticleSystem();
  const owRenderer = createOverworldRenderer();
  const driftRenderer = createDriftRenderer();
  const audio = createAudio();
  audio.setMuted(initialMuted);

  let state: GameState = createGameState({ seed: initialSeed, mode: savedMeta?.mode || 'cozy' });
  let inputMgr: InputManager | null = null;
  let refs: MountRefs | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let minimapCtx: CanvasRenderingContext2D | null = null;
  let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;

  let toastTimer = 0;
  let saveTimer = 0;
  let uiSyncTimer = 0;
  let emberTimer = 0;
  let simTime = 0;
  let accumulator = 0;
  let lastFrameMs = performance.now();
  let rafId: number | null = null;
  let victoryTimer: ReturnType<typeof setTimeout> | null = null;
  let scaleResetTimer: ReturnType<typeof setTimeout> | null = null;
  let lastTouchEndMs = 0;

  let viewW = 1;
  let viewH = 1;
  let currentDpr = 1;
  let cachedCaveTopInset = 112;
  let cachedCaveBottomInset = 56;
  let cachedStickTop = '';
  let lastHudScene = '';
  let lastInvKey = '';

  function refreshSaveSlots(): void {
    const slots = listSaveSlots();
    ui.saveSlots = slots;
    ui.savedMeta = slots.find((s) => s.slotId === activeSlotId)?.meta ?? null;
  }

  function saveGame(): void {
    if (ui.isTitle) return;
    saveGameToSlot(activeSlotId, state);
    refreshSaveSlots();
  }

  function showToast(msg: string, duration = 2.4): void {
    ui.toastMessage = msg;
    ui.toastVisible = true;
    toastTimer = duration;
  }

  function getIslandMasteryTotals(): { stars: number; maxStars: number } {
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

  function getGlobalMasteryStars(): number {
    let stars = 0;
    if (state.caveMastery) {
      for (const m of Object.values(state.caveMastery)) {
        if (m && m.stars) stars += m.stars;
      }
    }
    return stars;
  }

  function hasCraftableUpgrade(): boolean {
    const hasHearthHere = state.world.structures.some((s) => s.type === STRUCTURE.HEARTH);
    const nextH = getNextHearthUpgrade(state);
    if (hasHearthHere && nextH && nextH.affordable) return true;
    for (const r of RECIPES) {
      if (r.kind === 'gear' && !state.gear[r.id as keyof typeof state.gear] && canAfford(state.inventory, r)) return true;
    }
    return false;
  }

  function syncCraftData(): void {
    ui.craftData = {
      nextHearth: getNextHearthUpgrade(state),
      hasHearthHere: state.world.structures.some((s) => s.type === STRUCTURE.HEARTH),
      nearFire: Boolean(isNearLitFire(state.world, state.player.x, state.player.y, state.hearthLevel || 1)),
      inOverworld: state.scene === 'overworld',
      inventory: { ...state.inventory },
      gear: { ...state.gear }
    };
  }

  function syncMapData(): void {
    const mt = getIslandMasteryTotals();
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

  function syncJournalData(): void {
    const story = state.story;
    ui.journalData = {
      quests: { ...(story?.quests || {}) },
      discoveredEntries: [...(story?.discoveredEntries || [])],
      readEntries: [...(story?.readEntries || [])]
    };
  }

  function syncDialogueData(session: ActiveDialogueSession | null): void {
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

  function recomputeCaveInsets(): void {
    if (!refs) return;
    const hudRect = refs.hudEl.getBoundingClientRect();
    const invRect = refs.invStripEl.getBoundingClientRect();
    cachedCaveTopInset = Math.ceil((hudRect.height > 0 ? hudRect.bottom : 104) + 8);
    cachedCaveBottomInset = Math.ceil((invRect.height > 0 ? Math.max(0, viewH - invRect.top) : 48) + 8);
    if (state.scene === 'dungeon') {
      const nextTop = `${cachedCaveTopInset}px`;
      if (cachedStickTop !== nextTop) {
        cachedStickTop = nextTop;
        refs.stickZone.style.top = nextTop;
      }
    }
  }

  function syncHud(force = false): void {
    if (ui.isTitle) return;
    const inCave = state.scene === 'dungeon';
    ui.scene = state.scene;
    ui.mode = state.mode;
    ui.seed = state.seed;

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
      const biomeDef = BIOME_DEFS[b];
      const biomeName = biomeDef ? tKey(biomeDef.nameKey) : t('biome.wilderness');
      biomeLabel = t('hud.islandBiome', { island: islandShort, biome: biomeName });
    } else {
      const dg = state.activeDungeon;
      biomeLabel = t('hud.tierVault', { tier: dg?.tier || 1 });
      dungeonTitle = dg ? tKey(dg.nameKey) : t('cave.fallbackTitle');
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

    let cdFrac = 0;
    if (inCave && state.activeDungeon?.player) {
      const dp = state.activeDungeon.player;
      cdFrac = dp.pulseCooldown > 0 ? Math.min(1, dp.pulseCooldown / Math.max(0.1, dp.pulseMaxCd || 1.4)) : 0;
    } else if (!inCave) {
      const maxCd = OW_PLAYER.DASH_COOLDOWN * (state.gear.spring_boots ? OW_PLAYER.DASH_BOOT_CD_MULT : 1) * ((state.hearthLevel || 1) >= 3 ? OW_PLAYER.DASH_HEARTH3_CD_MULT : 1);
      cdFrac = state.player.dashCooldown > 0 ? Math.min(1, state.player.dashCooldown / Math.max(0.1, maxCd)) : 0;
    }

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
      actionLabel = k === 'entrance'
        ? state.interactable.cleared
          ? t('action.tierVault', { tier: state.interactable.target.tier })
          : t('action.enterTier', { tier: state.interactable.target.tier })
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
                  : k === 'waystone'
                ? t('action.warp')
                : k === 'hearth_warp'
                  ? t('action.warp')
                  : k === 'hearth_upgrade'
                    ? t('action.upgrade')
                    : k === 'roast'
                      ? t('action.roast')
                      : t('action.take');
    }

    const berries = state.inventory[RESOURCE.BERRY] || 0;
    const eatVisible = berries > 0 && state.mode === 'cozy' && (state.energy < 90 || state.warmth < 90);

    let invKey = `${i18n.locale}|`;
    const pills: InventoryPill[] = [];
    for (const key of INV_SHOW_ORDER) {
      const amt = state.inventory[key] || 0;
      if (amt <= 0 && !ALWAYS_SHOW_INV.has(key)) continue;
      invKey += `${key}:${amt}|`;
      const meta = RESOURCE_META[key];
      pills.push({ key, amount: amt, short: tKey(meta.shortKey), color: meta.color });
    }

    ui.hud = {
      inCave,
      phaseStr,
      biomeLabel,
      warmthPct: Math.round(Math.max(0, Math.min(100, state.warmth)) * 2) / 2,
      energyPct: Math.round(Math.max(0, Math.min(100, state.energy)) * 2) / 2,
      statusText: badges.join(' · '),
      statusVisible: badges.length > 0,
      dungeonTitle,
      dungeonHint,
      pulseLabel: inCave ? t('hud.pulse') : t('hud.dash'),
      cdPct: Math.round(cdFrac * 100),
      cooling: cdFrac > 0.02,
      placementVisible,
      placementText,
      actionVisible,
      actionLabel,
      eatVisible,
      berryCount: berries,
      craftDot: hasCraftableUpgrade(),
      journalUnread: getUnreadJournalCount(state),
      inventoryPills: force || invKey !== lastInvKey ? pills : ui.hud.inventoryPills
    };
    if (force || invKey !== lastInvKey) lastInvKey = invKey;

    if (force || lastHudScene !== state.scene) {
      lastHudScene = state.scene;
      if (inCave) {
        recomputeCaveInsets();
      } else if (refs && cachedStickTop !== '72px') {
        cachedStickTop = '72px';
        refs.stickZone.style.top = '72px';
      }
    }

    if (!inCave && minimapCtx && refs) {
      renderWorldMap(minimapCtx, refs.minimapCanvas.width, state, false);
    }
  }

  function processEvents(events: readonly GameEvent[]): void {
    handleGameEvents(events, {
      state,
      audio,
      particles,
      showToast,
      saveGame,
      onAutoInteract: () => {
        const subEvs: GameEvent[] = [];
        triggerAction(state, subEvs);
        if (subEvs.length > 0) processEvents(subEvs);
      },
      onHudSync: () => syncHud(true),
      onOpenDialogue: (ev) => {
        const subEvs: GameEvent[] = [];
        const session = startDialogueSession(state, ev.dialogueId, ev.sourceKind, ev.sourceId, ev.accent, subEvs);
        if (session) {
          syncDialogueData(session);
          ui.modalStack = ['dialogue'];
          state.paused = true;
        }
        if (subEvs.length > 0) processEvents(subEvs);
        syncJournalData();
        syncHud(true);
        saveGame();
      },
      getGlobalMasteryStars,
      onVictory: (data) => {
        ui.victoryData = data;
        if (victoryTimer !== null) clearTimeout(victoryTimer);
        victoryTimer = setTimeout(() => {
          victoryTimer = null;
          state.paused = true;
          ui.modalStack = [...ui.modalStack.filter((m) => m !== 'victory'), 'victory'];
        }, 700);
      }
    });
  }

  function closeAllModals(): void {
    ui.modalStack = [];
    ui.confirmDialog = null;
    ui.dialogueData = null;
    state.paused = false;
  }

  function popModal(): void {
    if (ui.modalStack.length === 0) return;
    const next = ui.modalStack.slice(0, -1);
    ui.modalStack = next;
    if (!next.includes('confirm')) ui.confirmDialog = null;
    if (!next.includes('dialogue')) ui.dialogueData = null;
    state.paused = next.length > 0;
  }

  function openModal(id: ModalId): void {
    if (id === 'craft') syncCraftData();
    else if (id === 'map') syncMapData();
    else if (id === 'journal') syncJournalData();
    else if (id === 'settings') ui.seed = state.seed;
    ui.modalStack = [id];
    state.paused = true;
  }

  function toggleModal(id: Exclude<ModalId, 'victory' | 'confirm' | 'dialogue'>): void {
    if (ui.isTitle) return;
    if (ui.activeModal === id) {
      closeAllModals();
    } else {
      openModal(id);
    }
  }

  function slotNumber(slotId: SaveSlotId): number {
    return Number(slotId.split('-')[1]) || 1;
  }

  function confirmOverwriteIfSaved(onProceed: () => void): void {
    const meta = readSlotMeta(activeSlotId);
    if (!meta) {
      onProceed();
      return;
    }
    closeAllModals();
    ui.confirmDialog = {
      title: t('confirm.newWorldTitle'),
      body: t('confirm.overwriteSlotBody', {
        num: slotNumber(activeSlotId),
        day: formatNumber(meta.day),
        seed: meta.seed
      }),
      confirmLabel: t('confirm.startNewWorld'),
      onConfirm: onProceed
    };
    ui.modalStack = ['confirm'];
    state.paused = true;
  }

  function enterGame(newState: GameState): void {
    state = newState;
    ui.isTitle = false;
    ui.scene = state.scene;
    ui.mode = state.mode;
    ui.seed = state.seed;
    particles.clear();
    closeAllModals();
    setHashSeed(state.seed);
    syncHud(true);
    saveGame();
  }

  function syncCanvasSize(): void {
    if (!refs) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(refs.canvas.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.round(refs.canvas.clientHeight || window.innerHeight));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (refs.canvas.width !== targetW || refs.canvas.height !== targetH || dpr !== currentDpr) {
      refs.canvas.width = targetW;
      refs.canvas.height = targetH;
      currentDpr = dpr;
    }
    viewW = w;
    viewH = h;
  }

  function emitAmbientParticles(dt: number): void {
    emberTimer += dt;
    if (emberTimer < 0.22) return;
    emberTimer = 0;
    if (state.scene === 'overworld') {
      for (const st of state.world.structures) {
        if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
          const fx = (st.tx + 0.5) * OW_TILE;
          const fy = (st.ty + 0.4) * OW_TILE;
          if (Math.hypot(fx - state.player.x, fy - state.player.y) < 420 || ui.isTitle) {
            particles.emit(fx + (Math.random() - 0.5) * 10, fy, {
              count: 1,
              color: Math.random() < 0.5 ? '#ffd66b' : '#ff9142',
              speed: 18,
              vyBias: -34,
              life: 0.75,
              size: 2.4
            });
          }
        }
      }
    }
  }

  function frame(nowMs: number): void {
    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    simTime += rawDt;

    if (toastTimer > 0) {
      toastTimer -= rawDt;
      if (toastTimer <= 0) ui.toastVisible = false;
    }

    if (ui.isTitle) {
      inputMgr?.clearQueued();
    } else if (ui.anyModalOpen) {
      inputMgr?.clearQueued();
      accumulator = 0;
    } else {
      accumulator += rawDt;
      if (accumulator >= FIXED_DT && inputMgr) {
        const inp = inputMgr.readInput();
        if (inp.actionPressed && !state.transition.active) {
          const evs: GameEvent[] = [];
          triggerAction(state, evs);
          processEvents(evs);
        }
        while (accumulator >= FIXED_DT) {
          const evs = stepGame(state, FIXED_DT, inp);
          inp.jumpPressed = false;
          inp.jumpReleased = false;
          inp.pulsePressed = false;
          if (evs.length > 0) processEvents(evs);
          accumulator -= FIXED_DT;
        }
      }
    }

    if (!ui.isTitle) {
      inputMgr?.syncDashVisuals();

      saveTimer += rawDt;
      if (saveTimer > 8) {
        saveTimer = 0;
        saveGame();
      }

      uiSyncTimer += rawDt;
      if (uiSyncTimer >= 0.12) {
        uiSyncTimer = 0;
        syncHud(false);
      }
    }

    emitAmbientParticles(rawDt);
    particles.update(rawDt);

    if (ctx) {
      ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      if (ui.isTitle || state.scene === 'overworld') {
        owRenderer.render(ctx, viewW, viewH, state, particles, simTime, ui.isTitle);
      } else {
        driftRenderer.render(ctx, viewW, viewH, state, particles, simTime, {
          top: cachedCaveTopInset,
          bottom: cachedCaveBottomInset
        });
      }

      if (state.transition.active && state.transition.alpha > 0) {
        ctx.fillStyle = `rgba(18, 22, 18, ${state.transition.alpha})`;
        ctx.fillRect(0, 0, viewW, viewH);
      }
    }

    rafId = requestAnimationFrame(frame);
  }

  function mount(mountRefs: MountRefs): () => void {
    refs = mountRefs;
    ctx = refs.canvas.getContext('2d');
    minimapCtx = refs.minimapCanvas.getContext('2d');
    viewW = Math.max(1, Math.round(window.innerWidth));
    viewH = Math.max(1, Math.round(window.innerHeight));
    currentDpr = Math.min(window.devicePixelRatio || 1, 2);

    inputMgr = createInputManager(
      refs.stickZone,
      refs.stickBase,
      refs.stickKnob,
      refs.btnPulse,
      refs.btnAction,
      refs.canvas,
      {
        stickRingEl: refs.stickRing,
        touchConfig: ui.touchConfig
      }
    );

    inputMgr.setDashStateProvider(() => {
      const inCave = state.scene === 'dungeon';
      let cdFrac = 0;
      let ready = false;
      if (inCave && state.activeDungeon?.player) {
        const dp = state.activeDungeon.player;
        const cd = dp.pulseCooldown || 0;
        cdFrac = cd > 0 ? Math.min(1, cd / Math.max(0.1, dp.pulseMaxCd || 1.4)) : 0;
        ready = cd <= 0;
      } else if (!inCave) {
        const maxCd = OW_PLAYER.DASH_COOLDOWN * (state.gear.spring_boots ? OW_PLAYER.DASH_BOOT_CD_MULT : 1) * ((state.hearthLevel || 1) >= 3 ? OW_PLAYER.DASH_HEARTH3_CD_MULT : 1);
        const cd = state.player.dashCooldown || 0;
        cdFrac = cd > 0 ? Math.min(1, cd / Math.max(0.1, maxCd)) : 0;
        ready = cd <= 0;
      }
      const blocked = ui.isTitle || ui.anyModalOpen || Boolean(state.placementMode) || Boolean(state.transition.active);
      return { ready, cdFrac, inCave, blocked };
    });

    inputMgr.setCallbacks({
      onAnyInput: () => { audio.unlock(); },
      onTap: () => {
        if (!ui.isTitle && !ui.anyModalOpen && !state.placementMode) {
          inputMgr?.triggerPulse();
        }
      },
      onCraft: () => toggleModal('craft'),
      onMap: () => toggleModal('map'),
      onJournal: () => toggleModal('journal'),
      onCancel: () => {
        if (state.placementMode) {
          state.placementMode = null;
          syncHud(true);
        } else if (ui.anyModalOpen) {
          popModal();
        }
      }
    });

    const appVersionReady = fetchAppVersion().then((v) => {
      if (v) ui.appVersion = v;
      return v;
    });

    if (
      'serviceWorker' in navigator &&
      (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      const registerSw = async (): Promise<void> => {
        const appVersion = await appVersionReady;
        const swUrl = appVersion ? `./sw.js?v=${encodeURIComponent(appVersion)}` : './sw.js';
        navigator.serviceWorker.register(swUrl, { scope: './' }).catch(() => {});
      };
      if (document.readyState === 'complete') {
        void registerSw();
      } else {
        window.addEventListener('load', () => { void registerSw(); }, { once: true });
      }
    }

    const onBeforeInstall = (e: Event): void => {
      e.preventDefault();
      deferredInstallPrompt = e as BeforeInstallPromptEvent;
      ui.canInstallPwa = true;
    };
    const onAppInstalled = (): void => {
      deferredInstallPrompt = null;
      ui.canInstallPwa = false;
    };

    const viewportMeta = document.querySelector('meta[name="viewport"]');
    const VIEWPORT_CONTENT = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';

    const handleViewportChange = (): void => {
      syncCanvasSize();
      if (!ui.isTitle && state.scene === 'dungeon') recomputeCaveInsets();
      if (!ui.isTitle && !ui.anyModalOpen) {
        window.scrollTo(0, 0);
        if (window.visualViewport && window.visualViewport.scale > 1.03 && viewportMeta && !scaleResetTimer) {
          scaleResetTimer = setTimeout(() => {
            scaleResetTimer = null;
            if (!ui.anyModalOpen && window.visualViewport && window.visualViewport.scale > 1.03) {
              viewportMeta.setAttribute('content', `${VIEWPORT_CONTENT}, minimum-scale=1.0`);
              window.scrollTo(0, 0);
              setTimeout(() => viewportMeta.setAttribute('content', VIEWPORT_CONTENT), 60);
            }
          }, 400);
        }
      }
    };

    const preventGesture = (e: Event): void => e.preventDefault();
    const onTouchMove = (e: TouchEvent): void => {
      if (ui.isTitle || ui.anyModalOpen) return;
      const target = e.target as HTMLElement | null;
      const inScrollList = Boolean(target?.closest?.('.craft-list, .settings-body'));
      if ((e.touches && e.touches.length > 1) || !inScrollList) {
        e.preventDefault();
      }
    };
    const onTouchEnd = (e: TouchEvent): void => {
      if (ui.isTitle || ui.anyModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, .craft-list, .settings-body')) return;
      const now = Date.now();
      if (now - lastTouchEndMs <= 350) e.preventDefault();
      lastTouchEndMs = now;
    };
    const onVisChange = (): void => {
      if (document.visibilityState === 'hidden') saveGame();
    };
    const onSave = (): void => saveGame();

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    window.visualViewport?.addEventListener('resize', handleViewportChange);
    window.visualViewport?.addEventListener('scroll', handleViewportChange);
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', onSave);
    window.addEventListener('beforeunload', onSave);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => syncCanvasSize());
      ro.observe(refs.canvas);
    }

    syncCanvasSize();
    lastFrameMs = performance.now();
    rafId = requestAnimationFrame(frame);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (victoryTimer !== null) clearTimeout(victoryTimer);
      if (scaleResetTimer !== null) clearTimeout(scaleResetTimer);
      ro?.disconnect();
      inputMgr?.destroy();
      inputMgr = null;
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('scroll', handleViewportChange);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', onSave);
      window.removeEventListener('beforeunload', onSave);
    };
  }

  return {
    ui,
    mount,
    setSeedInput: (val: string) => {
      ui.seedInput = val.slice(0, 28);
    },
    rollSeed: () => {
      const next = makeSeedString();
      ui.seedInput = next;
      state = createGameState({ seed: next, mode: 'cozy' });
      ui.seed = state.seed;
    },
    selectSaveSlot: (slotId: SaveSlotId) => {
      activeSlotId = slotId;
      ui.activeSlotId = slotId;
      setActiveSlotId(slotId);
      const meta = readSlotMeta(slotId);
      ui.savedMeta = meta;
      if (meta) {
        ui.seedInput = meta.seed;
        ui.seed = meta.seed;
      }
    },
    continueSlot: (slotId?: SaveSlotId) => {
      audio.unlock();
      const target = slotId ?? activeSlotId;
      activeSlotId = target;
      ui.activeSlotId = target;
      setActiveSlotId(target);
      const loaded = loadSaveSlot(target);
      if (loaded) {
        enterGame(loaded);
        return;
      }
      enterGame(createGameState({ seed: ui.seedInput.trim() || makeSeedString(), mode: 'cozy' }));
    },
    continueJourney: () => {
      audio.unlock();
      const loaded = loadSaveSlot(activeSlotId);
      if (loaded) {
        enterGame(loaded);
        return;
      }
      enterGame(createGameState({ seed: ui.seedInput.trim() || makeSeedString(), mode: 'cozy' }));
    },
    requestDeleteSlot: (slotId: SaveSlotId) => {
      const meta = readSlotMeta(slotId);
      if (!meta) return;
      const num = slotNumber(slotId);
      closeAllModals();
      ui.confirmDialog = {
        title: t('confirm.deleteSlotTitle'),
        body: t('confirm.deleteSlotBody', {
          num,
          day: formatNumber(meta.day),
          seed: meta.seed
        }),
        confirmLabel: t('confirm.deleteSlotBtn'),
        onConfirm: () => {
          deleteSaveSlot(slotId);
          refreshSaveSlots();
          showToast(t('toast.slotDeleted', { num }), 2.2);
        }
      };
      ui.modalStack = ['confirm'];
      state.paused = true;
    },
    startGame: (mode: GameMode) => {
      audio.unlock();
      confirmOverwriteIfSaved(() => {
        enterGame(createGameState({ seed: ui.seedInput.trim() || makeSeedString(), mode }));
      });
    },
    eatBerry: () => {
      const evs: GameEvent[] = [];
      eatBerry(state, evs);
      processEvents(evs);
      syncHud(true);
    },
    confirmPlace: () => {
      const evs: GameEvent[] = [];
      triggerAction(state, evs);
      processEvents(evs);
      syncHud(true);
    },
    cancelPlace: () => {
      state.placementMode = null;
      syncHud(true);
    },
    toggleModal,
    closeAllModals,
    popModal,
    confirmModalOk: () => {
      const act = ui.confirmDialog?.onConfirm;
      closeAllModals();
      act?.();
    },
    craft: (recipeId: string) => {
      const evs: GameEvent[] = [];
      const res = craftRecipe(state, recipeId, evs);
      processEvents(evs);
      if (res.ok && RECIPE_BY_ID[recipeId]?.kind === 'structure') {
        closeAllModals();
      } else {
        syncCraftData();
      }
      syncHud(true);
    },
    upgradeHearth: () => {
      const evs: GameEvent[] = [];
      const res = upgradeHearth(state, evs);
      processEvents(evs);
      if (res.ok) syncCraftData();
      syncHud(true);
    },
    travelIsland: (id: IslandId) => {
      closeAllModals();
      const evs: GameEvent[] = [];
      travelToIsland(state, id, evs);
      processEvents(evs);
      syncHud(true);
    },
    toggleMode: () => {
      state.mode = state.mode === 'cozy' ? 'explorer' : 'cozy';
      ui.mode = state.mode;
      showToast(t('toast.modeSwitched', { mode: state.mode === 'cozy' ? t('mode.cozy') : t('mode.explorer') }));
      syncHud(true);
      saveGame();
    },
    setLocale: (code: string) => {
      i18n.setLocale(code);
      syncHud(true);
      syncCraftData();
      syncMapData();
      syncJournalData();
      if (ui.dialogueData) syncDialogueData(ui.dialogueData.session);
    },
    chooseDialogueOption: (choiceId: string) => {
      const cur = ui.dialogueData?.session;
      if (!cur) return;
      const evs: GameEvent[] = [];
      const next = advanceDialogueSession(state, cur, choiceId, evs);
      if (evs.length > 0) processEvents(evs);
      syncJournalData();
      if (next) {
        syncDialogueData(next);
      } else {
        closeAllModals();
      }
      syncHud(true);
      saveGame();
    },
    advanceDialogue: () => {
      const cur = ui.dialogueData?.session;
      if (!cur) return;
      const evs: GameEvent[] = [];
      const next = advanceDialogueSession(state, cur, null, evs);
      if (evs.length > 0) processEvents(evs);
      syncJournalData();
      if (next) {
        syncDialogueData(next);
      } else {
        closeAllModals();
      }
      syncHud(true);
      saveGame();
    },
    closeDialogue: () => {
      closeAllModals();
      syncHud(true);
    },
    markJournalEntryRead: (entryId: string) => {
      if (markJournalEntryReadCore(state, entryId)) {
        syncJournalData();
        syncHud(true);
        saveGame();
      }
    },
    markAllJournalRead: () => {
      markAllJournalReadCore(state);
      syncJournalData();
      syncHud(true);
      saveGame();
    },
    updateTouchConfig: (patch: Partial<TouchConfig>) => {
      const next = inputMgr ? inputMgr.setConfig(patch) : { ...ui.touchConfig, ...patch };
      ui.touchConfig = next;
      saveTouchConfig(next);
    },
    resetTouchConfig: () => {
      const next = inputMgr ? inputMgr.setConfig({ ...DEFAULT_TOUCH_CONFIG }) : { ...DEFAULT_TOUCH_CONFIG };
      ui.touchConfig = next;
      saveTouchConfig(next);
      showToast(t('toast.controlsReset'), 1.8);
    },
    copyShareLink: async () => {
      try {
        await navigator.clipboard.writeText(getShareUrl(state.seed));
        showToast(t('toast.shareCopied'));
      } catch {
        showToast(t('toast.shareFallback', { seed: state.seed }));
      }
    },
    installPwa: async () => {
      if (!deferredInstallPrompt) return;
      await deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
      ui.canInstallPwa = false;
    },
    requestNewWorld: () => {
      confirmOverwriteIfSaved(() => {
        const nextSeed = makeSeedString();
        ui.seedInput = nextSeed;
        enterGame(createGameState({ seed: nextSeed, mode: state.mode }));
        showToast(t('toast.newWorldCreated', { seed: nextSeed }));
      });
    },
    leaveDungeon: () => {
      if (state.scene !== 'dungeon') return;
      const evs: GameEvent[] = [];
      exitDungeonInstant(state, evs);
      processEvents(evs);
      closeAllModals();
      syncHud(true);
      saveGame();
    },
    returnToTitle: () => {
      saveGame();
      closeAllModals();
      ui.isTitle = true;
      refreshSaveSlots();
    },
    toggleMute: () => {
      const nextMuted = audio.toggleMute();
      ui.muted = nextMuted;
      saveMuted(nextMuted);
    },
    renderBigMap: (canvasEl: HTMLCanvasElement | null) => {
      if (!canvasEl) return;
      const bctx = canvasEl.getContext('2d');
      if (!bctx) return;
      renderWorldMap(bctx, canvasEl.width, state, true);
    }
  };
}
