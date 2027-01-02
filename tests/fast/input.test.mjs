import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInputManager,
  DEFAULT_TOUCH_CONFIG,
  normalizeTouchConfig
} from '../../src/input/inputManager.ts';

function createMockClassList() {
  const set = new Set();
  return {
    add: (...names) => {
      for (const n of names) set.add(n);
    },
    remove: (...names) => {
      for (const n of names) set.delete(n);
    },
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
    contains: (name) => set.has(name)
  };
}

function createMockStyle() {
  const props = new Map();
  return {
    left: '',
    top: '',
    transform: '',
    setProperty: (k, v) => props.set(k, String(v)),
    getPropertyValue: (k) => props.get(k) || ''
  };
}

function createMockElement() {
  const listeners = new Map();
  return {
    style: createMockStyle(),
    classList: createMockClassList(),
    offsetWidth: 0,
    setPointerCapture: () => {},
    querySelector: () => null,
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener: (type, fn) => {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) arr.splice(idx, 1);
    },
    listenerCount: () => {
      let total = 0;
      for (const arr of listeners.values()) total += arr.length;
      return total;
    },
    dispatch: (type, event = {}) => {
      let prevented = false;
      const ev = {
        preventDefault: () => {
          prevented = true;
        },
        ...event
      };
      for (const fn of (listeners.get(type) || []).slice()) {
        fn(ev);
      }
      return prevented;
    }
  };
}

function makeTouchEvent(touches, changedTouches = touches) {
  return { touches, changedTouches, preventDefault: () => {} };
}

function withFakeEnv(run) {
  const realWindow = globalThis.window;
  const realDateNow = Date.now;
  let now = 10000;
  const winEl = createMockElement();
  globalThis.window = {
    addEventListener: winEl.addEventListener,
    removeEventListener: winEl.removeEventListener,
    dispatch: winEl.dispatch
  };
  Date.now = () => now;
  const advance = (ms) => {
    now += ms;
  };
  try {
    run({ advance, winEl, getNow: () => now });
  } finally {
    Date.now = realDateNow;
    globalThis.window = realWindow;
  }
}

function createHarness(options = {}) {
  const stickZoneEl = createMockElement();
  const stickBaseEl = createMockElement();
  const stickRingEl = createMockElement();
  const stickKnobEl = createMockElement();
  const jumpBtnEl = createMockElement();
  const actionBtnEl = createMockElement();
  const canvasEl = createMockElement();
  const dashState = { ready: true, cdFrac: 0, inCave: false, blocked: false, ...(options.dashState || {}) };
  let tapCount = 0;

  const mgr = createInputManager(stickZoneEl, stickBaseEl, stickKnobEl, jumpBtnEl, actionBtnEl, canvasEl, {
    stickRingEl,
    touchConfig: options.touchConfig,
    getDashState: () => dashState,
    isGameplayInputActive: options.isGameplayInputActive,
    nowFn: options.nowFn
  });
  mgr.setCallbacks({
    onTap: () => {
      tapCount += 1;
    }
  });

  return {
    mgr,
    stickZoneEl,
    stickBaseEl,
    stickRingEl,
    stickKnobEl,
    jumpBtnEl,
    actionBtnEl,
    canvasEl,
    dashState,
    getTapCount: () => tapCount
  };
}

function near(actual, expected, eps = 0.001, msg) {
  assert.ok(Math.abs(actual - expected) <= eps, `${msg || 'mismatch'}: expected ${expected}, got ${actual}`);
}

test('normalizeTouchConfig clamps bounds and falls back on bad values', () => {
  assert.deepEqual(normalizeTouchConfig({}), DEFAULT_TOUCH_CONFIG);
  const clamped = normalizeTouchConfig({
    overdriveEnabled: false,
    overdriveRadius: 999,
    bounceEnabled: false,
    bounceWindowMs: 10
  });
  assert.equal(clamped.overdriveEnabled, false);
  assert.equal(clamped.overdriveRadius, 130);
  assert.equal(clamped.bounceEnabled, false);
  assert.equal(clamped.bounceWindowMs, 120);
});

