/**
 * Dreamy Floating Lantern Drift cavern renderer.
 * Renders soft rounded stone islands, swirling wind currents, luminous spore pads,
 * floating chime motes, golden ribbon trails, and smooth radial lantern mist cutouts.
 */

import { RESOURCE_META } from '../core/constants.js';

const DRIFT_PALETTE = {
  1: { top: '#283329', mid: '#1f2b27', bot: '#312c22', wall: '#3e4738', island: '#525f4a', moss: '#88ba6c', accent: '#f3a83b' },
  2: { top: '#14262b', mid: '#183236', bot: '#122126', wall: '#284247', island: '#37585e', moss: '#52dbc7', accent: '#58e8d4' },
  3: { top: '#26384a', mid: '#324a5e', bot: '#212e3d', wall: '#4e6373', island: '#687d8c', moss: '#a8d5f5', accent: '#8bd0ff' },
  4: { top: '#436987', mid: '#5f8aa3', bot: '#385469', wall: '#7896a3', island: '#9eb8b2', moss: '#c2e8a0', accent: '#ffd65c' }
};

export function createDriftRenderer() {
  const lightCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const lightCtx = lightCanvas ? lightCanvas.getContext('2d') : null;
  let camX = 310;
  let camY = 120;
  let lastCaveId = null;

  function render(ctx, width, height, state, particles, t, insets = {}) {
    const cave = state.activeDungeon;
    if (!cave || cave.style !== 'drift') return;
    const p = cave.player;
    const pal = DRIFT_PALETTE[cave.tier] || DRIFT_PALETTE[1];
    const lantern = Boolean(state.gear.lantern);

    // Dedicated framed window between top HUD and bottom inventory strip
    const topPad = Math.max(0, Math.round(insets.top ?? 0));
    const botPad = Math.max(0, Math.round(insets.bottom ?? 0));
    const playH = Math.max(160, height - topPad - botPad);
    const playCenterY = topPad + playH / 2;

    // Fit full cavern width gracefully on portrait phones
    const scale = Math.max(0.62, Math.min(1.05, width / cave.width));
    const viewW = width / scale;
    const viewH = playH / scale;

    const lookAhead = Math.max(0, Math.min(95, p.vy * 0.32));
    const targetCamY = p.y + lookAhead;

    if (lastCaveId !== cave.id) {
      camX = p.x;
      camY = targetCamY;
      lastCaveId = cave.id;
    } else {
      camX += (p.x - camX) * 0.1;
      camY += (targetCamY - camY) * 0.09;
    }

    const drawCamX = cave.width <= viewW ? cave.width / 2 : Math.max(viewW / 2, Math.min(cave.width - viewW / 2, camX));
    const drawCamY = cave.height <= viewH ? cave.height / 2 : Math.max(viewH / 2, Math.min(cave.height - viewH / 2, camY));

    const offX = Math.round(width / 2 - drawCamX * scale);
    const offY = Math.round(playCenterY - drawCamY * scale);

    // Clean deep frame behind top/bottom UI bands
    ctx.fillStyle = '#151916';
    ctx.fillRect(0, 0, width, height);

    // Clip cavern cleanly inside its dedicated window
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topPad, width, playH);
    ctx.clip();

    // 1. Atmospheric gradient backdrop
    const bg = ctx.createLinearGradient(0, topPad, 0, topPad + playH);
    bg.addColorStop(0, pal.top);
    bg.addColorStop(0.55, pal.mid);
    bg.addColorStop(1, pal.bot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, topPad, width, playH);

    // Floating background motes (parallax)
    ctx.fillStyle = 'rgba(255, 245, 210, 0.16)';
    for (let i = 0; i < 18; i++) {
      const mx = ((i * 97 + Math.sin(t * 0.3 + i) * 28) % width + width) % width;
      const my = topPad + (((i * 131 - drawCamY * 0.25 + t * 8) % playH) + playH) % playH;
      ctx.beginPath();
      ctx.arc(mx, my, 1.5 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    // Soft glowing cavern walls
    ctx.fillStyle = pal.wall;
    ctx.fillRect(0, 0, 30, cave.height);
    ctx.fillRect(cave.width - 30, 0, 30, cave.height);
    ctx.fillRect(0, 0, cave.width, 52);
    ctx.fillRect(0, cave.height - 46, cave.width, 46);

    // 2. Wind current ribbons
    for (const c of cave.currents) {
      if (c.gateId && cave.gates.some((g) => g.id === c.gateId && g.open)) continue;
      const ang = Math.atan2(c.vy, c.vx);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(182, 238, 255, 0.05)';
      ctx.beginPath();
      ctx.arc(0, 0, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(195, 244, 255, 0.35)';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      for (let s = -1; s <= 1; s++) {
        const shift = ((t * 68 + s * 28) % 90) - 45;
        ctx.beginPath();
        ctx.moveTo(shift - 18, s * 24);
        ctx.quadraticCurveTo(shift, s * 24 + Math.sin(t * 4 + s) * 6, shift + 18, s * 24);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Soft moss-rimmed rock islands
    for (const isl of cave.islands) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.arc(isl.x, isl.y + 8, isl.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.island;
      ctx.beginPath();
      ctx.arc(isl.x, isl.y, isl.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.moss;
      ctx.beginPath();
      ctx.arc(isl.x, isl.y - isl.r * 0.14, isl.r * 0.92, Math.PI * 1.08, Math.PI * 1.92, false);
      ctx.fill();
    }

    // 4. Bouncy luminous spore pads
    for (const sp of cave.spores) {
      const s = 1 + sp.pulse * 0.35;
      ctx.fillStyle = `rgba(255, 134, 118, ${0.22 + sp.pulse * 0.3})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * s * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8685c';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff0d9';
      ctx.beginPath();
      ctx.arc(sp.x - 6, sp.y - 5, 4 * s, 0, Math.PI * 2);
      ctx.arc(sp.x + 7, sp.y + 4, 3 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Crystal bell & soft root curtain gate
    for (const g of cave.gates) {
      if (g.alpha > 0.02) {
        ctx.globalAlpha = g.alpha;
        ctx.fillStyle = 'rgba(240, 178, 78, 0.25)';
        ctx.fillRect(30, g.y - 8, cave.width - 60, 16);
        ctx.strokeStyle = '#f5ba52';
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.moveTo(30, g.y);
        ctx.lineTo(cave.width - 30, g.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      // Guide conduit from crystal bell to root curtain
      ctx.strokeStyle = g.open ? 'rgba(94, 242, 219, 0.45)' : 'rgba(245, 186, 82, 0.32)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(g.bellX, g.bellY);
      ctx.lineTo(cave.width / 2, g.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bell crystal
      const pulse = 0.85 + 0.15 * Math.sin(t * 4);
      ctx.fillStyle = g.open ? '#5ef2db' : '#f5b042';
      ctx.beginPath();
      ctx.arc(g.bellX, g.bellY, g.bellR * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(g.bellX - 5, g.bellY - 5, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Floating chime motes
    for (const ch of cave.chimes) {
      if (ch.collected) continue;
      const my = ch.y + Math.sin(t * 3.5 + ch.x * 0.05) * 6;
      const col = RESOURCE_META[ch.resource]?.color || '#ffe17a';
      ctx.fillStyle = col + '40';
      ctx.beginPath();
      ctx.arc(ch.x, my, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ch.x, my, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ch.x - 2, my - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Entry daylight shaft (no top exit portal) & bottom Relic Sanctum portal
    const shaftGrad = ctx.createLinearGradient(0, 52, 0, 215);
    shaftGrad.addColorStop(0, 'rgba(255, 240, 195, 0.28)');
    shaftGrad.addColorStop(1, 'rgba(255, 240, 195, 0)');
    ctx.fillStyle = shaftGrad;
    ctx.beginPath();
    ctx.moveTo(cave.spawn.x - 42, 52);
    ctx.lineTo(cave.spawn.x + 42, 52);
    ctx.lineTo(cave.spawn.x + 86, 215);
    ctx.lineTo(cave.spawn.x - 86, 215);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 244, 212, 0.55)';
    ctx.fillRect(cave.spawn.x - 36, 48, 72, 6);

    const drawPortal = (x, y, rad = 26) => {
      const pulse = 0.88 + 0.12 * Math.sin(t * 3.5);
      ctx.fillStyle = 'rgba(255, 222, 130, 0.22)';
      ctx.beginPath();
      ctx.arc(x, y, rad * 1.45 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffdf85';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y, rad * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 248, 224, 0.5)';
      ctx.beginPath();
      ctx.arc(x, y, rad * 0.55, 0, Math.PI * 2);
      ctx.fill();
    };
    if (cave.relicCollected) {
      drawPortal(cave.relicPos.x, cave.relicPos.y, 28);
    } else {
      const fy = Math.sin(t * 3.6) * 7;
      ctx.fillStyle = pal.accent + '44';
      ctx.beginPath();
      ctx.arc(cave.relicPos.x, cave.relicPos.y + fy, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.moveTo(cave.relicPos.x, cave.relicPos.y - 20 + fy);
      ctx.lineTo(cave.relicPos.x + 18, cave.relicPos.y + fy);
      ctx.lineTo(cave.relicPos.x, cave.relicPos.y + 20 + fy);
      ctx.lineTo(cave.relicPos.x - 18, cave.relicPos.y + fy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cave.relicPos.x - 5, cave.relicPos.y - 6 + fy, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 8. Golden ribbon trail
    if (p.trail.length > 2) {
      for (let i = 1; i < p.trail.length; i++) {
        const a = p.trail[i - 1];
        const b = p.trail[i];
        const alpha = Math.max(0, (b.life / 0.45) * 0.45);
        ctx.strokeStyle = lantern ? `rgba(104, 242, 222, ${alpha})` : `rgba(255, 218, 128, ${alpha})`;
        ctx.lineWidth = (b.life / 0.45) * 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // 9. Floating lantern-explorer
    const halo = ctx.createRadialGradient(p.x, p.y, 6, p.x, p.y, lantern ? 115 : 72);
    halo.addColorStop(0, lantern ? 'rgba(110, 242, 224, 0.34)' : 'rgba(255, 218, 128, 0.32)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(p.x, p.y, lantern ? 115 : 72, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.max(-0.28, Math.min(0.28, p.vx * 0.0014)));
    if (state.gear.glider) {
      // Leaf Glider canopy (visible only once crafted)
      ctx.fillStyle = '#9fe084';
      ctx.strokeStyle = '#314231';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -14, 21, 7.5, 0, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Fluttering scarf / cloak tail reacting to fall speed
      const lift = Math.max(-4, Math.min(18, p.vy * 0.065));
      const wave = Math.sin(t * 10 + p.y * 0.05) * 3.5;
      ctx.fillStyle = state.gear.cloak ? '#4ca896' : '#f2c97d';
      ctx.beginPath();
      ctx.moveTo(-4, -9);
      ctx.quadraticCurveTo(-8 + wave, -16 - lift * 0.55, -2 + wave * 0.8, -20 - lift);
      ctx.quadraticCurveTo(4 + wave * 0.6, -15 - lift * 0.5, 4, -9);
      ctx.closePath();
      ctx.fill();
    }
    // Explorer cloak body
    ctx.fillStyle = state.gear.cloak ? '#3d8073' : '#f2ede1';
    ctx.beginPath();
    ctx.roundRect(-8, -8, 16, 16, 7);
    ctx.fill();
    // Head & hat
    ctx.fillStyle = '#f9e1c6';
    ctx.beginPath();
    ctx.arc(0, -11, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4c6348';
    ctx.beginPath();
    ctx.arc(0, -13, 5.8, Math.PI, 0, false);
    ctx.fill();
    ctx.fillStyle = '#202420';
    ctx.beginPath();
    ctx.arc(p.facing * 2.2 - 2, -11, 1.3, 0, Math.PI * 2);
    ctx.arc(p.facing * 2.2 + 2, -11, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    particles.render(ctx);
    ctx.restore(); // exit world transform

    // 10. Feathered atmospheric mist bands with smooth integer lightCanvas cutouts (clipped to window)
    if (cave.darkBands.length > 0 && lightCanvas && lightCtx) {
      const lw = Math.max(1, Math.round(width));
      const lh = Math.max(1, Math.round(height));
      if (lightCanvas.width !== lw || lightCanvas.height !== lh) {
        lightCanvas.width = lw;
        lightCanvas.height = lh;
      }
      lightCtx.globalCompositeOperation = 'source-over';
      lightCtx.clearRect(0, 0, lw, lh);

      const mistAlpha = lantern ? 0.42 : 0.66;
      const mistRgb = lantern ? '10, 18, 22' : '8, 14, 18';
      for (const db of cave.darkBands) {
        const sy0 = db.y0 * scale + offY;
        const sy1 = db.y1 * scale + offY;
        const feather = Math.max(54, (sy1 - sy0) * 0.28);
        const top = sy0 - feather;
        const bot = sy1 + feather;
        const span = Math.max(1, bot - top);
        const grad = lightCtx.createLinearGradient(0, top, 0, bot);
        grad.addColorStop(0, `rgba(${mistRgb}, 0)`);
        grad.addColorStop(Math.min(0.45, feather / span), `rgba(${mistRgb}, ${mistAlpha})`);
        grad.addColorStop(Math.max(0.55, 1 - feather / span), `rgba(${mistRgb}, ${mistAlpha})`);
        grad.addColorStop(1, `rgba(${mistRgb}, 0)`);
        lightCtx.fillStyle = grad;
        lightCtx.fillRect(0, top, lw, span);
      }

      lightCtx.globalCompositeOperation = 'destination-out';
      const punch = (wx, wy, rad) => {
        const sx = wx * scale + offX;
        const sy = wy * scale + offY;
        const sr = rad * scale;
        if (sx < -sr || sy < -sr || sx > lw + sr || sy > lh + sr) return;
        const g = lightCtx.createRadialGradient(sx, sy, sr * 0.16, sx, sy, sr);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lightCtx.fillStyle = g;
        lightCtx.beginPath();
        lightCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        lightCtx.fill();
      };

      punch(p.x, p.y + (lantern ? 42 : 22), lantern ? 265 : 140);
      for (const ch of cave.chimes) {
        if (!ch.collected) punch(ch.x, ch.y, 44);
      }
      for (const sp of cave.spores) {
        punch(sp.x, sp.y, 58);
      }
      lightCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(lightCanvas, 0, 0, width, height);
    }

    ctx.restore(); // exit framed window clip

    // Subtle hairline borders separating the top/bottom UI bands from the cavern
    ctx.fillStyle = 'rgba(242, 232, 206, 0.14)';
    if (topPad > 0) ctx.fillRect(0, topPad, width, 1);
    if (botPad > 0) ctx.fillRect(0, height - botPad - 1, width, 1);

    // Centered directional pill inside the framed window pointing down toward Bell / Relic / Exit
    const closedGate = cave.gates.find((g) => !g.open);
    let labelTarget = cave.relicPos;
    let labelPrefix = cave.relicCollected ? 'Exit' : 'Relic';
    let labelColor = cave.relicCollected ? '#ffdf85' : pal.accent;
    if (closedGate && !cave.relicCollected && p.y < closedGate.y) {
      labelTarget = { x: closedGate.bellX, y: closedGate.bellY };
      labelPrefix = 'Bell';
      labelColor = '#f5ba52';
    }
    const dx = labelTarget.x - p.x;
    const dy = labelTarget.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 160) {
      const bx = width / 2;
      const by = dy >= 0 ? topPad + playH - 20 : topPad + 20;
      ctx.fillStyle = 'rgba(24, 30, 26, 0.85)';
      ctx.strokeStyle = 'rgba(242, 232, 206, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx - 42, by - 12, 84, 24, 99);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = labelColor;
      ctx.font = '800 11px "Nunito", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const arrow = dy >= 0 ? '↓' : '↑';
      const stepsAway = Math.max(1, Math.round(dist / 40));
      ctx.fillText(`${arrow} ${labelPrefix} ${stepsAway}`, bx, by);
    }
  }

  return { render };
}
