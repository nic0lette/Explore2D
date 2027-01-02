<script lang="ts">
  import { fade } from 'svelte/transition';
  import { ISLAND_DEFS } from '../core/islands.ts';
  import type { SaveSlotId } from '../core/types.ts';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import { prefersReducedMotion } from './reducedMotion.svelte.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const ui = $derived(controller.ui);

  function slotNum(id: SaveSlotId): number {
    return Number(id.split('-')[1]) || 1;
  }

  const slotRows = $derived(
    ui.saveSlots.map((entry) => {
      const num = slotNum(entry.slotId);
      const meta = entry.meta;
      return {
        slotId: entry.slotId,
        num,
        corrupt: entry.corrupt,
        isSelected: entry.slotId === ui.activeSlotId,
        meta,
        title: i18n.t('slots.label', { num: i18n.formatNumber(num) }),
        metaText: meta
          ? i18n.t('slots.meta', {
              day: i18n.formatNumber(meta.day),
              island: i18n.tKey(ISLAND_DEFS[meta.islandId]?.shortNameKey || 'island.fallbackShort')
            })
          : '',
        deleteAria: i18n.t('slots.deleteAria', { num: i18n.formatNumber(num) })
      };
    })
  );

  const activeSlot = $derived(
    slotRows.find((r) => r.slotId === ui.activeSlotId) ?? slotRows[0] ?? null
  );
  const activeSlotMeta = $derived(activeSlot?.meta ?? null);
  const fadeMs = $derived(prefersReducedMotion() ? 0 : 160);
</script>

