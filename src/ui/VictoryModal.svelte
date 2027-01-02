<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import type { GameController } from '../app/gameController.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
</script>

<div id="victory-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Sunstone Discovered" transition:fade={{ duration: 180 }}>
  <div class="sheet-panel victory-panel" transition:fly={{ y: 24, duration: 200 }}>
    <h2>Sunstone Found!</h2>
    <p>
      Your hearth now radiates eternal warmth across the world. Keep exploring every vault, build new camps, or start a fresh seed anytime.
    </p>
    <p id="victory-stats" class="map-stats">{controller.ui.victoryStats}</p>
    <div class="settings-actions">
      <button id="btn-victory-continue" class="btn-primary" type="button" onclick={() => controller.closeAllModals()}>Keep Exploring</button>
      <button id="btn-victory-new" class="btn-secondary" type="button" onclick={() => controller.requestNewWorld()}>New World</button>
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
