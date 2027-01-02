/**
 * True modal stack state machine owning pause state, input release,
 * protected modal guards, and cancellable victoryTimer.
 */

import type { VictoryData } from './feedback.ts';
import type { ModalId } from './uiStore.svelte.ts';

interface ModalUiLike {
  modalStack: ModalId[];
  readonly activeModal: ModalId | null;
  confirmDialog: unknown;
  dialogueData: unknown;
  victoryData: VictoryData | null;
}

const PROTECTED_MODALS = new Set<ModalId>(['confirm', 'dialogue', 'victory']);

export interface ModalManagerOptions {
  ui: ModalUiLike;
  getState: () => { paused: boolean };
  onReleaseInput?: () => void;
  onSyncModal?: (id: ModalId) => void;
}

export function createModalManager(opts: ModalManagerOptions) {
  let victoryTimer: ReturnType<typeof setTimeout> | null = null;

  function cancelPendingVictory(): void {
    if (victoryTimer !== null) {
      clearTimeout(victoryTimer);
      victoryTimer = null;
    }
  }

  function closeAllModals(): void {
    opts.ui.modalStack = [];
    opts.ui.confirmDialog = null;
    opts.ui.dialogueData = null;
    opts.getState().paused = false;
    opts.onReleaseInput?.();
  }

  function popModal(): void {
    const cur = opts.ui.activeModal;
    if (cur === 'confirm') opts.ui.confirmDialog = null;
    if (cur === 'dialogue') opts.ui.dialogueData = null;
    opts.ui.modalStack = opts.ui.modalStack.slice(0, -1);
    opts.getState().paused = opts.ui.modalStack.length > 0;
    opts.onReleaseInput?.();
  }

  function openModal(id: ModalId): void {
    opts.onSyncModal?.(id);
    opts.ui.modalStack = [id];
    opts.getState().paused = true;
    opts.onReleaseInput?.();
  }

  function pushModal(id: ModalId): void {
    opts.onSyncModal?.(id);
    const next = opts.ui.modalStack.filter((m) => m !== id);
    opts.ui.modalStack = [...next, id];
    opts.getState().paused = true;
    opts.onReleaseInput?.();
  }

  function toggleModal(id: ModalId): void {
    const active = opts.ui.activeModal;
    if (active === id) {
      closeAllModals();
      return;
    }
    if (active && PROTECTED_MODALS.has(active)) {
      return;
    }
    openModal(id);
  }

  function scheduleVictory(data: VictoryData, delayMs = 700, isSuppressed?: () => boolean): void {
    opts.ui.victoryData = data;
    cancelPendingVictory();
    victoryTimer = setTimeout(() => {
      victoryTimer = null;
      if (isSuppressed?.()) return;
      opts.getState().paused = true;
      opts.ui.modalStack = [...opts.ui.modalStack.filter((m) => m !== 'victory'), 'victory'];
      opts.onReleaseInput?.();
    }, delayMs);
  }

  return {
    openModal,
    pushModal,
    popModal,
    toggleModal,
    closeAllModals,
    scheduleVictory,
    cancelPendingVictory
  };
}

export type ModalManager = ReturnType<typeof createModalManager>;
