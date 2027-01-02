import {
  BIOME_NAMES,
  DG_PHYS,
  OW_PLAYER,
  OW_TILE,
  RESOURCE,
  RESOURCE_META,
  STRUCTURE,
  TIER_INFO,
  WEATHER_TYPES
} from './src/core/constants.js';
import { RECIPES, RECIPE_BY_ID, canAfford, getNextHearthUpgrade } from './src/core/recipes.js';
import { makeSeedString } from './src/core/prng.js';
import {
  createGameState,
  stepGame,
  triggerAction,
  craftRecipe,
  upgradeHearth,
  eatBerry,
  exitDungeonInstant,
  travelToIsland,
  serializeState,
  deserializeState
} from './src/core/gameState.js';
import { ISLAND_ORDER, ISLAND_DEFS } from './src/core/islands.js';
import { getBiomeAt, getDayPhase, isNearLitFire } from './src/core/overworldSim.js';
import { createParticleSystem } from './src/render/particles.js';
import { createOverworldRenderer } from './src/render/overworldRenderer.js';
import { createDriftRenderer } from './src/render/driftRenderer.js';
import { renderWorldMap } from './src/render/minimapRenderer.js';
import { createAudio } from './src/audio/sfx.js';
import {
  createInputManager,
  DEFAULT_TOUCH_CONFIG,
  normalizeTouchConfig
} from './src/input/inputManager.js';

const SAVE_KEY = 'explore2d_save_v1';
const CONTROLS_KEY = 'explore2d_controls_v1';
const MUTE_KEY = 'explore2d_muted_v1';

// DOM references
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapCtx = minimapCanvas.getContext('2d');
const bigMapCanvas = document.getElementById('big-map-canvas');
const bigMapCtx = bigMapCanvas.getContext('2d');

const titleOverlay = document.getElementById('title-overlay');
const hud = document.getElementById('hud');
const touchLayer = document.getElementById('touch-layer');
const invStrip = document.getElementById('inv-strip');
const toastEl = document.getElementById('toast');
const stickZoneEl = document.getElementById('stick-zone');

const seedInput = document.getElementById('seed-input');
const btnContinue = document.getElementById('btn-continue');
const btnPlayCozy = document.getElementById('btn-play-cozy');
const btnPlayExplorer = document.getElementById('btn-play-explorer');
const btnRollSeed = document.getElementById('btn-roll-seed');

const phaseBadge = document.getElementById('phase-badge');
const biomeLabel = document.getElementById('biome-label');
const vitalsWrap = document.getElementById('vitals-wrap');
const explorerPill = document.getElementById('explorer-pill');
const statusPill = document.getElementById('status-pill');
const barWarmth = document.getElementById('bar-warmth');
const barEnergy = document.getElementById('bar-energy');
const dungeonBanner = document.getElementById('dungeon-banner');
const dungeonTitle = document.getElementById('dungeon-title');
const dungeonHint = document.getElementById('dungeon-hint');

const btnAction = document.getElementById('btn-action');
const actionLabel = document.getElementById('action-label');
const btnPulse = document.getElementById('btn-pulse');
const pulseLabel = document.getElementById('pulse-label');
const btnEat = document.getElementById('btn-eat');
const eatCount = document.getElementById('eat-count');

const placementBar = document.getElementById('placement-bar');
const placementText = document.getElementById('placement-text');
const btnPlaceConfirm = document.getElementById('btn-place-confirm');
const btnPlaceCancel = document.getElementById('btn-place-cancel');

const btnCraft = document.getElementById('btn-craft');
const craftDot = document.getElementById('craft-dot');
const craftSheet = document.getElementById('craft-sheet');
const craftList = document.getElementById('craft-list');
const btnCloseCraft = document.getElementById('btn-close-craft');

const btnMap = document.getElementById('btn-map');
const minimapWrap = document.getElementById('minimap-wrap');
const mapModal = document.getElementById('map-modal');
const mapTitle = document.getElementById('map-title');
const seaChart = document.getElementById('sea-chart');
const mapStats = document.getElementById('map-stats');
const btnCloseMap = document.getElementById('btn-close-map');

const btnSettings = document.getElementById('btn-settings');
const settingsModal = document.getElementById('settings-modal');
const btnCloseSettings = document.getElementById('btn-close-settings');
const btnToggleMode = document.getElementById('btn-toggle-mode');
const btnResetControls = document.getElementById('btn-reset-controls');
const btnToggleRing = document.getElementById('btn-toggle-ring');
const rangeDashRing = document.getElementById('range-dash-ring');
const dashRingVal = document.getElementById('dash-ring-val');
const btnToggleBounce = document.getElementById('btn-toggle-bounce');
const rangeBounceMs = document.getElementById('range-bounce-ms');
const bounceMsVal = document.getElementById('bounce-ms-val');
const settingsSeed = document.getElementById('settings-seed');
const settingsVersion = document.getElementById('settings-version');
const btnCopySeed = document.getElementById('btn-copy-seed');
const btnInstallPwa = document.getElementById('btn-install-pwa');
const btnNewWorld = document.getElementById('btn-new-world');
const btnLeaveDungeon = document.getElementById('btn-leave-dungeon');
const btnReturnTitle = document.getElementById('btn-return-title');

let deferredInstallPrompt = null;
const appVersionReady = fetch('./manifest.webmanifest', { cache: 'no-cache' })
  .then((res) => (res.ok ? res.json() : null))
  .then((manifest) => {
    const version = typeof manifest?.version === 'string' && manifest.version.trim()
      ? manifest.version.trim()
      : null;
    if (version && settingsVersion) settingsVersion.textContent = version;
    return version;
  })
  .catch(() => null);

if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
  const registerSw = async () => {
    const appVersion = await appVersionReady;
    const swUrl = appVersion ? `./sw.js?v=${encodeURIComponent(appVersion)}` : './sw.js';
    navigator.serviceWorker.register(swUrl, { scope: './' }).catch(() => {});
  };
  if (document.readyState === 'complete') {
    registerSw();
  } else {
    window.addEventListener('load', registerSw, { once: true });
  }
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  btnInstallPwa?.classList.remove('hidden');
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  btnInstallPwa?.classList.add('hidden');
});
btnInstallPwa?.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice.catch(() => {});
  deferredInstallPrompt = null;
  btnInstallPwa.classList.add('hidden');
});

