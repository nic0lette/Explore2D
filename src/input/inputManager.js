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
    // Ramp smoothly to full speed by 0.58 deflection for crisp mobile platforming
    const scaled = Math.min(1, (abs - 0.08) / 0.5);
    return Math.sign(rawVal) * scaled;
  }

  const releaseStick = (e) => {
    if (stickPointerId === null) return;
    if (e && e.pointerId !== undefined && e.pointerId !== stickPointerId) return;
    stickPointerId = null;
    stickVecX = 0;
    stickVecY = 0;
    updateStickVisual(false);
  };

  // Left-side floating virtual thumbstick
  if (stickZoneEl) {
    stickZoneEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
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
      e.preventDefault();
      let dx = e.clientX - stickOriginX;
      let dy = e.clientY - stickOriginY;
      let dist = Math.hypot(dx, dy);

      // Dynamic stick-origin follow so rapid left<->right reversals stay instant
      const followLimit = maxRadius * 1.25;
      if (dist > followLimit && dist > 0.01) {
        const pull = dist - followLimit;
        stickOriginX += (dx / dist) * pull;
        stickOriginY += (dy / dist) * pull;
        dx = e.clientX - stickOriginX;
        dy = e.clientY - stickOriginY;
        dist = Math.hypot(dx, dy);
      }

      const clamped = Math.min(dist, maxRadius);
      const nx = dist > 0.01 ? dx / dist : 0;
      const ny = dist > 0.01 ? dy / dist : 0;
      stickVecX = nx * (clamped / maxRadius);
      stickVecY = ny * (clamped / maxRadius);
      updateStickVisual(true, nx * clamped, ny * clamped);
    });

    stickZoneEl.addEventListener('pointerup', releaseStick);
    stickZoneEl.addEventListener('pointercancel', releaseStick);
    stickZoneEl.addEventListener('lostpointercapture', releaseStick);
  }

  const releaseJump = (e) => {
    if (jumpPointerId !== null && e && e.pointerId !== undefined && e.pointerId !== jumpPointerId) return;
    jumpPointerId = null;
    if (jumpHeldTouch) {
      jumpHeldTouch = false;
      queuedJumpRelease = true;
    }
    jumpBtnEl?.classList.remove('pressed');
  };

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
    jumpBtnEl.addEventListener('pointerup', releaseJump);
    jumpBtnEl.addEventListener('pointercancel', releaseJump);
    jumpBtnEl.addEventListener('lostpointercapture', releaseJump);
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

  const onWindowPointerEnd = (e) => {
    if (e.pointerId === stickPointerId) releaseStick(e);
    if (e.pointerId === jumpPointerId) releaseJump(e);
  };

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
    releaseStick();
    releaseJump();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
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
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      window.removeEventListener('blur', onBlur);
    }
  };
}
