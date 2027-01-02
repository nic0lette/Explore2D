/**
 * Thin game runtime controller orchestrating cohesive managers:
 * saveManager, modalManager, toastQueue, hudProjector, viewportManager,
 * pwaService, gameLoop, inputManager, audio, and renderers.
 */

import { createAudio } from '../audio/sfx.ts';
import { OW_TILE, STRUCTURE } from '../core/constants.ts';
import {
  craftRecipe,
  createGameState,
  eatBerry,
  exitDungeonInstant,
  stepGame,
  travelToIsland,
  triggerAction,
  upgradeHearth
} from '../core/gameState.ts';
import { makeSeedString } from '../core/prng.ts';
import { RECIPE_BY_ID } from '../core/recipes.ts';
import {
  advanceDialogueSession,
  markAllJournalRead as markAllJournalReadCore,
  markJournalEntryRead as markJournalEntryReadCore,
  startDialogueSession
} from '../core/storyEngine.ts';
import type {
  GameEvent,
  GameMode,
  GameState,
  InputSnapshot,
  IslandId,
  SaveSlotId,
  TouchConfig
} from '../core/types.ts';
import { formatNumber, t } from '../i18n/core.ts';
import { i18n } from '../i18n/store.svelte.ts';
import { createInputManager, DEFAULT_TOUCH_CONFIG, type InputManager } from '../input/inputManager.ts';
import { createDriftRenderer } from '../render/driftRenderer.ts';
import { renderWorldMap } from '../render/minimapRenderer.ts';
import { createOverworldRenderer } from '../render/overworldRenderer.ts';
import { createParticleSystem } from '../render/particles.ts';
import { handleGameEvents } from './feedback.ts';
import { createGameLoop } from './gameLoop.ts';
import { createHudProjector, getGlobalMasteryStars } from './hudProjector.ts';
import { createModalManager } from './modalManager.ts';
import {
  deleteSaveSlot,
  getActiveSlotId,
  getHashSeed,
  listSaveSlots,
  loadMuted,
  loadSaveSlot,
  loadTouchConfig,
  readSlotMeta,
  readSlotSavedAt,
  saveGameToSlot,
  saveMuted,
  saveTouchConfig,
  setActiveSlotId,
  setHashSeed
} from './persistence.ts';
import { createPwaService } from './pwaService.ts';
import { createSaveManager } from './saveManager.ts';
import { createToastQueue } from './toastQueue.ts';
import { createUiStore, type ModalId, type UiStore } from './uiStore.svelte.ts';
import { createViewportManager } from './viewportManager.ts';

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

