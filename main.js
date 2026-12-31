import {
  BIOME_NAMES,
  DG_PHYS,
  DG_TILE,
  OW_TILE,
  RESOURCE,
  RESOURCE_META,
  TIER_INFO
} from './src/core/constants.js';
import { RECIPES, canAfford } from './src/core/recipes.js';
import { makeSeedString } from './src/core/prng.js';
import {
  createGameState,
  stepGame,
  triggerAction,
  craftRecipe,
  eatBerry,
  exitDungeonInstant,
  switchCaveStyle,
  serializeState,
  deserializeState
} from './src/core/gameState.js';
import { queueDigTarget } from './src/core/digDungeon.js';
import { getBiomeAt, getDayPhase, isNearLitFire } from './src/core/overworldSim.js';
import { createParticleSystem } from './src/render/particles.js';
import { createOverworldRenderer } from './src/render/overworldRenderer.js';
import { createDungeonRenderer } from './src/render/dungeonRenderer.js';
import { createDigRenderer } from './src/render/digRenderer.js';
import { createDriftRenderer } from './src/render/driftRenderer.js';
import { renderWorldMap } from './src/render/minimapRenderer.js';
import { createAudio } from './src/audio/sfx.js';
import { createInputManager } from './src/input/inputManager.js';

const SAVE_KEY = 'explore2d_save_v1';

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

const seedInput = document.getElementById('seed-input');
const btnContinue = document.getElementById('btn-continue');
const btnPlayCozy = document.getElementById('btn-play-cozy');
const btnPlayExplorer = document.getElementById('btn-play-explorer');
const btnRollSeed = document.getElementById('btn-roll-seed');

const phaseBadge = document.getElementById('phase-badge');
const biomeLabel = document.getElementById('biome-label');
const vitalsWrap = document.getElementById('vitals-wrap');
const explorerPill = document.getElementById('explorer-pill');
const barWarmth = document.getElementById('bar-warmth');
const barEnergy = document.getElementById('bar-energy');
const dungeonBanner = document.getElementById('dungeon-banner');
const dungeonTitle = document.getElementById('dungeon-title');
const dungeonHint = document.getElementById('dungeon-hint');

const btnAction = document.getElementById('btn-action');
const actionLabel = document.getElementById('action-label');
const btnJump = document.getElementById('btn-jump');
const jumpLabel = document.getElementById('jump-label');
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
const mapStats = document.getElementById('map-stats');
const btnCloseMap = document.getElementById('btn-close-map');

const btnSettings = document.getElementById('btn-settings');
const settingsModal = document.getElementById('settings-modal');
const btnCloseSettings = document.getElementById('btn-close-settings');
const btnToggleMode = document.getElementById('btn-toggle-mode');
const settingsSeed = document.getElementById('settings-seed');
const btnCopySeed = document.getElementById('btn-copy-seed');
const btnInstallPwa = document.getElementById('btn-install-pwa');
const btnNewWorld = document.getElementById('btn-new-world');
const btnLeaveDungeon = document.getElementById('btn-leave-dungeon');
const btnReturnTitle = document.getElementById('btn-return-title');

let deferredInstallPrompt = null;
if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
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

// Engine subsystems
const particles = createParticleSystem();
const owRenderer = createOverworldRenderer();
const dgRenderer = createDungeonRenderer();
const digRenderer = createDigRenderer();
const driftRenderer = createDriftRenderer();
const audio = createAudio();
const titleCaveGroup = document.getElementById('title-cave-style');
const settingsCaveGroup = document.getElementById('settings-cave-style');
let selectedCaveStyle = 'dig';
const inputMgr = createInputManager(
  document.getElementById('stick-zone'),
  document.getElementById('stick-base'),
  document.getElementById('stick-knob'),
  btnJump,
  btnAction,
  canvas
);

function syncCaveStyleButtons(style) {
  selectedCaveStyle = style;
  for (const group of [titleCaveGroup, settingsCaveGroup]) {
    if (!group) continue;
    for (const btn of group.querySelectorAll('.seg-btn')) {
      btn.classList.toggle('active', btn.dataset.cave === style);
    }
  }
}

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
      mode: data.mode || 'cozy',
      caveStyle: data.caveStyle || 'dig'
    };
  } catch {
    return null;
  }
}

const savedMeta = readSavedMeta();
const initialSeed = getHashSeed() || savedMeta?.seed || makeSeedString();
seedInput.value = initialSeed;
if (savedMeta?.caveStyle) {
  syncCaveStyleButtons(savedMeta.caveStyle);
}