const btnMute = document.getElementById('btn-mute');
const iconSoundOn = document.getElementById('icon-sound-on');
const iconSoundOff = document.getElementById('icon-sound-off');

const victoryModal = document.getElementById('victory-modal');
const victoryStats = document.getElementById('victory-stats');
const btnVictoryContinue = document.getElementById('btn-victory-continue');
const btnVictoryNew = document.getElementById('btn-victory-new');

const confirmModal = document.getElementById('confirm-modal');
const confirmTitle = document.getElementById('confirm-title');
const confirmBody = document.getElementById('confirm-body');
const btnConfirmOk = document.getElementById('btn-confirm-ok');
const btnConfirmCancel = document.getElementById('btn-confirm-cancel');
let pendingConfirmAction = null;

// Engine subsystems
const particles = createParticleSystem();
const owRenderer = createOverworldRenderer();
const driftRenderer = createDriftRenderer();
const audio = createAudio();
try {
  const savedMuted = localStorage.getItem(MUTE_KEY) === '1';
  audio.setMuted(savedMuted);
  iconSoundOn.classList.toggle('hidden', savedMuted);
  iconSoundOff.classList.toggle('hidden', !savedMuted);
} catch {}
function loadTouchConfig() {
  try {
    const raw = localStorage.getItem(CONTROLS_KEY);
    if (!raw) return { ...DEFAULT_TOUCH_CONFIG };
    return normalizeTouchConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_TOUCH_CONFIG };
  }
}

function saveTouchConfig(cfg) {
  try {
    localStorage.setItem(CONTROLS_KEY, JSON.stringify(normalizeTouchConfig(cfg)));
  } catch {}
}

let touchConfig = loadTouchConfig();

const inputMgr = createInputManager(
  stickZoneEl,
  document.getElementById('stick-base'),
  document.getElementById('stick-knob'),
  btnPulse,
  btnAction,
  canvas,
  {
    stickRingEl: document.getElementById('stick-ring'),
    touchConfig
  }
);

// Parse seed from URL hash if present
function getHashSeed() {
  const m = window.location.hash.match(/seed=([^&]+)/);
  return m ? decodeURIComponent(m[1]).slice(0, 28) : null;
}

function readSavedMeta() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== 1 || !data.seed) return null;
    return {
      seed: data.seed,
      day: Number(data.day) || 1,
      mode: data.mode || 'cozy'
    };
  } catch {
    return null;
  }
}

const savedMeta = readSavedMeta();
const initialSeed = getHashSeed() || savedMeta?.seed || makeSeedString();
seedInput.value = initialSeed;

let state = createGameState({ seed: initialSeed, mode: savedMeta?.mode || 'cozy' });
let isTitle = true;
let toastTimer = 0;
let saveTimer = 0;
let uiSyncTimer = 0;
let simTime = 0;
let accumulator = 0;
let lastFrameMs = performance.now();

function saveGame() {
  if (isTitle) return;
  try {
    localStorage.setItem(SAVE_KEY, serializeState(state));
  } catch {}
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveGame();
});
window.addEventListener('pagehide', () => saveGame());
window.addEventListener('beforeunload', () => saveGame());

function showToast(msg, duration = 2.4) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastTimer = duration;
}

let viewW = Math.max(1, Math.round(window.innerWidth));
let viewH = Math.max(1, Math.round(window.innerHeight));
let currentDpr = Math.min(window.devicePixelRatio || 1, 2);

function syncCanvasSize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(canvas.clientWidth || window.innerWidth));
  const h = Math.max(1, Math.round(canvas.clientHeight || window.innerHeight));
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH || dpr !== currentDpr) {
    canvas.width = targetW;
    canvas.height = targetH;
    currentDpr = dpr;
  }
  viewW = w;
  viewH = h;
}
let scaleResetTimer = null;
const viewportMeta = document.querySelector('meta[name="viewport"]');
const VIEWPORT_CONTENT = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';

function handleViewportChange() {
  syncCanvasSize();
  if (!isTitle && state.scene === 'dungeon') {
    recomputeCaveInsets();
  }
  if (!isTitle && !anyModalOpen()) {
    window.scrollTo(0, 0);
    if (window.visualViewport && window.visualViewport.scale > 1.03 && viewportMeta && !scaleResetTimer) {
      scaleResetTimer = setTimeout(() => {
        scaleResetTimer = null;
        if (!anyModalOpen() && window.visualViewport && window.visualViewport.scale > 1.03) {
          viewportMeta.setAttribute('content', `${VIEWPORT_CONTENT}, minimum-scale=1.0`);
          window.scrollTo(0, 0);
          setTimeout(() => viewportMeta.setAttribute('content', VIEWPORT_CONTENT), 60);
        }
      }, 400);
    }
  }
}

window.addEventListener('resize', handleViewportChange);
window.addEventListener('orientationchange', handleViewportChange);
window.visualViewport?.addEventListener('resize', handleViewportChange);
window.visualViewport?.addEventListener('scroll', handleViewportChange);
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => syncCanvasSize());
  ro.observe(canvas);
}
syncCanvasSize();

// Prevent accidental iOS Safari pinch-zoom and double-tap zoom during gameplay
const preventGesture = (e) => e.preventDefault();
document.addEventListener('gesturestart', preventGesture, { passive: false });
document.addEventListener('gesturechange', preventGesture, { passive: false });
document.addEventListener('gestureend', preventGesture, { passive: false });

document.addEventListener('touchmove', (e) => {
  if (isTitle || anyModalOpen()) return;
  const inScrollList = e.target && e.target.closest?.('.craft-list');
  if ((e.touches && e.touches.length > 1) || !inScrollList) {
    e.preventDefault();
  }
}, { passive: false });