test('Overdrive Ring triggers once, recenters seamlessly, respects cooldown, and does NOT snap knob back on syncDashVisuals', () => {
  withFakeEnv(({ advance, getNow }) => {
    const h = createHarness({ nowFn: getNow });
    const t0 = { identifier: 1, clientX: 100, clientY: 200 };
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([t0]));
    // Drag past overdriveRadius (96)
    const t1 = { identifier: 1, clientX: 220, clientY: 200 };
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([t1]));
    // Immediately call syncDashVisuals before sim step has set dashState.ready = false
    h.mgr.syncDashVisuals();
    assert.equal(
      h.stickBaseEl.classList.contains('arming'),
      false,
      'syncDashVisuals must NOT re-arm knob right after Overdrive dash triggered'
    );
    assert.equal(h.mgr.readInput().jumpPressed, true);
    // Cooldown prevents auto-dash on re-arm
    h.dashState.ready = false;
    advance(250);
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 350, clientY: 200 }]));
    assert.equal(h.mgr.readInput().jumpPressed, false);
    h.mgr.destroy();
  });
});

test('Quick Thumb-Bounce fires on touchstart, preserves direction, suppresses onTap, and respects guards', () => {
  withFakeEnv(({ advance, getNow }) => {
    const h = createHarness({ nowFn: getNow });
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 140, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 1, clientX: 140, clientY: 200 }]));
    advance(120);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 2, clientX: 145, clientY: 200 }]));
    const inp = h.mgr.readInput();
    assert.equal(inp.jumpPressed, true);
    near(inp.moveX, 1, 0.05);
    assert.equal(h.getTapCount(), 0);
    h.mgr.destroy();
  });
});

test('destroy() removes ALL event listeners from window and all 4 DOM elements', () => {
  withFakeEnv(({ winEl, getNow }) => {
    const h = createHarness({ nowFn: getNow });
    assert.ok(h.stickZoneEl.listenerCount() > 0);
    assert.ok(h.jumpBtnEl.listenerCount() > 0);
    assert.ok(h.actionBtnEl.listenerCount() > 0);
    assert.ok(h.canvasEl.listenerCount() > 0);
    assert.ok(winEl.listenerCount() > 0);

    h.mgr.destroy();

    assert.equal(winEl.listenerCount(), 0, 'window listeners leaked');
    assert.equal(h.canvasEl.listenerCount(), 0, 'canvasEl listeners leaked');
    assert.equal(h.stickZoneEl.listenerCount(), 0, 'stickZoneEl listeners leaked');
    assert.equal(h.jumpBtnEl.listenerCount(), 0, 'jumpBtnEl listeners leaked');
    assert.equal(h.actionBtnEl.listenerCount(), 0, 'actionBtnEl listeners leaked');
  });
});

test('jumpBtnEl ignores mouse pointerup when touch hold is active, ignores second finger, and ignores right-click', () => {
  withFakeEnv(({ getNow }) => {
    const h = createHarness({ nowFn: getNow });
    // Start active touch hold
    h.jumpBtnEl.dispatch('touchstart', makeTouchEvent([{ identifier: 10, clientX: 300, clientY: 600 }]));
    const snap1 = h.mgr.readInput();
    assert.equal(snap1.jumpHeld, true);
    assert.equal(snap1.jumpPressed, true);

    // Second finger on jumpBtnEl must NOT double-fire jumpPressed
    h.jumpBtnEl.dispatch(
      'touchstart',
      makeTouchEvent([{ identifier: 10 }, { identifier: 11 }], [{ identifier: 11 }])
    );
    assert.equal(h.mgr.readInput().jumpPressed, false);

    // Unrelated mouse pointerup must NOT kill active touch hold
    h.jumpBtnEl.dispatch('pointerup', { pointerType: 'mouse', pointerId: 99 });
    assert.equal(h.mgr.readInput().jumpHeld, true, 'Mouse pointerup must not cancel active touch hold');

    // Right-click on stickZoneEl must be ignored
    h.stickZoneEl.dispatch('pointerdown', {
      pointerType: 'mouse',
      pointerId: 5,
      button: 2,
      clientX: 100,
      clientY: 200
    });
    assert.equal(h.stickBaseEl.classList.contains('active'), false, 'Right-click must not activate stick');

    h.mgr.destroy();
  });
});

