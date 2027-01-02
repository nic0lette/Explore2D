<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const v = $derived(controller.ui.victoryData);
  const statsText = $derived(
    v
      ? i18n.t('victory.stats', {
          day: i18n.formatNumber(v.day),
          vaults: i18n.tp('stats.vaults', v.vaults),
          stars: i18n.formatNumber(v.stars),
          rescues: i18n.tp('stats.rescues', v.rescues)
        })
      : ''
  );
</script>

<div id="victory-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label={i18n.t('victory.aria')} transition:fade={{ duration: 180 }}>
  <div class="sheet-panel victory-panel" transition:fly={{ y: 24, duration: 200 }}>
    <h2>{i18n.t('victory.title')}</h2>
    <p>
      {i18n.t('victory.body')}
    </p>
    <p id="victory-stats" class="map-stats">{statsText}</p>
    <div class="settings-actions">
      <button id="btn-victory-continue" class="btn-primary" type="button" onclick={() => controller.closeAllModals()}>{i18n.t('victory.keepExploring')}</button>
      <button id="btn-victory-new" class="btn-secondary" type="button" onclick={() => controller.requestNewWorld()}>{i18n.t('victory.newWorld')}</button>
    </div>
  </div>
</div>

<style>
  h2 {
    font-family: "Fraunces", Georgia, ui-serif, serif;
    margin: 0;
    font-size: 24px;
    color: #fff6e2;
    text-align: center;
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--text-muted);
    text-align: center;
  }
</style>
