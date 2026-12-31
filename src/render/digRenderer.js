/**
 * Cozy Tap-to-Dig cross-section cave renderer.
 * Fits portrait phones cleanly with chunky tappable tiles, soft rock illumination,
 * Moss Lantern vein sparkles through earth, subtle relic compass glow, and
 * screenToTile() coordinate mapping for effortless one-tap digging.
 */

import { DIG, DIG_TILE } from '../core/digDungeon.js';

const DIG_PALETTE = {
  1: { sky: '#363b2d', bg: '#26231c', dirt: '#7a593a', dirtHi: '#936e4b', stone: '#686d6f', stoneHi: '#8a9194', bedrock: '#322f29', accent: '#f3a83b' },
  2: { sky: '#1b3136', bg: '#152124', dirt: '#3e5456', dirtHi: '#4e686b', stone: '#4c5f63', stoneHi: '#6b8287', bedrock: '#1b2629', accent: '#58e8d4' },
  3: { sky: '#2f4152', bg: '#202b36', dirt: '#5c6a73', dirtHi: '#74858f', stone: '#7a8387', stoneHi: '#9fa9ad', bedrock: '#2c353d', accent: '#8bd0ff' },
  4: { sky: '#527799', bg: '#304352', dirt: '#86998b', dirtHi: '#a2b5a6', stone: '#aeb8b2', stoneHi: '#cfd9d3', bedrock: '#4c5c59', accent: '#ffd65c' }
};