test('keyboard respects isGameplayInputActive(), ignores modifiers/BUTTON/SELECT, and releaseAll() clears stuck input', () => {
  withFakeEnv(({ winEl, getNow }) => {
    let active = true;
    const h = createHarness({ nowFn: getNow, isGameplayInputActive: () => active });

    // Modifier key ignored
    winEl.dispatch('keydown', { code: 'KeyC', key: 'c', metaKey: true, target: { tagName: 'BODY' } });
    // Button Space not prevented
    const btnPrevented = winEl.dispatch('keydown', {
      code: 'Space',
      key: ' ',
      target: { tagName: 'BUTTON' }
    });
    assert.equal(btnPrevented, false, 'Space on focused BUTTON must not call preventDefault');
    const selPrevented = winEl.dispatch('keydown', {
      code: 'ArrowDown',
      key: 'ArrowDown',
      target: { tagName: 'SELECT' }
    });
    assert.equal(selPrevented, false, 'ArrowDown on focused SELECT must not call preventDefault');

    // Active gameplay movement key
    winEl.dispatch('keydown', { code: 'KeyD', key: 'd', target: { tagName: 'BODY' } });
    assert.ok(h.mgr.readInput().moveX > 0.5);

    // Modal opens -> releaseAll clears held key & stick
    assert.equal(typeof h.mgr.releaseAll, 'function', 'Expected releaseAll() on InputManager');
    h.mgr.releaseAll();
    assert.equal(h.mgr.readInput().moveX, 0, 'releaseAll must clear held keys');

    // Inactive gameplay (modal/title open) ignores Enter/Space completely
    active = false;
    winEl.dispatch('keydown', { code: 'Enter', key: 'Enter', target: { tagName: 'BODY' } });
    assert.equal(
      h.mgr.readInput().actionPressed,
      false,
      'Enter while modal/title open must not queue gameplay action'
    );

    h.mgr.destroy();
  });
});

test('focused BUTTON allows arrow/WASD/E/M gameplay keys (blurring button), keeps Space/Enter native, and blurs on stick touch', () => {
  withFakeEnv(({ winEl, getNow }) => {
    const h = createHarness({ nowFn: getNow });
    let blurred = 0;
    const btnTarget = {
      tagName: 'BUTTON',
      blur() {
        blurred++;
      }
    };

    // Space & Enter remain native on focused BUTTON
    const spacePrevented = winEl.dispatch('keydown', { code: 'Space', key: ' ', target: btnTarget });
    assert.equal(spacePrevented, false, 'Space on focused BUTTON must remain native');
    const enterPrevented = winEl.dispatch('keydown', { code: 'Enter', key: 'Enter', target: btnTarget });
    assert.equal(enterPrevented, false, 'Enter on focused BUTTON must remain native');
    assert.equal(blurred, 0);

    // ArrowRight moves and blurs the focused button
    const arrowPrevented = winEl.dispatch('keydown', {
      code: 'ArrowRight',
      key: 'ArrowRight',
      target: btnTarget
    });
    assert.equal(arrowPrevented, true, 'ArrowRight on focused BUTTON must drive movement and preventDefault');
    assert.equal(blurred, 1, 'ArrowRight should blur the focused BUTTON');
    assert.ok(h.mgr.readInput().moveX > 0.5, 'ArrowRight should move player right');
    winEl.dispatch('keyup', { code: 'ArrowRight', target: btnTarget });

    // KeyW and KeyE also work from a focused BUTTON
    winEl.dispatch('keydown', { code: 'KeyW', key: 'w', target: btnTarget });
    winEl.dispatch('keydown', { code: 'KeyE', key: 'e', target: btnTarget });
    const inp = h.mgr.readInput();
    assert.ok(inp.moveY < -0.5, 'KeyW should move player up');
    assert.equal(inp.actionPressed, true, 'KeyE should trigger action');
    winEl.dispatch('keyup', { code: 'KeyW', target: btnTarget });

    // Touching/clicking stickZone blurs document.activeElement if it is a BUTTON
    const prevDoc = globalThis.document;
    let docBtnBlurred = 0;
    globalThis.document = {
      activeElement: {
        tagName: 'BUTTON',
        blur() {
          docBtnBlurred++;
        }
      }
    };
    try {
      h.stickZoneEl.dispatch('pointerdown', {
        pointerType: 'mouse',
        pointerId: 1,
        button: 0,
        clientX: 100,
        clientY: 200
      });
      assert.equal(docBtnBlurred, 1, 'pointerdown on stickZone should blur a focused BUTTON');
    } finally {
      globalThis.document = prevDoc;
    }

    h.mgr.destroy();
  });
});
