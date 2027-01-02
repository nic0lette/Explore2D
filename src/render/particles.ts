/**
 * Lightweight particle and floating text callout system shared by both renderers.
 */

import type { ParticleEmitOptions, ParticleSystem } from '../core/types.ts';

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
  const particles: Particle[] = [];
  const callouts: Callout[] = [];

  function emit(x: number, y: number, opts: ParticleEmitOptions = {}): void {
    const count = opts.count ?? 6;
    const speed = opts.speed ?? 60;
    const color = opts.color ?? '#fff2cc';
    const size = opts.size ?? 3;
    const life = opts.life ?? 0.5;
    const gravity = opts.gravity ?? 0;
    const spread = opts.spread ?? Math.PI * 2;
    const angle = opts.angle ?? 0;

    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const spd = speed * (0.45 + Math.random() * 0.75);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd + (opts.vyBias ?? 0),
        size: size * (0.7 + Math.random() * 0.6),
        color,
        life: life * (0.75 + Math.random() * 0.5),
        maxLife: life,
        gravity,
        ring: Boolean(opts.ring),
        streak: Boolean(opts.streak)
      });
    }
    // Keep pool lean for mobile 60fps
    if (particles.length > 260) particles.splice(0, particles.length - 260);
  }

  function addCallout(x: number, y: number, text: string, color = '#fff5da'): void {
    callouts.push({
      x,
      y,
      text,
      color,
      life: 1.15,
      maxLife: 1.15
    });
    if (callouts.length > 24) callouts.shift();
  }

  function update(dt: number): void {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        const last = particles.pop();
        if (i < particles.length && last) particles[i] = last;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = callouts.length - 1; i >= 0; i--) {
      const c = callouts[i];
      c.life -= dt;
      c.y -= 26 * dt;
      if (c.life <= 0) {
        const last = callouts.pop();
        if (i < callouts.length && last) callouts[i] = last;
      }
    }
  }

  function render(ctx: CanvasRenderingContext2D): void {
    for (const p of particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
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

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 13px "Nunito", "Inter", system-ui, sans-serif';
    for (const c of callouts) {
      const alpha = Math.min(1, (c.life / c.maxLife) * 1.6);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(20, 24, 20, 0.72)';
      ctx.fillText(c.text, c.x + 1, c.y + 1);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
    }
    ctx.globalAlpha = 1;
  }

  function clear(): void {
    particles.length = 0;
    callouts.length = 0;
  }

  return { emit, addCallout, update, render, clear };
}