let state = createGameState({ seed: initialSeed, mode: savedMeta?.mode || 'cozy', caveStyle: selectedCaveStyle });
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
    !victoryModal.classList.contains('hidden')
  );
}

function closeAllModals() {
  craftSheet.classList.add('hidden');
  mapModal.classList.add('hidden');
  settingsModal.classList.add('hidden');
  victoryModal.classList.add('hidden');
  state.paused = false;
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

function handleEvents(events) {
  for (const ev of events) {
    audio.play(ev.type, ev);
    if (ev.type === 'auto_interact') {
      const subEvs = [];
      triggerAction(state, subEvs);
      if (subEvs.length > 0) handleEvents(subEvs);
    } else if (ev.type === 'gather') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: 10, color: col, speed: 68, life: 0.45 });
      particles.addCallout(ev.x, ev.y - 10, `+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}`, '#fff6da');
      saveGame();
    } else if (ev.type === 'pickup_satchel') {
      particles.emit(ev.x, ev.y, { count: 12, color: '#ffe8a3', speed: 70, life: 0.48 });
      saveGame();
    } else if (ev.type === 'pickup') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: 9, color: col, speed: 62, life: 0.42 });
      particles.addCallout(ev.x, ev.y - 8, `+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}`, col);
      saveGame();
    } else if (ev.type === 'chime') {
      const col = RESOURCE_META[ev.resource]?.color || '#ffe8a3';
      particles.emit(ev.x, ev.y, { count: 12, color: col, speed: 75, life: 0.5, ring: true, size: 12 });
      particles.addCallout(ev.x, ev.y - 12, `+${ev.amount} ${RESOURCE_META[ev.resource]?.label || ev.resource}`, col);
      saveGame();
    } else if (ev.type === 'dig_dirt' || ev.type === 'dig_stone' || ev.type === 'dig_moss' || ev.type === 'dig_crystal') {
      const col = ev.type === 'dig_dirt' ? '#9e754d' : ev.type === 'dig_stone' ? '#a5aeb3' : ev.type === 'dig_moss' ? '#5ef2db' : '#bce8ff';
      particles.emit(ev.x, ev.y, { count: 10, color: col, speed: 72, gravity: 180, life: 0.4 });
    } else if (ev.type === 'spore_bounce') {
      particles.emit(ev.x, ev.y, { count: 10, color: '#ffae94', speed: 80, life: 0.45, ring: true, size: 14 });
    } else if (ev.type === 'splash') {
      particles.emit(ev.x, ev.y, { count: 8, color: '#a8e4ff', speed: 55, life: 0.4 });
    } else if (ev.type === 'jump' || ev.type === 'doublejump' || ev.type === 'walljump') {
      particles.emit(ev.x, ev.y, { count: 7, color: '#efe8d5', speed: 46, life: 0.34, ring: ev.type === 'doublejump', size: ev.type === 'doublejump' ? 10 : 3 });
    } else if (ev.type === 'land') {
      particles.emit(ev.x, ev.y, { count: 5, color: '#ddd2ba', speed: 40 * (ev.intensity || 0.7), life: 0.28, spread: Math.PI, angle: -Math.PI / 2 });
    } else if (ev.type === 'bounce') {
      particles.emit(ev.x, ev.y, { count: 12, color: '#ffd98a', speed: 95, life: 0.45, ring: true, size: 12 });
    } else if (ev.type === 'crumble_break') {
      particles.emit((ev.tx + 0.5) * DG_TILE, (ev.ty + 0.3) * DG_TILE, { count: 10, color: '#b59268', speed: 70, gravity: 280, life: 0.55 });
    } else if (ev.type === 'switch') {
      const sx = ev.x ?? (ev.tx + 0.5) * DG_TILE;
      const sy = ev.y ?? (ev.ty + 0.5) * DG_TILE;
      particles.emit(sx, sy, { count: 16, color: '#69f2df', speed: 100, life: 0.55 });
      if (state.activeDungeon?.gates && state.activeDungeon.style === 'platformer') {
        for (const g of state.activeDungeon.gates) {
          if (g.switchId === ev.switchId) {
            particles.addPulse(sx, sy, (g.tx + 0.5) * DG_TILE, (g.ty + g.height * 0.5) * DG_TILE, '#69f2df');
          }
        }
      }
      showToast(state.activeDungeon?.style === 'drift' ? 'Root Curtain Opened!' : 'Gate Unlocked!');
    } else if (ev.type === 'checkpoint') {
      particles.emit((ev.tx + 0.5) * DG_TILE, (ev.ty + 0.3) * DG_TILE, { count: 14, color: '#ffd86b', speed: 72, life: 0.55 });
      showToast('Lantern Lit — Checkpoint');
    } else if (ev.type === 'relic') {
      const label = RESOURCE_META[ev.reward]?.label || ev.reward;
      particles.emit(ev.x, ev.y, { count: 26, color: '#ffdf6b', speed: 130, life: 0.85 });
      showToast(`Found ${ev.rewardCount}× ${label}!`, 3.0);
      saveGame();
      if (ev.reward === RESOURCE.SUNSTONE && !state.victoryShown) {
        state.victoryShown = true;
        victoryStats.textContent = `Cleared in Day ${state.day} · ${state.clearedDungeons.size} Vaults · ${state.stats.rescues} Rescues`;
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
      showToast(`Built ${ev.structureType}!`, 2.0);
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
      const sLabel = ev.style === 'dig' ? 'Tap-to-Dig' : ev.style === 'drift' ? 'Lantern Drift' : 'Platform';
      showToast(`${TIER_INFO[ev.entrance.tier].name} · ${sLabel}`, 2.2);
      saveGame();
    } else if (ev.type === 'exit_dungeon') {
      particles.clear();
      saveGame();
    } else if (ev.type === 'consume' || ev.type === 'eat') {
      particles.emit(state.player.x, state.player.y, { count: 10, color: '#ff9fa6', speed: 48, life: 0.5 });
      particles.addCallout(state.player.x, state.player.y - 16, ev.type === 'consume' ? '+45 Warmth & Energy' : '+Warmth', '#ffd6a1');
      saveGame();
    } else if (ev.type === 'shimmer_hint') {
      showToast('Ghostly ledges! Craft the Moss Lantern to make them solid.', 3.0);
    } else if (ev.type === 'new_day') {
      showToast(`Day ${ev.day} begins`, 2.0);
      saveGame();
    }
  }
}

