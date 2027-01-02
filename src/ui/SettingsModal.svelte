<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import type { GameController } from '../app/gameController.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const ui = $derived(controller.ui);
  const cfg = $derived(ui.touchConfig);

  function formatRingLabel(px: number): string {
    if (px <= 70) return `${px} px · Tight`;
    if (px <= 96) return `${px} px · Medium`;
    return `${px} px · Wide`;
  }

  function formatBounceLabel(ms: number): string {
    if (ms <= 190) return `${ms} ms · Snappy`;
    if (ms <= 310) return `${ms} ms · Normal`;
    return `${ms} ms · Relaxed`;
  }

  function handleBackdropClick(e: MouseEvent): void {
    if (e.target === e.currentTarget) controller.closeAllModals();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<div
  id="settings-modal"
  class="modal-backdrop"
  role="dialog"
  aria-modal="true"
  aria-label="Settings"
  tabindex="-1"
  onclick={handleBackdropClick}
  transition:fade={{ duration: 150 }}
>
  <div class="sheet-panel settings-panel" transition:fly={{ y: 24, duration: 180 }}>
    <div class="sheet-header">
      <h2>Settings</h2>
      <button id="btn-close-settings" class="icon-btn small" type="button" aria-label="Close" onclick={() => controller.closeAllModals()}>×</button>
    </div>

    <div class="settings-body">
      <div class="setting-row">
        <span>Game Mode</span>
        <button id="btn-toggle-mode" class="chip-btn accent" type="button" onclick={() => controller.toggleMode()}>
          {ui.mode === 'cozy' ? 'Cozy Survival' : 'Explorer Mode'}
        </button>
      </div>

      <div class="settings-group">
        <div class="settings-group-header">
          <span>One-Handed Dash</span>
          <button id="btn-reset-controls" class="chip-btn" type="button" onclick={() => controller.resetTouchConfig()}>Reset</button>
        </div>

        <div class="setting-slider-block">
          <div class="setting-slider-top">
            <label for="range-dash-ring">Outer Dash Ring</label>
            <div class="setting-slider-actions">
              <span id="dash-ring-val" class="setting-val">
                {cfg.overdriveEnabled ? formatRingLabel(cfg.overdriveRadius) : 'Off'}
              </span>
              <button
                id="btn-toggle-ring"
                class={['chip-btn', { accent: cfg.overdriveEnabled }]}
                type="button"
                aria-pressed={cfg.overdriveEnabled}
                onclick={() => controller.updateTouchConfig({ overdriveEnabled: !cfg.overdriveEnabled })}
              >
                {cfg.overdriveEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>
          <input
            id="range-dash-ring"
            class="setting-range"
            type="range"
            min="58"
            max="130"
            step="2"
            value={cfg.overdriveRadius}
            disabled={!cfg.overdriveEnabled}
            oninput={(e) => controller.updateTouchConfig({ overdriveRadius: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <p class="setting-subhint">Stretch past the dashed ring to dash without lifting your thumb.</p>
        </div>

        <div class="setting-slider-block">
          <div class="setting-slider-top">
            <label for="range-bounce-ms">Quick Thumb-Bounce</label>
            <div class="setting-slider-actions">
              <span id="bounce-ms-val" class="setting-val">
                {cfg.bounceEnabled ? formatBounceLabel(cfg.bounceWindowMs) : 'Off'}
              </span>
              <button
                id="btn-toggle-bounce"
                class={['chip-btn', { accent: cfg.bounceEnabled }]}
                type="button"
                aria-pressed={cfg.bounceEnabled}
                onclick={() => controller.updateTouchConfig({ bounceEnabled: !cfg.bounceEnabled })}
              >
                {cfg.bounceEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>
          <input
            id="range-bounce-ms"
            class="setting-range"
            type="range"
            min="120"
            max="450"
            step="10"
            value={cfg.bounceWindowMs}
            disabled={!cfg.bounceEnabled}
            oninput={(e) => controller.updateTouchConfig({ bounceWindowMs: Number((e.currentTarget as HTMLInputElement).value) })}
          />
          <p class="setting-subhint">Lift briefly and touch back down nearby to dash and keep steering.</p>
        </div>
      </div>

      <div class="setting-row">
        <span>Current Seed</span>
        <code id="settings-seed">{ui.seed}</code>
      </div>

      <div class="setting-row">
        <span>Version</span>
        <code id="settings-version">{ui.appVersion}</code>
      </div>

      <div class="settings-actions">
        {#if ui.canInstallPwa}
          <button id="btn-install-pwa" class="btn-primary" type="button" onclick={() => void controller.installPwa()}>
            Install App
          </button>
        {/if}
        <button id="btn-copy-seed" class="btn-secondary" type="button" onclick={() => void controller.copyShareLink()}>
          Copy Share Link
        </button>
        <button id="btn-new-world" class="btn-secondary" type="button" onclick={() => controller.requestNewWorld()}>
          Generate New World
        </button>
        {#if ui.scene === 'dungeon'}
          <button id="btn-leave-dungeon" class="btn-secondary" type="button" onclick={() => controller.leaveDungeon()}>
            Return to Surface
          </button>
        {/if}
        <button id="btn-return-title" class="btn-ghost" type="button" onclick={() => controller.returnToTitle()}>
          Back to Title
        </button>
      </div>
    </div>
  </div>
</div>

<style>
  .settings-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow-y: auto;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    min-height: 0;
    padding-right: 2px;
    scrollbar-width: thin;
    scrollbar-color: rgba(246, 239, 224, 0.25) transparent;
  }

  .settings-body::-webkit-scrollbar {
    width: 6px;
  }

  .settings-body::-webkit-scrollbar-track {
    background: transparent;
  }

  .settings-body::-webkit-scrollbar-thumb {
    background: rgba(246, 239, 224, 0.25);
    border-radius: 99px;
  }

  .settings-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 11px 12px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.09);
  }

  .settings-group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--amber);
  }

  .setting-slider-block {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .setting-slider-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
    font-weight: 700;
  }

  .setting-slider-top label {
    color: var(--text-main);
  }

  .setting-slider-actions {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-shrink: 0;
  }

  .setting-val {
    font-size: 11px;
    font-weight: 800;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .setting-range {
    width: 100%;
    height: 28px;
    margin: 0;
    background: transparent;
    accent-color: var(--amber);
    cursor: pointer;
    touch-action: pan-x;
    -webkit-appearance: none;
    appearance: none;
  }

  .setting-range::-webkit-slider-runnable-track {
    height: 6px;
    border-radius: 99px;
    background: rgba(246, 239, 224, 0.16);
  }

  .setting-range::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 22px;
    height: 22px;
    margin-top: -8px;
    border-radius: 50%;
    background: var(--amber);
    border: 2px solid #1f241c;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  }

  .setting-range::-moz-range-track {
    height: 6px;
    border-radius: 99px;
    background: rgba(246, 239, 224, 0.16);
  }

  .setting-range::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--amber);
    border: 2px solid #1f241c;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  }

  .setting-range:disabled {
    opacity: 0.38;
    cursor: default;
  }

  .setting-subhint {
    margin: 0;
    font-size: 11px;
    line-height: 1.3;
    color: var(--text-muted);
  }

  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    font-weight: 700;
  }

  .setting-row code {
    padding: 4px 8px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.08);
    color: var(--amber);
  }
</style>
