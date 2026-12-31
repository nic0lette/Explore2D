/**
 * Lightweight particle and floating text callout system shared by both renderers.
 */

export function createParticleSystem() {
  const particles = [];
  const callouts = [];
  const pulses = []; // energy conduits when a crystal switch unlocks a gate

  function emit(x, y, opts = {}) {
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

  function addCallout(x, y, text, color = '#fff5da') {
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

  function addPulse(x0, y0, x1, y1, color = '#6ef2e1') {
    pulses.push({ x0, y0, x1, y1, color, life: 0.65, maxLife: 0.65 });
  }

  function update(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        const last = particles.pop();
        if (i < particles.length) particles[i] = last;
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
        if (i < callouts.length) callouts[i] = last;
      }
    }

    for (let i = pulses.length - 1; i >= 0; i--) {
      const pl = pulses[i];
      pl.life -= dt;
      if (pl.life <= 0) {
        const last = pulses.pop();
        if (i < pulses.length) pulses[i] = last;
      }
    }
  }

  function render(ctx) {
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

    for (const pl of pulses) {
      const t = 1 - pl.life / pl.maxLife;
      ctx.globalAlpha = Math.max(0, (1 - t) * 0.9);
      ctx.strokeStyle = pl.color;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(pl.x0, pl.y0);
      ctx.lineTo(pl.x1, pl.y1);
      ctx.stroke();
      ctx.setLineDash([]);

      const px = pl.x0 + (pl.x1 - pl.x0) * t;
      const py = pl.y0 + (pl.y1 - pl.y0) * t;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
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

  function clear() {
    particles.length = 0;
    callouts.length = 0;
    pulses.length = 0;
  }

  return { emit, addCallout, addPulse, update, render, clear };
}
