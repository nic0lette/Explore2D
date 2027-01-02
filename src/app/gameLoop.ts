/**
 * Fixed-timestep rAF game loop with pause-aware idle skipping,
 * clean visibility clock resync, and double-start protection.
 */

import { FIXED_DT } from '../core/constants.ts';

export interface GameLoopOptions {
  isTitle: () => boolean;
  isPaused: () => boolean;
  stepSim: (dt: number) => void;
  tickTimers: (rawDt: number, paused: boolean) => void;
  render: (simTime: number) => void;
}

export function createGameLoop(opts: GameLoopOptions) {
  let rafId: number | null = null;
  let lastFrameMs = 0;
  let accumulator = 0;
  let simTime = 0;

  function frame(nowMs: number): void {
    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    const inTitle = opts.isTitle();
    const paused = opts.isPaused();

    if (!inTitle && !paused) {
      simTime += rawDt;
      accumulator += rawDt;
      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 4 && !opts.isPaused()) {
        opts.stepSim(FIXED_DT);
        accumulator -= FIXED_DT;
        steps++;
      }
      if (steps >= 4 || opts.isPaused()) accumulator = 0;
    } else {
      accumulator = 0;
      if (inTitle) simTime += rawDt;
    }

    opts.tickTimers(rawDt, paused || inTitle);
    opts.render(simTime);
    rafId = requestAnimationFrame(frame);
  }

  function start(): void {
    if (rafId !== null) return;
    lastFrameMs = performance.now();
    accumulator = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stop(): void {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    accumulator = 0;
  }

  function resetClock(): void {
    lastFrameMs = performance.now();
    accumulator = 0;
  }

  return { start, stop, resetClock };
}
