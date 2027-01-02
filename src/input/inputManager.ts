/**
 * Unified mobile-first multi-touch input manager.
 * Uses native { passive: false } Touch Events on gameplay controls & canvas so
 * iOS Safari cannot intercept simultaneous thumbstick + Jump taps as pinch or
 * double-tap zoom. Keeps guarded Pointer Events for mouse/pen + full keyboard.
 */

import type { DashVisualState, InputCallbacks, InputSnapshot, TouchConfig } from '../core/types.ts';

interface ClassListLike {
  add: (...names: string[]) => void;
  remove: (...names: string[]) => void;
  toggle: (name: string, force?: boolean) => boolean;
  contains: (name: string) => boolean;
}

interface StyleLike {
  left: string;
  top: string;
  transform: string;
  setProperty: (k: string, v: string) => void;
}

interface EventLike {
  preventDefault: () => void;
  pointerType?: string;
  pointerId?: number;
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  clientX?: number;
  clientY?: number;
  touches?: ArrayLike<{ identifier: number; clientX: number; clientY: number }>;
  changedTouches?: ArrayLike<{ identifier: number; clientX: number; clientY: number }>;
  target?: { tagName?: string; blur?: () => void } | null;
  code?: string;
  repeat?: boolean;
}

export interface ElementLike {
  style: StyleLike;
  classList: ClassListLike;
  offsetWidth?: number;
  setPointerCapture?: (id: number) => void;
  querySelector?: (sel: string) => ElementLike | null;
  addEventListener: (
    type: string,
    fn: (e: EventLike) => void,
    options?: AddEventListenerOptions | boolean
  ) => void;
  removeEventListener: (
    type: string,
    fn: (e: EventLike) => void,
    options?: EventListenerOptions | boolean
  ) => void;
}

export interface InputManagerOptions {
  stickRingEl?: ElementLike | null;
  touchConfig?: Partial<TouchConfig>;
  getDashState?: () => Partial<DashVisualState> | null | undefined;
  isGameplayInputActive?: () => boolean;
  nowFn?: () => number;
}

export interface InputManager {
  readInput: () => Required<InputSnapshot>;
  clearQueued: () => void;
  releaseAll: () => void;
  triggerAction: () => void;
  triggerPulse: () => void;
  setCallbacks: (cbs: InputCallbacks) => void;
  setConfig: (next: Partial<TouchConfig>) => TouchConfig;
  getConfig: () => TouchConfig;
  setDashStateProvider: (fn: (() => Partial<DashVisualState> | null | undefined) | null) => void;
  syncDashVisuals: (dashState?: DashVisualState) => void;
  destroy: () => void;
}

export const DEFAULT_TOUCH_CONFIG: TouchConfig = {
  overdriveEnabled: true,
  overdriveRadius: 82, // CSS px, clamped [58, 130]
  bounceEnabled: true,
  bounceWindowMs: 260, // ms, clamped [120, 450]
  bounceMaxDist: 72 // CSS px max lift->re-touch distance
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function normalizeTouchConfig(raw: Partial<Record<keyof TouchConfig, unknown>> = {}): TouchConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    overdriveEnabled:
      typeof src.overdriveEnabled === 'boolean'
        ? src.overdriveEnabled
        : DEFAULT_TOUCH_CONFIG.overdriveEnabled,
    overdriveRadius: Math.round(
      clampNumber(src.overdriveRadius, 58, 130, DEFAULT_TOUCH_CONFIG.overdriveRadius)
    ),
    bounceEnabled:
      typeof src.bounceEnabled === 'boolean' ? src.bounceEnabled : DEFAULT_TOUCH_CONFIG.bounceEnabled,
    bounceWindowMs: Math.round(
      clampNumber(src.bounceWindowMs, 120, 450, DEFAULT_TOUCH_CONFIG.bounceWindowMs)
    ),
    bounceMaxDist: Math.round(clampNumber(src.bounceMaxDist, 36, 140, DEFAULT_TOUCH_CONFIG.bounceMaxDist))
  };
}

