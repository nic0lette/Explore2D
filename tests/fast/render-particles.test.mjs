import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { generateDriftCave } from '../../src/core/driftDungeon.ts';
import { createGameState } from '../../src/core/gameState.ts';
import { createDriftRenderer } from '../../src/render/driftRenderer.ts';
import { renderWorldMap } from '../../src/render/minimapRenderer.ts';
import { createParticleSystem } from '../../src/render/particles.ts';

function makeMockCtx(opts = {}) {
  const ops = [];
  let fontSets = 0;
  let globalAlphaVal = 1;
  const alphas = [];
  const fontVal = { v: '' };
  const ctx = {
    ops,
    alphas,
    get fontSets() {
      return fontSets;
    },
    get globalAlpha() {
      return globalAlphaVal;
    },
    set globalAlpha(v) {
      globalAlphaVal = v;
      alphas.push(v);
    },
    get font() {
      return fontVal.v;
    },
    set font(v) {
      fontVal.v = v;
      fontSets++;
    },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    imageSmoothingEnabled: true,
    setLineDash() {},
    save() {
      ops.push(['save']);
    },
    restore() {
      ops.push(['restore']);
    },
    translate(x, y) {
      ops.push(['translate', x, y]);
    },
    scale(x, y) {
      ops.push(['scale', x, y]);
    },
    rotate(a) {
      ops.push(['rotate', a]);
    },
    beginPath() {
      ops.push(['beginPath']);
    },
    closePath() {
      ops.push(['closePath']);
    },
    moveTo(x, y) {
      ops.push(['moveTo', x, y]);
    },
    lineTo(x, y) {
      ops.push(['lineTo', x, y]);
    },
    quadraticCurveTo() {
      ops.push(['quadraticCurveTo']);
    },
    bezierCurveTo() {
      ops.push(['bezierCurveTo']);
    },
    arc(x, y, r) {
      ops.push(['arc', x, y, r]);
    },
    arcTo(x1, y1, x2, y2, r) {
      ops.push(['arcTo', x1, y1, x2, y2, r]);
    },
    ellipse() {
      ops.push(['ellipse']);
    },
    rect(x, y, w, h) {
      ops.push(['rect', x, y, w, h]);
    },
    fillRect(x, y, w, h) {
      ops.push(['fillRect', x, y, w, h]);
    },
    strokeRect(x, y, w, h) {
      ops.push(['strokeRect', x, y, w, h]);
    },
    clearRect() {},
    fill() {
      ops.push(['fill']);
    },
    stroke() {
      ops.push(['stroke']);
    },
    clip() {
      ops.push(['clip']);
    },
    fillText(txt, x, y) {
      ops.push(['fillText', txt, x, y]);
    },
    measureText(txt) {
      return { width: String(txt).length * 6 };
    },
    drawImage() {
      ops.push(['drawImage']);
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createImageData(w, h) {
      return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
    },
    putImageData() {}
  };
  if (opts.withRoundRect) {
    ctx.roundRect = (...args) => {
      ops.push(['roundRect', ...args]);
    };
  }
  return ctx;
}

test('particles keep alpha in [0, 1], cap pool at 260/24, skip ctx.font when 0 callouts, and cull viewport', () => {
  const ps = createParticleSystem();
  // Emit way past cap
  for (let i = 0; i < 40; i++) {
    ps.emit(100, 100, { count: 10, life: 1.0, speed: 50 });
  }
  const ctx = makeMockCtx();
  ps.render(ctx);
  const arcs = ctx.ops.filter((o) => o[0] === 'arc');
  assert.equal(arcs.length, 260, 'particle pool must cap at 260');
  for (const a of ctx.alphas) {
    assert.ok(a >= 0 && a <= 1, `globalAlpha must stay within [0, 1], got ${a}`);
  }
  assert.equal(ctx.fontSets, 0, 'must NOT set ctx.font when there are 0 callouts');

  // Viewport culling when optional bounds are passed
  ps.clear();
  ps.emit(100, 100, { count: 5, speed: 0, life: 1.0 });
  ps.emit(5000, 5000, { count: 5, speed: 0, life: 1.0 });
  const cullCtx = makeMockCtx();
  ps.render(cullCtx, { minX: 0, minY: 0, maxX: 400, maxY: 400 });
  const culledArcs = cullCtx.ops.filter((o) => o[0] === 'arc');
  assert.equal(
    culledArcs.length,
    5,
    'offscreen particles should be culled when viewport bounds are supplied'
  );

  // Callout cap at 24 + save/restore hygiene
  ps.clear();
  for (let i = 0; i < 30; i++) ps.addCallout(10, 10, `c${i}`);
  const calloutCtx = makeMockCtx();
  ps.render(calloutCtx);
  const texts = calloutCtx.ops.filter((o) => o[0] === 'fillText');
  // 2 fillText calls per callout (shadow + foreground)
  assert.equal(texts.length, 48, 'callout pool must cap at 24');
  assert.ok(calloutCtx.fontSets > 0, 'should set font when rendering callouts');
  assert.ok(
    calloutCtx.ops.some((o) => o[0] === 'save') && calloutCtx.ops.some((o) => o[0] === 'restore'),
    'particles.render should save/restore ctx state'
  );

  // Clear works
  ps.clear();
  const emptyCtx = makeMockCtx();
  ps.render(emptyCtx);
  assert.equal(emptyCtx.ops.filter((o) => o[0] === 'arc' || o[0] === 'fillText').length, 0);
});

test('canvasUtils drawRoundRect falls back to arcTo when ctx.roundRect is missing and LabelMeasureCache invalidates', async () => {
  const { drawRoundRect, createLabelMeasureCache } = await import('../../src/render/canvasUtils.ts');
  const ctxNoRR = makeMockCtx({ withRoundRect: false });
  drawRoundRect(ctxNoRR, 10, 20, 100, 40, 8);
  assert.ok(
    ctxNoRR.ops.some((o) => o[0] === 'arcTo'),
    'should use arcTo fallback when ctx.roundRect is missing'
  );

  const ctxWithRR = makeMockCtx({ withRoundRect: true });
  drawRoundRect(ctxWithRR, 10, 20, 100, 40, [8, 8, 2, 2]);
  assert.ok(
    ctxWithRR.ops.some((o) => o[0] === 'roundRect'),
    'should use native roundRect when present'
  );

  const cache = createLabelMeasureCache();
  let measures = 0;
  const mctx = {
    font: '800 11px sans-serif',
    measureText(s) {
      measures++;
      return { width: s.length * 7 };
    }
  };
  assert.equal(cache.measure(mctx, 'Hello', '800 11px sans-serif'), 35);
  assert.equal(cache.measure(mctx, 'Hello', '800 11px sans-serif'), 35);
  assert.equal(measures, 1, 'should cache repeated text measurement');
  assert.equal(cache.measure(mctx, 'Hello', '800 13px sans-serif'), 35);
  assert.equal(measures, 2, 'should invalidate/separate by font');
  cache.clear();
  assert.equal(cache.measure(mctx, 'Hello', '800 11px sans-serif'), 35);
  assert.equal(measures, 3, 'clear() must invalidate cache');
});

test('driftRenderer resets camera on new cave object even with same id (Mastery Run) and has no unguarded roundRect', () => {
  const src = fs.readFileSync('src/render/driftRenderer.ts', 'utf8');
  assert.equal(
    /ctx\.roundRect\(/.test(src),
    false,
    'driftRenderer must route rounded rects through drawRoundRect instead of unguarded ctx.roundRect'
  );

  const renderer = createDriftRenderer();
  const ps = createParticleSystem();
  const st = createGameState({ seed: 'render-cave-1', mode: 'cozy' });
  const cave1 = generateDriftCave('render-cave-1', 'same-id', 1);
  cave1.player.x = 120;
  cave1.player.y = 140;
  st.scene = 'dungeon';
  st.activeDungeon = cave1;

  const ctx1 = makeMockCtx();
  renderer.render(ctx1, 390, 844, st, ps, 0.1, { top: 0, bottom: 0 });
  const tr1 = ctx1.ops.find((o) => o[0] === 'translate');

  // New cave instance with SAME id but player far away
  const cave2 = generateDriftCave('render-cave-1', 'same-id', 1);
  cave2.player.x = 460;
  cave2.player.y = 1100;
  st.activeDungeon = cave2;

  const ctx2 = makeMockCtx();
  renderer.render(ctx2, 390, 844, st, ps, 0.2, { top: 0, bottom: 0 });
  const tr2 = ctx2.ops.find((o) => o[0] === 'translate');
  assert.ok(tr1 && tr2, 'expected translate ops');
  const camJump = Math.abs(tr2[2] - tr1[2]);
  // With viewH clamped inside cave.height, a snap moves the full ~238px clamped span in 1 tick
  // (versus exponential damping which would only move ~40% of it when dt=0.05s).
  assert.ok(camJump > 200, `expected camera to snap on new cave object ref, got deltaY=${camJump}`);
});

test('overworldRenderer has no unguarded roundRect and uses chunked terrain cache', () => {
  const owSrc = fs.readFileSync('src/render/overworldRenderer.ts', 'utf8');
  assert.equal(
    /ctx\.roundRect\(/.test(owSrc),
    false,
    'overworldRenderer must use drawRoundRect instead of unguarded ctx.roundRect'
  );
  assert.ok(
    fs.existsSync('src/render/overworldTerrainCache.ts'),
    'overworldTerrainCache.ts should exist for chunked terrain caching'
  );
  const tokensSrc = fs.readFileSync('src/styles/tokens.css', 'utf8');
  assert.equal(
    /Nunito|Fraunces/i.test(tokensSrc),
    false,
    'tokens.css must not reference unloaded Nunito/Fraunces fonts'
  );
  for (const file of fs.readdirSync('src/render').filter((f) => f.endsWith('.ts'))) {
    const src = fs.readFileSync(`src/render/${file}`, 'utf8');
    assert.equal(
      /Nunito|Fraunces/i.test(src),
      false,
      `src/render/${file} must not reference unloaded Nunito/Fraunces fonts`
    );
  }
});

test('overworldTerrainCache invalidates only the affected 16x16 chunk on tile/bridge update', async () => {
  const { createOverworldTerrainCache } = await import('../../src/render/overworldTerrainCache.ts');
  const st = createGameState({ seed: 'chunk-cache', mode: 'cozy' });
  const cache = createOverworldTerrainCache();
  // Pure chunk-tracking API works without DOM
  assert.equal(cache.getDirtyChunkCount(st.world), 0);
  cache.invalidateTile(st.world, 18, 34); // chunk (1, 2)
  cache.invalidateTile(st.world, 19, 35); // same chunk (1, 2)
  assert.equal(cache.getDirtyChunkCount(st.world), 1);
  cache.invalidateTile(st.world, 40, 10); // chunk (2, 0)
  assert.equal(cache.getDirtyChunkCount(st.world), 2);
  cache.clearWorld(st.world);
  assert.equal(cache.getDirtyChunkCount(st.world), 0);
});

test('minimapRenderer handles invalid/#rgb hex colors safely and dims undiscovered NPCs', async () => {
  const { hexToRgb } = await import('../../src/render/minimapRenderer.ts');
  assert.deepEqual(hexToRgb('#0f8'), [0, 255, 136]);
  assert.deepEqual(hexToRgb('#112233'), [17, 34, 51]);
  assert.deepEqual(hexToRgb('not-a-color'), [27, 36, 44]);

  const st = createGameState({ seed: 'minimap-npc', mode: 'cozy' });
  const npc = st.world.npcs[0];
  assert.ok(npc, 'expected at least one NPC on hearth isle');
  // Mark NPC tile undiscovered
  st.world.discovered[npc.ty * st.world.size + npc.tx] = 0;

  const ctx = makeMockCtx();
  renderWorldMap(ctx, 200, st, true);
  // Find globalAlpha set right before NPC arc (0.55 or < 1)
  assert.ok(
    ctx.alphas.some((a) => a > 0 && a < 0.7),
    'undiscovered NPC should be drawn dimmed when showAllEntrances is true'
  );
});

test('src/core/types.ts is completely DOM-free (no ParticleSystem, AudioSystem, CaveRenderInsets, CanvasRenderingContext2D)', () => {
  const src = fs.readFileSync('src/core/types.ts', 'utf8');
  assert.equal(
    /CanvasRenderingContext2D/.test(src),
    false,
    'src/core/types.ts must not reference CanvasRenderingContext2D'
  );
  assert.equal(
    /export interface ParticleSystem/.test(src),
    false,
    'ParticleSystem belongs in src/render/renderTypes.ts'
  );
  assert.equal(
    /export interface AudioSystem/.test(src),
    false,
    'AudioSystem belongs in src/audio/audioTypes.ts'
  );
  assert.equal(
    /export interface CaveRenderInsets/.test(src),
    false,
    'CaveRenderInsets belongs in src/render/renderTypes.ts'
  );
});
