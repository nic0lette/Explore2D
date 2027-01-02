<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import { createGameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import TouchControls from './TouchControls.svelte';
  import Hud from './Hud.svelte';
  import TitleOverlay from './TitleOverlay.svelte';
  import CraftSheet from './CraftSheet.svelte';
  import MapModal from './MapModal.svelte';
  import SettingsModal from './SettingsModal.svelte';
  import JournalModal from './JournalModal.svelte';
  import DialogueBox from './DialogueBox.svelte';
  import VictoryModal from './VictoryModal.svelte';
  import ConfirmModal from './ConfirmModal.svelte';
  import { prefersReducedMotion } from './reducedMotion.svelte.ts';

  const controller = createGameController();
  const ui = controller.ui;

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let minimapCanvas = $state<HTMLCanvasElement | null>(null);
  let stickZone = $state<HTMLElement | null>(null);
  let stickBase = $state<HTMLElement | null>(null);
  let stickRing = $state<HTMLElement | null>(null);
  let stickKnob = $state<HTMLElement | null>(null);
  let btnPulse = $state<HTMLElement | null>(null);
  let btnAction = $state<HTMLElement | null>(null);
  let hudEl = $state<HTMLElement | null>(null);
  let invStripEl = $state<HTMLElement | null>(null);

  onMount(() => {
    if (
      !canvasEl ||
      !minimapCanvas ||
      !stickZone ||
      !stickBase ||
      !stickRing ||
      !stickKnob ||
      !btnPulse ||
      !btnAction ||
      !hudEl ||
      !invStripEl
    ) {
      throw new Error('App.svelte failed to bind required game mount elements.');
    }
    return controller.mount({
      canvas: canvasEl,
      minimapCanvas,
      stickZone,
      stickBase,
      stickRing,
      stickKnob,
      btnPulse,
      btnAction,
      hudEl,
      invStripEl
    });
  });

  const toastFadeMs = $derived(prefersReducedMotion() ? 0 : 120);
</script>

<div class="gameplay-layer" inert={ui.anyModalOpen || ui.isTitle}>
  <canvas id="game-canvas" aria-label={i18n.t('app.canvasAria')} bind:this={canvasEl}></canvas>

  <TouchControls
    {controller}
    bind:stickZone
    bind:stickBase
    bind:stickRing
    bind:stickKnob
    bind:btnPulse
    bind:btnAction
  />

  <Hud {controller} bind:minimapCanvas bind:hudEl bind:invStripEl />
</div>

{#if ui.isTitle}
  <TitleOverlay {controller} />
{/if}

{#if ui.activeModal === 'craft'}
  <CraftSheet {controller} />
{:else if ui.activeModal === 'map'}
  <MapModal {controller} />
{:else if ui.activeModal === 'settings'}
  <SettingsModal {controller} />
{:else if ui.activeModal === 'journal'}
  <JournalModal {controller} />
{:else if ui.activeModal === 'dialogue' && ui.dialogueData}
  <DialogueBox {controller} />
{:else if ui.activeModal === 'victory'}
  <VictoryModal {controller} />
{:else if ui.activeModal === 'confirm' && ui.confirmDialog}
  <ConfirmModal {controller} />
{/if}

{#if ui.toastVisible && ui.toastMessage}
  <div id="toast" role="status" aria-live="polite" transition:fade={{ duration: toastFadeMs }}>
    {ui.toastMessage}
  </div>
{/if}

<style>
  .gameplay-layer {
    position: fixed;
    inset: 0;
  }

  #toast {
    position: fixed;
    left: 50%;
    top: max(76px, calc(env(safe-area-inset-top) + 64px));
    transform: translateX(-50%);
    z-index: var(--z-toast);
    max-width: min(92vw, 420px);
    padding: 8px 14px;
    border-radius: 99px;
    border: 1px solid rgba(255, 224, 122, 0.36);
    background: rgba(20, 26, 22, 0.94);
    color: #fff6e2;
    font-size: 13px;
    font-weight: 800;
    text-align: center;
    pointer-events: none;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
  }
</style>