export function createDigRenderer() {
  let lastView = { scale: 1, offX: 0, offY: 0, camY: 0, width: 390, height: 635 };
  let camY = 120;
  let lastCaveId = null;

  function render(ctx, width, height, state, particles, t, insets = {}) {
    const cave = state.activeDungeon;
    if (!cave || cave.style !== 'dig') return;
    const p = cave.player;
    const pal = DIG_PALETTE[cave.tier] || DIG_PALETTE[1];

    // Dedicated framed window between the top HUD and bottom inventory strip
    const topPad = Math.max(0, Math.round(insets.top ?? 0));
    const botPad = Math.max(0, Math.round(insets.bottom ?? 0));
    const playH = Math.max(160, height - topPad - botPad);
    const playCenterY = topPad + playH / 2;

    // Fit full cave width comfortably across narrow portrait phones (and cap zoom on desktop)
    const worldPxW = cave.width * DIG_TILE;
    const worldPxH = cave.height * DIG_TILE;
    const scale = Math.max(0.64, Math.min(1.04, (width - 16) / worldPxW));
    const viewH = playH / scale;

    const targetCamY = p.visY;
    if (lastCaveId !== cave.id) {
      camY = targetCamY;
      lastCaveId = cave.id;
    } else {
      camY += (targetCamY - camY) * 0.14;
    }

    const clampedCamY =
      worldPxH <= viewH
        ? worldPxH / 2
        : Math.max(viewH / 2 - 10, Math.min(worldPxH - viewH / 2 + 12, camY));

    const offX = Math.round((width - worldPxW * scale) / 2);
    const offY = Math.round(playCenterY - clampedCamY * scale);
    lastView = { scale, offX, offY, camY: clampedCamY, width, height };

    // Clean deep frame behind top/bottom UI bands
    ctx.fillStyle = '#151916';
    ctx.fillRect(0, 0, width, height);

    // Clip cave cleanly inside its dedicated scrolling window
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topPad, width, playH);
    ctx.clip();

    // Cave backdrop inside framed window
    const bg = ctx.createLinearGradient(0, topPad, 0, topPad + playH);
    bg.addColorStop(0, pal.sky);
    bg.addColorStop(0.28, pal.bg);
    bg.addColorStop(1, '#141714');
    ctx.fillStyle = bg;
    ctx.fillRect(0, topPad, width, playH);

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const minTy = Math.max(0, Math.floor((clampedCamY - viewH / 2) / DIG_TILE) - 1);
    const maxTy = Math.min(cave.height - 1, Math.ceil((clampedCamY + viewH / 2) / DIG_TILE) + 1);
    const lantern = Boolean(state.gear.lantern);

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = 0; tx < cave.width; tx++) {
        const idx = ty * cave.width + tx;
        const tile = cave.tiles[idx];
        const px = tx * DIG_TILE;
        const py = ty * DIG_TILE;
        const isRev = cave.revealed[idx] === 1;
        const distPlayer = Math.hypot(tx - p.tx, ty - p.ty);

        if (tile === DIG.AIR) {
          if (isRev || distPlayer < 3.6) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
            ctx.fillRect(px + 1, py + 1, DIG_TILE - 2, DIG_TILE - 2);
          }
          continue;
        }

        if (tile === DIG.BEDROCK) {
          ctx.fillStyle = pal.bedrock;
          ctx.fillRect(px, py, DIG_TILE + 0.5, DIG_TILE + 0.5);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
          ctx.fillRect(px + 3, py + 3, DIG_TILE - 6, 4);
          continue;
        }

        // Fogged rock stays dim & cozy until revealed or lit by lantern
        const dim = !isRev && distPlayer > (lantern ? 4.8 : 3.0);

        if (tile === DIG.DIRT) {
          ctx.fillStyle = dim ? '#221f1a' : pal.dirt;
          ctx.beginPath();
          ctx.roundRect(px + 1, py + 1, DIG_TILE - 2, DIG_TILE - 2, 5);
          ctx.fill();
          if (!dim) {
            ctx.fillStyle = pal.dirtHi;
            ctx.fillRect(px + 4, py + 3, DIG_TILE - 8, 5);
            if ((tx * 7 + ty * 13) % 5 === 0) {
              ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
              ctx.beginPath();
              ctx.arc(px + 14, py + 22, 3, 0, Math.PI * 2);
              ctx.arc(px + 25, py + 18, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        } else if (tile === DIG.STONE) {
          ctx.fillStyle = dim ? '#232628' : pal.stone;
          ctx.beginPath();
          ctx.roundRect(px + 1, py + 1, DIG_TILE - 2, DIG_TILE - 2, 7);
          ctx.fill();
          if (!dim) {
            ctx.fillStyle = pal.stoneHi;
            ctx.beginPath();
            ctx.roundRect(px + 4, py + 4, DIG_TILE - 12, 8, 4);
            ctx.fill();
          }
        } else if (tile === DIG.MOSS) {
          ctx.fillStyle = dim ? '#202624' : '#355f57';
          ctx.beginPath();
          ctx.roundRect(px + 1, py + 1, DIG_TILE - 2, DIG_TILE - 2, 6);
          ctx.fill();
          if (!dim || lantern) {
            const g = 0.65 + 0.35 * Math.sin(t * 3 + tx + ty);
            ctx.fillStyle = `rgba(88, 232, 212, ${dim ? 0.35 * g : g})`;
            ctx.beginPath();
            ctx.arc(px + 14, py + 18, 5, 0, Math.PI * 2);
            ctx.arc(px + 24, py + 22, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (tile === DIG.CRYSTAL || tile === DIG.SHIMMER) {
          ctx.fillStyle = dim ? '#222428' : '#3c4d59';
          ctx.beginPath();
          ctx.roundRect(px + 1, py + 1, DIG_TILE - 2, DIG_TILE - 2, 6);
          ctx.fill();
          if (!dim || (tile === DIG.SHIMMER && lantern)) {
            const pulse = 0.7 + 0.3 * Math.sin(t * 4 + tx * 2);
            ctx.fillStyle = tile === DIG.SHIMMER ? pal.accent : '#9cd6f5';
            ctx.globalAlpha = dim ? 0.55 * pulse : 1;
            ctx.beginPath();
            ctx.moveTo(px + 19, py + 6);
            ctx.lineTo(px + 28, py + 19);
            ctx.lineTo(px + 19, py + 31);
            ctx.lineTo(px + 10, py + 19);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(px + 16, py + 15, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        } else if (tile === DIG.BOUNCE) {
          ctx.fillStyle = '#eadec5';
          ctx.fillRect(px + 14, py + 18, 10, 18);
          ctx.fillStyle = '#e8685c';
          ctx.beginPath();
          ctx.ellipse(px + 19, py + 17, 15, 9, 0, Math.PI, 0, false);
          ctx.lineTo(px + 34, py + 21);
          ctx.lineTo(px + 4, py + 21);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#fff0d9';
          ctx.beginPath();
          ctx.arc(px + 13, py + 13, 2.5, 0, Math.PI * 2);
          ctx.arc(px + 24, py + 14, 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === DIG.WATER) {
          ctx.fillStyle = 'rgba(84, 168, 198, 0.58)';
          ctx.beginPath();
          ctx.roundRect(px + 2, py + 8, DIG_TILE - 4, DIG_TILE - 10, 6);
          ctx.fill();
          ctx.strokeStyle = 'rgba(220, 248, 255, 0.55)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 8, py + 14 + Math.sin(t * 3 + tx) * 1.5);
          ctx.lineTo(px + 28, py + 14 - Math.sin(t * 3 + tx) * 1.5);
          ctx.stroke();
        } else if (tile === DIG.PORTAL) {
          const pulse = 0.85 + 0.15 * Math.sin(t * 4);
          ctx.fillStyle = 'rgba(240, 198, 104, 0.25)';
          ctx.beginPath();
          ctx.ellipse(px + 19, py + 19, 16 * pulse, 18 * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffdf85';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(px + 19, py + 19, 11, 14, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255, 248, 224, 0.65)';
          ctx.beginPath();
          ctx.ellipse(px + 19, py + 19, 6, 9, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === DIG.RELIC && !cave.relicCollected) {
          const fy = Math.sin(t * 3.8) * 3.5;
          ctx.fillStyle = pal.accent + '44';
          ctx.beginPath();
          ctx.arc(px + 19, py + 19 + fy, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = pal.accent;
          ctx.beginPath();
          ctx.moveTo(px + 19, py + 5 + fy);
          ctx.lineTo(px + 31, py + 19 + fy);
          ctx.lineTo(px + 19, py + 33 + fy);
          ctx.lineTo(px + 7, py + 19 + fy);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(px + 15, py + 14 + fy, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Subtle target ring when hopping toward a tapped tile
    if (p.targetQueue.length > 0) {
      const tgt = p.targetQueue[0];
      ctx.strokeStyle = 'rgba(255, 232, 160, 0.7)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(tgt.tx * DIG_TILE + 4, tgt.ty * DIG_TILE + 4, DIG_TILE - 8, DIG_TILE - 8, 8);
      ctx.stroke();
    }

    // Explorer sprite with warm cozy lantern glow
    const grad = ctx.createRadialGradient(p.visX, p.visY, 8, p.visX, p.visY, lantern ? 165 : 108);
    grad.addColorStop(0, lantern ? 'rgba(130, 245, 224, 0.24)' : 'rgba(255, 220, 140, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.visX, p.visY, lantern ? 165 : 108, 0, Math.PI * 2);
    ctx.fill();

    const hopOffset = p.hopTimer > 0 ? Math.sin((p.hopTimer / 0.16) * Math.PI) * 6 : 0;
    const sx = 1 + p.bounceSquash * 0.2;
    const sy = 1 - p.bounceSquash * 0.18;

    ctx.save();
    ctx.translate(p.visX, p.visY + 12 - hopOffset);
    ctx.scale(sx, sy);

    ctx.fillStyle = state.gear.cloak ? '#3d8073' : '#f2ede1';
    ctx.beginPath();
    ctx.roundRect(-9, -18, 18, 17, 7);
    ctx.fill();
    ctx.fillStyle = state.gear.spring_boots ? '#f2c14e' : '#5e4630';
    ctx.fillRect(-7, -3, 5.5, 3.5);
    ctx.fillRect(1.5, -3, 5.5, 3.5);
    ctx.fillStyle = '#f9e1c6';
    ctx.beginPath();
    ctx.arc(0, -21, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4c6348';
    ctx.beginPath();
    ctx.ellipse(0, -25, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -26, 6, Math.PI, 0, false);
    ctx.fill();
    ctx.fillStyle = '#202420';
    ctx.beginPath();
    ctx.arc(p.facing * 2.5 - 2.2, -21, 1.4, 0, Math.PI * 2);
    ctx.arc(p.facing * 2.5 + 2.2, -21, 1.4, 0, Math.PI * 2);
    ctx.fill();
    if (lantern) {
      ctx.fillStyle = '#6cf2de';
      ctx.beginPath();
      ctx.arc(p.facing * 11, -13, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    particles.render(ctx);
    ctx.restore();
    ctx.restore(); // exit framed window clip

    // Subtle hairline borders separating the top/bottom UI bands from the cave
    ctx.fillStyle = 'rgba(242, 232, 206, 0.14)';
    if (topPad > 0) ctx.fillRect(0, topPad, width, 1);
    if (botPad > 0) ctx.fillRect(0, height - botPad - 1, width, 1);

    // Subtle centered directional pip inside the framed window (always pointing down to Relic/Exit)
    const targetPos = cave.portalPos;
    const dx = (targetPos.tx + 0.5) * DIG_TILE - p.visX;
    const dy = (targetPos.ty + 0.5) * DIG_TILE - p.visY;
    if (Math.hypot(dx, dy) > 150) {
      const bx = width / 2;
      const by = dy >= 0 ? topPad + playH - 20 : topPad + 20;
      ctx.fillStyle = 'rgba(24, 30, 26, 0.85)';
      ctx.strokeStyle = 'rgba(242, 232, 206, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx - 40, by - 12, 80, 24, 99);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = cave.relicCollected ? '#ffdf85' : pal.accent;
      ctx.font = '800 11px "Nunito", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tilesAway = Math.round(Math.hypot(dx, dy) / DIG_TILE);
      const arrow = dy >= 0 ? '↓' : '↑';
      ctx.fillText(cave.relicCollected ? `${arrow} Exit ${tilesAway}` : `${arrow} Relic ${tilesAway}`, bx, by);
    }
  }

  function screenToTile(screenX, screenY) {
    const wx = (screenX - lastView.offX) / lastView.scale;
    const wy = (screenY - lastView.offY) / lastView.scale;
    return {
      tx: Math.floor(wx / DIG_TILE),
      ty: Math.floor(wy / DIG_TILE)
    };
  }

  return { render, screenToTile };
}
