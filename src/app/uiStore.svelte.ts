/**
 * Svelte 5 runes-backed reactive UI state store.
 * Keeps simulation logic completely decoupled from Svelte components.
 */

import type {
  ActiveDialogueSession,
  GameMode,
  GearState,
  Inventory,
  IslandId,
  NextHearthUpgrade,
  ResourceId,
  SaveSlotId,
  SceneKind,
  StoryQuestState,
  TouchConfig
} from '../core/types.ts';
import { t } from '../i18n/core.ts';
import { DEFAULT_TOUCH_CONFIG } from '../input/inputManager.ts';
import type { VictoryData } from './feedback.ts';
import type { SaveSlotEntry } from './persistence.ts';

export type ModalId = 'craft' | 'map' | 'settings' | 'journal' | 'dialogue' | 'victory' | 'confirm';

export interface DialogueViewChoice {
  id: string;
  label: string;
}

export interface DialogueViewState {
  session: ActiveDialogueSession;
  speaker: string;
  speakerTitle: string;
  text: string;
  accent: string;
  choices: DialogueViewChoice[];
  hasNext: boolean;
}

export interface JournalViewState {
  quests: Record<string, StoryQuestState>;
  discoveredEntries: string[];
  readEntries: string[];
}

export interface ConfirmDialogState {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export interface InventoryPill {
  key: ResourceId;
  amount: number;
  short: string;
  color: string;
}

export interface HudState {
  inCave: boolean;
  phaseStr: string;
  biomeLabel: string;
  warmthPct: number;
  energyPct: number;
  statusText: string;
  statusVisible: boolean;
  dungeonTitle: string;
  dungeonHint: string;
  pulseLabel: string;
  cdPct: number;
  cooling: boolean;
  placementVisible: boolean;
  placementText: string;
  actionVisible: boolean;
  actionLabel: string;
  eatVisible: boolean;
  berryCount: number;
  craftDot: boolean;
  journalUnread: number;
  inventoryPills: InventoryPill[];
}

export interface CraftData {
  nextHearth: NextHearthUpgrade | null;
  hasHearthHere: boolean;
  nearFire: boolean;
  inOverworld: boolean;
  inventory: Inventory;
  gear: GearState;
}

export interface MapData {
  title: string;
  currentIslandId: IslandId;
  unlockedIslands: IslandId[];
  statsText: string;
}

export function createUiStore(
  initialSeed: string,
  initialActiveSlot: SaveSlotId,
  initialSaveSlots: SaveSlotEntry[],
  initialTouchConfig: TouchConfig,
  initialMuted: boolean
) {
  const initialMeta = initialSaveSlots.find((s) => s.slotId === initialActiveSlot)?.meta ?? null;
  let isTitle = $state(true);
  let scene = $state<SceneKind>('overworld');
  let mode = $state<GameMode>(initialMeta?.mode || 'cozy');
  let seed = $state(initialSeed);
  let seedInput = $state(initialSeed);
  let activeSlotId = $state<SaveSlotId>(initialActiveSlot);
  let saveSlots = $state.raw<SaveSlotEntry[]>(initialSaveSlots);
  let appVersion = $state('—');
  let muted = $state(initialMuted);
  let canInstallPwa = $state(false);
  let modalStack = $state.raw<ModalId[]>([]);
  let confirmDialog = $state.raw<ConfirmDialogState | null>(null);
  let toastMessage = $state('');
  let toastVisible = $state(false);
  let stickTopPx = $state('72px');
  let touchConfig = $state.raw<TouchConfig>({ ...DEFAULT_TOUCH_CONFIG, ...initialTouchConfig });
  let victoryData = $state.raw<VictoryData | null>(null);

  let hud = $state<HudState>({
    inCave: false,
    phaseStr: t('hud.dayPhase', { day: 1, phase: t('phase.day') }),
    biomeLabel: t('hud.islandBiome', { island: t('island.hearth_isle.short'), biome: t('biome.meadow') }),
    warmthPct: 100,
    energyPct: 100,
    statusText: '',
    statusVisible: false,
    dungeonTitle: t('tier.1.name'),
    dungeonHint: t('hud.caveHint.default'),
    pulseLabel: t('hud.dash'),
    cdPct: 0,
    cooling: false,
    placementVisible: false,
    placementText: t('hud.placeDefault'),
    actionVisible: false,
    actionLabel: t('action.act'),
    eatVisible: false,
    berryCount: 0,
    craftDot: false,
    journalUnread: 0,
    inventoryPills: []
  });

  let dialogueData = $state.raw<DialogueViewState | null>(null);

  let journalData = $state.raw<JournalViewState>({
    quests: {},
    discoveredEntries: [],
    readEntries: []
  });

  let craftData = $state.raw<CraftData>({
    nextHearth: null,
    hasHearthHere: true,
    nearFire: true,
    inOverworld: true,
    inventory: {
      wood: 0,
      stone: 0,
      berry: 0,
      fiber: 0,
      moss: 0,
      crystal: 0,
      amber_shard: 0,
      echo_crystal: 0,
      gale_feather: 0,
      sunstone: 0
    },
    gear: {
      lantern: false,
      cloak: false,
      wall_gloves: false,
      spring_boots: false,
      glider: false,
      resonance_charm: false
    }
  });

  let mapData = $state.raw<MapData>({
    title: t('map.titleFallback'),
    currentIslandId: 'hearth_isle',
    unlockedIslands: ['hearth_isle'],
    statsText: ''
  });

  return {
    get isTitle() {
      return isTitle;
    },
    set isTitle(v: boolean) {
      isTitle = v;
    },

    get scene() {
      return scene;
    },
    set scene(v: SceneKind) {
      scene = v;
    },

    get mode() {
      return mode;
    },
    set mode(v: GameMode) {
      mode = v;
    },

    get seed() {
      return seed;
    },
    set seed(v: string) {
      seed = v;
    },

    get seedInput() {
      return seedInput;
    },
    set seedInput(v: string) {
      seedInput = v;
    },

    get activeSlotId() {
      return activeSlotId;
    },
    set activeSlotId(v: SaveSlotId) {
      activeSlotId = v;
    },

    get saveSlots() {
      return saveSlots;
    },
    set saveSlots(v: SaveSlotEntry[]) {
      saveSlots = v;
    },

    get stickTopPx() {
      return stickTopPx;
    },
    set stickTopPx(v: string) {
      stickTopPx = v;
    },

    get appVersion() {
      return appVersion;
    },
    set appVersion(v: string) {
      appVersion = v;
    },

    get muted() {
      return muted;
    },
    set muted(v: boolean) {
      muted = v;
    },

    get canInstallPwa() {
      return canInstallPwa;
    },
    set canInstallPwa(v: boolean) {
      canInstallPwa = v;
    },

    get modalStack() {
      return modalStack;
    },
    set modalStack(v: ModalId[]) {
      modalStack = v;
    },

    get activeModal(): ModalId | null {
      return modalStack.length > 0 ? modalStack[modalStack.length - 1] : null;
    },

    get anyModalOpen(): boolean {
      return modalStack.length > 0;
    },

    get confirmDialog() {
      return confirmDialog;
    },
    set confirmDialog(v: ConfirmDialogState | null) {
      confirmDialog = v;
    },

    get toastMessage() {
      return toastMessage;
    },
    set toastMessage(v: string) {
      toastMessage = v;
    },

    get toastVisible() {
      return toastVisible;
    },
    set toastVisible(v: boolean) {
      toastVisible = v;
    },

    get touchConfig() {
      return touchConfig;
    },
    set touchConfig(v: TouchConfig) {
      touchConfig = v;
    },

    get victoryData() {
      return victoryData;
    },
    set victoryData(v: VictoryData | null) {
      victoryData = v;
    },

    get hud() {
      return hud;
    },
    set hud(v: HudState) {
      hud = v;
    },

    get craftData() {
      return craftData;
    },
    set craftData(v: CraftData) {
      craftData = v;
    },

    get mapData() {
      return mapData;
    },
    set mapData(v: MapData) {
      mapData = v;
    },

    get dialogueData() {
      return dialogueData;
    },
    set dialogueData(v: DialogueViewState | null) {
      dialogueData = v;
    },

    get journalData() {
      return journalData;
    },
    set journalData(v: JournalViewState) {
      journalData = v;
    }
  };
}

export type UiStore = ReturnType<typeof createUiStore>;
