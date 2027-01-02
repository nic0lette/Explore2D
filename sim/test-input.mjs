import assert from 'node:assert/strict';
import {
  createInputManager,
  DEFAULT_TOUCH_CONFIG,
  normalizeTouchConfig
} from '../src/input/inputManager.ts';

function createMockClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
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
    dispatch: (type, event = {}) => {
      const ev = { preventDefault: () => {}, ...event };
      for (const fn of listeners.get(type) || []) {
        fn(ev);
      }
    }
  };
}

function makeTouchEvent(touches, changedTouches = touches) {
  return {
    touches,
    changedTouches,
    preventDefault: () => {}
  };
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
    run({ advance, winEl });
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

  const mgr = createInputManager(
    stickZoneEl,
    stickBaseEl,
    stickKnobEl,
    jumpBtnEl,
    actionBtnEl,
    canvasEl,
    {
      stickRingEl,
      touchConfig: options.touchConfig,
      getDashState: () => dashState
    }
  );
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
    dashState,
    getTapCount: () => tapCount
  };
}

function parseLeft(el) {
  return Number.parseFloat(el.style.left || '0');
}

function parseTop(el) {
  return Number.parseFloat(el.style.top || '0');
}

function near(actual, expected, eps = 0.001, msg) {
  assert.ok(Math.abs(actual - expected) <= eps, `${msg || 'value mismatch'}: expected ${expected}, got ${actual}`);
}

let passed = 0;
function test(name, fn) {
  withFakeEnv(fn);
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log('Running one-handed dash input manager tests...');

test('normalizeTouchConfig clamps bounds and falls back on bad values', () => {
  const cfg = normalizeTouchConfig({
    overdriveEnabled: 'yes',
    overdriveRadius: 999,
    bounceEnabled: false,
    bounceWindowMs: 20,
    bounceMaxDist: Number.NaN
  });
  assert.equal(cfg.overdriveEnabled, DEFAULT_TOUCH_CONFIG.overdriveEnabled);
  assert.equal(cfg.overdriveRadius, 130);
  assert.equal(cfg.bounceEnabled, false);
  assert.equal(cfg.bounceWindowMs, 120);
  assert.equal(cfg.bounceMaxDist, DEFAULT_TOUCH_CONFIG.bounceMaxDist);
});

test('1. Normal walking (< 46px) does not dash and preserves stick curve', () => {
  const h = createHarness();
  try {
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 123, clientY: 200 }])); // 23px = 0.5 raw
    const snap = h.mgr.readInput();
    assert.equal(snap.pulsePressed, false);
    assert.equal(snap.jumpPressed, false);
    near(snap.moveX, Math.min(1, (0.5 - 0.08) / 0.5), 0.001, 'curved X at half stick');
    near(snap.moveY, 0, 0.001, 'Y at zero');
    assert.equal(h.stickBaseEl.classList.contains('arming'), false);

    // Move to 40px (still inside maxRadius 46px)
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 140, clientY: 200 }]));
    const snap2 = h.mgr.readInput();
    assert.equal(snap2.pulsePressed, false);
    near(snap2.moveX, 1, 0.001, 'full X near rim');
  } finally {
    h.mgr.destroy();
  }
});

test('2. Overdrive Ring (#1) triggers dash past overdriveRadius, recenters seamlessly, respects custom radius, no same-frame double-fire', ({ advance }) => {
  const h = createHarness({ touchConfig: { overdriveRadius: 90 } });
  try {
    assert.equal(h.stickRingEl.style.getPropertyValue('--ring-size'), '180px');
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));

    // Stretch into arming zone (70px, between 46px and 90px)
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 170, clientY: 200 }]));
    assert.equal(h.stickBaseEl.classList.contains('arming'), true);
    assert.equal(h.mgr.readInput().pulsePressed, false);
    // Origin must stay anchored at 100 while armed and ready
    near(parseLeft(h.stickBaseEl), 100, 0.01, 'origin stays anchored while stretching');

    // Push past 90px -> triggers dash and recenters origin behind thumb
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 192, clientY: 200 }]));
    assert.equal(h.stickRingEl.classList.contains('burst'), true);

    // Extra move event in same frame must NOT double-fire
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 280, clientY: 200 }]));
    const snap = h.mgr.readInput();
    assert.equal(snap.pulsePressed, true);
    assert.equal(snap.jumpPressed, true);
    near(snap.moveX, 1, 0.001, 'keeps moving at full speed after recenter');

    // Subsequent frame without crossing again must not re-fire
    advance(250);
    assert.equal(h.mgr.readInput().pulsePressed, false);

    // Test tighter custom radius (60px)
    h.mgr.setConfig({ overdriveRadius: 60 });
    assert.equal(h.stickRingEl.style.getPropertyValue('--ring-size'), '120px');
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 1, clientX: 280, clientY: 200 }]));
    advance(500);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 2, clientX: 100, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 2, clientX: 162, clientY: 200 }]));
    const snapCustom = h.mgr.readInput();
    assert.equal(snapCustom.pulsePressed, true, 'triggers at custom 60px radius');
    near(snapCustom.moveX, 1, 0.001, 'keeps full speed at custom 60px radius');
  } finally {
    h.mgr.destroy();
  }
});

