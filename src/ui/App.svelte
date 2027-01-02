<script lang="ts">
  import { onMount } from 'svelte';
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

  const controller = createGameController();
  const ui = $derived(controller.ui);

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
      return;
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
</script>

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
{:else if ui.activeModal === 'dialogue'}
  <DialogueBox {controller} />
{:else if ui.activeModal === 'victory'}
  <VictoryModal {controller} />
{:else if ui.activeModal === 'confirm'}
  <ConfirmModal {controller} />
{/if}