export interface GameController {
  ui: UiStore;
  mount: (refs: MountRefs) => () => void;
  setSeedInput: (val: string) => void;
  rollSeed: () => void;
  selectSaveSlot: (slotId: SaveSlotId) => void;
  continueSlot: (slotId?: SaveSlotId) => void;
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

function slotNumber(slotId: SaveSlotId): number {
  return slotId === 'slot-1' ? 1 : slotId === 'slot-2' ? 2 : 3;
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
  const activeMeta = initialSlots.find((s) => s.slotId === activeSlotId)?.meta ?? null;
  const initialSeed = getHashSeed() || activeMeta?.seed || makeSeedString();
  const initialTouchConfig = loadTouchConfig();
  const initialMuted = loadMuted();

  const ui = createUiStore(initialSeed, activeSlotId, initialSlots, initialTouchConfig, initialMuted);
  const audio = createAudio();
  audio.setMuted(initialMuted);

  const particles = createParticleSystem();
  const owRenderer = createOverworldRenderer();
  const driftRenderer = createDriftRenderer();
  const projector = createHudProjector(ui);
  const toasts = createToastQueue(4);

  let state: GameState = createGameState({ seed: initialSeed, mode: activeMeta?.mode || 'cozy' });
  let refs: MountRefs | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let minimapCtx: CanvasRenderingContext2D | null = null;
  let inputMgr: InputManager | null = null;
  let viewportMgr: ReturnType<typeof createViewportManager> | null = null;
  let gameLoop: ReturnType<typeof createGameLoop> | null = null;
  let activeCleanup: (() => void) | null = null;

  let uiSyncTimer = 0;
  let emberTimer = 0;
  let lastScene: GameState['scene'] = state.scene;
  let lastMinimapKey = '';

  function syncToastUi(): void {
    const snap = toasts.current();
    if (ui.toastMessage !== snap.message) ui.toastMessage = snap.message;
    if (ui.toastVisible !== snap.visible) ui.toastVisible = snap.visible;
  }

  function showToast(msg: string, duration = 2.4): void {
    toasts.push(msg, duration);
    syncToastUi();
  }

  function refreshSaveSlots(): void {
    ui.saveSlots = listSaveSlots();
  }

  const saveMgr = createSaveManager({
    write: (slotId, st) => saveGameToSlot(slotId, st),
    readSavedAt: (slotId) => readSlotSavedAt(slotId),
    getSlotId: () => activeSlotId,
    getState: () => state,
    onError: () => showToast(t('toast.saveError'), 3.2),
    onConflict: () => showToast(t('toast.saveConflict'), 3.6)
  });

  const modalMgr = createModalManager({
    ui,
    getState: () => state,
    onReleaseInput: () => inputMgr?.releaseAll(),
    onSyncModal: (id) => {
      if (id === 'craft') projector.syncCraftData(state);
      else if (id === 'map') projector.syncMapData(state);
      else if (id === 'journal') projector.syncJournalData(state);
    }
  });

  const pwa = createPwaService({
    onVersion: (v) => {
      ui.appVersion = v;
    },
    onCanInstall: (can) => {
      ui.canInstallPwa = can;
    }
  });

  function isActionBlocked(): boolean {
    return ui.isTitle || state.transition.active;
  }

  function clearTransientTransition(): void {
    state.transition.active = false;
    state.transition.phase = 'idle';
    state.transition.alpha = 0;
    state.transition.onMid = null;
  }

  function drawMinimapIfNeeded(force = false): void {
    if (!minimapCtx || !refs || state.scene === 'dungeon') return;
    const ptx = Math.floor(state.player.x / OW_TILE);
    const pty = Math.floor(state.player.y / OW_TILE);
    const key = `${state.currentIslandId}|${ptx},${pty}|${state.world.structures.length}|${state.world.bridgeTiles.size}|${state.world.mapFullDirty ? 1 : 0}|${state.world.dirtyMapTiles.length}|${(state.weather?.starfalls || []).length}`;
    if (!force && key === lastMinimapKey) return;
    lastMinimapKey = key;
    const canvas = refs.minimapCanvas;
    const cssSize = Math.round(canvas.getBoundingClientRect().width || 84);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const target = Math.max(1, Math.round(cssSize * dpr));
    if (canvas.width !== target || canvas.height !== target) {
      canvas.width = target;
      canvas.height = target;
    }
    minimapCtx.setTransform(canvas.width / cssSize, 0, 0, canvas.height / cssSize, 0, 0);
    renderWorldMap(minimapCtx, cssSize, state, false);
  }

  function syncHud(force = false): void {
    projector.syncHud(state, force);
    if (force || lastScene !== state.scene) {
      lastScene = state.scene;
      viewportMgr?.scheduleInsetRecompute();
    }
    drawMinimapIfNeeded(force);
  }

  function processEvents(events: readonly GameEvent[]): void {
    handleGameEvents(events, {
      state,
      audio,
      particles,
      showToast,
      markSaveDirty: (p) => saveMgr.markDirty(p),
      onAutoInteract: () => {
        if (state.transition.active || ui.isTitle || ui.anyModalOpen) return;
        const subEvs: GameEvent[] = [];
        triggerAction(state, subEvs);
        if (subEvs.length > 0) processEvents(subEvs);
      },
      onHudSync: () => syncHud(true),
      onOpenDialogue: (ev) => {
        const subEvs: GameEvent[] = [];
        const session = startDialogueSession(
          state,
          ev.dialogueId,
          ev.sourceKind,
          ev.sourceId,
          ev.accent,
          subEvs
        );
        if (session) {
          projector.syncDialogueData(state, session);
          modalMgr.openModal('dialogue');
        }
        if (subEvs.length > 0) processEvents(subEvs);
        projector.syncJournalData(state);
        syncHud(true);
        saveMgr.markDirty('normal');
      },
      getGlobalMasteryStars: () => getGlobalMasteryStars(state),
      onVictory: (data) => {
        modalMgr.scheduleVictory(data, 700, () => ui.isTitle);
      }
    });
  }

  function enterGame(nextState: GameState): void {
    modalMgr.cancelPendingVictory();
    modalMgr.closeAllModals();
    toasts.clear();
    syncToastUi();
    particles.clear();
    state = nextState;
    clearTransientTransition();
    ui.isTitle = false;
    ui.seed = state.seed;
    ui.seedInput = state.seed;
    setHashSeed(state.seed);
    saveMgr.resetSlotTracking(activeSlotId, readSlotSavedAt(activeSlotId));
    lastMinimapKey = '';
    lastScene = state.scene;
    inputMgr?.releaseAll();
    syncHud(true);
    saveMgr.flush();
    viewportMgr?.scheduleInsetRecompute();
  }

  function confirmOverwriteIfSaved(onProceed: () => void): void {
    const meta = readSlotMeta(activeSlotId);
    if (!meta) {
      onProceed();
      return;
    }
    const num = slotNumber(activeSlotId);
    ui.confirmDialog = {
      title: t('confirm.newWorldTitle'),
      body: t('confirm.overwriteSlotBody', {
        num: formatNumber(num),
        day: formatNumber(meta.day),
        seed: meta.seed
      }),
      confirmLabel: t('confirm.startNewWorld'),
      onConfirm: onProceed
    };
    modalMgr.pushModal('confirm');
  }

  function emitAmbientParticles(dt: number): void {
    if (state.scene !== 'overworld') return;
    emberTimer += dt;
    if (emberTimer < 0.14) return;
    emberTimer = 0;
    for (const st of state.world.structures) {
      if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
        const fx = (st.tx + 0.5) * OW_TILE;
        const fy = (st.ty + 0.5) * OW_TILE;
        if (Math.hypot(fx - state.player.x, fy - state.player.y) < 420) {
          particles.emit(fx + (Math.random() - 0.5) * 10, fy - 4, {
            count: 1,
            color: Math.random() < 0.5 ? '#ffca63' : '#ff8c42',
            speed: 18,
            spread: 0.9,
            angle: -Math.PI / 2,
            size: 2.0,
            life: 0.75,
            gravity: -16
          });
        }
      }
    }
  }