function renderCraftList() {
  const nearFire = isNearLitFire(state.world, state.player.x, state.player.y);
  craftList.innerHTML = '';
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
  for (const r of RECIPES) {
    if (r.kind === 'gear' && !state.gear[r.id] && canAfford(state.inventory, r)) return true;
  }
  return false;
}

function syncHud(force = false) {
  if (isTitle) return;

  const phase = getDayPhase(state.timeOfDay);
  phaseBadge.textContent = `Day ${state.day} · ${phase[0].toUpperCase() + phase.slice(1)}`;

  hud.classList.toggle('in-cave', state.scene === 'dungeon');

  if (state.scene === 'overworld') {
    const b = getBiomeAt(state.world, state.player.x, state.player.y);
    biomeLabel.textContent = BIOME_NAMES[b] || 'Wilderness';
    dungeonBanner.classList.add('hidden');
    minimapWrap.classList.remove('hidden');
    btnJump.classList.add('hidden');
    btnLeaveDungeon.classList.add('hidden');
  } else {
    const dg = state.activeDungeon;
    const style = dg?.style || 'platformer';
    biomeLabel.textContent = `Tier ${dg?.tier || 1} Vault`;
    dungeonBanner.classList.remove('hidden');
    dungeonTitle.textContent = dg ? `${dg.name}` : 'Vault';
    if (dg?.relicCollected) {
      dungeonHint.textContent = (style === 'dig' || style === 'drift') ? 'Portal open at bottom Vault!' : 'Relic claimed — return to Portal';
    } else if (style === 'dig') {
      dungeonHint.textContent = state.gear.lantern ? 'Tap to dig down · Exit at bottom' : 'Tap to dig down · Lantern shows veins';
    } else if (style === 'drift') {
      dungeonHint.textContent = state.gear.glider
        ? 'Glide & climb · Exit at bottom'
        : state.gear.cloak
          ? 'Carve & brake · Exit at bottom'
          : 'Drag left/right to steer · Exit at bottom';
    } else if (dg?.darkZones?.length > 0 && !state.gear.lantern) {
      dungeonHint.textContent = 'Need Moss Lantern for shimmer ledges';
    } else {
      dungeonHint.textContent = `Claim ${RESOURCE_META[dg?.reward]?.label || 'Relic'}`;
    }
    minimapWrap.classList.add('hidden');
    btnLeaveDungeon.classList.remove('hidden');
    if (style === 'platformer') {
      btnJump.classList.remove('hidden');
      if (state.gear.glider) jumpLabel.textContent = 'Jump / Glide';
      else if (state.gear.spring_boots) jumpLabel.textContent = '2× Jump';
      else jumpLabel.textContent = 'Jump';
    } else {
      btnJump.classList.add('hidden');
    }
  }

  // Vitals
  if (state.mode === 'cozy') {
    vitalsWrap.classList.remove('hidden');
    explorerPill.classList.add('hidden');
    barWarmth.style.width = `${Math.max(0, Math.min(100, state.warmth))}%`;
    barEnergy.style.width = `${Math.max(0, Math.min(100, state.energy))}%`;
  } else {
    vitalsWrap.classList.add('hidden');
    explorerPill.classList.remove('hidden');
  }

  // Contextual Action button
  if (state.placementMode) {
    placementBar.classList.remove('hidden');
    placementText.textContent = `Place ${state.placementMode}`;
    btnAction.classList.remove('hidden');
    actionLabel.textContent = 'Place';
  } else {
    placementBar.classList.add('hidden');
    if (state.scene === 'dungeon') {
      const nearPortal = Boolean(state.dgPlayer?.nearPortal || state.activeDungeon?.player?.nearPortal);
      if (nearPortal) {
        btnAction.classList.remove('hidden');
        actionLabel.textContent = 'Leave';
      } else {
        btnAction.classList.add('hidden');
      }
    } else if (state.interactable) {
      btnAction.classList.remove('hidden');
      const short = state.interactable.kind === 'entrance'
        ? (state.interactable.cleared ? `T${state.interactable.target.tier} Vault` : `Enter T${state.interactable.target.tier}`)
        : state.interactable.kind === 'node'
          ? 'Gather'
          : state.interactable.kind === 'waystone'
            ? 'Warp'
            : state.interactable.kind === 'roast'
              ? 'Roast'
              : 'Take';
      actionLabel.textContent = short;
    } else {
      btnAction.classList.add('hidden');
    }
  }

  // Quick eat berry button
  const berries = state.inventory[RESOURCE.BERRY] || 0;
  if (berries > 0 && state.mode === 'cozy' && (state.energy < 90 || state.warmth < 90)) {
    btnEat.classList.remove('hidden');
    eatCount.textContent = String(berries);
  } else {
    btnEat.classList.add('hidden');
  }

  // Craft badge dot
  if (hasCraftableUpgrade()) craftDot.classList.remove('hidden');
  else craftDot.classList.add('hidden');

  // Compact inventory strip
  if (force || true) {
    const showOrder = [
      RESOURCE.WOOD,
      RESOURCE.STONE,
      RESOURCE.BERRY,
      RESOURCE.FIBER,
      RESOURCE.MOSS,
      RESOURCE.AMBER_SHARD,
      RESOURCE.ECHO_CRYSTAL,
      RESOURCE.GALE_FEATHER,
      RESOURCE.SUNSTONE
    ];
    let html = '';
    for (const key of showOrder) {
      const amt = state.inventory[key] || 0;
      if (amt <= 0 && !['wood', 'stone', 'berry', 'fiber'].includes(key)) continue;
      const meta = RESOURCE_META[key];
      html += `<span class="inv-pill"><i class="inv-dot" style="background:${meta.color}"></i>${amt} ${meta.short}</span>`;
    }
    invStrip.innerHTML = html;
  }

  // Minimap
  if (state.scene === 'overworld') {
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
      if (selectedCaveStyle) {
        loaded.caveStyle = selectedCaveStyle;
      }
      syncCaveStyleButtons(loaded.caveStyle || 'dig');
      enterGame(loaded);
      return;
    }
  } catch {}
  enterGame(createGameState({ seed: seedInput.value.trim() || makeSeedString(), mode: 'cozy', caveStyle: selectedCaveStyle }));
});

