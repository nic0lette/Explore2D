<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const dialog = $derived(controller.ui.confirmDialog);

  function handleBackdropClick(e: MouseEvent): void {
    if (e.target === e.currentTarget) controller.closeAllModals();
  }
</script>

{#if dialog}
  <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
  <div
    id="confirm-modal"
    class="modal-backdrop"
    role="dialog"
    aria-modal="true"
    aria-label={i18n.t('confirm.aria')}
    tabindex="-1"
    onclick={handleBackdropClick}
    transition:fade={{ duration: 140 }}
  >
    <div class="sheet-panel settings-panel" transition:fly={{ y: 20, duration: 170 }}>
      <div class="sheet-header">
        <h2 id="confirm-title">{dialog.title}</h2>
      </div>
      <p id="confirm-body" class="map-stats">{dialog.body}</p>
      <div class="settings-actions">
        <button id="btn-confirm-ok" class="btn-primary" type="button" onclick={() => controller.confirmModalOk()}>
          {i18n.t('confirm.startNewWorld')}
        </button>
        <button id="btn-confirm-cancel" class="btn-secondary" type="button" onclick={() => controller.closeAllModals()}>
          {i18n.t('common.cancel')}
        </button>
      </div>
    </div>
  </div>
{/if}