test('3. Cooldown prevents overdrive trigger and expiring while held does not auto-dash', ({ advance }) => {
  const h = createHarness({ dashState: { ready: false, cdFrac: 0.7 }, touchConfig: { overdriveRadius: 82 } });
  try {
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 220, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false);
    assert.equal(h.stickBaseEl.classList.contains('cooling'), true);

    // Origin must follow closely enough that dist <= min(57.5, 82*0.78=63.96)
    const originAfterCdDrag = parseLeft(h.stickBaseEl);
    assert.ok(220 - originAfterCdDrag <= 58, `origin should stay pulled inside ring, got dist=${220 - originAfterCdDrag}`);

    // Cooldown expires while thumb stays held
    advance(600);
    h.dashState.ready = true;
    h.dashState.cdFrac = 0;
    h.mgr.syncDashVisuals();
    assert.equal(h.stickBaseEl.classList.contains('cooling'), false);
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 225, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'must NOT auto-dash immediately on cooldown expiry');

    // Deliberate push past 82px from the followed origin DOES trigger
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: originAfterCdDrag + 85, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, true, 'triggers once deliberately pushed past ring');
  } finally {
    h.mgr.destroy();
  }
});

test('4. Ring disabled (overdriveEnabled: false) reverts to 57.5px follow limit and never fires', () => {
  const h = createHarness({ touchConfig: { overdriveEnabled: false, overdriveRadius: 82 } });
  try {
    assert.equal(h.stickBaseEl.classList.contains('ring-off'), true);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 220, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false);
    near(parseLeft(h.stickBaseEl), 220 - 46 * 1.25, 0.01, 'standard 57.5px follow limit');
  } finally {
    h.mgr.destroy();
  }
});

test('5. Quick Thumb-Bounce (#3) fires on touchstart, preserves last drag direction, suppresses onTap, and resumes dragging', ({ advance }) => {
  const h = createHarness({ touchConfig: { bounceWindowMs: 260, bounceMaxDist: 72 } });
  try {
    // Drag straight up-right (Wait: pure up-ish vector to verify exact direction preservation)
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 150, clientY: 300 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 150, clientY: 260 }]));
    h.mgr.readInput();
    advance(120);
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 1, clientX: 150, clientY: 260 }]));

    // Land back down nearby within 150ms
    advance(150);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 2, clientX: 165, clientY: 270 }]));
    assert.equal(h.stickBaseEl.classList.contains('bounce-burst'), true);
    const snapBounce = h.mgr.readInput();
    assert.equal(snapBounce.pulsePressed, true, 'bounce dash fires on touchstart');
    near(snapBounce.moveX, 0, 0.01, 'preserves prior X direction');
    near(snapBounce.moveY, -1, 0.01, 'preserves prior Y direction');

    // Quick release without moving must NOT double-fire via onTap
    advance(50);
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 2, clientX: 165, clientY: 270 }]));
    assert.equal(h.getTapCount(), 0, 'onTap suppressed after bounce dash');

    // Bounce again and immediately resume dragging right
    advance(300);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 3, clientX: 150, clientY: 300 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 3, clientX: 185, clientY: 300 }]));
    h.mgr.readInput();
    advance(80);
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 3, clientX: 185, clientY: 300 }]));
    advance(100);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 4, clientX: 190, clientY: 300 }]));
    assert.equal(h.mgr.readInput().pulsePressed, true);
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 4, clientX: 225, clientY: 300 }]));
    const snapResume = h.mgr.readInput();
    assert.equal(snapResume.pulsePressed, false);
    assert.ok(snapResume.moveX > 0.9, 'resumes walking smoothly after bounce');
  } finally {
    h.mgr.destroy();
  }
});