  function renderFrame(simTime: number): void {
    if (!ctx || !viewportMgr) return;
    const { width, height } = viewportMgr.getSize();
    if (state.scene === 'overworld') {
      owRenderer.render(ctx, width, height, state, particles, simTime, ui.isTitle);
    } else if (state.scene === 'dungeon') {
      driftRenderer.render(ctx, width, height, state, particles, simTime, viewportMgr.getCaveInsets());
    }
    if (state.transition.active && state.transition.alpha > 0) {
      ctx.fillStyle = `rgba(14, 18, 22, ${Math.min(1, state.transition.alpha)})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  function mount(nextRefs: MountRefs): () => void {
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }

    refs = nextRefs;
    ctx = refs.canvas.getContext('2d');
    minimapCtx = refs.minimapCanvas.getContext('2d');

    inputMgr = createInputManager(
      refs.stickZone,
      refs.stickBase,
      refs.stickKnob,
      refs.btnPulse,
      refs.btnAction,
      refs.canvas,
      {
        stickRingEl: refs.stickRing,
        touchConfig: ui.touchConfig,
        isGameplayInputActive: () => !ui.isTitle && !ui.anyModalOpen
      }
    );
    inputMgr.setDashStateProvider(() => {
      const ds = { ready: true, cdFrac: 0, inCave: false, blocked: false };
      return ui.isTitle || ui.anyModalOpen
        ? { ...ds, blocked: true }
        : {
            ready:
              state.scene === 'dungeon'
                ? (state.activeDungeon?.player?.pulseCooldown || 0) <= 0
                : (state.player.dashCooldown || 0) <= 0,
            cdFrac: 0,
            inCave: state.scene === 'dungeon',
            blocked: Boolean(state.placementMode)
          };
    });
    inputMgr.setCallbacks({
      onAnyInput: () => audio.unlock(),
      onTap: () => {
        if (!ui.isTitle && !ui.anyModalOpen && !state.transition.active) {
          inputMgr?.triggerAction();
        }
      },
      onCraft: () => {
        if (!ui.isTitle) modalMgr.toggleModal('craft');
      },
      onMap: () => {
        if (!ui.isTitle) modalMgr.toggleModal('map');
      },
      onJournal: () => {
        if (!ui.isTitle) modalMgr.toggleModal('journal');
      },
      onCancel: () => {
        if (ui.anyModalOpen) {
          if (ui.activeModal === 'dialogue') {
            modalMgr.closeAllModals();
            syncHud(true);
          } else {
            modalMgr.popModal();
          }
        } else if (state.placementMode) {
          state.placementMode = null;
          syncHud(true);
        }
      }
    });

    viewportMgr = createViewportManager({
      refs: { canvas: refs.canvas, hudEl: refs.hudEl, invStripEl: refs.invStripEl },
      getCtx: () => ctx,
      isInCave: () => state.scene === 'dungeon',
      isUiBlocked: () => ui.isTitle || ui.anyModalOpen,
      onStickTopChange: (topCss) => {
        ui.stickTopPx = topCss;
      },
      onVisibilityHidden: () => {
        inputMgr?.releaseAll();
        saveMgr.flush();
        audio.suspend();
      },
      onVisibilityVisible: () => {
        gameLoop?.resetClock();
      },
      onPageHide: () => {
        saveMgr.flush();
      }
    });

    gameLoop = createGameLoop({
      isTitle: () => ui.isTitle,
      isPaused: () => ui.anyModalOpen,
      stepSim: (dt) => {
        const inp: InputSnapshot = inputMgr ? inputMgr.readInput() : {};
        const events = stepGame(state, dt, inp);
        if (events.length > 0) processEvents(events);
        if (inp.actionPressed) syncHud(true);
      },
      tickTimers: (rawDt, paused) => {
        if (toasts.tick(rawDt)) syncToastUi();
        if (paused) {
          inputMgr?.clearQueued();
        } else {
          emitAmbientParticles(rawDt);
          particles.update(rawDt);
          inputMgr?.syncDashVisuals();
          saveMgr.tick(rawDt, false);
          uiSyncTimer += rawDt;
          if (uiSyncTimer >= 0.12) {
            uiSyncTimer = 0;
            syncHud(false);
          }
        }
      },
      render: renderFrame
    });

    const detachPwa = pwa.attach();
    const detachViewport = viewportMgr.attach();
    gameLoop.start();

    const cleanup = (): void => {
      gameLoop?.stop();
      gameLoop = null;
      modalMgr.cancelPendingVictory();
      detachViewport();
      detachPwa();
      inputMgr?.destroy();
      inputMgr = null;
      audio.destroy();
      viewportMgr = null;
      refs = null;
      ctx = null;
      minimapCtx = null;
      activeCleanup = null;
    };
    activeCleanup = cleanup;
    return cleanup;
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
      particles.clear();
      state = createGameState({ seed: next, mode: 'cozy' });
      ui.seed = state.seed;
    },
    selectSaveSlot: (slotId: SaveSlotId) => {
      activeSlotId = slotId;
      ui.activeSlotId = slotId;
      setActiveSlotId(slotId);
      const meta = readSlotMeta(slotId);
      if (meta) {
        ui.seedInput = meta.seed;
        ui.seed = meta.seed;
      } else {
        const nextSeed = makeSeedString();
        ui.seedInput = nextSeed;
        ui.seed = nextSeed;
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
    requestDeleteSlot: (slotId: SaveSlotId) => {
      const meta = readSlotMeta(slotId);
      const entry = ui.saveSlots.find((s) => s.slotId === slotId);
      if (!meta && !entry?.corrupt) return;
      const num = slotNumber(slotId);
      ui.confirmDialog = {
        title: t('confirm.deleteSlotTitle'),
        body: meta
          ? t('confirm.deleteSlotBody', {
              num: formatNumber(num),
              day: formatNumber(meta.day),
              seed: meta.seed
            })
          : t('confirm.deleteCorruptBody', { num: formatNumber(num) }),
        confirmLabel: t('confirm.deleteSlotBtn'),
        onConfirm: () => {
          deleteSaveSlot(slotId);
          refreshSaveSlots();
          showToast(t('toast.slotDeleted', { num: formatNumber(num) }), 2.2);
        }
      };
      modalMgr.pushModal('confirm');
    },
    startGame: (mode: GameMode) => {
      audio.unlock();
      confirmOverwriteIfSaved(() => {
        enterGame(createGameState({ seed: ui.seedInput.trim() || makeSeedString(), mode }));
      });
    },
    eatBerry: () => {
      if (isActionBlocked()) return;
      const evs: GameEvent[] = [];
      eatBerry(state, evs);
      processEvents(evs);
      syncHud(true);
    },
    confirmPlace: () => {
      if (isActionBlocked()) return;
      const evs: GameEvent[] = [];
      triggerAction(state, evs);
      processEvents(evs);
      syncHud(true);
    },
    cancelPlace: () => {
      state.placementMode = null;
      syncHud(true);
    },
    toggleModal: (id) => modalMgr.toggleModal(id),
    closeAllModals: () => modalMgr.closeAllModals(),
    popModal: () => modalMgr.popModal(),
    confirmModalOk: () => {
      const act = ui.confirmDialog?.onConfirm;
      modalMgr.popModal();
      act?.();
    },
    craft: (recipeId: string) => {
      if (isActionBlocked()) return;
      const evs: GameEvent[] = [];
      const res = craftRecipe(state, recipeId, evs);
      processEvents(evs);
      if (res.ok && RECIPE_BY_ID[recipeId]?.kind === 'structure') {
        modalMgr.closeAllModals();
      } else {
        projector.syncCraftData(state);
      }
      syncHud(true);
    },
    upgradeHearth: () => {
      if (isActionBlocked()) return;
      const evs: GameEvent[] = [];
      const res = upgradeHearth(state, evs);
      processEvents(evs);
      if (res.ok) projector.syncCraftData(state);
      syncHud(true);
    },
    travelIsland: (id: IslandId) => {
      if (isActionBlocked()) return;
      modalMgr.closeAllModals();
      const evs: GameEvent[] = [];
      travelToIsland(state, id, evs);
      processEvents(evs);
      syncHud(true);
    },
    toggleMode: () => {
      state.mode = state.mode === 'cozy' ? 'explorer' : 'cozy';
      ui.mode = state.mode;
      showToast(
        t('toast.modeSwitched', { mode: state.mode === 'cozy' ? t('mode.cozy') : t('mode.explorer') })
      );
      syncHud(true);
      saveMgr.markDirty('immediate');
    },
    setLocale: (code: string) => {
      i18n.setLocale(code);
      syncHud(true);
      projector.syncCraftData(state);
      projector.syncMapData(state);
      projector.syncJournalData(state);
      if (ui.dialogueData) projector.syncDialogueData(state, ui.dialogueData.session);
    },
    chooseDialogueOption: (choiceId: string) => {
      const cur = ui.dialogueData?.session;
      if (!cur) return;
      const evs: GameEvent[] = [];
      const next = advanceDialogueSession(state, cur, choiceId, evs);
      if (evs.length > 0) processEvents(evs);
      projector.syncJournalData(state);
      if (next) projector.syncDialogueData(state, next);
      else modalMgr.closeAllModals();
      syncHud(true);
      saveMgr.markDirty('normal');
    },
    advanceDialogue: () => {
      const cur = ui.dialogueData?.session;
      if (!cur) return;
      const evs: GameEvent[] = [];
      const next = advanceDialogueSession(state, cur, null, evs);
      if (evs.length > 0) processEvents(evs);
      projector.syncJournalData(state);
      if (next) projector.syncDialogueData(state, next);
      else modalMgr.closeAllModals();
      syncHud(true);
      saveMgr.markDirty('normal');
    },
    closeDialogue: () => {
      modalMgr.closeAllModals();
      syncHud(true);
    },
    markJournalEntryRead: (entryId: string) => {
      if (markJournalEntryReadCore(state, entryId)) {
        projector.syncJournalData(state);
        syncHud(true);
        saveMgr.markDirty('normal');
      }
    },
    markAllJournalRead: () => {
      markAllJournalReadCore(state);
      projector.syncJournalData(state);
      syncHud(true);
      saveMgr.markDirty('normal');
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
      const ok = await pwa.copyShareUrl(state.seed);
      showToast(ok ? t('toast.shareCopied') : t('toast.shareFallback', { seed: state.seed }));
    },
    installPwa: () => pwa.install(),
    requestNewWorld: () => {
      confirmOverwriteIfSaved(() => {
        const nextSeed = makeSeedString();
        ui.seedInput = nextSeed;
        enterGame(createGameState({ seed: nextSeed, mode: state.mode }));
        showToast(t('toast.newWorldCreated', { seed: nextSeed }));
      });
    },
    leaveDungeon: () => {
      if (state.scene !== 'dungeon' || isActionBlocked()) return;
      const evs: GameEvent[] = [];
      exitDungeonInstant(state, evs);
      processEvents(evs);
      modalMgr.closeAllModals();
      syncHud(true);
      saveMgr.markDirty('immediate');
    },
    returnToTitle: () => {
      modalMgr.cancelPendingVictory();
      clearTransientTransition();
      particles.clear();
      toasts.clear();
      syncToastUi();
      saveMgr.flush();
      modalMgr.closeAllModals();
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
      const cssSize = Math.round(canvasEl.getBoundingClientRect().width || 300);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const target = Math.max(1, Math.round(cssSize * dpr));
      if (canvasEl.width !== target || canvasEl.height !== target) {
        canvasEl.width = target;
        canvasEl.height = target;
      }
      bctx.setTransform(canvasEl.width / cssSize, 0, 0, canvasEl.height / cssSize, 0, 0);
      renderWorldMap(bctx, cssSize, state, true);
    }
  };
}
