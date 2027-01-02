/**
 * Lightweight fixed-pool particle and floating text callout system shared by both renderers.
 */

import { CANVAS_SANS_FONT } from './canvasUtils.ts';
import type { ParticleEmitOptions, ParticleSystem, ParticleViewport } from './renderTypes.ts';

const MAX_PARTICLES = 260;
const MAX_CALLOUTS = 24;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  ring: boolean;
  streak: boolean;
}

interface Callout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export function createParticleSystem(): ParticleSystem {
  const particlePool: Particle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 0,
    color: '#fff2cc',
    life: 0,
    maxLife: 1,
    gravity: 0,
    ring: false,
    streak: false
  }));
  let particleCount = 0;
  let overwriteCursor = 0;

  const calloutPool: Callout[] = Array.from({ length: MAX_CALLOUTS }, () => ({
    x: 0,
    y: 0,
    text: '',
    color: '#fff5da',
    life: 0,
    maxLife: 1
  }));
  let calloutCount = 0;
  let calloutCursor = 0;

  function emit(x: number, y: number, opts: ParticleEmitOptions = {}): void {
    const count = opts.count ?? 6;
    const speed = opts.speed ?? 60;
    const color = opts.color ?? '#fff2cc';
    const size = opts.size ?? 3;
    const life = Math.max(0.01, opts.life ?? 0.5);
    const gravity = opts.gravity ?? 0;
    const spread = opts.spread ?? Math.PI * 2;
    const angle = opts.angle ?? 0;
    const vyBias = opts.vyBias ?? 0;
    const ring = Boolean(opts.ring);
    const streak = Boolean(opts.streak);

    for (let i = 0; i < count; i++) {
      let slot: Particle;
      if (particleCount < MAX_PARTICLES) {
        slot = particlePool[particleCount++];
      } else {
        slot = particlePool[overwriteCursor];
        overwriteCursor = (overwriteCursor + 1) % MAX_PARTICLES;
      }
      const a = angle + (Math.random() - 0.5) * spread;
      const spd = speed * (0.45 + Math.random() * 0.75);
      const pLife = life * (0.75 + Math.random() * 0.5);
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(a) * spd;
      slot.vy = Math.sin(a) * spd + vyBias;
      slot.size = size * (0.7 + Math.random() * 0.6);
      slot.color = color;
      slot.life = pLife;
      slot.maxLife = pLife;
      slot.gravity = gravity;
      slot.ring = ring;
      slot.streak = streak;
    }
  }

  function addCallout(x: number, y: number, text: string, color = '#fff5da'): void {
    let slot: Callout;
    if (calloutCount < MAX_CALLOUTS) {
      slot = calloutPool[calloutCount++];
    } else {
      slot = calloutPool[calloutCursor];
      calloutCursor = (calloutCursor + 1) % MAX_CALLOUTS;
    }
    slot.x = x;
    slot.y = y;
    slot.text = text;
    slot.color = color;
    slot.life = 1.15;
    slot.maxLife = 1.15;
  }

  function update(dt: number): void {
    for (let i = particleCount - 1; i >= 0; i--) {
      const p = particlePool[i];
      p.life -= dt;
      if (p.life <= 0) {
        particleCount--;
        if (i < particleCount) {
          const tmp = particlePool[i];
          particlePool[i] = particlePool[particleCount];
          particlePool[particleCount] = tmp;
        }
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = calloutCount - 1; i >= 0; i--) {
      const c = calloutPool[i];
      c.life -= dt;
      c.y -= 26 * dt;
      if (c.life <= 0) {
        calloutCount--;
        if (i < calloutCount) {
          const tmp = calloutPool[i];
          calloutPool[i] = calloutPool[calloutCount];
          calloutPool[calloutCount] = tmp;
        }
      }
    }
  }

  function render(ctx: CanvasRenderingContext2D, view?: ParticleViewport): void {
    if (particleCount === 0 && calloutCount === 0) return;

    ctx.save();
    for (let i = 0; i < particleCount; i++) {
      const p = particlePool[i];
      if (view) {
        const pad = Math.max(12, p.size * 2.5);
        if (
          p.x < view.minX - pad ||
          p.x > view.maxX + pad ||
          p.y < view.minY - pad ||
          p.y > view.maxY + pad
        ) {
          continue;
        }
      }
      const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = alpha;
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.85 - alpha * 1.15), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.streak) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, p.size * 0.65);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (calloutCount > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 13px ${CANVAS_SANS_FONT}`;
      for (let i = 0; i < calloutCount; i++) {
        const c = calloutPool[i];
        if (
          view &&
          (c.x < view.minX - 80 || c.x > view.maxX + 80 || c.y < view.minY - 32 || c.y > view.maxY + 32)
        ) {
          continue;
        }
        const alpha = Math.max(0, Math.min(1, (c.life / c.maxLife) * 1.6));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(20, 24, 20, 0.72)';
        ctx.fillText(c.text, c.x + 1, c.y + 1);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
      }
    }
    ctx.restore();
  }

  function clear(): void {
    particleCount = 0;
    overwriteCursor = 0;
    calloutCount = 0;
    calloutCursor = 0;
  }

  return { emit, addCallout, update, render, clear };
}
