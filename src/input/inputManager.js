/**
 * Unified mobile-first multi-touch input manager.
 * Uses native { passive: false } Touch Events on gameplay controls & canvas so
 * iOS Safari cannot intercept simultaneous thumbstick + Jump taps as pinch or
 * double-tap zoom. Keeps guarded Pointer Events for mouse/pen + full keyboard.
 */

export function createInputManager(stickZoneEl, stickBaseEl, stickKnobEl, jumpBtnEl, actionBtnEl, canvasEl) {
  const keys = new Set();

  let stickTouchId = null;
  let stickPointerId = null;
  let stickOriginX = 0;
  let stickOriginY = 0;
  let stickVecX = 0;
  let stickVecY = 0;
  const maxRadius = 46;

  let jumpTouchId = null;
  let jumpPointerId = null;
  let jumpHeldTouch = false;
  let queuedJumpPress = false;
  let queuedJumpRelease = false;
  let queuedAction = false;

  let stickStartMs = 0;
  let stickStartX = 0;
  let stickStartY = 0;
  let stickMoved = false;

  const uiCallbacks = {
    onCraft: null,
    onMap: null,
    onCancel: null,
    onAnyInput: null,
    onTap: null
  };

  function updateStickVisual(active, dx = 0, dy = 0) {
    if (!stickBaseEl || !stickKnobEl) return;
    if (!active) {
      stickBaseEl.classList.remove('active');
      stickBaseEl.style.left = '';
      stickBaseEl.style.top = '';
      stickKnobEl.style.transform = 'translate(0px, 0px)';
      return;
    }
    stickBaseEl.classList.add('active');
    stickBaseEl.style.left = `${stickOriginX}px`;
    stickBaseEl.style.top = `${stickOriginY}px`;
    stickKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function applyStickCurve(rawVal) {
    const abs = Math.abs(rawVal);
    if (abs <= 0.08) return 0;
    const scaled = Math.min(1, (abs - 0.08) / 0.5);
    return Math.sign(rawVal) * scaled;
  }

  function updateStickPosition(clientX, clientY) {
    if (Math.hypot(clientX - stickStartX, clientY - stickStartY) > 12) {
      stickMoved = true;
    }
    let dx = clientX - stickOriginX;
    let dy = clientY - stickOriginY;
    let dist = Math.hypot(dx, dy);

    // Dynamic origin follow so rapid reversals stay instant
    const followLimit = maxRadius * 1.25;
    if (dist > followLimit && dist > 0.01) {
      const pull = dist - followLimit;
      stickOriginX += (dx / dist) * pull;
      stickOriginY += (dy / dist) * pull;
      dx = clientX - stickOriginX;
      dy = clientY - stickOriginY;
      dist = Math.hypot(dx, dy);
    }

    const clamped = Math.min(dist, maxRadius);
    const nx = dist > 0.01 ? dx / dist : 0;
    const ny = dist > 0.01 ? dy / dist : 0;
    stickVecX = nx * (clamped / maxRadius);
    stickVecY = ny * (clamped / maxRadius);
    updateStickVisual(true, nx * clamped, ny * clamped);
  }

  function clearStick(allowTap = false, endX = stickStartX, endY = stickStartY) {
    if (allowTap && !stickMoved && Date.now() - stickStartMs < 260) {
      uiCallbacks.onTap?.(endX, endY);
    }
    stickTouchId = null;
    stickPointerId = null;
    stickVecX = 0;
    stickVecY = 0;
    updateStickVisual(false);
  }

  function clearJump() {
    jumpTouchId = null;
    jumpPointerId = null;
    if (jumpHeldTouch) {
      jumpHeldTouch = false;
      queuedJumpRelease = true;
    }
    jumpBtnEl?.classList.remove('pressed');
  }

  function findTouchById(touchList, id) {
    if (!touchList || id === null) return null;
    for (let i = 0; i < touchList.length; i++) {
      if (touchList[i].identifier === id) return touchList[i];
    }
    return null;
  }

  // --- Dedicated { passive: false } Touch Events for iOS Safari ---
  if (canvasEl) {
    const blockCanvasTouch = (e) => {
      e.preventDefault();
    };
    canvasEl.addEventListener('touchstart', blockCanvasTouch, { passive: false });
    canvasEl.addEventListener('touchmove', blockCanvasTouch, { passive: false });
    canvasEl.addEventListener('touchend', blockCanvasTouch, { passive: false });
    canvasEl.addEventListener('touchcancel', blockCanvasTouch, { passive: false });
  }

  if (stickZoneEl) {
    stickZoneEl.addEventListener('touchstart', (e) => {
      e.preventDefault();
      uiCallbacks.onAnyInput?.();
      if (stickTouchId !== null) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      stickTouchId = touch.identifier;
      stickOriginX = touch.clientX;
      stickOriginY = touch.clientY;
      stickStartX = touch.clientX;
      stickStartY = touch.clientY;
      stickStartMs = Date.now();
      stickMoved = false;
      stickVecX = 0;
      stickVecY = 0;
      updateStickVisual(true, 0, 0);
    }, { passive: false });

    stickZoneEl.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (stickTouchId === null) return;
      const touch = findTouchById(e.touches, stickTouchId);
      if (touch) updateStickPosition(touch.clientX, touch.clientY);
    }, { passive: false });

    const onStickTouchEnd = (e) => {
      e.preventDefault();
      if (stickTouchId === null) return;
      const ended = findTouchById(e.changedTouches, stickTouchId);
      if (ended || !findTouchById(e.touches, stickTouchId)) {
        clearStick(true, ended?.clientX ?? stickStartX, ended?.clientY ?? stickStartY);
      }
    };
    stickZoneEl.addEventListener('touchend', onStickTouchEnd, { passive: false });
    stickZoneEl.addEventListener('touchcancel', onStickTouchEnd, { passive: false });

    // Mouse / pen fallback (skip touch so it never double-fires)
    stickZoneEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      if (stickPointerId !== null) return;
      uiCallbacks.onAnyInput?.();
      stickPointerId = e.pointerId;
      stickOriginX = e.clientX;
      stickOriginY = e.clientY;
      stickStartX = e.clientX;
      stickStartY = e.clientY;
      stickStartMs = Date.now();
      stickMoved = false;
      stickVecX = 0;
      stickVecY = 0;
      try { stickZoneEl.setPointerCapture(e.pointerId); } catch {}
      updateStickVisual(true, 0, 0);
    });

    stickZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || e.pointerId !== stickPointerId) return;
      e.preventDefault();
      updateStickPosition(e.clientX, e.clientY);
    });

    const onStickPointerEnd = (e) => {
      if (e.pointerType === 'touch' || e.pointerId !== stickPointerId) return;
      clearStick(true, e.clientX, e.clientY);
    };
    stickZoneEl.addEventListener('pointerup', onStickPointerEnd);
    stickZoneEl.addEventListener('pointercancel', onStickPointerEnd);
    stickZoneEl.addEventListener('lostpointercapture', onStickPointerEnd);
  }

  if (jumpBtnEl) {
    jumpBtnEl.addEventListener('touchstart', (e) => {
      e.preventDefault();
      uiCallbacks.onAnyInput?.();
      const touch = e.changedTouches[0];
      if (!touch) return;
      jumpTouchId = touch.identifier;
      jumpHeldTouch = true;
      queuedJumpPress = true;
      jumpBtnEl.classList.add('pressed');
    }, { passive: false });

    jumpBtnEl.addEventListener('touchmove', (e) => {
      e.preventDefault();
    }, { passive: false });

    const onJumpTouchEnd = (e) => {
      e.preventDefault();
      if (jumpTouchId === null) return;
      if (findTouchById(e.changedTouches, jumpTouchId) || !findTouchById(e.touches, jumpTouchId)) {
        clearJump();
      }
    };
    jumpBtnEl.addEventListener('touchend', onJumpTouchEnd, { passive: false });
    jumpBtnEl.addEventListener('touchcancel', onJumpTouchEnd, { passive: false });

    // Mouse / pen fallback
    jumpBtnEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      uiCallbacks.onAnyInput?.();
      jumpPointerId = e.pointerId;
      jumpHeldTouch = true;
      queuedJumpPress = true;
      jumpBtnEl.classList.add('pressed');
      try { jumpBtnEl.setPointerCapture(e.pointerId); } catch {}
    });
    const onJumpPointerEnd = (e) => {
      if (e.pointerType === 'touch' || (jumpPointerId !== null && e.pointerId !== jumpPointerId)) return;
      clearJump();
    };
    jumpBtnEl.addEventListener('pointerup', onJumpPointerEnd);
    jumpBtnEl.addEventListener('pointercancel', onJumpPointerEnd);
    jumpBtnEl.addEventListener('lostpointercapture', onJumpPointerEnd);
  }

  if (actionBtnEl) {
    const pulseAction = () => {
      uiCallbacks.onAnyInput?.();
      queuedAction = true;
      actionBtnEl.classList.add('pressed');
      setTimeout(() => actionBtnEl.classList.remove('pressed'), 120);
    };

    actionBtnEl.addEventListener('touchstart', (e) => {
      e.preventDefault();
      pulseAction();
    }, { passive: false });
    actionBtnEl.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
    actionBtnEl.addEventListener('touchcancel', (e) => e.preventDefault(), { passive: false });

    actionBtnEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      e.preventDefault();
      pulseAction();
    });
  }

  const onWindowTouchEnd = (e) => {
    if (stickTouchId !== null && (findTouchById(e.changedTouches, stickTouchId) || !findTouchById(e.touches, stickTouchId))) {
      clearStick(false);
    }
    if (jumpTouchId !== null && (findTouchById(e.changedTouches, jumpTouchId) || !findTouchById(e.touches, jumpTouchId))) {
      clearJump();
    }
  };

  const onWindowPointerEnd = (e) => {
    if (e.pointerType === 'touch') return;
    if (e.pointerId === stickPointerId) clearStick(false);
    if (e.pointerId === jumpPointerId) clearJump();
  };

  // Keyboard support for desktop testing & play
  const onKeyDown = (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const code = e.code;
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
    } else if (code === 'Escape') {
      uiCallbacks.onCancel?.();
    }
  };

  const onKeyUp = (e) => {
    const code = e.code;
    keys.delete(code);
    if (code === 'Space' || code === 'KeyZ' || code === 'ShiftLeft' || code === 'ShiftRight') {
      queuedJumpRelease = true;
    }
  };

  const onBlur = () => {
    keys.clear();
    clearStick();
    clearJump();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('touchend', onWindowTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onWindowTouchEnd, { passive: true });
  window.addEventListener('pointerup', onWindowPointerEnd);
  window.addEventListener('pointercancel', onWindowPointerEnd);
  window.addEventListener('blur', onBlur);

  function readInput() {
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

    const curvedStickX = applyStickCurve(stickVecX);
    const curvedStickY = Math.abs(stickVecY) > 0.08 ? stickVecY : 0;
    const moveX = curvedStickX !== 0 ? curvedStickX : kx;
    const moveY = curvedStickY !== 0 ? curvedStickY : ky;
    const jumpHeld = jumpHeldTouch || keys.has('Space') || keys.has('KeyZ') || keys.has('ShiftLeft') || keys.has('ShiftRight');

    const snapshot = {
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
    return snapshot;
  }

  return {
    readInput,
    triggerAction: () => { queuedAction = true; },
    triggerPulse: () => { queuedJumpPress = true; },
    setCallbacks: (cbs) => Object.assign(uiCallbacks, cbs),
    destroy: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('touchend', onWindowTouchEnd);
      window.removeEventListener('touchcancel', onWindowTouchEnd);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      window.removeEventListener('blur', onBlur);
    }
  };
}
