import assert from 'node:assert/strict';
import test from 'node:test';
import { createAudio } from '../../src/audio/sfx.ts';

function installMockAudioContext(initialState = 'running') {
  const realWindow = globalThis.window;
  const created = [];

  class MockAudioNode {
    constructor() {
      this.connections = [];
      this.disconnected = false;
    }
    connect(dest) {
      this.connections.push(dest);
      return dest;
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  class MockGainNode extends MockAudioNode {
    constructor() {
      super();
      this.gain = {
        value: 1,
        setValueAtTime: (v) => {
          this.gain.value = v;
        },
        linearRampToValueAtTime: (v) => {
          this.gain.value = v;
        },
        exponentialRampToValueAtTime: (v) => {
          this.gain.value = v;
        },
        cancelScheduledValues: () => {}
      };
    }
  }

  class MockCompressorNode extends MockAudioNode {
    constructor() {
      super();
      this.threshold = { value: 0 };
      this.knee = { value: 0 };
      this.ratio = { value: 0 };
      this.attack = { value: 0 };
      this.release = { value: 0 };
    }
  }

  class MockOscillator extends MockAudioNode {
    constructor(ctx) {
      super();
      this.ctx = ctx;
      this.type = 'sine';
      this.frequency = {
        setValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {}
      };
      this.started = false;
      this.stopped = false;
      this.onended = null;
    }
    start() {
      this.started = true;
    }
    stop() {
      this.stopped = true;
    }
  }

  class MockAudioContext {
    constructor() {
      this.state = initialState;
      this.currentTime = 1.0;
      this.destination = new MockAudioNode();
      this.oscillators = [];
      this.gains = [];
      this.compressors = [];
      this.resumeCalls = 0;
      this.suspendCalls = 0;
      this.closeCalls = 0;
      created.push(this);
    }
    createOscillator() {
      const o = new MockOscillator(this);
      this.oscillators.push(o);
      return o;
    }
    createGain() {
      const g = new MockGainNode();
      this.gains.push(g);
      return g;
    }
    createDynamicsCompressor() {
      const c = new MockCompressorNode();
      this.compressors.push(c);
      return c;
    }
    resume() {
      this.resumeCalls++;
      return Promise.resolve();
    }
    suspend() {
      this.suspendCalls++;
      this.state = 'suspended';
      return Promise.resolve();
    }
    close() {
      this.closeCalls++;
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  globalThis.window = { AudioContext: MockAudioContext };
  return {
    created,
    restore: () => {
      globalThis.window = realWindow;
    }
  };
}

test('AudioContext resumes from iOS interrupted state and does NOT schedule oscillators while not running', () => {
  const env = installMockAudioContext('interrupted');
  try {
    const audio = createAudio();
    audio.unlock();
    const ctx = env.created[0];
    assert.ok(ctx);
    assert.equal(ctx.resumeCalls, 1, 'Expected resume() to be called for iOS "interrupted" state');

    audio.play('gather');
    assert.equal(
      ctx.oscillators.length,
      0,
      'Must NOT schedule oscillators while AudioContext is not running'
    );
  } finally {
    env.restore();
  }
});

test('Audio graph routes through masterGain -> DynamicsCompressorNode -> destination, caps voices, disconnects onended', () => {
  const env = installMockAudioContext('running');
  try {
    const audio = createAudio();
    audio.unlock();
    const ctx = env.created[0];
    assert.ok(ctx.compressors.length === 1, 'Expected a DynamicsCompressorNode');
    assert.ok(ctx.gains.length >= 1, 'Expected a master GainNode');

    // Trigger rapid chime spam; throttle/cap should limit active oscillators
    for (let i = 0; i < 40; i++) {
      audio.play('relic');
    }
    assert.ok(ctx.oscillators.length <= 24, `Expected active voice cap <= 24, got ${ctx.oscillators.length}`);
    assert.ok(ctx.oscillators.length > 0);

    // Simulate oscillator completion -> disconnects both osc and gain
    const firstOsc = ctx.oscillators[0];
    assert.equal(typeof firstOsc.onended, 'function', 'Expected osc.onended cleanup handler');
    firstOsc.onended();
    assert.equal(firstOsc.disconnected, true, 'osc should disconnect onended');
  } finally {
    env.restore();
  }
});

test('Audio setMuted(false) unlocks, setMuted(true) zeroes masterGain, suspend/destroy forward to AudioContext', () => {
  const env = installMockAudioContext('running');
  try {
    const audio = createAudio();
    audio.setMuted(true);
    audio.setMuted(false);
    const ctx = env.created[0];
    assert.ok(ctx, 'Unmuting should unlock AudioContext');

    audio.setMuted(true);
    assert.equal(ctx.gains[0].gain.value, 0, 'Muting should zero masterGain immediately');

    assert.equal(typeof audio.suspend, 'function');
    assert.equal(typeof audio.destroy, 'function');
    audio.suspend();
    assert.equal(ctx.suspendCalls, 1);
    audio.destroy();
    assert.equal(ctx.closeCalls, 1);
  } finally {
    env.restore();
  }
});