btnPlayCozy.addEventListener('click', () => {
  audio.unlock();
  enterGame(createGameState({ seed: seedInput.value.trim() || makeSeedString(), mode: 'cozy', caveStyle: selectedCaveStyle }));
});

btnPlayExplorer.addEventListener('click', () => {
  audio.unlock();
  enterGame(createGameState({ seed: seedInput.value.trim() || makeSeedString(), mode: 'explorer', caveStyle: selectedCaveStyle }));
});

for (const group of [titleCaveGroup, settingsCaveGroup]) {
  if (!group) continue;
  group.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || !btn.dataset.cave) return;
    const style = btn.dataset.cave;
    syncCaveStyleButtons(style);
    const evs = [];
    switchCaveStyle(state, style, evs);
    if (evs.length > 0) handleEvents(evs);
    saveGame();
    syncHud(true);
    if (group === settingsCaveGroup && state.scene === 'dungeon') {
      closeAllModals();
    }
  });
}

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

const openMap = () => {
  if (isTitle) return;
  const open = !mapModal.classList.contains('hidden');
  closeAllModals();
  if (!open) {
    renderWorldMap(bigMapCtx, bigMapCanvas.width, state, true);
    mapStats.textContent = `${state.clearedDungeons.size}/${state.world.entrances.length} Vaults cleared · Seed: ${state.seed}`;
    mapModal.classList.remove('hidden');
    state.paused = true;
  }
};