let lastTouchEndMs = 0;
document.addEventListener('touchend', (e) => {
  if (isTitle || anyModalOpen()) return;
  if (e.target && e.target.closest?.('input, textarea, .craft-list')) return;
  const now = Date.now();
  if (now - lastTouchEndMs <= 350) {
    e.preventDefault();
  }
  lastTouchEndMs = now;
}, { passive: false });

function checkTitleContinue() {
  const meta = readSavedMeta();
  if (meta) {
    btnContinue.textContent = `Continue · Day ${meta.day} (${meta.seed})`;
    btnContinue.classList.remove('hidden');
  } else {
    btnContinue.classList.add('hidden');
  }
}
checkTitleContinue();

function anyModalOpen() {
  return (
    !craftSheet.classList.contains('hidden') ||
    !mapModal.classList.contains('hidden') ||
    !settingsModal.classList.contains('hidden') ||
    !victoryModal.classList.contains('hidden') ||
    !confirmModal.classList.contains('hidden')
  );
}

function closeAllModals() {
  craftSheet.classList.add('hidden');
  mapModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  victoryModal.classList.add('hidden');
  confirmModal.classList.add('hidden');
  pendingConfirmAction = null;
  state.paused = false;
}

function confirmOverwriteIfSaved(onProceed) {
  const meta = readSavedMeta();
  if (!meta) {
    onProceed();
    return;
  }
  closeAllModals();
  pendingConfirmAction = onProceed;
  confirmTitle.textContent = 'Start a New World?';
  confirmBody.textContent = `Your current Day ${meta.day} (${meta.seed}) journey will be replaced.`;
  confirmModal.classList.remove('hidden');
  state.paused = true;
}

function enterGame(newState) {
  state = newState;
  isTitle = false;
  particles.clear();
  titleOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
  touchLayer.classList.remove('hidden');
  invStrip.classList.remove('hidden');
  closeAllModals();
  window.location.hash = `seed=${encodeURIComponent(state.seed)}`;
  syncHud(true);
  saveGame();
}

let cachedCaveTopInset = 112;
let cachedCaveBottomInset = 56;
let cachedStickTop = '';
let lastInvHtml = '';
let lastHudScene = '';

function recomputeCaveInsets() {
  const hudRect = hud.getBoundingClientRect();
  const invRect = invStrip.getBoundingClientRect();
  cachedCaveTopInset = Math.ceil((hudRect.height > 0 ? hudRect.bottom : 104) + 8);
  cachedCaveBottomInset = Math.ceil((invRect.height > 0 ? Math.max(0, viewH - invRect.top) : 48) + 8);
  if (stickZoneEl && state.scene === 'dungeon') {
    const nextTop = `${cachedCaveTopInset}px`;
    if (cachedStickTop !== nextTop) {
      cachedStickTop = nextTop;
      stickZoneEl.style.top = nextTop;
    }
  }
}

function getIslandMasteryTotals() {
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

function getGlobalMasteryStars() {
  let stars = 0;
  if (state.caveMastery) {
    for (const m of Object.values(state.caveMastery)) {
      if (m && m.stars) stars += m.stars;
    }
  }
  return stars;
}

function formatStars(n) {
  const s = Math.max(0, Math.min(3, n || 0));
  return '★'.repeat(s) + '☆'.repeat(3 - s);
}

function handleEvents(events) {
  for (const ev of events) {
    audio.play(ev.type, ev);
    if (ev.type === 'auto_interact') {
      const subEvs = [];
      triggerAction(state, subEvs);
      if (subEvs.length > 0) handleEvents(subEvs);
    } else if (ev.type === 'gather') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: ev.fromDash ? 12 : 10, color: col, speed: ev.fromDash ? 88 : 68, life: 0.45, streak: ev.fromDash });
      const tag = ev.sunbeam ? ' ☀' : ev.streak >= 3 ? ` ×${ev.streak}` : '';
      particles.addCallout(ev.x, ev.y - 10, `+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}${tag}`, '#fff6da');
      saveGame();
    } else if (ev.type === 'forage_bonus') {
      particles.emit(ev.x, ev.y, { count: 10, color: '#ffdf6b', speed: 92, life: 0.5, ring: true, size: 12 });
    } else if (ev.type === 'dash') {
      particles.emit(ev.x, ev.y, { count: 8, color: '#ffe8a3', speed: 85, life: 0.3, angle: Math.atan2(-ev.dy, -ev.dx), spread: 1.0, streak: true });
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
      const names = {
        [WEATHER_TYPES.SUNBEAM]: 'Sunbeam Morning · 2× Gather in light!',
        [WEATHER_TYPES.BREEZE]: 'Breeze Gust · Faster tailwind dashes!',
        [WEATHER_TYPES.FIREFLIES]: 'Firefly Dusk · 2× Wisp rewards!',
        [WEATHER_TYPES.STARFALL]: 'Starfall Night · Follow gold edge pips!'
      };
      if (names[ev.weather]) showToast(names[ev.weather], 2.8);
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
        victoryStats.textContent = `Day ${state.day} · ${state.clearedDungeons.size} Vaults · ★ ${getGlobalMasteryStars()} · ${state.stats.rescues} Rescues`;
        setTimeout(() => {
          state.paused = true;
          victoryModal.classList.remove('hidden');
        }, 700);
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
      syncHud(true);
    } else if (ev.type === 'exit_dungeon') {
      particles.clear();
      saveGame();
      syncHud(true);
    } else if (ev.type === 'consume' || ev.type === 'eat') {
      particles.emit(state.player.x, state.player.y, { count: 10, color: '#ff9fa6', speed: 48, life: 0.5 });
      const msg = ev.recipeId === 'sunbeam_brew' ? '+60 Warmth & Flow Elixir!' : ev.type === 'consume' ? '+45 Warmth & Energy' : '+Warmth';
      particles.addCallout(state.player.x, state.player.y - 16, msg, '#ffd6a1');
      saveGame();
    } else if (ev.type === 'portal_repaired') {
      particles.emit(ev.x, ev.y, { count: 28, color: '#5ef2db', speed: 130, life: 0.9, ring: true, size: 18 });
      particles.emit(ev.x, ev.y, { count: 20, color: '#ffe07a', speed: 110, life: 0.75 });
      showToast(`Portal Repaired! ${ev.targetName} linked to Sea Chart!`, 3.4);
      syncHud(true);
      saveGame();
    } else if (ev.type === 'portal_need_resources') {
      const needStr = Object.entries(ev.missing || {})
        .map(([res, amt]) => `${amt} ${RESOURCE_META[res]?.label || res}`)
        .join(', ');
      showToast(needStr ? `Need ${needStr} to repair portal` : 'Need more resources to repair portal', 2.8);
    } else if (ev.type === 'island_travel') {
      particles.clear();
      showToast(`Arrived at ${ev.islandName} (${ev.climateLabel})`, 2.8);
      syncHud(true);
      saveGame();
    } else if (ev.type === 'new_day') {
      showToast(`Day ${ev.day} begins`, 2.0);
      saveGame();
    }
  }
}

