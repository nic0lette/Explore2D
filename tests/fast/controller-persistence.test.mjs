import assert from 'node:assert/strict';
import test from 'node:test';
import { getHashSeed, readSlotMeta, saveGameToSlot, setHashSeed } from '../../src/app/persistence.ts';
import { createGameState } from '../../src/core/gameState.ts';

function withMockBrowser(run) {
  const realWindow = globalThis.window;
  const realStorage = globalThis.localStorage;
  const realHistory = globalThis.history;
  const store = new Map();
  let throwOnSet = null;
  let replaceCalls = 0;

  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (throwOnSet) throw throwOnSet;
      store.set(k, String(v));
    },
    removeItem: (k) => {
      store.delete(k);
    }
  };

  const win = {
    location: { hash: '', origin: 'https://example.test', pathname: '/Explore2D/' }
  };
  const hist = {
    replaceState: (_s, _t, url) => {
      replaceCalls++;
      const idx = String(url).indexOf('#');
      if (idx >= 0) win.location.hash = String(url).slice(idx);
    }
  };

  globalThis.window = win;
  globalThis.localStorage = storage;
  globalThis.history = hist;

  try {
    run({
      win,
      store,
      setThrowOnSet: (err) => {
        throwOnSet = err;
      },
      getReplaceCalls: () => replaceCalls
    });
  } finally {
    globalThis.window = realWindow;
    globalThis.localStorage = realStorage;
    globalThis.history = realHistory;
  }
}

test('persistence getHashSeed handles malformed percent-encoding without crashing and setHashSeed uses replaceState', () => {
  withMockBrowser(({ win, getReplaceCalls }) => {
    win.location.hash = '#seed=%E0%A4%A';
    assert.equal(getHashSeed(), null, 'Malformed hash seed must return null instead of throwing URIError');

    setHashSeed('moss-meadow-12');
    assert.equal(getReplaceCalls(), 1, 'setHashSeed should use history.replaceState');
    assert.equal(getHashSeed(), 'moss-meadow-12');
  });
});

test('persistence saveGameToSlot returns discriminated SaveWriteResult and detects corrupt vs empty slots', () => {
  withMockBrowser(({ store, setThrowOnSet }) => {
    const state = createGameState({ seed: 'persist-err-1' });
    const okRes = saveGameToSlot('slot-1', state);
    assert.equal(okRes?.ok, true, 'Expected saveGameToSlot to return { ok: true, savedAt }');

    const quotaErr = new Error('Quota exceeded');
    quotaErr.name = 'QuotaExceededError';
    setThrowOnSet(quotaErr);
    const failRes = saveGameToSlot('slot-1', state);
    assert.equal(failRes?.ok, false);
    assert.equal(failRes?.error, 'quota');

    store.set('explore2d_proto_slot_2', '{broken json');
    assert.equal(readSlotMeta('slot-2'), null);
  });
});

test('saveManager coalesces normal dirty saves, flushes immediately, and detects cross-tab conflict', async () => {
  const { createSaveManager } = await import('../../src/app/saveManager.ts');
  let writes = 0;
  let storedSavedAt = 0;
  let conflicts = 0;
  let errors = 0;

  const mgr = createSaveManager({
    write: (_slot, _state) => {
      writes++;
      storedSavedAt += 100;
      return { ok: true, savedAt: storedSavedAt };
    },
    readSavedAt: () => storedSavedAt,
    onError: () => {
      errors++;
    },
    onConflict: () => {
      conflicts++;
    },
    debounceMs: 1.0
  });

  mgr.markDirty('normal');
  mgr.markDirty('normal');
  mgr.markDirty('normal');
  assert.equal(writes, 0, 'Normal dirty marks should coalesce instead of writing synchronously');

  mgr.tick(0.5);
  assert.equal(writes, 0);
  mgr.tick(0.6);
  assert.equal(writes, 1, 'Expected 1 coalesced write after debounce window');

  // External tab writes newer savedAt
  storedSavedAt += 5000;
  mgr.markDirty('immediate');
  assert.equal(conflicts, 1, 'Expected cross-tab conflict notification');
  assert.equal(errors, 0);
});

test('toastQueue enqueues FIFO, deduplicates consecutive duplicates, and ticks cleanly', async () => {
  const { createToastQueue } = await import('../../src/app/toastQueue.ts');
  const q = createToastQueue(3);
  q.push('First', 1.0);
  q.push('First', 1.0); // dedupe
  q.push('Second', 1.0);
  assert.equal(q.current().message, 'First');
  q.tick(1.1);
  assert.equal(q.current().message, 'Second');
  q.tick(1.1);
  assert.equal(q.current().visible, false);
});

test('modalManager preserves stack on confirm cancel, guards toggleModal, and cancels victoryTimer on title', async () => {
  const { createModalManager } = await import('../../src/app/modalManager.ts');
  let stack = [];
  let paused = false;
  let released = 0;
  const fakeUi = {
    get modalStack() {
      return stack;
    },
    set modalStack(v) {
      stack = v;
    },
    get activeModal() {
      return stack.length ? stack[stack.length - 1] : null;
    },
    confirmDialog: null,
    dialogueData: null,
    victoryData: null
  };
  const fakeState = {
    get paused() {
      return paused;
    },
    set paused(v) {
      paused = v;
    }
  };

  const mm = createModalManager({
    ui: fakeUi,
    getState: () => fakeState,
    onReleaseInput: () => {
      released++;
    }
  });

  mm.openModal('settings');
  assert.deepEqual(stack, ['settings']);
  assert.equal(paused, true);

  mm.pushModal('confirm');
  assert.deepEqual(stack, ['settings', 'confirm']);
  // toggleModal must NOT clobber confirm/dialogue/victory
  mm.toggleModal('craft');
  assert.deepEqual(stack, ['settings', 'confirm']);

  mm.popModal();
  assert.deepEqual(stack, ['settings'], 'Cancelling confirm must return to parent settings modal');
  assert.equal(paused, true);

  mm.scheduleVictory({ title: 'Win' }, 50);
  mm.cancelPendingVictory();
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(stack, ['settings'], 'Cancelled victoryTimer must NOT pop victory');
  assert.ok(released >= 1);
});
