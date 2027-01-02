<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { ISLAND_DEFS, ISLAND_ORDER } from '../core/islands.ts';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const mapData = $derived(controller.ui.mapData);
  const islands = $derived(
    ISLAND_ORDER.map((id, idx) => {
      const def = ISLAND_DEFS[id];
      const unlocked = mapData.unlockedIslands.includes(id);
      const isCurrent = mapData.currentIslandId === id;
      return { id, idx, def, unlocked, isCurrent };
    })
  );
  let bigMapCanvas = $state<HTMLCanvasElement | null>(null);

  $effect(() => {
    void mapData.currentIslandId;
    void mapData.statsText;
    if (bigMapCanvas) {
      controller.renderBigMap(bigMapCanvas);
    }
  });

  function handleBackdropClick(e: MouseEvent): void {
    if (e.target === e.currentTarget) controller.closeAllModals();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<div
  id="map-modal"
  class="modal-backdrop"
  role="dialog"
  aria-modal="true"
  aria-label={i18n.t('map.aria')}
  tabindex="-1"
  onclick={handleBackdropClick}
  transition:fade={{ duration: 150 }}
>
  <div class="sheet-panel map-panel" transition:fly={{ y: 24, duration: 180 }}>
    <div class="sheet-header">
      <h2 id="map-title">{mapData.title}</h2>
      <button id="btn-close-map" class="icon-btn small" type="button" aria-label={i18n.t('common.close')} onclick={() => controller.closeAllModals()}>×</button>
    </div>

    <div id="sea-chart" class="sea-chart" aria-label={i18n.t('map.connectedIslandsAria')}>
      {#each islands as item (item.id)}
        {#if item.idx > 0}
          <span class={['sea-link', { linked: item.unlocked }]} aria-hidden="true"></span>
        {/if}
        <button
          type="button"
          class={['island-node', { active: item.isCurrent, unlocked: item.unlocked && !item.isCurrent, locked: !item.unlocked }]}
          disabled={!item.unlocked || item.isCurrent}
          title={item.isCurrent
            ? i18n.t('map.islandCurrentTitle', { name: i18n.tKey(item.def.nameKey) })
            : item.unlocked
              ? i18n.t('map.islandTravelTitle', { name: i18n.tKey(item.def.nameKey) })
              : i18n.tKey(item.def.unlockHintKey)}
          onclick={() => controller.travelIsland(item.id)}
        >
          <span class="island-name">{item.unlocked ? i18n.tKey(item.def.shortNameKey) : i18n.t('common.locked')}</span>
          <span class="climate-tag {item.def.climate}">{item.unlocked ? i18n.tKey(item.def.climateKey) : i18n.t('map.lockedClimate')}</span>
        </button>
      {/each}
    </div>

    <canvas id="big-map-canvas" width="320" height="320" bind:this={bigMapCanvas}></canvas>

    <div class="map-legend">
      <span><i class="dot fire"></i>{i18n.t('map.legend.camp')}</span>
      <span><i class="dot npc"></i>{i18n.t('map.legend.guide')}</span>
      <span><i class="dot lore"></i>{i18n.t('map.legend.lore')}</span>
      <span><i class="dot portal"></i>{i18n.t('map.legend.portal')}</span>
      <span><i class="dot shrine"></i>{i18n.t('map.legend.shrine')}</span>
      <span><i class="dot t1"></i>{i18n.t('map.legend.t1')}</span>
      <span><i class="dot t2"></i>{i18n.t('map.legend.t2')}</span>
      <span><i class="dot t3"></i>{i18n.t('map.legend.t3')}</span>
      <span><i class="dot t4"></i>{i18n.t('map.legend.t4')}</span>
    </div>

    <p id="map-stats" class="map-stats">{mapData.statsText}</p>
  </div>
</div>

<style>
  .map-panel {
    align-items: center;
    align-self: center;
  }

  #big-map-canvas {
    width: min(300px, 76vw);
    height: min(300px, 76vw);
    border-radius: 14px;
    border: 1px solid var(--panel-border);
  }

  .map-legend {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    font-size: 11px;
    font-weight: 700;
    color: var(--text-muted);
  }

  .map-legend .dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    margin-inline-end: 4px;
  }

  .dot.fire { background: #ff8c3a; }
  .dot.npc { background: #fff3d6; box-shadow: 0 0 0 1.5px #49d4c2 inset; }
  .dot.lore { background: #d2a8ff; }
  .dot.portal { background: #5ef2db; box-shadow: 0 0 0 1.5px #ffe07a inset; }
  .dot.shrine { background: #b89cff; }
  .dot.t1 { background: #f0a83f; }
  .dot.t2 { background: #42d1c1; }
  .dot.t3 { background: #86c8ff; }
  .dot.t4 { background: #ffcf56; }

  .sea-chart {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0;
    padding: 6px 4px;
  }

  .sea-link {
    flex: 0 0 18px;
    height: 2px;
    background: transparent;
    border-top: 2px dashed rgba(201, 192, 171, 0.34);
  }

  .sea-link.linked {
    border-top: 2px solid #5ef2db;
    box-shadow: 0 0 8px rgba(94, 242, 219, 0.5);
  }

  .island-node {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 7px 6px;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.05);
    color: var(--text-main);
    font-family: "Nunito", system-ui, sans-serif;
    cursor: pointer;
    transition: transform 90ms ease, border-color 140ms ease, background 140ms ease;
  }

  .island-node:active:not(:disabled) {
    transform: scale(0.96);
  }

  .island-node.active {
    border-color: rgba(94, 242, 219, 0.8);
    background: rgba(94, 242, 219, 0.14);
    box-shadow: 0 0 0 1px rgba(94, 242, 219, 0.3);
  }

  .island-node.unlocked:hover {
    border-color: rgba(255, 224, 122, 0.65);
    background: rgba(255, 224, 122, 0.12);
  }

  .island-node.locked {
    opacity: 0.52;
    cursor: default;
    border-style: dashed;
  }

  .island-name {
    font-size: 11px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .climate-tag {
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    padding: 1px 6px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.1);
    color: var(--text-muted);
    max-width: 100%;
    text-align: center;
  }

  .climate-tag.temperate { color: #b5e39d; background: rgba(134, 186, 109, 0.18); }
  .climate-tag.hot { color: #ffd485; background: rgba(240, 168, 63, 0.2); }
  .climate-tag.cold { color: #a8dcff; background: rgba(134, 200, 255, 0.2); }
</style>