export function createInputManager(
  stickZoneEl: ElementLike | null,
  stickBaseEl: ElementLike | null,
  stickKnobEl: ElementLike | null,
  jumpBtnEl: ElementLike | null,
  actionBtnEl: ElementLike | null,
  canvasEl: ElementLike | null,
  options: InputManagerOptions = {}
): InputManager {
  const stickRingEl = options?.stickRingEl ?? stickBaseEl?.querySelector?.('#stick-ring') ?? null;
  let config = normalizeTouchConfig(options?.touchConfig);
  let dashStateProvider: (() => Partial<DashVisualState> | null | undefined) | null =
    typeof options?.getDashState === 'function' ? options.getDashState : null;
  const isGameplayInputActive = options?.isGameplayInputActive ?? (() => true);
  const getNow =
    options?.nowFn ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const cleanups: Array<() => void> = [];
  let actionPressTimer: ReturnType<typeof setTimeout> | null = null;

  function listen(
    target: Pick<ElementLike, 'addEventListener' | 'removeEventListener'>,
    type: string,
    fn: (e: EventLike) => void,
    opts?: AddEventListenerOptions | boolean
  ): void {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  }

  const keys = new Set<string>();

  let stickTouchId: number | null = null;
  let stickPointerId: number | null = null;
  let stickActive = false;
  let stickOriginX = 0;
  let stickOriginY = 0;
  let stickVecX = 0;
  let stickVecY = 0;
  let currentDist = 0;
  const maxRadius = 46;

  let jumpTouchId: number | null = null;
  let jumpPointerId: number | null = null;
  let jumpHeldTouch = false;
  let queuedJumpPress = false;
  let queuedJumpRelease = false;
  let queuedAction = false;
  let queuedBounceDirX = 0;
  let queuedBounceDirY = 0;

  let stickStartMs = 0;
  let stickStartX = 0;
  let stickStartY = 0;
  let lastStickClientX = 0;
  let lastStickClientY = 0;
  let activeStickDirX = 0;
  let activeStickDirY = 0;
  let stickMoved = false;
  let stickTriggeredDash = false;

  let lastStickEndMs = 0;
  let lastStickEndX = 0;
  let lastStickEndY = 0;
  let lastStickDirX = 0;
  let lastStickDirY = 0;
  let lastStickWasTap = false;
  let lastGestureDashMs = 0;

  let ringBurstTimer: ReturnType<typeof setTimeout> | null = null;
  let bounceBurstTimer: ReturnType<typeof setTimeout> | null = null;

  const visualCache: {
    inCave: boolean | null;
    blocked: boolean | null;
    cooling: boolean | null;
    ringOff: boolean | null;
    arming: boolean | null;
    stretch: string;
    lastOverdriveReady: boolean | null;
  } = {
    inCave: null,
    blocked: null,
    cooling: null,
    ringOff: null,
    arming: null,
    stretch: '',
    lastOverdriveReady: null
  };

  const uiCallbacks: InputCallbacks = {
    onCraft: null,
    onMap: null,
    onCancel: null,
    onAnyInput: null,
    onTap: null
  };

  function getDashStateSafe(): DashVisualState {
    if (!dashStateProvider) {
      return { ready: true, cdFrac: 0, inCave: false, blocked: false };
    }
    const raw = dashStateProvider();
    if (!raw || typeof raw !== 'object') {
      return { ready: true, cdFrac: 0, inCave: false, blocked: false };
    }
    return {
      ready: raw.ready !== false,
      cdFrac: Number.isFinite(raw.cdFrac) ? Math.max(0, Math.min(1, raw.cdFrac as number)) : 0,
      inCave: Boolean(raw.inCave),
      blocked: Boolean(raw.blocked)
    };
  }

  function applyRingSizeCss(): void {
    if (stickRingEl?.style) {
      stickRingEl.style.setProperty('--ring-size', `${config.overdriveRadius * 2}px`);
    }
    const ringOff = !config.overdriveEnabled || config.overdriveRadius <= maxRadius;
    if (stickBaseEl?.classList && visualCache.ringOff !== ringOff) {
      visualCache.ringOff = ringOff;
      stickBaseEl.classList.toggle('ring-off', ringOff);
    }
  }

  function toggleClassCached(
    el: ElementLike | null,
    cacheKey: 'inCave' | 'blocked' | 'cooling' | 'ringOff' | 'arming',
    className: string,
    active: boolean
  ): void {
    if (!el?.classList || visualCache[cacheKey] === active) return;
    visualCache[cacheKey] = active;
    el.classList.toggle(className, active);
  }

  function setStretchCss(stretch: number): void {
    if (!stickBaseEl?.style) return;
    const rounded = stretch > 0 ? stretch.toFixed(3) : '0';
    if (visualCache.stretch !== rounded) {
      visualCache.stretch = rounded;
      stickBaseEl.style.setProperty('--stretch', rounded);
    }
  }

  function isOverdriveReady(dashState: DashVisualState, now: number): boolean {
    const overdriveActive =
      config.overdriveEnabled && config.overdriveRadius > maxRadius && !dashState.blocked;
    return overdriveActive && dashState.ready && !queuedJumpPress && now - lastGestureDashMs > 180;
  }

  function syncDashVisuals(dashState: DashVisualState = getDashStateSafe()): void {
    const now = getNow();
    const ringOff = !config.overdriveEnabled || config.overdriveRadius <= maxRadius;
    const overdriveReady = isOverdriveReady(dashState, now);
    const stretch =
      stickActive && overdriveReady && currentDist > maxRadius
        ? Math.min(
            1,
            Math.max(0, (currentDist - maxRadius) / Math.max(1, config.overdriveRadius - maxRadius))
          )
        : 0;

    toggleClassCached(stickBaseEl, 'inCave', 'in-cave', dashState.inCave);
    toggleClassCached(stickBaseEl, 'blocked', 'dash-blocked', dashState.blocked);
    toggleClassCached(stickBaseEl, 'cooling', 'cooling', !dashState.ready);
    toggleClassCached(stickBaseEl, 'ringOff', 'ring-off', ringOff);
    toggleClassCached(stickBaseEl, 'arming', 'arming', stickActive && overdriveReady && stretch > 0.05);
    setStretchCss(stretch);

    if (stickActive && visualCache.lastOverdriveReady !== overdriveReady) {
      visualCache.lastOverdriveReady = overdriveReady;
      const dx = lastStickClientX - stickOriginX;
      const dy = lastStickClientY - stickOriginY;
      const dist = Math.hypot(dx, dy);
      const clampRadius = overdriveReady ? config.overdriveRadius : maxRadius;
      const visualDist = Math.min(dist, clampRadius);
      const nx = dist > 0.01 ? dx / dist : 0;
      const ny = dist > 0.01 ? dy / dist : 0;
      if (stickKnobEl?.style) {
        stickKnobEl.style.transform = `translate(${nx * visualDist}px, ${ny * visualDist}px)`;
      }
    } else if (!stickActive) {
      visualCache.lastOverdriveReady = overdriveReady;
    }
  }

  function triggerBurstVisual(kind: 'ring' | 'bounce'): void {
    if (kind === 'ring' && stickRingEl?.classList) {
      if (ringBurstTimer !== null) clearTimeout(ringBurstTimer);
      stickRingEl.classList.remove('burst');
      if (typeof stickRingEl.offsetWidth === 'number') void stickRingEl.offsetWidth;
      stickRingEl.classList.add('burst');
      ringBurstTimer = setTimeout(() => {
        ringBurstTimer = null;
        stickRingEl.classList.remove('burst');
      }, 280);
    } else if (kind === 'bounce' && stickBaseEl?.classList) {
      if (bounceBurstTimer !== null) clearTimeout(bounceBurstTimer);
      stickBaseEl.classList.remove('bounce-burst');
      if (typeof stickBaseEl.offsetWidth === 'number') void stickBaseEl.offsetWidth;
      stickBaseEl.classList.add('bounce-burst');
      bounceBurstTimer = setTimeout(() => {
        bounceBurstTimer = null;
        stickBaseEl.classList.remove('bounce-burst');
      }, 280);
    }
  }

  function updateStickVisual(
    active: boolean,
    dx = 0,
    dy = 0,
    stretch = 0,
    dashState: DashVisualState = getDashStateSafe()
  ): void {
    if (!stickBaseEl || !stickKnobEl) return;
    if (!active) {
      stickBaseEl.classList.remove('active');
      stickBaseEl.style.left = '';
      stickBaseEl.style.top = '';
      stickKnobEl.style.transform = 'translate(0px, 0px)';
      toggleClassCached(stickBaseEl, 'arming', 'arming', false);
      setStretchCss(0);
      return;
    }
    stickBaseEl.classList.add('active');
    stickBaseEl.style.left = `${stickOriginX}px`;
    stickBaseEl.style.top = `${stickOriginY}px`;
    stickKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    syncDashVisuals(dashState);
    if (stretch > 0) setStretchCss(stretch);
  }

  function applyStickCurve(vx: number, vy: number): { x: number; y: number } {
    const mag = Math.hypot(vx, vy);
    if (mag <= 0.08) return { x: 0, y: 0 };
    const scaled = Math.min(1, (mag - 0.08) / 0.5);
    return { x: (vx / mag) * scaled, y: (vy / mag) * scaled };
  }

  function startStick(clientX: number, clientY: number): void {
    const now = getNow();
    stickActive = true;
    stickOriginX = clientX;
    stickOriginY = clientY;
    stickStartX = clientX;
    stickStartY = clientY;
    lastStickClientX = clientX;
    lastStickClientY = clientY;
    stickStartMs = now;
    stickMoved = false;
    stickTriggeredDash = false;
    activeStickDirX = 0;
    activeStickDirY = 0;
    stickVecX = 0;
    stickVecY = 0;
    currentDist = 0;

    const dashState = getDashStateSafe();
    if (
      config.bounceEnabled &&
      config.bounceWindowMs > 0 &&
      dashState.ready &&
      !dashState.blocked &&
      !queuedJumpPress &&
      now - lastGestureDashMs > 180 &&
      !lastStickWasTap &&
      lastStickEndMs > 0 &&
      now - lastStickEndMs <= config.bounceWindowMs &&
      Math.hypot(clientX - lastStickEndX, clientY - lastStickEndY) <= config.bounceMaxDist
    ) {
      queuedJumpPress = true;
      queuedBounceDirX = lastStickDirX;
      queuedBounceDirY = lastStickDirY;
      stickTriggeredDash = true;
      lastGestureDashMs = now;
      triggerBurstVisual('bounce');
    }

    updateStickVisual(true, 0, 0, 0, dashState);
  }

  function updateStickPosition(clientX: number, clientY: number): void {
    const now = getNow();
    lastStickClientX = clientX;
    lastStickClientY = clientY;
    if (Math.hypot(clientX - stickStartX, clientY - stickStartY) > 12) {
      stickMoved = true;
    }

    let dx = clientX - stickOriginX;
    let dy = clientY - stickOriginY;
    let dist = Math.hypot(dx, dy);

    const dashState = getDashStateSafe();
    const overdriveActive =
      config.overdriveEnabled && config.overdriveRadius > maxRadius && !dashState.blocked;
    const overdriveReady = isOverdriveReady(dashState, now);

    if (overdriveReady) {
      if (dist >= config.overdriveRadius && dist > 0.01) {
        const nx = dx / dist;
        const ny = dy / dist;
        queuedJumpPress = true;
        queuedBounceDirX = nx;
        queuedBounceDirY = ny;
        stickTriggeredDash = true;
        lastGestureDashMs = now;
        triggerBurstVisual('ring');

        // Re-center origin smoothly behind the thumb so movement continues seamlessly
        const recenterDist = Math.min(maxRadius * 0.92, config.overdriveRadius * 0.65);
        stickOriginX = clientX - nx * recenterDist;
        stickOriginY = clientY - ny * recenterDist;
        dx = clientX - stickOriginX;
        dy = clientY - stickOriginY;
        dist = Math.hypot(dx, dy);
      }
    } else {
      // Pull origin closer than overdriveRadius during cooldown so cooldown expiry never auto-dashes
      const followLimit = overdriveActive
        ? Math.min(maxRadius * 1.25, config.overdriveRadius * 0.78)
        : maxRadius * 1.25;
      if (dist > followLimit && dist > 0.01) {
        const pull = dist - followLimit;
        stickOriginX += (dx / dist) * pull;
        stickOriginY += (dy / dist) * pull;
        dx = clientX - stickOriginX;
        dy = clientY - stickOriginY;
        dist = Math.hypot(dx, dy);
      }
    }

    const clamped = Math.min(dist, maxRadius);
    const nx = dist > 0.01 ? dx / dist : 0;
    const ny = dist > 0.01 ? dy / dist : 0;
    stickVecX = nx * (clamped / maxRadius);
    stickVecY = ny * (clamped / maxRadius);
    if (Math.hypot(stickVecX, stickVecY) >= 0.18) {
      activeStickDirX = nx;
      activeStickDirY = ny;
    }
    currentDist = dist;

    const stretchReady =
      overdriveActive && dashState.ready && !queuedJumpPress && now - lastGestureDashMs > 180;
    const visualClamp = stretchReady ? config.overdriveRadius : maxRadius;
    const visualDist = Math.min(dist, visualClamp);
    const stretch =
      stretchReady && dist > maxRadius
        ? Math.min(1, Math.max(0, (dist - maxRadius) / Math.max(1, config.overdriveRadius - maxRadius)))
        : 0;
    visualCache.lastOverdriveReady = stretchReady;
    updateStickVisual(true, nx * visualDist, ny * visualDist, stretch, dashState);
  }

  function clearStick(
    allowTap = false,
    endX = lastStickClientX,
    endY = lastStickClientY,
    recordBounce = allowTap
  ): void {
    const now = Date.now();
    const wasTap = allowTap && !stickMoved && !stickTriggeredDash && now - stickStartMs < 260;
    if (wasTap) {
      uiCallbacks.onTap?.(endX, endY);
    }

    if (recordBounce && stickMoved) {
      lastStickEndMs = now;
      lastStickEndX = endX;
      lastStickEndY = endY;
      lastStickWasTap = false;
      lastStickDirX = activeStickDirX;
      lastStickDirY = activeStickDirY;
    } else if (recordBounce) {
      lastStickEndMs = now;
      lastStickEndX = endX;
      lastStickEndY = endY;
      lastStickWasTap = true;
      lastStickDirX = 0;
      lastStickDirY = 0;
    } else {
      lastStickEndMs = 0;
      lastStickWasTap = false;
      lastStickDirX = 0;
      lastStickDirY = 0;
    }

    stickTouchId = null;
    stickPointerId = null;
    stickActive = false;
    stickVecX = 0;
    stickVecY = 0;
    activeStickDirX = 0;
    activeStickDirY = 0;
    currentDist = 0;
    stickTriggeredDash = false;
    updateStickVisual(false);
  }

  function clearJump(): void {
    jumpTouchId = null;
    jumpPointerId = null;
    if (jumpHeldTouch) {
      jumpHeldTouch = false;
      queuedJumpRelease = true;
    }
    jumpBtnEl?.classList.remove('pressed');
  }

  function findTouchById(
    touchList: ArrayLike<{ identifier: number; clientX: number; clientY: number }> | undefined,
    id: number | null
  ): { identifier: number; clientX: number; clientY: number } | null {
    if (!touchList || id === null) return null;
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i].identifier === id) return touchList[i];
    }
    return null;
  }

  applyRingSizeCss();
  syncDashVisuals();

  // --- Dedicated { passive: false } Touch Events for iOS Safari ---
  if (canvasEl) {
    const blockCanvasTouch = (e: EventLike): void => {
      e.preventDefault();
    };
    listen(canvasEl, 'touchstart', blockCanvasTouch, { passive: false });
    listen(canvasEl, 'touchmove', blockCanvasTouch, { passive: false });
    listen(canvasEl, 'touchend', blockCanvasTouch, { passive: false });
    listen(canvasEl, 'touchcancel', blockCanvasTouch, { passive: false });
  }

  function blurFocusedButton(): void {
    if (typeof document === 'undefined') return;
    const active = document.activeElement as { tagName?: string; blur?: () => void } | null;
    if (active?.tagName === 'BUTTON') active.blur?.();
  }

  if (stickZoneEl) {
    listen(
      stickZoneEl,
      'touchstart',
      (e) => {
        e.preventDefault();
        blurFocusedButton();
        uiCallbacks.onAnyInput?.();
        if (stickTouchId !== null || stickPointerId !== null) return;
        const touch = e.changedTouches?.[0];
        if (!touch) return;
        stickTouchId = touch.identifier;
        startStick(touch.clientX, touch.clientY);
      },
      { passive: false }
    );

    listen(
      stickZoneEl,
      'touchmove',
      (e) => {
        e.preventDefault();
        if (stickTouchId === null) return;
        const touch = findTouchById(e.touches, stickTouchId);
        if (touch) updateStickPosition(touch.clientX, touch.clientY);
      },
      { passive: false }
    );

    const onStickTouchEnd = (e: EventLike): void => {
      e.preventDefault();
      if (stickTouchId === null) return;
      const ended = findTouchById(e.changedTouches, stickTouchId);
      if (ended || !findTouchById(e.touches, stickTouchId)) {
        clearStick(true, ended?.clientX ?? lastStickClientX, ended?.clientY ?? lastStickClientY, true);
      }
    };
    const onStickTouchCancel = (e: EventLike): void => {
      e.preventDefault();
      if (stickTouchId === null) return;
      const ended = findTouchById(e.changedTouches, stickTouchId);
      if (ended || !findTouchById(e.touches, stickTouchId)) {
        clearStick(false, ended?.clientX ?? lastStickClientX, ended?.clientY ?? lastStickClientY, false);
      }
    };
    listen(stickZoneEl, 'touchend', onStickTouchEnd, { passive: false });
    listen(stickZoneEl, 'touchcancel', onStickTouchCancel, { passive: false });

    // Mouse / pen fallback (primary button only, never collide with active touch)
    listen(stickZoneEl, 'pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (typeof e.button === 'number' && e.button !== 0) return;
      e.preventDefault();
      if (stickPointerId !== null || stickTouchId !== null) return;
      blurFocusedButton();
      uiCallbacks.onAnyInput?.();
      stickPointerId = e.pointerId ?? null;
      try {
        if (stickPointerId !== null) stickZoneEl.setPointerCapture?.(stickPointerId);
      } catch {}
      startStick(e.clientX ?? 0, e.clientY ?? 0);
    });

    listen(stickZoneEl, 'pointermove', (e) => {
      if (e.pointerType === 'touch' || e.pointerId !== stickPointerId) return;
      e.preventDefault();
      updateStickPosition(e.clientX ?? 0, e.clientY ?? 0);
    });

    const onStickPointerUp = (e: EventLike): void => {
      if (e.pointerType === 'touch' || e.pointerId !== stickPointerId) return;
      clearStick(true, e.clientX ?? lastStickClientX, e.clientY ?? lastStickClientY, true);
    };
    const onStickPointerCancel = (e: EventLike): void => {
      if (e.pointerType === 'touch' || e.pointerId !== stickPointerId) return;
      clearStick(false, e.clientX ?? lastStickClientX, e.clientY ?? lastStickClientY, false);
    };
    listen(stickZoneEl, 'pointerup', onStickPointerUp);
    listen(stickZoneEl, 'pointercancel', onStickPointerCancel);
    listen(stickZoneEl, 'lostpointercapture', onStickPointerCancel);
  }

  if (jumpBtnEl) {
    listen(
      jumpBtnEl,
      'touchstart',
      (e) => {
        e.preventDefault();
        blurFocusedButton();
        uiCallbacks.onAnyInput?.();
        if (jumpTouchId !== null || jumpPointerId !== null) return;
        const touch = e.changedTouches?.[0];
        if (!touch) return;
        jumpTouchId = touch.identifier;
        jumpHeldTouch = true;
        queuedJumpPress = true;
        jumpBtnEl.classList.add('pressed');
      },
      { passive: false }
    );

    listen(
      jumpBtnEl,
      'touchmove',
      (e) => {
        e.preventDefault();
      },
      { passive: false }
    );

    const onJumpTouchEnd = (e: EventLike): void => {
      e.preventDefault();
      if (jumpTouchId === null) return;
      if (findTouchById(e.changedTouches, jumpTouchId) || !findTouchById(e.touches, jumpTouchId)) {
        clearJump();
      }
    };
    listen(jumpBtnEl, 'touchend', onJumpTouchEnd, { passive: false });
    listen(jumpBtnEl, 'touchcancel', onJumpTouchEnd, { passive: false });

    // Mouse / pen fallback
    listen(jumpBtnEl, 'pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (typeof e.button === 'number' && e.button !== 0) return;
      e.preventDefault();
      if (jumpPointerId !== null || jumpTouchId !== null) return;
      blurFocusedButton();
      uiCallbacks.onAnyInput?.();
      jumpPointerId = e.pointerId ?? null;
      jumpHeldTouch = true;
      queuedJumpPress = true;
      jumpBtnEl.classList.add('pressed');
      try {
        if (jumpPointerId !== null) jumpBtnEl.setPointerCapture?.(jumpPointerId);
      } catch {}
    });
    const onJumpPointerEnd = (e: EventLike): void => {
      if (e.pointerType === 'touch' || e.pointerId !== jumpPointerId) return;
      clearJump();
    };
    listen(jumpBtnEl, 'pointerup', onJumpPointerEnd);
    listen(jumpBtnEl, 'pointercancel', onJumpPointerEnd);
    listen(jumpBtnEl, 'lostpointercapture', onJumpPointerEnd);
  }

  if (actionBtnEl) {
    const pulseAction = (): void => {
      blurFocusedButton();
      uiCallbacks.onAnyInput?.();
      queuedAction = true;
      actionBtnEl.classList.add('pressed');
      if (actionPressTimer !== null) clearTimeout(actionPressTimer);
      actionPressTimer = setTimeout(() => {
        actionPressTimer = null;
        actionBtnEl.classList.remove('pressed');
      }, 120);
    };

    listen(
      actionBtnEl,
      'touchstart',
      (e) => {
        e.preventDefault();
        pulseAction();
      },
      { passive: false }
    );
    listen(actionBtnEl, 'touchend', (e) => e.preventDefault(), { passive: false });
    listen(actionBtnEl, 'touchcancel', (e) => e.preventDefault(), { passive: false });

    listen(actionBtnEl, 'pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (typeof e.button === 'number' && e.button !== 0) return;
      e.preventDefault();
      pulseAction();
    });
  }

  const onWindowTouchEnd = (e: EventLike): void => {
    if (
      stickTouchId !== null &&
      (findTouchById(e.changedTouches, stickTouchId) || !findTouchById(e.touches, stickTouchId))
    ) {
      clearStick(false, lastStickClientX, lastStickClientY, false);
    }
    if (
      jumpTouchId !== null &&
      (findTouchById(e.changedTouches, jumpTouchId) || !findTouchById(e.touches, jumpTouchId))
    ) {
      clearJump();
    }
  };

  const onWindowPointerEnd = (e: EventLike): void => {
    if (e.pointerType === 'touch') return;
    if (e.pointerId === stickPointerId)
      clearStick(false, e.clientX ?? lastStickClientX, e.clientY ?? lastStickClientY, false);
    if (e.pointerId === jumpPointerId) clearJump();
  };

  const isJumpHeldNow = (): boolean =>
    jumpHeldTouch || keys.has('Space') || keys.has('KeyZ') || keys.has('ShiftLeft') || keys.has('ShiftRight');

  // Keyboard support for desktop testing & play
  const onKeyDown = (e: EventLike): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const code = e.code;
    if (!code) return;

    if (code === 'Escape') {
      if (!e.repeat) uiCallbacks.onCancel?.();
      return;
    }

    // Preserve native Space/Enter activation on focused buttons, and ignore all gameplay keys while modals/title own input
    if (tag === 'BUTTON' && (code === 'Space' || code === 'Enter')) return;
    if (!isGameplayInputActive()) return;
    if (tag === 'BUTTON') e.target?.blur?.();

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    uiCallbacks.onAnyInput?.();
    keys.add(code);

    if (code === 'Space' || code === 'KeyZ' || code === 'ShiftLeft' || code === 'ShiftRight') {
      queuedJumpPress = true;
    } else if (code === 'KeyE' || code === 'KeyF' || code === 'Enter') {
      queuedAction = true;
    } else if (code === 'KeyC' || code === 'KeyB') {
      uiCallbacks.onCraft?.();
    } else if (code === 'KeyM') {
      uiCallbacks.onMap?.();
    } else if (code === 'KeyJ') {
      uiCallbacks.onJournal?.();
    }
  };

  const onKeyUp = (e: EventLike): void => {
    const code = e.code;
    if (!code) return;
    const wasJumpHeld = isJumpHeldNow();
    keys.delete(code);
    if (wasJumpHeld && !isJumpHeldNow()) {
      queuedJumpRelease = true;
    }
  };

  const onBlur = (): void => {
    releaseAll();
  };

  const win = window as unknown as {
    addEventListener: (
      type: string,
      fn: (e: EventLike) => void,
      options?: AddEventListenerOptions | boolean
    ) => void;
    removeEventListener: (
      type: string,
      fn: (e: EventLike) => void,
      options?: EventListenerOptions | boolean
    ) => void;
  };
  listen(win, 'keydown', onKeyDown);
  listen(win, 'keyup', onKeyUp);
  listen(win, 'touchend', onWindowTouchEnd, { passive: true });
  listen(win, 'touchcancel', onWindowTouchEnd, { passive: true });
  listen(win, 'pointerup', onWindowPointerEnd);
  listen(win, 'pointercancel', onWindowPointerEnd);
  listen(win, 'blur', onBlur);

  function readInput(): Required<InputSnapshot> {
    let kx = 0;
    let ky = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) kx -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) kx += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) ky -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) ky += 1;
    if (kx !== 0 && ky !== 0) {
      const inv = 1 / Math.SQRT2;
      kx *= inv;
      ky *= inv;
    }

    const stick = applyStickCurve(stickVecX, stickVecY);
    const hasStick = stick.x !== 0 || stick.y !== 0;
    let moveX = hasStick ? stick.x : kx;
    let moveY = hasStick ? stick.y : ky;
    if (queuedJumpPress && moveX === 0 && moveY === 0 && (queuedBounceDirX !== 0 || queuedBounceDirY !== 0)) {
      moveX = queuedBounceDirX;
      moveY = queuedBounceDirY;
    }
    const jumpHeld =
      jumpHeldTouch ||
      keys.has('Space') ||
      keys.has('KeyZ') ||
      keys.has('ShiftLeft') ||
      keys.has('ShiftRight');

    const snapshot: Required<InputSnapshot> = {
      moveX,
      moveY,
      jumpHeld,
      jumpPressed: queuedJumpPress,
      jumpReleased: queuedJumpRelease,
      pulseHeld: jumpHeld,
      pulsePressed: queuedJumpPress,
      actionPressed: queuedAction
    };

    queuedJumpPress = false;
    queuedJumpRelease = false;
    queuedAction = false;
    queuedBounceDirX = 0;
    queuedBounceDirY = 0;
    return snapshot;
  }

  function clearQueued(): void {
    queuedJumpPress = false;
    queuedJumpRelease = false;
    queuedAction = false;
    queuedBounceDirX = 0;
    queuedBounceDirY = 0;
  }

  function releaseAll(): void {
    keys.clear();
    clearStick(false, lastStickClientX, lastStickClientY, false);
    clearJump();
    clearQueued();
  }

  return {
    readInput,
    clearQueued,
    releaseAll,
    triggerAction: () => {
      queuedAction = true;
    },
    triggerPulse: () => {
      queuedJumpPress = true;
    },
    setCallbacks: (cbs: InputCallbacks) => {
      Object.assign(uiCallbacks, cbs);
    },
    setConfig: (next: Partial<TouchConfig>) => {
      config = normalizeTouchConfig({ ...config, ...(next && typeof next === 'object' ? next : {}) });
      applyRingSizeCss();
      syncDashVisuals();
      return { ...config };
    },
    getConfig: () => ({ ...config }),
    setDashStateProvider: (fn: (() => Partial<DashVisualState> | null | undefined) | null) => {
      dashStateProvider = typeof fn === 'function' ? fn : null;
      syncDashVisuals();
    },
    syncDashVisuals: (dashState?: DashVisualState) => syncDashVisuals(dashState),
    destroy: () => {
      if (ringBurstTimer !== null) {
        clearTimeout(ringBurstTimer);
        ringBurstTimer = null;
      }
      if (bounceBurstTimer !== null) {
        clearTimeout(bounceBurstTimer);
        bounceBurstTimer = null;
      }
      if (actionPressTimer !== null) {
        clearTimeout(actionPressTimer);
        actionPressTimer = null;
      }
      for (const cleanup of cleanups) cleanup();
      cleanups.length = 0;
    }
  };
}