function renderCraftList() {
  const nearFire = isNearLitFire(state.world, state.player.x, state.player.y, state.hearthLevel || 1);
  craftList.innerHTML = '';

  // Hearth Upgrade Card at top when upgrades remain
  const nextH = getNextHearthUpgrade(state);
  if (nextH) {
    const hasHearthHere = state.world.structures.some((s) => s.type === STRUCTURE.HEARTH);
    const hItem = document.createElement('div');
    hItem.className = 'craft-item hearth-upgrade-card';
    const hInfo = document.createElement('div');
    hInfo.className = 'craft-info';
    const hTitle = document.createElement('div');
    hTitle.className = 'craft-name';
    hTitle.textContent = `Hearth Lv ${nextH.level}: ${nextH.name}`;
    hInfo.appendChild(hTitle);
    const hDesc = document.createElement('div');
    hDesc.className = 'craft-desc';
    hDesc.textContent = hasHearthHere ? nextH.desc : `${nextH.desc} (Return to Hearth Isle)`;
    hInfo.appendChild(hDesc);
    const hCosts = document.createElement('div');
    hCosts.className = 'craft-costs';
    for (const [res, amt] of Object.entries(nextH.cost)) {
      const have = state.inventory[res] || 0;
      const pill = document.createElement('span');
      pill.className = `cost-pill${have < amt ? ' short' : ''}`;
      pill.textContent = `${have}/${amt} ${RESOURCE_META[res]?.label || res}`;
      hCosts.appendChild(pill);
    }
    hInfo.appendChild(hCosts);
    const hBtn = document.createElement('button');
    hBtn.className = 'craft-btn';
    hBtn.type = 'button';
    hBtn.textContent = hasHearthHere ? 'Upgrade' : 'Hearth Isle';
    hBtn.disabled = !hasHearthHere || !nextH.affordable || state.scene !== 'overworld';
    hBtn.addEventListener('click', () => {
      const evs = [];
      const res = upgradeHearth(state, evs);
      handleEvents(evs);
      if (res.ok) renderCraftList();
      syncHud(true);
    });
    hItem.appendChild(hInfo);
    hItem.appendChild(hBtn);
    craftList.appendChild(hItem);
  }

  for (const r of RECIPES) {
    const owned = r.kind === 'gear' && state.gear[r.id];
    const affordable = canAfford(state.inventory, r);
    const fireOk = !r.requiresNearFire || Boolean(nearFire);
    const canClick = !owned && affordable && fireOk && (r.kind !== 'structure' || state.scene === 'overworld');

    const item = document.createElement('div');
    item.className = `craft-item${owned ? ' owned' : ''}`;

    const info = document.createElement('div');
    info.className = 'craft-info';

    const title = document.createElement('div');
    title.className = 'craft-name';
    title.textContent = r.name;
    info.appendChild(title);

    const desc = document.createElement('div');
    desc.className = 'craft-desc';
    desc.textContent = r.requiresNearFire && !nearFire ? `${r.desc} (Stand near fire)` : r.desc;
    info.appendChild(desc);

    const costs = document.createElement('div');
    costs.className = 'craft-costs';
    for (const [res, amt] of Object.entries(r.cost)) {
      const have = state.inventory[res] || 0;
      const pill = document.createElement('span');
      pill.className = `cost-pill${have < amt && !owned ? ' short' : ''}`;
      pill.textContent = `${have}/${amt} ${RESOURCE_META[res]?.label || res}`;
      costs.appendChild(pill);
    }
    info.appendChild(costs);

    const btn = document.createElement('button');
    btn.className = 'craft-btn';
    btn.type = 'button';
    if (owned) {
      btn.textContent = 'Owned';
      btn.disabled = true;
    } else if (r.kind === 'structure' && state.scene !== 'overworld') {
      btn.textContent = 'Surface';
      btn.disabled = true;
    } else if (r.kind === 'structure') {
      btn.textContent = 'Place';
      btn.disabled = !canClick;
    } else {
      btn.textContent = r.kind === 'consumable' ? 'Cook' : 'Craft';
      btn.disabled = !canClick;
    }

    btn.addEventListener('click', () => {
      const evs = [];
      const res = craftRecipe(state, r.id, evs);
      handleEvents(evs);
      if (res.ok && r.kind === 'structure') {
        closeAllModals();
      } else {
        renderCraftList();
      }
      syncHud(true);
    });

    item.appendChild(info);
    item.appendChild(btn);
    craftList.appendChild(item);
  }
}

function hasCraftableUpgrade() {
  const hasHearthHere = state.world.structures.some((s) => s.type === STRUCTURE.HEARTH);
  const nextH = getNextHearthUpgrade(state);
  if (hasHearthHere && nextH && nextH.affordable) return true;
  for (const r of RECIPES) {
    if (r.kind === 'gear' && !state.gear[r.id] && canAfford(state.inventory, r)) return true;
  }
  return false;
}

