/**
 * Unified mobile-first multi-touch Pointer Events + keyboard input manager.
 * Provides edge-triggered flags safe for fixed-timestep consumption so taps
 * are never dropped on 90/120Hz phones.
 */

export function createInputManager(stickZoneEl, stickBaseEl, stickKnobEl, jumpBtnEl, actionBtnEl) {
  const keys = new Set();

  let stickPointerId = null;
  let stickOriginX = 0;
  let stickOriginY = 0;
  let stickVecX = 0;
  let stickVecY = 0;
  const maxRadius = 46;

  let jumpHeldTouch = false;
  let jumpPointerId = null;
  let queuedJumpPress = false;
  let queuedJumpRelease = false;
  let queuedAction = false;

  const uiCallbacks = {
    onCraft: null,
    onMap: null,
    onCancel: null,
    onAnyInput: null
  };

  function updateStickVisual(active, dx = 0, dy = 0) {
    if (!stickBaseEl || !stickKnobEl) return;
    if (!active) {
      stickBaseEl.classList.remove('active');
      stickKnobEl.style.transform = 'translate(0px, 0px)';
      return;
    }
    stickBaseEl.classList.add('active');
    stickBaseEl.style.left = `${stickOriginX}px`;
    stickBaseEl.style.top = `${stickOriginY}px`;
    stickKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  // Left-side floating virtual thumbstick
  if (stickZoneEl) {
    stickZoneEl.addEventListener('pointerdown', (e) => {
      if (stickPointerId !== null) return;
      uiCallbacks.onAnyInput?.();
      stickPointerId = e.pointerId;
      stickOriginX = e.clientX;
      stickOriginY = e.clientY;
      stickVecX = 0;
      stickVecY = 0;
      try { stickZoneEl.setPointerCapture(e.pointerId); } catch {}
      updateStickVisual(true, 0, 0);
    });

    stickZoneEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickPointerId) return;
      const dx = e.clientX - stickOriginX;
      const dy = e.clientY - stickOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const nx = dist > 0.01 ? dx / dist : 0;
      const ny = dist > 0.01 ? dy / dist : 0;
      stickVecX = nx * (clamped / maxRadius);
      stickVecY = ny * (clamped / maxRadius);
      updateStickVisual(true, nx * clamped, ny * clamped);
    });

    const releaseStick = (e) => {
      if (e.pointerId !== stickPointerId) return;
      stickPointerId = null;
      stickVecX = 0;
      stickVecY = 0;
      updateStickVisual(false);
    };
    stickZoneEl.addEventListener('pointerup', releaseStick);
    stickZoneEl.addEventListener('pointercancel', releaseStick);
  }

  // Jump / Glide button (dungeon)
  if (jumpBtnEl) {
    jumpBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      uiCallbacks.onAnyInput?.();
      jumpPointerId = e.pointerId;
      jumpHeldTouch = true;
      queuedJumpPress = true;
      jumpBtnEl.classList.add('pressed');
      try { jumpBtnEl.setPointerCapture(e.pointerId); } catch {}
    });
    const releaseJump = (e) => {
      if (jumpPointerId !== null && e.pointerId !== jumpPointerId) return;
      jumpPointerId = null;
      if (jumpHeldTouch) {
        jumpHeldTouch = false;
        queuedJumpRelease = true;
      }
      jumpBtnEl.classList.remove('pressed');
    };
    jumpBtnEl.addEventListener('pointerup', releaseJump);
    jumpBtnEl.addEventListener('pointercancel', releaseJump);
  }

  // Contextual Action button
  if (actionBtnEl) {
    actionBtnEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      uiCallbacks.onAnyInput?.();
      queuedAction = true;
      actionBtnEl.classList.add('pressed');
      setTimeout(() => actionBtnEl.classList.remove('pressed'), 120);
    });
  }

  // Keyboard support for desktop testing & play
  const onKeyDown = (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    uiCallbacks.onAnyInput?.();
    keys.add(code);

    if (code === 'Space' || code === 'KeyZ') {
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
    if (code === 'Space' || code === 'KeyZ') {
      queuedJumpRelease = true;
    }
  };

  const onBlur = () => {
    keys.clear();
    stickPointerId = null;
    stickVecX = 0;
    stickVecY = 0;
    jumpHeldTouch = false;
    updateStickVisual(false);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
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

    const moveX = Math.abs(stickVecX) > 0.05 ? stickVecX : kx;
    const moveY = Math.abs(stickVecY) > 0.05 ? stickVecY : ky;
    const jumpHeld = jumpHeldTouch || keys.has('Space') || keys.has('KeyZ');

    const snapshot = {
      moveX,
      moveY,
      jumpHeld,
      jumpPressed: queuedJumpPress,
      jumpReleased: queuedJumpRelease,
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
    setCallbacks: (cbs) => Object.assign(uiCallbacks, cbs),
    destroy: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    }
  };
}