const openSettings = () => {
  if (isTitle) return;
  const open = !settingsModal.classList.contains('hidden');
  closeAllModals();
  if (!open) {
    btnToggleMode.textContent = state.mode === 'cozy' ? 'Cozy Survival' : 'Explorer Mode';
    settingsSeed.textContent = state.seed;
    syncCaveStyleButtons(state.caveStyle || 'dig');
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
  const nextSeed = makeSeedString();
  seedInput.value = nextSeed;
  enterGame(createGameState({ seed: nextSeed, mode: state.mode, caveStyle: state.caveStyle }));
  showToast(`New world: ${nextSeed}`);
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
});

btnVictoryContinue.addEventListener('click', closeAllModals);
btnVictoryNew.addEventListener('click', () => {
  const nextSeed = makeSeedString();
  seedInput.value = nextSeed;
  enterGame(createGameState({ seed: nextSeed, mode: state.mode, caveStyle: state.caveStyle }));
});

// Close modals on backdrop tap
for (const backdrop of [craftSheet, mapModal, settingsModal]) {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeAllModals();
  });
}

inputMgr.setCallbacks({
  onAnyInput: () => audio.unlock(),
  onCraft: openCraft,
  onMap: openMap,
  onTap: (x, y) => {
    if (isTitle || anyModalOpen() || state.transition.active) return;
    if (state.scene === 'dungeon' && state.activeDungeon?.style === 'dig') {
      const { tx, ty } = digRenderer.screenToTile(x, y);
      queueDigTarget(state, tx, ty);
    }
  },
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

  if (!isTitle) {
    const inp = anyModalOpen() ? { moveX: 0, moveY: 0, jumpHeld: false, jumpPressed: false, jumpReleased: false, actionPressed: false } : inputMgr.readInput();

    if (inp.actionPressed && !anyModalOpen() && !state.transition.active) {
      const evs = [];
      triggerAction(state, evs);
      handleEvents(evs);
    }

    accumulator += rawDt;
    while (accumulator >= DG_PHYS.FIXED_DT) {
      const evs = stepGame(state, DG_PHYS.FIXED_DT, inp);
      inp.jumpPressed = false;
      inp.jumpReleased = false;
      if (evs.length > 0) handleEvents(evs);
      accumulator -= DG_PHYS.FIXED_DT;
    }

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

  syncCanvasSize();
  ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);

  if (isTitle || state.scene === 'overworld') {
    const stickEl = document.getElementById('stick-zone');
    if (stickEl) stickEl.style.top = '72px';
    owRenderer.render(ctx, viewW, viewH, state, particles, simTime, isTitle);
  } else {
    const style = state.activeDungeon?.style || 'platformer';
    if (style === 'dig' || style === 'drift') {
      const hudRect = hud.getBoundingClientRect();
      const invRect = invStrip.getBoundingClientRect();
      const topInset = Math.ceil((hudRect.height > 0 ? hudRect.bottom : 104) + 8);
      const bottomInset = Math.ceil((invRect.height > 0 ? Math.max(0, viewH - invRect.top) : 48) + 8);
      const stickEl = document.getElementById('stick-zone');
      if (stickEl) stickEl.style.top = `${topInset}px`;
      if (style === 'dig') {
        digRenderer.render(ctx, viewW, viewH, state, particles, simTime, { top: topInset, bottom: bottomInset });
      } else {
        driftRenderer.render(ctx, viewW, viewH, state, particles, simTime, { top: topInset, bottom: bottomInset });
      }
    } else {
      const stickEl = document.getElementById('stick-zone');
      if (stickEl) stickEl.style.top = '72px';
      dgRenderer.render(ctx, viewW, viewH, state, particles, simTime);
    }
  }

  // Smooth fade transition between surface & dungeon
  if (state.transition.active && state.transition.alpha > 0) {
    ctx.fillStyle = `rgba(18, 22, 18, ${state.transition.alpha})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
