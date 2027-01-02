<script lang="ts">
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';

  interface Props {
    controller: GameController;
    minimapCanvas?: HTMLCanvasElement | null;
    hudEl?: HTMLElement | null;
    invStripEl?: HTMLElement | null;
  }

  let {
    controller,
    minimapCanvas = $bindable(null),
    hudEl = $bindable(null),
    invStripEl = $bindable(null)
  }: Props = $props();

  const ui = $derived(controller.ui);
</script>

<!-- Placement banner -->
<div id="placement-bar" class={['placement-bar', { hidden: !ui.hud.placementVisible || ui.isTitle }]}>
  <span id="placement-text">{ui.hud.placementText}</span>
  <button id="btn-place-confirm" class="chip-btn accent" type="button" onclick={() => controller.confirmPlace()}>{i18n.t('hud.placeConfirm')}</button>
  <button id="btn-place-cancel" class="chip-btn" type="button" onclick={() => controller.cancelPlace()}>{i18n.t('common.cancel')}</button>
</div>

<!-- Gameplay HUD -->
<header id="hud" class={{ hidden: ui.isTitle, 'in-cave': ui.hud.inCave }} bind:this={hudEl}>
  <div class="hud-left">
    <div class="status-card">
      <div class="status-row">
        <span id="phase-badge" class="phase-badge">{ui.hud.phaseStr}</span>
        <span id="biome-label" class="biome-label">{ui.hud.biomeLabel}</span>
      </div>
      {#if ui.mode === 'cozy'}
        <div id="vitals-wrap" class="vitals-wrap">
          <div class="vital" role="meter" aria-label={i18n.t('hud.warmth')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={ui.hud.warmthPct}>
            <span class="vital-icon warm">{i18n.t('hud.warmthShort')}</span>
            <span class="vital-track"><span id="bar-warmth" class="vital-fill warm" style:width="{ui.hud.warmthPct}%"></span></span>
          </div>
          <div class="vital" role="meter" aria-label={i18n.t('hud.energy')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={ui.hud.energyPct}>
            <span class="vital-icon energy">{i18n.t('hud.energyShort')}</span>
            <span class="vital-track"><span id="bar-energy" class="vital-fill energy" style:width="{ui.hud.energyPct}%"></span></span>
          </div>
        </div>
      {:else}
        <div id="explorer-pill" class="explorer-pill">{i18n.t('mode.explorer')}</div>
      {/if}
    </div>
    <div id="status-pill" class={['status-pill', { hidden: !ui.hud.statusVisible }]} aria-live="polite">
      {ui.hud.statusText}
    </div>
  </div>

  <div class="hud-right">
    <div class="hud-buttons">
      <button id="btn-craft" class="icon-btn" type="button" aria-label={i18n.t('hud.craftAria')} title={i18n.t('hud.craftTitle')} onclick={() => controller.toggleModal('craft')}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
        <span id="craft-dot" class={['notif-dot', { hidden: !ui.hud.craftDot }]}></span>
      </button>
      <button id="btn-journal" class="icon-btn" type="button" aria-label={i18n.t('hud.journalAria')} title={i18n.t('hud.journalTitle')} onclick={() => controller.toggleModal('journal')}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
        <span id="journal-dot" class={['notif-dot journal', { hidden: ui.hud.journalUnread <= 0 }]}></span>
      </button>
      <button id="btn-map" class="icon-btn" type="button" aria-label={i18n.t('hud.mapAria')} title={i18n.t('hud.mapTitle')} onclick={() => controller.toggleModal('map')}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
      </button>
      <button id="btn-settings" class="icon-btn" type="button" aria-label={i18n.t('hud.settingsAria')} title={i18n.t('hud.settingsTitle')} onclick={() => controller.toggleModal('settings')}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
      </button>
      <button id="btn-mute" class="icon-btn" type="button" aria-label={i18n.t('hud.muteAria')} title={i18n.t('hud.muteTitle')} onclick={() => controller.toggleMute()}>
        {#if ui.muted}
          <svg id="icon-sound-off" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
        {:else}
          <svg id="icon-sound-on" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
        {/if}
      </button>
    </div>
    <button id="minimap-wrap" class={['minimap-wrap', { hidden: ui.hud.inCave }]} type="button" aria-label={i18n.t('hud.expandMapAria')} onclick={() => controller.toggleModal('map')}>
      <canvas id="minimap-canvas" width="96" height="96" bind:this={minimapCanvas}></canvas>
    </button>
  </div>

  <div id="dungeon-banner" class={['dungeon-banner', { hidden: !ui.hud.inCave }]}>
    <span id="dungeon-title">{ui.hud.dungeonTitle}</span>
    <span id="dungeon-hint" class="dungeon-hint">{ui.hud.dungeonHint}</span>
  </div>
</header>

<!-- Bottom inventory & gear strip -->
<div id="inv-strip" class={['inv-strip', { hidden: ui.isTitle }]} bind:this={invStripEl}>
  {#each ui.hud.inventoryPills as pill (pill.key)}
    <span class="inv-pill">
      <i class="inv-dot" style:background={pill.color}></i>{pill.amount} {pill.short}
    </span>
  {/each}
</div>

<!-- Transient toast message -->
<div id="toast" class={['toast', { hidden: !ui.toastVisible }]} role="status" aria-live="polite">
  {ui.toastMessage}
</div>

<style>
  #hud {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    padding: calc(10px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) 0 calc(12px + env(safe-area-inset-left));
    pointer-events: none;
    touch-action: manipulation;
    z-index: 20;
    gap: 10px;
  }

  .hud-left, .hud-right {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hud-right {
    align-items: flex-end;
  }

  .status-card {
    pointer-events: auto;
    background: var(--panel-bg);
    border: 1px solid var(--panel-border);
    border-radius: 14px;
    padding: 8px 11px;
    backdrop-filter: blur(8px);
    min-width: 148px;
    max-width: calc(100vw - 190px);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  }

  .status-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }

  .phase-badge {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--amber);
  }

  .biome-label {
    font-size: 11px;
    font-weight: 700;
    color: var(--text-muted);
  }

  .vitals-wrap {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .vital {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .vital-icon {
    font-size: 10px;
    font-weight: 800;
    min-width: 14px;
    width: auto;
    text-align: center;
  }

  .vital-icon.warm { color: #ffab4d; }
  .vital-icon.energy { color: #8ad673; }

  .vital-track {
    flex: 1;
    height: 7px;
    background: rgba(255, 255, 255, 0.12);
    border-radius: 99px;
    overflow: hidden;
  }

  .vital-fill {
    display: block;
    height: 100%;
    width: 100%;
    border-radius: 99px;
    transition: width 160ms ease;
  }

  .vital-fill.warm { background: linear-gradient(90deg, #ef6f45, #ffbe55); }
  .vital-fill.energy { background: linear-gradient(90deg, #5da862, #a8db72); }

  .explorer-pill {
    font-size: 11px;
    font-weight: 700;
    color: var(--teal);
  }

  .status-pill {
    pointer-events: none;
    align-self: flex-start;
    max-width: calc(100vw - 140px);
    background: var(--panel-bg);
    border: 1px solid rgba(255, 214, 102, 0.38);
    border-radius: 99px;
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 800;
    line-height: 1.25;
    color: #ffe9a8;
    backdrop-filter: blur(8px);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
    white-space: normal;
  }

  .dungeon-banner {
    background: var(--panel-bg);
    border: 1px solid var(--panel-border);
    border-radius: 12px;
    padding: 6px 10px;
    display: flex;
    flex-direction: column;
    backdrop-filter: blur(8px);
  }

  #dungeon-title {
    font-family: "Fraunces", Georgia, ui-serif, serif;
    font-size: 14px;
    font-weight: 700;
    color: var(--text-main);
  }

  .dungeon-hint {
    font-size: 11px;
    color: var(--amber);
    font-weight: 700;
  }

  #hud.in-cave {
    flex-wrap: wrap;
    row-gap: 6px;
    padding-top: calc(8px + env(safe-area-inset-top));
  }

  #hud.in-cave .status-card {
    padding: 6px 9px;
    min-width: 136px;
  }

  #hud.in-cave .status-row {
    margin-bottom: 4px;
  }

  #hud.in-cave .dungeon-banner {
    flex: 1 0 100%;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 11px;
    border-radius: 10px;
  }

  #hud.in-cave #dungeon-title {
    font-size: 13px;
    white-space: nowrap;
  }

  #hud.in-cave .dungeon-hint {
    font-size: 11px;
    text-align: end;
  }

  .hud-buttons {
    display: flex;
    gap: 6px;
    pointer-events: auto;
  }

  .notif-dot {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--amber);
    box-shadow: 0 0 0 2px #1d2420;
  }

  .notif-dot.journal {
    background: #d2a8ff;
  }

  @media (max-width: 430px) {
    .hud-buttons {
      gap: 4px;
    }
    .hud-buttons .icon-btn {
      width: 36px;
      height: 36px;
      border-radius: 10px;
    }
    .status-card {
      min-width: 124px;
      max-width: calc(100vw - 224px);
    }
  }

  .minimap-wrap {
    pointer-events: auto;
    touch-action: manipulation;
    padding: 3px;
    border-radius: 12px;
    border: 1px solid var(--panel-border);
    background: var(--panel-bg);
    cursor: pointer;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28);
    line-height: 0;
  }

  #minimap-canvas {
    width: 84px;
    height: 84px;
    border-radius: 9px;
    display: block;
  }

  .inv-strip {
    position: fixed;
    bottom: calc(10px + env(safe-area-inset-bottom));
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-wrap: nowrap;
    gap: 6px;
    padding: 6px 10px;
    background: var(--panel-bg);
    border: 1px solid var(--panel-border);
    border-radius: 99px;
    backdrop-filter: blur(8px);
    z-index: 18;
    max-width: calc(100vw - 24px);
    overflow-x: auto;
    pointer-events: auto;
    touch-action: manipulation;
  }

  .inv-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    font-weight: 800;
    white-space: nowrap;
    color: var(--text-main);
  }

  .inv-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    display: inline-block;
  }

  .placement-bar {
    position: fixed;
    top: calc(78px + env(safe-area-inset-top));
    left: 50%;
    transform: translateX(-50%);
    max-width: calc(100vw - 24px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 8px;
    background: var(--panel-strong);
    border: 1px solid var(--panel-border);
    border-radius: 999px;
    padding: 6px 10px 6px 14px;
    font-size: 12px;
    font-weight: 700;
    z-index: 25;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
  }

  .toast {
    position: fixed;
    top: calc(148px + env(safe-area-inset-top));
    left: 50%;
    transform: translateX(-50%);
    max-width: calc(100vw - 28px);
    background: var(--panel-strong);
    border: 1px solid rgba(240, 168, 63, 0.45);
    border-radius: 16px;
    padding: 8px 16px;
    font-size: 13px;
    font-weight: 800;
    line-height: 1.3;
    text-align: center;
    color: #ffe9b8;
    z-index: 40;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38);
    pointer-events: none;
    white-space: normal;
  }

  @media (max-height: 480px) and (orientation: landscape) {
    #minimap-canvas {
      width: 64px;
      height: 64px;
    }
    .inv-strip {
      bottom: calc(8px + env(safe-area-inset-bottom));
      max-width: 48vw;
    }
  }
</style>
