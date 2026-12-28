/**
 * Atmospheric side-scrolling puzzle-platformer dungeon renderer.
 * Layered parallax cavern backdrop per tier, beveled terrain with moss caps,
 * shaking crumble ledges, bouncy mushrooms, wind updraft streams, switch conduits,
 * lantern-lit dark zones revealing shimmer platforms, and expressive character.
 */

import { DT, DG_TILE, RESOURCE_META } from '../core/constants.js';

const TIER_PALETTE = {
  1: { bgTop: '#2c3026', bgBot: '#464131', rock: '#695c48', rockDark: '#4f4434', cap: '#7aa658', accent: '#f3a83b' },
  2: { bgTop: '#16262a', bgBot: '#213a3d', rock: '#41595b', rockDark: '#2f4345', cap: '#46b5a5', accent: '#58e8d4' },
  3: { bgTop: '#283847', bgBot: '#495f70', rock: '#768287', rockDark: '#5b676d', cap: '#9fb8a0', accent: '#8bd0ff' },
  4: { bgTop: '#4c6d8c', bgBot: '#94b5c4', rock: '#b7c2ba', rockDark: '#8e9c96', cap: '#98c77f', accent: '#ffd65c' }
};

export function createDungeonRenderer() {
  const lightCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const lightCtx = lightCanvas ? lightCanvas.getContext('2d') : null;
  let camX = 0;
  let camY = 0;
  let lastDgId = null;

  function render(ctx, width, height, state, particles, t) {
    const dg = state.activeDungeon;
    const p = state.dgPlayer;
    if (!dg || !p) return;

    const pal = TIER_PALETTE[dg.tier] || TIER_PALETTE[1];
    const targetX = p.x + p.w / 2 + p.facing * 40;
    const targetY = p.y + p.h / 2 - 14;
    if (lastDgId !== dg.id) {
      camX = targetX;
      camY = targetY;
      lastDgId = dg.id;
    } else {
      camX += (targetX - camX) * 0.14;
      camY += (targetY - camY) * 0.12;
    }

    const scale = Math.max(0.76, Math.min(1, width / 460));
    const viewW = width / scale;
    const viewH = height / scale;

    // Clamp camera smoothly inside dungeon bounds
    const maxCamX = Math.max(viewW / 2, dg.width * DG_TILE - viewW / 2);
    const maxCamY = Math.max(viewH / 2, dg.height * DG_TILE - viewH / 2);
    const drawCamX = dg.width * DG_TILE <= viewW ? (dg.width * DG_TILE) / 2 : Math.max(viewW / 2, Math.min(maxCamX, camX));
    const drawCamY = dg.height * DG_TILE <= viewH ? (dg.height * DG_TILE) / 2 : Math.max(viewH / 2, Math.min(maxCamY, camY));

    // 1. Parallax gradient backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, pal.bgTop);
    bg.addColorStop(1, pal.bgBot);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle distant rock arches / pillars
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    const parallaxX = -(drawCamX * 0.25) % 180;
    for (let x = parallaxX - 180; x < width + 180; x += 180) {
      ctx.beginPath();
      ctx.roundRect(x, height * 0.15, 58, height * 0.9, 18);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    const parallaxX2 = -(drawCamX * 0.45) % 240;
    for (let x = parallaxX2 - 240; x < width + 240; x += 240) {
      ctx.beginPath();
      ctx.roundRect(x + 40, height * 0.28, 36, height * 0.8, 12);
      ctx.fill();
    }

    const halfW = viewW / 2;
    const halfH = viewH / 2;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(Math.round(halfW - drawCamX), Math.round(halfH - drawCamY));

    const minTx = Math.max(0, Math.floor((drawCamX - halfW) / DG_TILE) - 1);
    const maxTx = Math.min(dg.width - 1, Math.ceil((drawCamX + halfW) / DG_TILE) + 1);
    const minTy = Math.max(0, Math.floor((drawCamY - halfH) / DG_TILE) - 1);
    const maxTy = Math.min(dg.height - 1, Math.ceil((drawCamY + halfH) / DG_TILE) + 1);

    // 2. Draw subtle conduit lines connecting switches to their gates
    for (const sw of dg.switches) {
      for (const g of dg.gates) {
        if (g.switchId !== sw.id) continue;
        ctx.strokeStyle = sw.pressed ? 'rgba(104, 240, 218, 0.55)' : 'rgba(243, 184, 88, 0.35)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo((sw.tx + 0.5) * DG_TILE, (sw.ty + 0.5) * DG_TILE);
        ctx.lineTo((g.tx + 0.5) * DG_TILE, (g.ty + g.height * 0.5) * DG_TILE);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 3. Draw dungeon tiles
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const tile = dg.tiles[ty * dg.width + tx];
        if (tile === DT.EMPTY) continue;
        const px = tx * DG_TILE;
        const py = ty * DG_TILE;

        if (tile === DT.SOLID) {
          ctx.fillStyle = pal.rock;
          ctx.fillRect(px, py, DG_TILE + 0.5, DG_TILE + 0.5);
          ctx.fillStyle = pal.rockDark;
          ctx.fillRect(px + 2, py + DG_TILE - 6, DG_TILE - 4, 6);
          ctx.fillRect(px + DG_TILE - 4, py + 4, 4, DG_TILE - 4);
          // Moss / grass cap when open sky above
          if (ty > 0 && dg.tiles[(ty - 1) * dg.width + tx] !== DT.SOLID && dg.tiles[(ty - 1) * dg.width + tx] !== DT.CLIMB_WALL) {
            ctx.fillStyle = pal.cap;
            ctx.fillRect(px, py, DG_TILE + 0.5, 6);
          }
        } else if (tile === DT.CLIMB_WALL) {
          ctx.fillStyle = '#5a5f66';
          ctx.fillRect(px, py, DG_TILE + 0.5, DG_TILE + 0.5);
          // Grip ridges signaling Wall-Grip Gloves!
          ctx.fillStyle = '#c8d6df';
          for (let ry = 4; ry < DG_TILE; ry += 9) {
            ctx.fillRect(px + 1, py + ry, 5, 3);
            ctx.fillRect(px + DG_TILE - 6, py + ry + 3, 5, 3);
          }
        } else if (tile === DT.SEMISOLID) {
          ctx.fillStyle = '#9e7246';
          ctx.beginPath();
          ctx.roundRect(px, py, DG_TILE, 10, 4);
          ctx.fill();
          ctx.fillStyle = '#c49866';
          ctx.fillRect(px + 2, py + 1, DG_TILE - 4, 3.5);
        } else if (tile === DT.CRUMBLE) {
          const entry = dg.crumbleState.get(`${tx},${ty}`);
          if (entry && entry.state === 'gone') {
            ctx.strokeStyle = 'rgba(230, 215, 185, 0.28)';
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(px + 2, py + 2, DG_TILE - 4, 10);
            ctx.setLineDash([]);
          } else {
            const shake = entry && entry.state === 'shaking' ? Math.sin(t * 58) * 2.5 : 0;
            ctx.fillStyle = entry && entry.state === 'shaking' ? '#d49a68' : '#a8845c';
            ctx.beginPath();
            ctx.roundRect(px + shake, py, DG_TILE, 13, 3);
            ctx.fill();
            // Crack lines
            ctx.strokeStyle = '#473422';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(px + 8 + shake, py + 1);
            ctx.lineTo(px + 14 + shake, py + 8);
            ctx.lineTo(px + 20 + shake, py + 4);
            ctx.stroke();
          }
        } else if (tile === DT.BOUNCE) {
          const anim = dg.bounceAnim.get(`${tx},${ty}`) || 0;
          const squash = anim > 0 ? Math.sin(anim * 26) * 5 : 0;
          // Stem
          ctx.fillStyle = '#eadec5';
          ctx.fillRect(px + 11, py + 12 + squash * 0.4, 10, 20 - squash * 0.4);
          // Bouncy mushroom cap
          ctx.fillStyle = '#e8685c';
          ctx.beginPath();
          ctx.ellipse(px + 16, py + 10 + squash, 16 - squash * 0.4, 9 - squash * 0.35, 0, Math.PI, 0, false);
          ctx.lineTo(px + 32, py + 14 + squash);
          ctx.lineTo(px, py + 14 + squash);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#fff0d9';
          ctx.beginPath();
          ctx.arc(px + 10, py + 7 + squash, 2.5, 0, Math.PI * 2);
          ctx.arc(px + 22, py + 8 + squash, 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === DT.SHIMMER) {
          const hasLantern = Boolean(state.gear.lantern);
          ctx.globalAlpha = hasLantern ? 0.92 : 0.22;
          ctx.fillStyle = hasLantern ? '#58e8d4' : '#8aa8a4';
          ctx.beginPath();
          ctx.roundRect(px + 1, py + 1, DG_TILE - 2, 11, 4);
          ctx.fill();
          if (hasLantern) {
            ctx.fillStyle = '#d4fff8';
            ctx.fillRect(px + 4, py + 2.5, DG_TILE - 8, 3);
          }
          ctx.globalAlpha = 1;
        } else if (tile === DT.THORN) {
          // Soft misty brambles (peaceful hazard)
          ctx.fillStyle = '#6f4250';
          ctx.beginPath();
          ctx.moveTo(px, py + DG_TILE);
          for (let i = 0; i < 4; i++) {
            const bx = px + i * 8;
            ctx.lineTo(bx + 4, py + 14 + (i % 2) * 4);
            ctx.lineTo(bx + 8, py + DG_TILE);
          }
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#b05a72';
          ctx.beginPath();
          ctx.arc(px + 8, py + 21, 2.2, 0, Math.PI * 2);
          ctx.arc(px + 22, py + 20, 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === DT.UPDRAFT) {
          // Rising shimmering wind streams
          ctx.fillStyle = 'rgba(180, 236, 255, 0.08)';
          ctx.fillRect(px, py, DG_TILE, DG_TILE);
          const off = (t * 78 + tx * 11 + ty * 19) % DG_TILE;
          ctx.strokeStyle = 'rgba(205, 244, 255, 0.55)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 10, py + DG_TILE - off + 6);
          ctx.lineTo(px + 10, py + DG_TILE - off - 6);
          ctx.moveTo(px + 22, py + ((DG_TILE - off + 16) % DG_TILE) + 4);
          ctx.lineTo(px + 22, py + ((DG_TILE - off + 16) % DG_TILE) - 8);
          ctx.stroke();
        } else if (tile === DT.GATE) {
          const gate = dg.gates.find((g) => g.tx === tx && ty >= g.ty && ty < g.ty + g.height);
          if (gate && gate.open) {
            ctx.strokeStyle = 'rgba(104, 240, 218, 0.28)';
            ctx.strokeRect(px + 10, py, 12, DG_TILE);
          } else {
            ctx.fillStyle = '#4e595e';
            ctx.fillRect(px + 6, py, 20, DG_TILE);
            ctx.fillStyle = '#f3b24a';
            ctx.fillRect(px + 13, py + 6, 6, DG_TILE - 12);
          }
        } else if (tile === DT.SWITCH) {
          const sw = dg.switches.find((s) => s.tx === tx && s.ty === ty);
          const on = sw?.pressed;
          ctx.fillStyle = '#5c6664';
          ctx.fillRect(px + 6, py + 24, 20, 8);
          ctx.fillStyle = on ? '#5ef2db' : '#f5b042';
          ctx.beginPath();
          ctx.moveTo(px + 10, py + 24);
          ctx.lineTo(px + 16, py + (on ? 14 : 6));
          ctx.lineTo(px + 22, py + 24);
          ctx.closePath();
          ctx.fill();
        } else if (tile === DT.CHECKPOINT) {
          const cp = dg.checkpoints.find((c) => c.tx === tx && c.ty === ty);
          const active = cp?.activated;
          ctx.fillStyle = '#6e5842';
          ctx.fillRect(px + 14, py + 8, 4, 24);
          ctx.fillStyle = active ? '#ffd86b' : '#7b878c';
          ctx.beginPath();
          ctx.arc(px + 16, py + 8, active ? 7 : 5, 0, Math.PI * 2);
          ctx.fill();
          if (active) {
            ctx.fillStyle = 'rgba(255, 216, 107, 0.28)';
            ctx.beginPath();
            ctx.arc(px + 16, py + 8, 16 + Math.sin(t * 5) * 2, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (tile === DT.EXIT_PORTAL) {
          const pulse = 0.85 + 0.15 * Math.sin(t * 4);
          ctx.fillStyle = 'rgba(240, 198, 104, 0.25)';
          ctx.beginPath();
          ctx.ellipse(px + 16, py + 14, 18 * pulse, 24 * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffdf85';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(px + 16, py + 14, 12, 18, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255, 248, 224, 0.65)';
          ctx.beginPath();
          ctx.ellipse(px + 16, py + 14, 7, 12, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === DT.RELIC_PEDESTAL) {
          // Stone dais
          ctx.fillStyle = '#c4c7bd';
          ctx.fillRect(px + 5, py + 22, 22, 10);
          ctx.fillRect(px + 9, py + 16, 14, 6);
          if (!dg.relicCollected) {
            const floatY = Math.sin(t * 3.8) * 5;
            ctx.fillStyle = pal.accent + '44';
            ctx.beginPath();
            ctx.arc(px + 16, py + 2 + floatY, 18, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = pal.accent;
            ctx.beginPath();
            ctx.moveTo(px + 16, py - 10 + floatY);
            ctx.lineTo(px + 25, py + 2 + floatY);
            ctx.lineTo(px + 16, py + 13 + floatY);
            ctx.lineTo(px + 7, py + 2 + floatY);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(px + 13, py - 1 + floatY, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // 4. Collectible resource motes
    for (const m of dg.motes) {
      if (m.collected) continue;
      const mx = (m.tx + 0.5) * DG_TILE;
      const my = (m.ty + 0.5) * DG_TILE + Math.sin(t * 4 + m.tx) * 4;
      const col = RESOURCE_META[m.resource]?.color || '#ffe17a';
      ctx.fillStyle = col + '40';
      ctx.beginPath();
      ctx.arc(mx, my, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(mx - 1.5, my - 1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Player sprite with squash/stretch & active gear visuals
    const pcx = p.x + p.w / 2;
    const pby = p.y + p.h;
    ctx.save();
    ctx.translate(pcx, pby);
    if (p.invulnTimer > 0 && Math.floor(t * 16) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }
    ctx.scale(p.squashX, p.squashY);

    // Leaf Glider canopy
    if (p.gliding) {
      ctx.fillStyle = '#a4e386';
      ctx.strokeStyle = '#385e32';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -32, 22, 7.5, 0, Math.PI, 0, false);
      ctx.lineTo(22, -29);
      ctx.lineTo(-22, -29);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Body cloak
    ctx.fillStyle = state.gear.cloak ? '#3d8073' : '#f2ede1';
    ctx.beginPath();
    ctx.roundRect(-8, -16, 16, 15, 6);
    ctx.fill();

    // Spring Boots accent
    ctx.fillStyle = state.gear.spring_boots ? '#f2c14e' : '#5e4630';
    ctx.fillRect(-6, -3, 5, 3.5);
    ctx.fillRect(1, -3, 5, 3.5);

    // Head
    ctx.fillStyle = '#f9e1c6';
    ctx.beginPath();
    ctx.arc(0, -19, 6.8, 0, Math.PI * 2);
    ctx.fill();

    // Hat
    ctx.fillStyle = '#4c6348';
    ctx.beginPath();
    ctx.ellipse(0, -23, 9, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -24, 5.2, Math.PI, 0, false);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#202420';
    ctx.beginPath();
    ctx.arc(p.facing * 2.5 - 2, -19, 1.3, 0, Math.PI * 2);
    ctx.arc(p.facing * 2.5 + 2, -19, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Lantern orb when owned
    if (state.gear.lantern) {
      ctx.fillStyle = '#6cf2de';
      ctx.beginPath();
      ctx.arc(p.facing * 10, -12, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // 6. Particles & callouts
    particles.render(ctx);

    ctx.restore(); // exit world camera transform

    // 7. Dark zones overlay with smooth radial lantern & sconce cutouts (screen space)
    if (dg.darkZones.length > 0 && lightCanvas && lightCtx) {
      const lw = Math.max(1, Math.round(width));
      const lh = Math.max(1, Math.round(height));
      if (lightCanvas.width !== lw || lightCanvas.height !== lh) {
        lightCanvas.width = lw;
        lightCanvas.height = lh;
      }

      lightCtx.globalCompositeOperation = 'source-over';
      lightCtx.clearRect(0, 0, lw, lh);

      const screenHalfW = width / 2;
      const screenHalfH = height / 2;

      for (const dz of dg.darkZones) {
        const sx = (dz.x * DG_TILE - drawCamX) * scale + screenHalfW;
        const sy = (dz.y * DG_TILE - drawCamY) * scale + screenHalfH;
        const sw = dz.w * DG_TILE * scale;
        const sh = dz.h * DG_TILE * scale;
        lightCtx.fillStyle = state.gear.lantern ? 'rgba(10, 18, 22, 0.72)' : 'rgba(6, 10, 14, 0.88)';
        lightCtx.fillRect(sx, sy, sw, sh);
      }

      lightCtx.globalCompositeOperation = 'destination-out';
      const punch = (wx, wy, rad) => {
        const sx = (wx - drawCamX) * scale + screenHalfW;
        const sy = (wy - drawCamY) * scale + screenHalfH;
        const sr = rad * scale;
        if (sx < -sr || sy < -sr || sx > lw + sr || sy > lh + sr) return;
        const g = lightCtx.createRadialGradient(sx, sy, sr * 0.14, sx, sy, sr);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lightCtx.fillStyle = g;
        lightCtx.beginPath();
        lightCtx.arc(sx, sy, sr, 0, Math.PI * 2);
        lightCtx.fill();
      };

      punch(pcx, p.y + p.h / 2, state.gear.lantern ? 185 : 68);
      for (const cp of dg.checkpoints) {
        if (cp.activated) punch((cp.tx + 0.5) * DG_TILE, (cp.ty + 0.5) * DG_TILE, 120);
      }
      for (const m of dg.motes) {
        if (!m.collected) punch((m.tx + 0.5) * DG_TILE, (m.ty + 0.5) * DG_TILE, 48);
      }
      lightCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(lightCanvas, 0, 0, width, height);
    }
  }

  return { render };
}
