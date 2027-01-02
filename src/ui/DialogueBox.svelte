<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const data = $derived(controller.ui.dialogueData);

  function handleBackdropClick(e: MouseEvent): void {
    if (e.target === e.currentTarget && data && data.choices.length === 0) {
      controller.advanceDialogue();
    }
  }
</script>

{#if data}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
  <div
    id="dialogue-modal"
    class="modal-backdrop dialogue-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label={data.speaker}
    tabindex="-1"
    onclick={handleBackdropClick}
    transition:fade={{ duration: 140 }}
  >
    <div class="sheet-panel dialogue-panel" style:--speaker-accent={data.accent} transition:fly={{ y: 26, duration: 170 }}>
      <div class="dialogue-header">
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
      </div>

      <p id="dialogue-text" class="dialogue-text">{data.text}</p>

      {#if data.choices.length > 0}
        <div class="dialogue-choices">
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
    </div>
  </div>
{/if}

<style>
  .dialogue-backdrop {
    align-items: flex-end;
    background: rgba(12, 17, 14, 0.36);
    backdrop-filter: blur(2px);
  }

  .dialogue-panel {
    border-color: color-mix(in srgb, var(--speaker-accent, #f0a83f) 48%, rgba(242, 232, 206, 0.18));
    gap: 12px;
  }

  .dialogue-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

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
    font-family: "Fraunces", Georgia, ui-serif, serif;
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
  }

  .dialogue-choice-btn {
    width: 100%;
    padding: 10px 14px;
    border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--speaker-accent, #f0a83f) 36%, rgba(242, 232, 206, 0.16));
    background: rgba(255, 255, 255, 0.06);
    color: var(--text-main);
    font-family: "Nunito", sans-serif;
    font-size: 13px;
    font-weight: 800;
    text-align: start;
    cursor: pointer;
    transition: transform 80ms ease, background 120ms ease;
  }

  .dialogue-choice-btn:active {
    transform: scale(0.98);
    background: rgba(255, 255, 255, 0.12);
  }

  .dialogue-footer {
    display: flex;
    justify-content: flex-end;
  }
</style>
