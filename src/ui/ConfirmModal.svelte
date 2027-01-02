<script lang="ts">
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import ModalShell from './ModalShell.svelte';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const dialog = $derived(controller.ui.confirmDialog!);
</script>

<div id="confirm-modal">
  <ModalShell
    role="alertdialog"
    align="center"
    ariaLabelledby="confirm-title"
    panelClass="settings-panel"
    onClose={() => controller.popModal()}
  >
    {#snippet header()}
      <h2 id="confirm-title">{dialog.title}</h2>
    {/snippet}

    <p id="confirm-body" class="muted-caption">{dialog.body}</p>
    <div class="settings-actions">
      <button id="btn-confirm-ok" class="btn-primary" type="button" onclick={() => controller.confirmModalOk()}>
        {dialog.confirmLabel}
      </button>
      <button id="btn-confirm-cancel" class="btn-secondary" type="button" onclick={() => controller.popModal()}>
        {i18n.t('common.cancel')}
      </button>
    </div>
  </ModalShell>
</div>
