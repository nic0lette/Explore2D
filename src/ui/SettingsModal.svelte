<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const ui = $derived(controller.ui);
  const cfg = $derived(ui.touchConfig);

  function formatRingLabel(px: number): string {
    const val = i18n.formatNumber(px);
    if (px <= 70) return i18n.t('settings.ringTight', { px: val });
    if (px <= 96) return i18n.t('settings.ringMedium', { px: val });
    return i18n.t('settings.ringWide', { px: val });
  }

  function formatBounceLabel(ms: number): string {
    const val = i18n.formatNumber(ms);
    if (ms <= 190) return i18n.t('settings.bounceSnappy', { ms: val });
    if (ms <= 310) return i18n.t('settings.bounceNormal', { ms: val });
    return i18n.t('settings.bounceRelaxed', { ms: val });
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
  aria-label={i18n.t('settings.title')}
  tabindex="-1"
  onclick={handleBackdropClick}
  transition:fade={{ duration: 150 }}
>
  <div class="sheet-panel settings-panel" transition:fly={{ y: 24, duration: 180 }}>
    <div class="sheet-header">
      <h2>{i18n.t('settings.title')}</h2>
      <button id="btn-close-settings" class="icon-btn small" type="button" aria-label={i18n.t('common.close')} onclick={() => controller.closeAllModals()}>×</button>
    </div>

    <div class="settings-body">
      <div class="setting-row">
        <span>{i18n.t('settings.gameMode')}</span>
        <button id="btn-toggle-mode" class="chip-btn accent" type="button" onclick={() => controller.toggleMode()}>
          {ui.mode === 'cozy' ? i18n.t('mode.cozy') : i18n.t('mode.explorer')}
        </button>
      </div>

      <div class="setting-row">
        <label for="select-language">{i18n.t('settings.language')}</label>
        <select
          id="select-language"
          class="setting-select"
          value={i18n.locale}
          onchange={(e) => controller.setLocale((e.currentTarget as HTMLSelectElement).value)}
        >
          {#each i18n.locales as loc (loc.code)}
            <option value={loc.code}>{loc.nativeName}</option>
          {/each}
        </select>
      </div>

      <div class="settings-group">
        <div class="settings-group-header">
          <span>{i18n.t('settings.oneHandedDash')}</span>
          <button id="btn-reset-controls" class="chip-btn" type="button" onclick={() => controller.resetTouchConfig()}>{i18n.t('common.reset')}</button>
        </div>

        <div class="setting-slider-block">
          <div class="setting-slider-top">
            <label for="range-dash-ring">{i18n.t('settings.outerDashRing')}</label>
            <div class="setting-slider-actions">
              <span id="dash-ring-val" class="setting-val">
                {cfg.overdriveEnabled ? formatRingLabel(cfg.overdriveRadius) : i18n.t('common.off')}
              </span>
              <button
                id="btn-toggle-ring"
                class={['chip-btn', { accent: cfg.overdriveEnabled }]}
                type="button"
                aria-pressed={cfg.overdriveEnabled}
                onclick={() => controller.updateTouchConfig({ overdriveEnabled: !cfg.overdriveEnabled })}
              >
                {cfg.overdriveEnabled ? i18n.t('common.on') : i18n.t('common.off')}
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
          <p class="setting-subhint">{i18n.t('settings.outerDashRingHint')}</p>
        </div>

        <div class="setting-slider-block">
          <div class="setting-slider-top">
            <label for="range-bounce-ms">{i18n.t('settings.quickThumbBounce')}</label>
            <div class="setting-slider-actions">
              <span id="bounce-ms-val" class="setting-val">
                {cfg.bounceEnabled ? formatBounceLabel(cfg.bounceWindowMs) : i18n.t('common.off')}
              </span>
              <button
                id="btn-toggle-bounce"
                class={['chip-btn', { accent: cfg.bounceEnabled }]}
                type="button"
                aria-pressed={cfg.bounceEnabled}
                onclick={() => controller.updateTouchConfig({ bounceEnabled: !cfg.bounceEnabled })}
              >
                {cfg.bounceEnabled ? i18n.t('common.on') : i18n.t('common.off')}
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
          <p class="setting-subhint">{i18n.t('settings.quickThumbBounceHint')}</p>
        </div>
      </div>

      <div class="setting-row">
        <span>{i18n.t('settings.activeSlot')}</span>
        <code id="settings-slot">{i18n.t('slots.label', { num: Number(ui.activeSlotId.split('-')[1]) || 1 })}</code>
      </div>

      <div class="setting-row">
        <span>{i18n.t('settings.currentSeed')}</span>
        <code id="settings-seed">{ui.seed}</code>
      </div>

      <div class="setting-row">
        <span>{i18n.t('settings.version')}</span>
        <code id="settings-version">{ui.appVersion}</code>
      </div>

      <div class="settings-actions">
        {#if ui.canInstallPwa}
          <button id="btn-install-pwa" class="btn-primary" type="button" onclick={() => void controller.installPwa()}>
            {i18n.t('settings.installApp')}
          </button>
        {/if}
        <button id="btn-copy-seed" class="btn-secondary" type="button" onclick={() => void controller.copyShareLink()}>
          {i18n.t('settings.copyShareLink')}
        </button>
        <button id="btn-new-world" class="btn-secondary" type="button" onclick={() => controller.requestNewWorld()}>
          {i18n.t('settings.generateNewWorld')}
        </button>
        {#if ui.scene === 'dungeon'}
          <button id="btn-leave-dungeon" class="btn-secondary" type="button" onclick={() => controller.leaveDungeon()}>
            {i18n.t('settings.returnToSurface')}
          </button>
        {/if}
        <button id="btn-return-title" class="btn-ghost" type="button" onclick={() => controller.returnToTitle()}>
          {i18n.t('settings.backToTitle')}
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
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 13px;
    font-weight: 700;
  }

  .setting-select {
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--panel-border);
    background: rgba(0, 0, 0, 0.28);
    color: var(--text-main);
    font-family: "Nunito", sans-serif;
    font-size: 12px;
    font-weight: 800;
    cursor: pointer;
  }

  .setting-row code {
    padding: 4px 8px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.08);
    color: var(--amber);
  }
</style>
