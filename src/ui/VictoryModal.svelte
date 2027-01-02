<script lang="ts">
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import ModalShell from './ModalShell.svelte';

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

<div id="victory-modal">
  <ModalShell
    align="center"
    ariaLabel={i18n.t('victory.aria')}
    panelClass="victory-panel"
    onClose={() => controller.closeAllModals()}
  >
    <h2>{i18n.t('victory.title')}</h2>
    <p>{i18n.t('victory.body')}</p>
    <p id="victory-stats" class="muted-caption">{statsText}</p>
    <div class="settings-actions">
      <button id="btn-victory-continue" class="btn-primary" type="button" onclick={() => controller.closeAllModals()}>
        {i18n.t('victory.keepExploring')}
      </button>
      <button id="btn-victory-new" class="btn-secondary" type="button" onclick={() => controller.requestNewWorld()}>
        {i18n.t('victory.newWorld')}
      </button>
    </div>
  </ModalShell>
</div>

<style>
  h2 {
    font-family: var(--font-serif);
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
