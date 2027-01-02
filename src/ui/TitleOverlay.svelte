<script lang="ts">
  import { fade } from 'svelte/transition';
  import type { GameController } from '../app/gameController.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const ui = $derived(controller.ui);
</script>

<section id="title-overlay" class="overlay" transition:fade={{ duration: 180 }}>
  <div class="title-card">
    <h1>Explore2D</h1>
    <p class="subtitle">
      Peaceful wilderness survival meets drifting lantern caverns. Gather by day, build warm camps, craft gear for better air control, and explore a fresh procedural world.
    </p>

    <div class="title-actions">
      {#if ui.savedMeta}
        <button id="btn-continue" class="btn-primary" type="button" onclick={() => controller.continueJourney()}>
          Continue · Day {ui.savedMeta.day} ({ui.savedMeta.seed})
        </button>
      {/if}
      <button id="btn-play-cozy" class="btn-primary" type="button" onclick={() => controller.startGame('cozy')}>
        Play Cozy Survival
      </button>
      <button id="btn-play-explorer" class="btn-secondary" type="button" onclick={() => controller.startGame('explorer')}>
        Play Explorer Mode
      </button>
    </div>

    <div class="seed-row">
      <label for="seed-input">World Seed</label>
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
        <button id="btn-roll-seed" class="chip-btn" type="button" onclick={() => controller.rollSeed()}>New</button>
      </div>
    </div>
    <p class="hint-line">Drag anywhere to move · stretch past the ring or quick-bounce to dash · pause near nodes to gather.</p>
  </div>
</section>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: radial-gradient(circle at center, rgba(22, 30, 24, 0.25), rgba(16, 22, 18, 0.62));
    z-index: 50;
  }

  .title-card {
    width: min(410px, 100%);
    background: var(--panel-strong);
    border: 1px solid var(--panel-border);
    border-radius: 24px;
    padding: 28px 24px 22px;
    text-align: center;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(10px);
  }

  .title-card h1 {
    font-family: "Fraunces", Georgia, ui-serif, serif;
    font-size: 38px;
    line-height: 1.05;
    margin: 0 0 10px;
    letter-spacing: -0.02em;
    color: #fff6e2;
  }

  .subtitle {
    margin: 0 0 20px;
    font-size: 14px;
    line-height: 1.48;
    color: var(--text-muted);
  }

  .title-actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 18px;
  }

  .seed-row {
    display: flex;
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
    background: rgba(0, 0, 0, 0.25);
    color: var(--text-main);
    font-family: "Nunito", sans-serif;
    font-size: 13px;
    font-weight: 700;
    user-select: text;
    -webkit-user-select: text;
  }

  .hint-line {
    margin: 0;
    font-size: 11px;
    color: rgba(201, 192, 171, 0.78);
  }
</style>
