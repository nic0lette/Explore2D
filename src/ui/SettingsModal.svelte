<script lang="ts">
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import ModalShell from './ModalShell.svelte';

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
</script>

<div id="settings-modal">
  <ModalShell
    align="center"
    ariaLabel={i18n.t('settings.title')}
    panelClass="settings-panel"
    onClose={() => controller.closeAllModals()}
  >
    {#snippet header()}
      <h2>{i18n.t('settings.title')}</h2>
      <button
        id="btn-close-settings"
        class="icon-btn small"
        type="button"
        aria-label={i18n.t('common.close')}
        onclick={() => controller.closeAllModals()}
      >×</button>
    {/snippet}

    <div class="setting-row">
      <span>{i18n.t('settings.gameMode')}</span>
      <button id="btn-toggle-mode" class="chip-btn accent touch-target" type="button" onclick={() => controller.toggleMode()}>
        {ui.mode === 'cozy' ? i18n.t('mode.cozy') : i18n.t('mode.explorer')}
      </button>
    </div>

    <div class="setting-row">
      <label for="select-language">{i18n.t('settings.language')}</label>
      <select
        id="select-language"
        class="setting-select touch-target"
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
        <button id="btn-reset-controls" class="chip-btn touch-target" type="button" onclick={() => controller.resetTouchConfig()}>
          {i18n.t('common.reset')}
        </button>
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
              class={['chip-btn touch-target', { accent: cfg.overdriveEnabled }]}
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
              class={['chip-btn touch-target', { accent: cfg.bounceEnabled }]}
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
      <code id="settings-slot">{i18n.t('slots.label', { num: i18n.formatNumber(Number(ui.activeSlotId.split('-')[1]) || 1) })}</code>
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
  </ModalShell>
</div>

<style>
  .touch-target {
    min-height: 40px;
    padding-inline: 12px;
  }

  .settings-group {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 11px 12px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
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
    height: 36px;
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
    background: rgba(246, 239, 224, 0.2);
  }

  .setting-range::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 24px;
    height: 24px;
    margin-top: -9px;
    border-radius: 50%;
    background: var(--amber);
    border: 2px solid #1f241c;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  }

  .setting-range::-moz-range-track {
    height: 6px;
    border-radius: 99px;
    background: rgba(246, 239, 224, 0.2);
  }

  .setting-range::-moz-range-thumb {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--amber);
    border: 2px solid #1f241c;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  }

  .setting-range:disabled {
    opacity: 0.42;
    cursor: default;
  }

  .setting-subhint {
    margin: 0;
    font-size: 11px;
    line-height: 1.35;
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
    background: #1a1f1b;
    color: var(--text-main);
    font-family: var(--font-sans);
    font-size: 13px;
    font-weight: 800;
    cursor: pointer;
  }

  .setting-select option {
    background: #1a1f1b;
    color: var(--text-main);
  }

  .setting-row code {
    padding: 4px 8px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.09);
    color: var(--amber);
  }
</style>
