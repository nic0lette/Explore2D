<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { prefersReducedMotion } from './reducedMotion.svelte.ts';

  interface Props {
    role?: 'dialog' | 'alertdialog';
    ariaLabel?: string;
    ariaLabelledby?: string;
    align?: 'bottom' | 'center';
    panelClass?: string;
    closeOnBackdrop?: boolean;
    onClose: () => void;
    header?: Snippet;
    children: Snippet;
  }

  let {
    role = 'dialog',
    ariaLabel,
    ariaLabelledby,
    align = 'bottom',
    panelClass = '',
    closeOnBackdrop = true,
    onClose,
    header,
    children
  }: Props = $props();

  let backdropEl = $state<HTMLElement | null>(null);
  let panelEl = $state<HTMLElement | null>(null);
  let pointerDownOnBackdrop = false;

  const FOCUSABLE =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function getFocusable(): HTMLElement[] {
    if (!panelEl) return [];
    return Array.from(panelEl.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !panelEl) return;
    const items = getFocusable();
    if (items.length === 0) {
      e.preventDefault();
      panelEl.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey) {
      if (!active || active === first || !panelEl.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !panelEl.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  function onBackdropPointerDown(e: PointerEvent): void {
    pointerDownOnBackdrop = e.target === backdropEl;
  }

  function onBackdropClick(e: MouseEvent): void {
    if (closeOnBackdrop && pointerDownOnBackdrop && e.target === backdropEl) {
      onClose();
    }
    pointerDownOnBackdrop = false;
  }

  onMount(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const restoreFocus = Boolean(
      prevFocus && typeof prevFocus.matches === 'function' && prevFocus.matches(':focus-visible')
    );
    queueMicrotask(() => {
      if (!panelEl) return;
      const items = getFocusable();
      if (items.length > 0) items[0].focus();
      else panelEl.focus();
    });
    return () => {
      if (restoreFocus && prevFocus && typeof prevFocus.focus === 'function' && prevFocus.isConnected) {
        prevFocus.focus();
      } else if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    };
  });

  const fadeMs = $derived(prefersReducedMotion() ? 0 : 140);
  const flyMs = $derived(prefersReducedMotion() ? 0 : 180);
  const flyY = $derived(prefersReducedMotion() ? 0 : 16);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class={['modal-backdrop', { 'align-center': align === 'center' }]}
  bind:this={backdropEl}
  onpointerdown={onBackdropPointerDown}
  onclick={onBackdropClick}
  onkeydown={onKeydown}
  transition:fade={{ duration: fadeMs }}
>
  <div
    class={`sheet-panel ${panelClass}`.trim()}
    bind:this={panelEl}
    {role}
    aria-modal="true"
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledby}
    tabindex="-1"
    transition:fly={{ y: flyY, duration: flyMs }}
  >
    {#if header}
      <div class="sheet-header">
        {@render header()}
      </div>
    {/if}
    <div class="modal-body scroll-pane">
      {@render children()}
    </div>
  </div>
</div>

<style>
  .modal-backdrop.align-center {
    align-items: center;
  }

  .sheet-panel:focus {
    outline: none;
  }

  .modal-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    flex: 1 1 auto;
  }
</style>