test('6. Thumb-Bounce guards ignore far re-touch, late re-touch, touchcancel, and disabled bounce', ({ advance }) => {
  const h = createHarness({ touchConfig: { bounceWindowMs: 260, bounceMaxDist: 72 } });
  try {
    // Far re-touch (> 72px)
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 140, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 1, clientX: 140, clientY: 200 }]));
    advance(100);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 2, clientX: 230, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'far re-touch must not trigger bounce');

    // Late re-touch (> 260ms)
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 2, clientX: 270, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 2, clientX: 270, clientY: 200 }]));
    advance(300);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 3, clientX: 270, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'late re-touch must not trigger bounce');

    // touchcancel must clear bounce state
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 3, clientX: 310, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchcancel', makeTouchEvent([], [{ identifier: 3, clientX: 310, clientY: 200 }]));
    advance(80);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 4, clientX: 310, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'touchcancel must not arm bounce');

    // Disabled bounceEnabled
    h.mgr.setConfig({ bounceEnabled: false });
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 4, clientX: 350, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 4, clientX: 350, clientY: 200 }]));
    advance(80);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 5, clientX: 350, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'disabled bounce must not fire');
  } finally {
    h.mgr.destroy();
  }
});

test('7. Stationary single tap fires onTap and immediate follow-up touch does not fire bounce', ({ advance }) => {
  const h = createHarness();
  try {
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 120, clientY: 220 }]));
    advance(80);
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 1, clientX: 120, clientY: 220 }]));
    assert.equal(h.getTapCount(), 1, 'single stationary tap calls onTap');

    // Immediately land to start walking -> should NOT trigger bounce dash
    advance(100);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 2, clientX: 122, clientY: 222 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'no second bounce dash after stationary tap');
  } finally {
    h.mgr.destroy();
  }
});

test('8. Blocked states (placement mode / modal) disable both #1 and #3', ({ advance }) => {
  const h = createHarness({ dashState: { ready: true, cdFrac: 0, inCave: false, blocked: true } });
  try {
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));
    assert.equal(h.stickBaseEl.classList.contains('dash-blocked'), true);
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 220, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'overdrive disabled when blocked');
    h.stickZoneEl.dispatch('touchend', makeTouchEvent([], [{ identifier: 1, clientX: 220, clientY: 200 }]));

    advance(100);
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 2, clientX: 220, clientY: 200 }]));
    assert.equal(h.mgr.readInput().pulsePressed, false, 'bounce disabled when blocked');
  } finally {
    h.mgr.destroy();
  }
});

test('9. Radial stick curve is symmetric across X, Y, and 45-degree diagonals, and clearQueued resets pending edges', () => {
  const h = createHarness();
  try {
    // Pure Y half-stick (23px down) must match pure X half-stick (0.84)
    h.stickZoneEl.dispatch('touchstart', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 200 }]));
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 100, clientY: 223 }]));
    const snapY = h.mgr.readInput();
    near(snapY.moveX, 0, 0.001, 'pure vertical X');
    near(snapY.moveY, Math.min(1, (0.5 - 0.08) / 0.5), 0.001, 'curved Y matches curved X');

    // 45-degree diagonal at 23px magnitude must keep moveX === moveY
    const d = 23 / Math.SQRT2;
    h.stickZoneEl.dispatch('touchmove', makeTouchEvent([{ identifier: 1, clientX: 100 + d, clientY: 200 + d }]));
    const snapDiag = h.mgr.readInput();
    near(snapDiag.moveX, snapDiag.moveY, 0.001, 'diagonal preserves 45-degree angle');
    near(Math.hypot(snapDiag.moveX, snapDiag.moveY), Math.min(1, (0.5 - 0.08) / 0.5), 0.001, 'diagonal magnitude follows radial curve');

    // clearQueued discards pending pulse and action triggers
    h.mgr.triggerPulse();
    h.mgr.triggerAction();
    h.mgr.clearQueued();
    const afterClear = h.mgr.readInput();
    assert.equal(afterClear.pulsePressed, false, 'clearQueued drops queued pulse');
    assert.equal(afterClear.actionPressed, false, 'clearQueued drops queued action');
  } finally {
    h.mgr.destroy();
  }
});

console.log(`\nAll ${passed} input manager tests passed!`);
