/**
 * Viewport sizing, DPR canvas transforms, ResizeObserver-driven cave insets,
 * and mobile touch/visibility lifecycle handlers (without blocking HUD clicks).
 */

export interface ViewportRefs {
  canvas: HTMLCanvasElement;
  hudEl: HTMLElement;
  invStripEl: HTMLElement;
}

export interface SafeInsets {
  top: number;
  bottom: number;
}

export interface ViewportManagerOptions {
  refs: ViewportRefs;
  getCtx: () => CanvasRenderingContext2D | null;
  isInCave: () => boolean;
  isUiBlocked: () => boolean;
  onStickTopChange: (topCss: string) => void;
  onVisibilityHidden: () => void;
  onVisibilityVisible: () => void;
  onPageHide: () => void;
}

export function createViewportManager(opts: ViewportManagerOptions) {
  let viewW = 390;
  let viewH = 844;
  let caveTopInset = 108;
  let caveBottomInset = 56;
  let scaleResetTimer: ReturnType<typeof setTimeout> | null = null;
  let innerResetTimer: ReturnType<typeof setTimeout> | null = null;
  let lastStickTop = '';
  let ro: ResizeObserver | null = null;
  let rafMeasureId: number | null = null;

  function syncCanvasSize(): void {
    const canvas = opts.refs.canvas;
    const rect = canvas.getBoundingClientRect();
    viewW = Math.max(1, Math.round(rect.width || window.innerWidth));
    viewH = Math.max(1, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(viewW * dpr));
    const targetH = Math.max(1, Math.round(viewH * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = opts.getCtx();
    if (ctx) {
      ctx.setTransform(canvas.width / viewW, 0, 0, canvas.height / viewH, 0, 0);
    }
  }

  function applyStickTop(nextTop: string): void {
    if (lastStickTop !== nextTop) {
      lastStickTop = nextTop;
      opts.onStickTopChange(nextTop);
    }
  }

  function recomputeCaveInsets(): void {
    const hudRect = opts.refs.hudEl.getBoundingClientRect();
    const invRect = opts.refs.invStripEl.getBoundingClientRect();
    caveTopInset = Math.ceil((hudRect.height > 0 ? hudRect.bottom : 104) + 8);
    caveBottomInset = Math.ceil((invRect.height > 0 ? Math.max(0, viewH - invRect.top) : 48) + 8);
    if (opts.isInCave()) {
      applyStickTop(`${caveTopInset}px`);
    } else {
      applyStickTop('72px');
    }
  }

  function scheduleInsetRecompute(): void {
    if (rafMeasureId !== null) cancelAnimationFrame(rafMeasureId);
    // Defer one frame so Svelte has flushed .in-cave / minimap / banner layout
    rafMeasureId = requestAnimationFrame(() => {
      rafMeasureId = null;
      recomputeCaveInsets();
    });
  }

  function attach(): () => void {
    const VIEWPORT_CONTENT = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
    const viewportMeta = document.querySelector('meta[name="viewport"]');

    const handleViewportChange = (): void => {
      syncCanvasSize();
      scheduleInsetRecompute();
      if (
        !opts.isUiBlocked() &&
        window.visualViewport &&
        window.visualViewport.scale > 1.03 &&
        viewportMeta &&
        !scaleResetTimer
      ) {
        scaleResetTimer = setTimeout(() => {
          scaleResetTimer = null;
          if (!opts.isUiBlocked() && window.visualViewport && window.visualViewport.scale > 1.03) {
            viewportMeta.setAttribute('content', `${VIEWPORT_CONTENT}, minimum-scale=1.0`);
            window.scrollTo(0, 0);
            innerResetTimer = setTimeout(() => {
              innerResetTimer = null;
              viewportMeta.setAttribute('content', VIEWPORT_CONTENT);
            }, 60);
          }
        }, 400);
      }
    };

    const preventGesture = (e: Event): void => e.preventDefault();
    const onTouchMove = (e: TouchEvent): void => {
      if (opts.isUiBlocked()) return;
      const target = e.target as HTMLElement | null;
      // Allow single-finger horizontal scrolling on the inventory strip; block canvas scroll/pinch
      const inScrollStrip = Boolean(target?.closest?.('.inv-strip'));
      if ((e.touches && e.touches.length > 1) || !inScrollStrip) {
        e.preventDefault();
      }
    };

    const onVisChange = (): void => {
      if (document.visibilityState === 'hidden') {
        opts.onVisibilityHidden();
      } else {
        opts.onVisibilityVisible();
      }
    };

    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('orientationchange', handleViewportChange);
    window.visualViewport?.addEventListener('resize', handleViewportChange);
    window.visualViewport?.addEventListener('scroll', handleViewportChange);
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', opts.onPageHide);
    window.addEventListener('beforeunload', opts.onPageHide);

    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        syncCanvasSize();
        recomputeCaveInsets();
      });
      ro.observe(opts.refs.canvas);
      ro.observe(opts.refs.hudEl);
      ro.observe(opts.refs.invStripEl);
    }

    syncCanvasSize();
    recomputeCaveInsets();

    return () => {
      if (rafMeasureId !== null) {
        cancelAnimationFrame(rafMeasureId);
        rafMeasureId = null;
      }
      if (scaleResetTimer !== null) {
        clearTimeout(scaleResetTimer);
        scaleResetTimer = null;
      }
      if (innerResetTimer !== null) {
        clearTimeout(innerResetTimer);
        innerResetTimer = null;
      }
      ro?.disconnect();
      ro = null;
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('orientationchange', handleViewportChange);
      window.visualViewport?.removeEventListener('resize', handleViewportChange);
      window.visualViewport?.removeEventListener('scroll', handleViewportChange);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', opts.onPageHide);
      window.removeEventListener('beforeunload', opts.onPageHide);
    };
  }

  return {
    attach,
    syncCanvasSize,
    recomputeCaveInsets,
    scheduleInsetRecompute,
    getSize: () => ({ width: viewW, height: viewH }),
    getCaveInsets: (): SafeInsets => ({ top: caveTopInset, bottom: caveBottomInset })
  };
}