<section id="title-overlay" class="overlay scroll-pane" transition:fade={{ duration: fadeMs }}>
  <div class="title-card">
    <h1>{i18n.t('app.title')}</h1>
    <p class="subtitle">
      {i18n.t('title.subtitle')}
    </p>

    <div class="slots-section">
      <div class="slots-heading">{i18n.t('slots.heading')}</div>
      <div class="slots-grid" role="radiogroup" aria-label={i18n.t('slots.heading')}>
        {#each slotRows as row (row.slotId)}
          <div class={['slot-card', { selected: row.isSelected, occupied: Boolean(row.meta), corrupt: row.corrupt }]}>
            <button
              id="btn-select-{row.slotId}"
              class="slot-main"
              type="button"
              role="radio"
              aria-checked={row.isSelected}
              onclick={() => controller.selectSaveSlot(row.slotId)}
            >
              <span class="slot-title">{row.title}</span>
              {#if row.meta}
                <span class="slot-meta">{row.metaText}</span>
                <span class="slot-seed">{row.meta.seed}</span>
              {:else if row.corrupt}
                <span class="slot-corrupt">!</span>
              {:else}
                <span class="slot-empty">{i18n.t('slots.empty')}</span>
              {/if}
            </button>
            {#if row.meta || row.corrupt}
              <button
                id="btn-delete-{row.slotId}"
                class="slot-delete"
                type="button"
                aria-label={row.deleteAria}
                title={row.deleteAria}
                onclick={() => controller.requestDeleteSlot(row.slotId)}
              >×</button>
            {/if}
          </div>
        {/each}
      </div>
    </div>

    <div class="title-actions">
      {#if activeSlot && activeSlotMeta}
        <button id="btn-continue" class="btn-primary" type="button" onclick={() => controller.continueSlot(activeSlot.slotId)}>
          {i18n.t('slots.continue', { num: i18n.formatNumber(activeSlot.num), day: i18n.formatNumber(activeSlotMeta.day) })}
        </button>
      {/if}
      <button
        id="btn-play-cozy"
        class={activeSlotMeta ? 'btn-secondary' : 'btn-primary'}
        type="button"
        onclick={() => controller.startGame('cozy')}
      >
        {i18n.t('title.playCozy')}
      </button>
      <button id="btn-play-explorer" class="btn-secondary" type="button" onclick={() => controller.startGame('explorer')}>
        {i18n.t('title.playExplorer')}
      </button>
    </div>

    <div class="seed-row">
      <label for="seed-input">{i18n.t('title.worldSeed')}</label>
      <div class="seed-controls">
        <input
          id="seed-input"
          type="text"
          maxlength="28"
          spellcheck="false"
          autocomplete="off"
          value={ui.seedInput}
          oninput={(e) => controller.setSeedInput((e.currentTarget as HTMLInputElement).value)}
        />
        <button id="btn-roll-seed" class="chip-btn" type="button" onclick={() => controller.rollSeed()}>{i18n.t('common.new')}</button>
      </div>
    </div>
    <p class="hint-line">{i18n.t('title.hint')}</p>
  </div>
</section>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding:
      max(16px, env(safe-area-inset-top))
      max(16px, env(safe-area-inset-right))
      max(16px, env(safe-area-inset-bottom))
      max(16px, env(safe-area-inset-left));
    background: radial-gradient(circle at center, rgba(22, 30, 24, 0.25), rgba(16, 22, 18, 0.66));
    z-index: 50;
  }

  .title-card {
    margin: auto;
    width: min(420px, 100%);
    background: var(--panel-strong);
    border: 1px solid var(--panel-border);
    border-radius: 24px;
    padding: 24px 20px 20px;
    text-align: center;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(10px);
  }

  .title-card h1 {
    font-family: var(--font-serif);
    font-size: 36px;
    line-height: 1.05;
    margin: 0 0 8px;
    letter-spacing: -0.02em;
    color: #fff6e2;
  }

  .subtitle {
    margin: 0 0 14px;
    font-size: 13px;
    line-height: 1.44;
    color: var(--text-muted);
  }

  .slots-section {
    margin-bottom: 14px;
    text-align: start;
  }

  .slots-heading {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--amber);
    margin-bottom: 6px;
  }

  .slots-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .slot-card {
    position: relative;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.05);
    transition: border-color 140ms ease, background 140ms ease;
    min-width: 0;
  }

  .slot-card.selected {
    border-color: rgba(240, 168, 63, 0.88);
    background: rgba(240, 168, 63, 0.14);
    box-shadow: 0 0 0 1px rgba(240, 168, 63, 0.35);
  }

  .slot-card.corrupt {
    border-color: rgba(235, 118, 118, 0.6);
  }

  .slot-main {
    width: 100%;
    height: 100%;
    min-height: 58px;
    padding: 8px 7px;
    border: none;
    background: transparent;
    color: var(--text-main);
    font-family: var(--font-sans);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    text-align: start;
    cursor: pointer;
    min-width: 0;
  }

  .slot-title {
    font-size: 11px;
    font-weight: 800;
    color: var(--text-main);
    padding-inline-end: 24px;
  }

  .slot-meta {
    font-size: 10px;
    font-weight: 700;
    color: var(--teal);
    line-height: 1.2;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slot-seed {
    font-size: 10px;
    color: var(--text-muted);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slot-empty {
    font-size: 10px;
    font-weight: 700;
    color: var(--text-muted);
  }

  .slot-corrupt {
    font-size: 11px;
    font-weight: 800;
    color: #ffb0b0;
  }

  .slot-delete {
    position: absolute;
    top: 2px;
    inset-inline-end: 2px;
    width: 36px;
    height: 36px;
    border: none;
    border-radius: 10px;
    background: rgba(229, 106, 106, 0.24);
    color: #ffcccc;
    font-size: 16px;
    line-height: 1;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .slot-delete:hover {
    background: rgba(229, 106, 106, 0.44);
    color: #fff;
  }

  .title-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 14px;
  }

  .seed-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--panel-border);
    margin-bottom: 10px;
  }

  .seed-row label {
    font-size: 12px;
    font-weight: 700;
    color: var(--text-muted);
  }

  .seed-controls {
    display: flex;
    gap: 6px;
  }

  #seed-input {
    width: 150px;
    padding: 7px 10px;
    border-radius: 10px;
    border: 1px solid var(--panel-border);
    background: rgba(0, 0, 0, 0.28);
    color: var(--text-main);
    font-family: var(--font-sans);
    font-size: 13px;
    font-weight: 700;
    user-select: text;
    -webkit-user-select: text;
  }

  .hint-line {
    margin: 0;
    font-size: 11px;
    color: var(--text-muted);
    line-height: 1.35;
  }
</style>