const hudCache = {
  phase: '',
  biome: '',
  dungeonTitle: '',
  dungeonHint: '',
  statusText: '',
  statusHidden: true,
  pulseLabel: '',
  cdPct: -1,
  cooling: false,
  warmthPct: -1,
  energyPct: -1,
  placementText: '',
  actionHidden: true,
  actionLabel: '',
  eatHidden: true,
  eatCount: '',
  craftDotHidden: true
};

function syncHud(force = false) {
  if (isTitle) return;

  const phase = getDayPhase(state.timeOfDay);
  const phaseStr = `Day ${state.day} · ${phase[0].toUpperCase() + phase.slice(1)}`;
  if (force || phaseStr !== hudCache.phase) {
    hudCache.phase = phaseStr;
    phaseBadge.textContent = phaseStr;
  }

  const inCave = state.scene === 'dungeon';
  if (force || lastHudScene !== state.scene) {
    hud.classList.toggle('in-cave', inCave);
    btnPulse.classList.toggle('in-cave', inCave);
    if (inCave) {
      dungeonBanner.classList.remove('hidden');
      minimapWrap.classList.add('hidden');
      btnLeaveDungeon.classList.remove('hidden');
    } else {
      dungeonBanner.classList.add('hidden');
      minimapWrap.classList.remove('hidden');
      btnLeaveDungeon.classList.add('hidden');
    }
  }

  if (!inCave) {
    const b = getBiomeAt(state.world, state.player.x, state.player.y);
    const islandShort = ISLAND_DEFS[state.currentIslandId]?.shortName || 'Isle';
    const bLabel = `${islandShort} · ${BIOME_NAMES[b] || 'Wilderness'}`;
    if (force || bLabel !== hudCache.biome) {
      hudCache.biome = bLabel;
      biomeLabel.textContent = bLabel;
    }
  } else {
    const dg = state.activeDungeon;
    const bLabel = `Tier ${dg?.tier || 1} Vault`;
    if (force || bLabel !== hudCache.biome) {
      hudCache.biome = bLabel;
      biomeLabel.textContent = bLabel;
    }
    const dTitle = dg ? `${dg.name}` : 'Vault';
    if (force || dTitle !== hudCache.dungeonTitle) {
      hudCache.dungeonTitle = dTitle;
      dungeonTitle.textContent = dTitle;
    }
    const dHint = dg?.relicCollected
      ? 'Portal open at bottom Vault!'
      : dg?.player?.surgeActive
        ? `SURGE! ×${dg.player.flowCombo} · Tap Pulse!`
        : state.gear.glider
          ? 'Glide, Hoop & Pulse · Exit bottom'
          : 'Steer & Pulse Buds · Exit bottom';
    if (force || dHint !== hudCache.dungeonHint) {
      hudCache.dungeonHint = dHint;
      dungeonHint.textContent = dHint;
    }
  }

  // Status pill (Weather / Forage Streak / Buffs)
  const badges = [];
  if (!inCave && state.player.forageStreak >= 2) {
    badges.push(`Streak ×${state.player.forageStreak}`);
  }
  if (!inCave && state.weather?.type && state.weather.type !== WEATHER_TYPES.CALM) {
    const wLabels = {
      [WEATHER_TYPES.SUNBEAM]: 'Sunbeam',
      [WEATHER_TYPES.BREEZE]: 'Breeze',
      [WEATHER_TYPES.FIREFLIES]: 'Fireflies',
      [WEATHER_TYPES.STARFALL]: 'Starfall'
    };
    if (wLabels[state.weather.type]) badges.push(wLabels[state.weather.type]);
  }
  if ((state.buffs?.tailwind || 0) > 0) badges.push(`Tailwind ${Math.ceil(state.buffs.tailwind)}s`);
  if ((state.buffs?.flowElixir || 0) > 0) badges.push(`Elixir ${Math.ceil(state.buffs.flowElixir)}s`);
  if (badges.length > 0) {
    const stText = badges.join(' · ');
    if (force || stText !== hudCache.statusText) {
      hudCache.statusText = stText;
      statusPill.textContent = stText;
    }
    if (force || hudCache.statusHidden) {
      hudCache.statusHidden = false;
      statusPill.classList.remove('hidden');
    }
  } else if (force || !hudCache.statusHidden) {
    hudCache.statusHidden = true;
    statusPill.classList.add('hidden');
  }

  // Pulse / Dash button state & cooldown ring
  const pLabel = inCave ? 'Pulse' : 'Dash';
  if (force || pLabel !== hudCache.pulseLabel) {
    hudCache.pulseLabel = pLabel;
    pulseLabel.textContent = pLabel;
  }
  let cdFrac = 0;
  if (inCave && state.activeDungeon?.player) {
    const dp = state.activeDungeon.player;
    cdFrac = dp.pulseCooldown > 0 ? Math.min(1, dp.pulseCooldown / Math.max(0.1, dp.pulseMaxCd || 1.4)) : 0;
  } else if (!inCave) {
    const maxCd = OW_PLAYER.DASH_COOLDOWN * (state.gear.spring_boots ? OW_PLAYER.DASH_BOOT_CD_MULT : 1) * ((state.hearthLevel || 1) >= 3 ? OW_PLAYER.DASH_HEARTH3_CD_MULT : 1);
    cdFrac = state.player.dashCooldown > 0 ? Math.min(1, state.player.dashCooldown / Math.max(0.1, maxCd)) : 0;
  }
  const cdPct = Math.round(cdFrac * 100);
  if (force || cdPct !== hudCache.cdPct) {
    hudCache.cdPct = cdPct;
    btnPulse.style.setProperty('--cd-pct', `${cdPct}%`);
  }
  const isCooling = cdFrac > 0.02;
  if (force || isCooling !== hudCache.cooling) {
    hudCache.cooling = isCooling;
    btnPulse.classList.toggle('cooling', isCooling);
  }

  // Vitals
  if (state.mode === 'cozy') {
    vitalsWrap.classList.remove('hidden');
    explorerPill.classList.add('hidden');
    const wPct = Math.round(Math.max(0, Math.min(100, state.warmth)) * 2) / 2;
    const ePct = Math.round(Math.max(0, Math.min(100, state.energy)) * 2) / 2;
    if (force || wPct !== hudCache.warmthPct) {
      hudCache.warmthPct = wPct;
      barWarmth.style.width = `${wPct}%`;
    }
    if (force || ePct !== hudCache.energyPct) {
      hudCache.energyPct = ePct;
      barEnergy.style.width = `${ePct}%`;
    }
  } else {
    vitalsWrap.classList.add('hidden');
    explorerPill.classList.remove('hidden');
  }

  // Contextual Action button
  let nextActionHidden = true;
  let nextActionLabel = '';
  if (state.placementMode) {
    placementBar.classList.remove('hidden');
    const pText = `Place ${RECIPE_BY_ID[state.placementMode]?.name || state.placementMode.replace('_', ' ')}`;
    if (force || pText !== hudCache.placementText) {
      hudCache.placementText = pText;
      placementText.textContent = pText;
    }
    nextActionHidden = false;
    nextActionLabel = 'Place';
  } else {
    placementBar.classList.add('hidden');
    if (inCave) {
      const nearPortal = Boolean(state.activeDungeon?.player?.nearPortal);
      if (nearPortal) {
        nextActionHidden = false;
        nextActionLabel = 'Leave';
      }
    } else if (state.interactable) {
      nextActionHidden = false;
      const k = state.interactable.kind;
      nextActionLabel = k === 'entrance'
        ? (state.interactable.cleared ? `T${state.interactable.target.tier} Vault` : `Enter T${state.interactable.target.tier}`)
        : k === 'portal_repair'
          ? 'Repair'
          : k === 'portal_travel'
            ? 'Travel'
            : k === 'node'
              ? 'Gather'
              : k === 'waystone'
                ? 'Warp'
                : k === 'hearth_warp'
                  ? 'Warp'
                  : k === 'hearth_upgrade'
                    ? 'Upgrade'
                    : k === 'roast'
                      ? 'Roast'
                      : 'Take';
    }
  }
  if (force || nextActionHidden !== hudCache.actionHidden) {
    hudCache.actionHidden = nextActionHidden;
    btnAction.classList.toggle('hidden', nextActionHidden);
  }
  if (!nextActionHidden && (force || nextActionLabel !== hudCache.actionLabel)) {
    hudCache.actionLabel = nextActionLabel;
    actionLabel.textContent = nextActionLabel;
  }

  // Quick eat berry button
  const berries = state.inventory[RESOURCE.BERRY] || 0;
  const nextEatHidden = !(berries > 0 && state.mode === 'cozy' && (state.energy < 90 || state.warmth < 90));
  if (force || nextEatHidden !== hudCache.eatHidden) {
    hudCache.eatHidden = nextEatHidden;
    btnEat.classList.toggle('hidden', nextEatHidden);
  }
  if (!nextEatHidden) {
    const bStr = String(berries);
    if (force || bStr !== hudCache.eatCount) {
      hudCache.eatCount = bStr;
      eatCount.textContent = bStr;
    }
  }

  // Craft badge dot
  const nextCraftDotHidden = !hasCraftableUpgrade();
  if (force || nextCraftDotHidden !== hudCache.craftDotHidden) {
    hudCache.craftDotHidden = nextCraftDotHidden;
    craftDot.classList.toggle('hidden', nextCraftDotHidden);
  }

  // Compact inventory strip (dirty-checked to prevent DOM thrash!)
  const showOrder = [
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
  let html = '';
  for (const key of showOrder) {
    const amt = state.inventory[key] || 0;
    if (amt <= 0 && !['wood', 'stone', 'berry', 'fiber', 'crystal'].includes(key)) continue;
    const meta = RESOURCE_META[key];
    html += `<span class="inv-pill"><i class="inv-dot" style="background:${meta.color}"></i>${amt} ${meta.short}</span>`;
  }
  if (force || html !== lastInvHtml) {
    lastInvHtml = html;
    invStrip.innerHTML = html;
  }

  // Recompute cached insets when scene changes or forced
  if (force || lastHudScene !== state.scene) {
    lastHudScene = state.scene;
    if (inCave) {
      recomputeCaveInsets();
    } else if (stickZoneEl && cachedStickTop !== '72px') {
      cachedStickTop = '72px';
      stickZoneEl.style.top = '72px';
    }
  }

  // Minimap
  if (!inCave) {
    renderWorldMap(minimapCtx, minimapCanvas.width, state, false);
  }
}

// UI Bindings
btnRollSeed.addEventListener('click', () => {
  seedInput.value = makeSeedString();
  state = createGameState({ seed: seedInput.value.trim() || 'hearth-1', mode: 'cozy' });
});

btnContinue.addEventListener('click', () => {
  audio.unlock();
  try {
    const loaded = deserializeState(localStorage.getItem(SAVE_KEY));
    if (loaded) {
      enterGame(loaded);
      return;
    }
  } catch {}
  enterGame(createGameState({ seed: seedInput.value.trim() || makeSeedString(), mode: 'cozy' }));
});

btnPlayCozy.addEventListener('click', () => {
  audio.unlock();
  confirmOverwriteIfSaved(() => {
    enterGame(createGameState({ seed: seedInput.value.trim() || makeSeedString(), mode: 'cozy' }));
  });
});

btnPlayExplorer.addEventListener('click', () => {
  audio.unlock();
  confirmOverwriteIfSaved(() => {
    enterGame(createGameState({ seed: seedInput.value.trim() || makeSeedString(), mode: 'explorer' }));
  });
});

let lastEatTouchMs = 0;
const doEatBerry = () => {
  const evs = [];
  eatBerry(state, evs);
  handleEvents(evs);
  syncHud(true);
};
btnEat.addEventListener('touchstart', (e) => {
  e.preventDefault();
  lastEatTouchMs = Date.now();
  doEatBerry();
}, { passive: false });
btnEat.addEventListener('click', () => {
  if (Date.now() - lastEatTouchMs < 400) return;
  doEatBerry();
});

btnPlaceConfirm.addEventListener('click', () => {
  const evs = [];
  triggerAction(state, evs);
  handleEvents(evs);
  syncHud(true);
});

btnPlaceCancel.addEventListener('click', () => {
  state.placementMode = null;
  syncHud(true);
});

const openCraft = () => {
  if (isTitle) return;
  const open = !craftSheet.classList.contains('hidden');
  closeAllModals();
  if (!open) {
    renderCraftList();
    craftSheet.classList.remove('hidden');
    state.paused = true;
  }
};

function renderSeaChart() {
  if (!seaChart) return;
  seaChart.innerHTML = '';
  ISLAND_ORDER.forEach((id, idx) => {
    const def = ISLAND_DEFS[id];
    const unlocked = state.unlockedIslands ? state.unlockedIslands.has(id) : id === 'hearth_isle';
    const isCurrent = (state.currentIslandId || 'hearth_isle') === id;

    if (idx > 0) {
      const link = document.createElement('span');
      const prevUnlocked = state.unlockedIslands?.has(id);
      link.className = `sea-link${prevUnlocked ? ' linked' : ''}`;
      link.setAttribute('aria-hidden', 'true');
      seaChart.appendChild(link);
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `island-node${isCurrent ? ' active' : unlocked ? ' unlocked' : ' locked'}`;
    btn.disabled = !unlocked || isCurrent;
    btn.title = isCurrent ? `${def.name} (Current)` : unlocked ? `Travel to ${def.name}` : def.unlockHint;

    const name = document.createElement('span');
    name.className = 'island-name';
    name.textContent = unlocked ? def.shortName : 'Locked';
    btn.appendChild(name);

    const tag = document.createElement('span');
    tag.className = `climate-tag ${def.climate}`;
    tag.textContent = unlocked ? def.climateLabel : 'Portal';
    btn.appendChild(tag);

    if (unlocked && !isCurrent) {
      btn.addEventListener('click', () => {
        closeAllModals();
        const evs = [];
        travelToIsland(state, id, evs);
        handleEvents(evs);
        syncHud(true);
      });
    }
    seaChart.appendChild(btn);
  });
}

const openMap = () => {
  if (isTitle) return;
  const open = !mapModal.classList.contains('hidden');
  closeAllModals();
  if (!open) {
    if (mapTitle) mapTitle.textContent = state.world.islandName || 'World Map';
    renderSeaChart();
    renderWorldMap(bigMapCtx, bigMapCanvas.width, state, true);
    const mt = getIslandMasteryTotals();
    const islandCleared = state.world.entrances.filter((e) => state.clearedDungeons.has(e.id)).length;
    const shrineTotal = state.world.shrines?.length || 0;
    const shrineDone = (state.world.shrines || []).filter((sh) => sh.solved).length;
    const unlockedCount = state.unlockedIslands ? state.unlockedIslands.size : 1;
    mapStats.textContent = `${state.world.size}×${state.world.size} · ${unlockedCount}/${ISLAND_ORDER.length} Islands · ${islandCleared}/${state.world.entrances.length} Caves · ${shrineDone}/${shrineTotal} Shrines · ★ ${mt.stars}/${mt.maxStars}`;
    mapModal.classList.remove('hidden');
    state.paused = true;
  }
};

function formatRingLabel(px) {
  if (px <= 70) return `${px} px · Tight`;
  if (px <= 96) return `${px} px · Medium`;
  return `${px} px · Wide`;
}

function formatBounceLabel(ms) {
  if (ms <= 190) return `${ms} ms · Snappy`;
  if (ms <= 310) return `${ms} ms · Normal`;
  return `${ms} ms · Relaxed`;
}

function applyTouchConfig(patch) {
  touchConfig = inputMgr.setConfig(patch);
  saveTouchConfig(touchConfig);
  syncControlSettingsUi();
}

function syncControlSettingsUi() {
  if (rangeDashRing) {
    rangeDashRing.value = String(touchConfig.overdriveRadius);
    rangeDashRing.disabled = !touchConfig.overdriveEnabled;
  }
  if (dashRingVal) {
    dashRingVal.textContent = touchConfig.overdriveEnabled
      ? formatRingLabel(touchConfig.overdriveRadius)
      : 'Off';
  }
  if (btnToggleRing) {
    btnToggleRing.textContent = touchConfig.overdriveEnabled ? 'On' : 'Off';
    btnToggleRing.setAttribute('aria-pressed', String(touchConfig.overdriveEnabled));
    btnToggleRing.classList.toggle('accent', touchConfig.overdriveEnabled);
  }
  if (rangeBounceMs) {
    rangeBounceMs.value = String(touchConfig.bounceWindowMs);
    rangeBounceMs.disabled = !touchConfig.bounceEnabled;
  }
  if (bounceMsVal) {
    bounceMsVal.textContent = touchConfig.bounceEnabled
      ? formatBounceLabel(touchConfig.bounceWindowMs)
      : 'Off';
  }
  if (btnToggleBounce) {
    btnToggleBounce.textContent = touchConfig.bounceEnabled ? 'On' : 'Off';
    btnToggleBounce.setAttribute('aria-pressed', String(touchConfig.bounceEnabled));
    btnToggleBounce.classList.toggle('accent', touchConfig.bounceEnabled);
  }
}

syncControlSettingsUi();

const openSettings = () => {
  if (isTitle) return;
  const open = !settingsModal.classList.contains('hidden');
  closeAllModals();
  if (!open) {
    btnToggleMode.textContent = state.mode === 'cozy' ? 'Cozy Survival' : 'Explorer Mode';
    settingsSeed.textContent = state.seed;
    syncControlSettingsUi();
    settingsModal.classList.remove('hidden');
    state.paused = true;
  }
};

btnCraft.addEventListener('click', openCraft);
btnCloseCraft.addEventListener('click', closeAllModals);
btnMap.addEventListener('click', openMap);
minimapWrap.addEventListener('click', openMap);
btnCloseMap.addEventListener('click', closeAllModals);
btnSettings.addEventListener('click', openSettings);
btnCloseSettings.addEventListener('click', closeAllModals);

btnToggleMode.addEventListener('click', () => {
  state.mode = state.mode === 'cozy' ? 'explorer' : 'cozy';
  btnToggleMode.textContent = state.mode === 'cozy' ? 'Cozy Survival' : 'Explorer Mode';
  showToast(`Switched to ${btnToggleMode.textContent}`);
  syncHud(true);
  saveGame();
});

btnToggleRing?.addEventListener('click', () => {
  applyTouchConfig({ overdriveEnabled: !touchConfig.overdriveEnabled });
});
rangeDashRing?.addEventListener('input', (e) => {
  applyTouchConfig({ overdriveRadius: Number(e.target.value) });
});
btnToggleBounce?.addEventListener('click', () => {
  applyTouchConfig({ bounceEnabled: !touchConfig.bounceEnabled });
});
rangeBounceMs?.addEventListener('input', (e) => {
  applyTouchConfig({ bounceWindowMs: Number(e.target.value) });
});
btnResetControls?.addEventListener('click', () => {
  applyTouchConfig({ ...DEFAULT_TOUCH_CONFIG });
  showToast('Dash controls reset to default', 1.8);
});

btnCopySeed.addEventListener('click', async () => {
  const url = `${window.location.origin}${window.location.pathname}#seed=${encodeURIComponent(state.seed)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast('Share link copied!');
  } catch {
    showToast(`Seed: ${state.seed}`);
  }
});

btnNewWorld.addEventListener('click', () => {
  confirmOverwriteIfSaved(() => {
    const nextSeed = makeSeedString();
    seedInput.value = nextSeed;
    enterGame(createGameState({ seed: nextSeed, mode: state.mode }));
    showToast(`New world: ${nextSeed}`);
  });
});

btnLeaveDungeon.addEventListener('click', () => {
  if (state.scene === 'dungeon') {
    const evs = [];
    exitDungeonInstant(state, evs);
    handleEvents(evs);
    closeAllModals();
    syncHud(true);
    saveGame();
  }
});

btnReturnTitle.addEventListener('click', () => {
  saveGame();
  closeAllModals();
  isTitle = true;
  titleOverlay.classList.remove('hidden');
  hud.classList.add('hidden');
  touchLayer.classList.add('hidden');
  invStrip.classList.add('hidden');
  placementBar.classList.add('hidden');
  checkTitleContinue();
});

btnMute.addEventListener('click', () => {
  const muted = audio.toggleMute();
  iconSoundOn.classList.toggle('hidden', muted);
  iconSoundOff.classList.toggle('hidden', !muted);
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {}
});

btnVictoryContinue.addEventListener('click', closeAllModals);
btnVictoryNew.addEventListener('click', () => {
  confirmOverwriteIfSaved(() => {
    const nextSeed = makeSeedString();
    seedInput.value = nextSeed;
    enterGame(createGameState({ seed: nextSeed, mode: state.mode }));
  });
});

btnConfirmOk.addEventListener('click', () => {
  const act = pendingConfirmAction;
  closeAllModals();
  if (act) act();
});
btnConfirmCancel.addEventListener('click', closeAllModals);

// Close modals on backdrop tap
for (const backdrop of [craftSheet, mapModal, settingsModal, confirmModal]) {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeAllModals();
  });
}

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
  const blocked = isTitle || anyModalOpen() || Boolean(state.placementMode) || Boolean(state.transition.active);
  return { ready, cdFrac, inCave, blocked };
});

inputMgr.setCallbacks({
  onAnyInput: () => audio.unlock(),
  onTap: () => {
    if (!isTitle && !anyModalOpen() && !state.placementMode) {
      inputMgr.triggerPulse();
    }
  },
  onCraft: openCraft,
  onMap: openMap,
  onCancel: () => {
    if (state.placementMode) {
      state.placementMode = null;
      syncHud(true);
    } else if (anyModalOpen()) {
      closeAllModals();
    }
  }
});

// Ambient hearth/campfire ember emitter
let emberTimer = 0;
function emitAmbientParticles(dt) {
  emberTimer += dt;
  if (emberTimer < 0.22) return;
  emberTimer = 0;
  if (state.scene === 'overworld') {
    for (const st of state.world.structures) {
      if (st.type === 'hearth' || st.type === 'campfire') {
        const fx = (st.tx + 0.5) * OW_TILE;
        const fy = (st.ty + 0.4) * OW_TILE;
        if (Math.hypot(fx - state.player.x, fy - state.player.y) < 420 || isTitle) {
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

// Main fixed-timestep animation loop
function frame(nowMs) {
  const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  simTime += rawDt;

  if (toastTimer > 0) {
    toastTimer -= rawDt;
    if (toastTimer <= 0) toastEl.classList.add('hidden');
  }

  if (isTitle) {
    inputMgr.clearQueued();
  } else if (anyModalOpen()) {
    inputMgr.clearQueued();
    accumulator = 0;
  } else {
    accumulator += rawDt;
    if (accumulator >= DG_PHYS.FIXED_DT) {
      const inp = inputMgr.readInput();
      if (inp.actionPressed && !state.transition.active) {
        const evs = [];
        triggerAction(state, evs);
        handleEvents(evs);
      }
      while (accumulator >= DG_PHYS.FIXED_DT) {
        const evs = stepGame(state, DG_PHYS.FIXED_DT, inp);
        inp.jumpPressed = false;
        inp.jumpReleased = false;
        inp.pulsePressed = false;
        if (evs.length > 0) handleEvents(evs);
        accumulator -= DG_PHYS.FIXED_DT;
      }
    }
  }

  if (!isTitle) {
    inputMgr.syncDashVisuals();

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

  ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);

  if (isTitle || state.scene === 'overworld') {
    owRenderer.render(ctx, viewW, viewH, state, particles, simTime, isTitle);
  } else {
    driftRenderer.render(ctx, viewW, viewH, state, particles, simTime, { top: cachedCaveTopInset, bottom: cachedCaveBottomInset });
  }

  // Smooth fade transition between surface & dungeon
  if (state.transition.active && state.transition.alpha > 0) {
    ctx.fillStyle = `rgba(18, 22, 18, ${state.transition.alpha})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
