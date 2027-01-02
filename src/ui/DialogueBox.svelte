<script lang="ts">
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import ModalShell from './ModalShell.svelte';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const data = $derived(controller.ui.dialogueData!);
</script>

<div id="dialogue-modal" style:--speaker-accent={data.accent}>
  <ModalShell
    align="bottom"
    ariaLabelledby="dialogue-speaker"
    panelClass="dialogue-panel"
    closeOnBackdrop={data.choices.length === 0}
    onClose={() => controller.closeDialogue()}
  >
    {#snippet header()}
      <div class="speaker-meta">
        <span class="speaker-dot" aria-hidden="true"></span>
        <div class="speaker-names">
          <h2 id="dialogue-speaker">{data.speaker}</h2>
          {#if data.speakerTitle}
            <span class="speaker-title">{data.speakerTitle}</span>
          {/if}
        </div>
      </div>
      <button
        id="btn-close-dialogue"
        class="icon-btn small"
        type="button"
        aria-label={i18n.t('common.close')}
        onclick={() => controller.closeDialogue()}
      >×</button>
    {/snippet}

    <p id="dialogue-text" class="dialogue-text">{data.text}</p>

    {#if data.choices.length > 0}
      <div class="dialogue-choices scroll-pane">
        {#each data.choices as ch (ch.id)}
          <button
            id="btn-choice-{ch.id}"
            class="dialogue-choice-btn"
            type="button"
            onclick={() => controller.chooseDialogueOption(ch.id)}
          >
            {ch.label}
          </button>
        {/each}
      </div>
    {:else}
      <div class="dialogue-footer">
        <button id="btn-dialogue-next" class="btn-primary" type="button" onclick={() => controller.advanceDialogue()}>
          {data.hasNext ? i18n.t('dialogue.continue') : i18n.t('common.close')}
        </button>
      </div>
    {/if}
  </ModalShell>
</div>

<style>
  .speaker-meta {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .speaker-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--speaker-accent, var(--amber));
    box-shadow: 0 0 12px var(--speaker-accent, var(--amber));
  }

  .speaker-names {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .speaker-names h2 {
    font-family: var(--font-serif);
    margin: 0;
    font-size: 19px;
    line-height: 1.15;
    color: #fff6e2;
  }

  .speaker-title {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--speaker-accent, var(--amber));
  }

  .dialogue-text {
    margin: 0;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-main);
  }

  .dialogue-choices {
    display: flex;
    flex-direction: column;
    gap: 7px;
    max-height: 40dvh;
  }

  .dialogue-choice-btn {
    width: 100%;
    min-height: 42px;
    padding: 10px 14px;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--speaker-accent, #f0a83f) 36%, rgba(242, 232, 206, 0.16));
    background: rgba(255, 255, 255, 0.07);
    color: var(--text-main);
    font-family: var(--font-sans);
    font-size: 13px;
    font-weight: 800;
    text-align: start;
    cursor: pointer;
    transition: transform 80ms ease, background 120ms ease;
  }

  .dialogue-choice-btn:active {
    transform: scale(0.98);
    background: rgba(255, 255, 255, 0.14);
  }

  .dialogue-footer {
    display: flex;
    justify-content: flex-end;
  }
</style>
