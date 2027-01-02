/**
 * Dreamy Floating Lantern Drift cavern renderer.
 */

import { DRIFT_TUNING, RESOURCE_META } from '../core/constants.ts';
import type { DriftCave, GameState, TierNumber } from '../core/types.ts';
import { formatNumber, t as translate } from '../i18n/core.ts';
import {
  CANVAS_SANS_FONT,
  createLabelMeasureCache,
  drawRoundRect,
  makeRadialSprite,
  makeVerticalFeatherSprite
} from './canvasUtils.ts';
import type { CaveRenderInsets, ParticleSystem } from './renderTypes.ts';

interface DriftPalette {
  top: string;
  mid: string;
  bot: string;
  wall: string;
  island: string;
  moss: string;
  accent: string;
}

const DRIFT_PALETTE: Record<TierNumber, DriftPalette> = {
  1: {
    top: '#283329',
    mid: '#1f2b27',
    bot: '#312c22',
    wall: '#3e4738',
    island: '#525f4a',
    moss: '#88ba6c',
    accent: '#f3a83b'
  },
  2: {
    top: '#14262b',
    mid: '#183236',
    bot: '#122126',
    wall: '#284247',
    island: '#37585e',
    moss: '#52dbc7',
    accent: '#58e8d4'
  },
  3: {
    top: '#26384a',
    mid: '#324a5e',
    bot: '#212e3d',
    wall: '#4e6373',
    island: '#687d8c',
    moss: '#a8d5f5',
    accent: '#8bd0ff'
  },
  4: {
    top: '#436987',
    mid: '#5f8aa3',
    bot: '#385469',
    wall: '#7896a3',
    island: '#9eb8b2',
    moss: '#c2e8a0',
    accent: '#ffd65c'
  }
};

export interface DriftRenderer {
  render: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: GameState,
    particles: ParticleSystem,
    t: number,
    insets?: CaveRenderInsets
  ) => void;
}

export function createDriftRenderer(): DriftRenderer {
  const lightCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const lightCtx = lightCanvas ? lightCanvas.getContext('2d') : null;
  const lightMaskSprite = makeRadialSprite(64, [
    [0, 'rgba(0,0,0,1)'],
    [0.16, 'rgba(0,0,0,1)'],
    [1, 'rgba(0,0,0,0)']
  ]);
  const haloSurgeSprite = makeRadialSprite(64, [
    [0, 'rgba(255, 232, 128, 0.46)'],
    [1, 'rgba(255, 232, 128, 0)']
  ]);
  const haloLanternSprite = makeRadialSprite(64, [
    [0, 'rgba(110, 242, 224, 0.34)'],
    [1, 'rgba(110, 242, 224, 0)']
  ]);
  const haloWarmSprite = makeRadialSprite(64, [
    [0, 'rgba(255, 218, 128, 0.32)'],
    [1, 'rgba(255, 218, 128, 0)']
  ]);
  const featherLanternSprite = makeVerticalFeatherSprite(128, [
    [0, 'rgba(10, 18, 22, 0)'],
    [0.25, 'rgba(10, 18, 22, 0.40)'],
    [0.75, 'rgba(10, 18, 22, 0.40)'],
    [1, 'rgba(10, 18, 22, 0)']
  ]);
  const featherDarkSprite = makeVerticalFeatherSprite(128, [
    [0, 'rgba(8, 14, 18, 0)'],
    [0.25, 'rgba(8, 14, 18, 0.64)'],
    [0.75, 'rgba(8, 14, 18, 0.64)'],
    [1, 'rgba(8, 14, 18, 0)']
  ]);
  const labelCache = createLabelMeasureCache();
  const comboFont = `800 12px ${CANVAS_SANS_FONT}`;
  const waypointFont = `800 11px ${CANVAS_SANS_FONT}`;
  let shaftGrad: CanvasGradient | null = null;
  let bgGrad: CanvasGradient | null = null;
  let bgGradTier = -1;
  let bgGradTop = -1;
  let bgGradH = -1;
  let camX = 310;
  let camY = 120;
  let lastCaveRef: DriftCave | null = null;
  let lastT: number | null = null;

  function render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: GameState,
    particles: ParticleSystem,
    t: number,
    insets: CaveRenderInsets = {}
  ): void {
    const cave = state.activeDungeon;
    if (cave?.style !== 'drift') return;
    const p = cave.player;
    const pal = DRIFT_PALETTE[cave.tier] || DRIFT_PALETTE[1];
    const lantern = Boolean(state.gear.lantern);
    const simT = cave.simTime ?? t;

    const topPad = Math.max(0, Math.round(insets.top ?? 0));
    const botPad = Math.max(0, Math.round(insets.bottom ?? 0));
    const playH = Math.max(160, height - topPad - botPad);
    const playCenterY = topPad + playH / 2;

    const scale = Math.max(0.62, Math.min(1.05, width / cave.width));
    const viewW = width / scale;
    const viewH = playH / scale;

    const lookAhead = Math.max(0, Math.min(95, p.vy * 0.32));
    const targetCamY = p.y + lookAhead;

    const dt = lastT === null ? 1 / 60 : Math.min(0.05, Math.max(0, t - lastT));
    lastT = t;
    if (lastCaveRef !== cave) {
      camX = p.x;
      camY = targetCamY;
      lastCaveRef = cave;
    } else {
      camX += (p.x - camX) * (1 - Math.exp(-6.3 * dt));
      camY += (targetCamY - camY) * (1 - Math.exp(-5.65 * dt));
    }

    const drawCamX =
      cave.width <= viewW ? cave.width / 2 : Math.max(viewW / 2, Math.min(cave.width - viewW / 2, camX));
    const drawCamY =
      cave.height <= viewH ? cave.height / 2 : Math.max(viewH / 2, Math.min(cave.height - viewH / 2, camY));

    const shake = p.shake || 0;
    const shakeX = shake > 0.05 ? Math.sin(t * 73) * shake * 1.4 : 0;
    const shakeY = shake > 0.05 ? Math.cos(t * 91) * shake * 1.4 : 0;

    const offX = Math.round(width / 2 - drawCamX * scale + shakeX);
    const offY = Math.round(playCenterY - drawCamY * scale + shakeY);

    const minY = drawCamY - viewH / 2 - 130;
    const maxY = drawCamY + viewH / 2 + 130;

    ctx.fillStyle = '#151916';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topPad, width, playH);
    ctx.clip();

    if (!bgGrad || bgGradTier !== cave.tier || bgGradTop !== topPad || bgGradH !== playH) {
      bgGrad = ctx.createLinearGradient(0, topPad, 0, topPad + playH);
      bgGrad.addColorStop(0, pal.top);
      bgGrad.addColorStop(0.55, pal.mid);
      bgGrad.addColorStop(1, pal.bot);
      bgGradTier = cave.tier;
      bgGradTop = topPad;
      bgGradH = playH;
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, topPad, width, playH);

    if (p.surgeActive) {
      ctx.strokeStyle = 'rgba(255, 232, 138, 0.22)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const lx = i % 2 === 0 ? 12 + ((i * 9) % 34) : width - 12 - ((i * 9) % 34);
        const ly = topPad + ((((i * 113 + t * 280) % playH) + playH) % playH);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx, ly + 26);
        ctx.stroke();
      }
    }

    ctx.fillStyle = p.surgeActive ? 'rgba(255, 238, 165, 0.24)' : 'rgba(255, 245, 210, 0.16)';
    for (let i = 0; i < 18; i++) {
      const mx = (((i * 97 + Math.sin(t * 0.3 + i) * 28) % width) + width) % width;
      const my = topPad + ((((i * 131 - drawCamY * 0.25 + t * 8) % playH) + playH) % playH);
      ctx.beginPath();
      ctx.arc(mx, my, 1.5 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    ctx.fillStyle = pal.wall;
    ctx.fillRect(0, 0, 30, cave.height);
    ctx.fillRect(cave.width - 30, 0, 30, cave.height);
    ctx.fillRect(0, 0, cave.width, 52);
    ctx.fillRect(0, cave.height - 46, cave.width, 46);

    if (cave.crossGusts) {
      for (const gust of cave.crossGusts) {
        if (gust.y + gust.h < minY || gust.y - gust.h > maxY) continue;
        const wave = Math.sin((simT * Math.PI * 2) / gust.period + gust.phase);
        const active = Math.max(0, wave);
        ctx.fillStyle = `rgba(175, 232, 255, ${0.03 + active * 0.09})`;
        ctx.fillRect(30, gust.y - gust.h / 2, cave.width - 60, gust.h);
        if (active > 0.1) {
          ctx.strokeStyle = `rgba(210, 245, 255, ${0.18 + active * 0.38})`;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          for (let r = -1; r <= 1; r++) {
            const ry = gust.y + r * 28;
            const shift =
              ((((simT * 140 * gust.dir + r * 140) % (cave.width - 80)) + (cave.width - 80)) %
                (cave.width - 80)) +
              40;
            ctx.beginPath();
            ctx.moveTo(shift - gust.dir * 26, ry);
            ctx.lineTo(shift + gust.dir * 26, ry);
            ctx.stroke();
          }
        }
      }
    }

    for (const c of cave.currents) {
      if (c.y + c.r < minY || c.y - c.r > maxY) continue;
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

    for (const isl of cave.islands) {
      if (isl.y + isl.r < minY || isl.y - isl.r > maxY) continue;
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

    if (cave.buds) {
      for (const bud of cave.buds) {
        if (bud.y + 90 < minY || bud.y - 90 > maxY) continue;
        if (bud.updraftTimer > 0) {
          const uAlpha = Math.min(1, bud.updraftTimer / 0.8) * 0.26;
          ctx.fillStyle = `rgba(110, 245, 224, ${uAlpha})`;
          ctx.beginPath();
          ctx.arc(bud.x, bud.y - 24, DRIFT_TUNING.BUD_UPDRAFT_R * 0.72, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(175, 255, 242, ${uAlpha * 2})`;
          ctx.lineWidth = 2;
          const upOff = (t * 60) % 38;
          ctx.beginPath();
          ctx.moveTo(bud.x - 16, bud.y - upOff);
          ctx.lineTo(bud.x - 16, bud.y - upOff - 16);
          ctx.moveTo(bud.x + 16, bud.y - ((upOff + 18) % 38));
          ctx.lineTo(bud.x + 16, bud.y - ((upOff + 18) % 38) - 16);
          ctx.stroke();
        }
        const s = 1 + bud.bloomAnim * 0.28;
        ctx.save();
        ctx.translate(bud.x, bud.y);
        ctx.scale(s, s);
        if (bud.bloomed) {
          ctx.fillStyle = 'rgba(110, 245, 224, 0.2)';
          ctx.beginPath();
          ctx.arc(0, 0, bud.r * 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#6cf2dc';
          for (let k = 0; k < 5; k++) {
            const ang = (k / 5) * Math.PI * 2 + t * 0.4;
            ctx.beginPath();
            ctx.ellipse(Math.cos(ang) * 10, Math.sin(ang) * 10, 8, 4.5, ang, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#fff3b8';
          ctx.beginPath();
          ctx.arc(0, 0, 6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const pulse = 0.88 + 0.12 * Math.sin(t * 4.5 + bud.x * 0.05);
          ctx.fillStyle = `rgba(218, 138, 255, ${0.18 + bud.bloomAnim * 0.28})`;
          ctx.beginPath();
          ctx.arc(0, 0, bud.r * 1.45 * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(245, 198, 255, 0.6)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, bud.r + 6, t, t + Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#b96be0';
          ctx.beginPath();
          ctx.arc(0, 0, bud.r * 0.86, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f8dcff';
          ctx.beginPath();
          ctx.moveTo(0, -11);
          ctx.lineTo(7, 3);
          ctx.lineTo(-7, 3);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }

    if (cave.hoops) {
      for (const h of cave.hoops) {
        if (h.y + 60 < minY || h.y - 60 > maxY) continue;
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(h.angle - Math.PI / 2);
        const s = 1 + h.flash * 0.35;
        ctx.scale(s, s);
        ctx.strokeStyle = h.flash > 0.05 ? '#fff8cc' : h.triggered ? 'rgba(255, 224, 130, 0.55)' : '#ffd259';
        ctx.lineWidth = h.flash > 0.05 ? 6 : 4.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, h.r, h.r * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 244, 190, ${0.22 + h.flash * 0.4})`;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.ellipse(0, 0, h.r, h.r * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (cave.caches) {
      for (const c of cave.caches) {
        if (c.y + 60 < minY || c.y - 60 > maxY) continue;
        if (c.opened) {
          if (c.openAnim > 0.02) {
            ctx.strokeStyle = `rgba(255, 232, 130, ${c.openAnim * 0.8})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.r * (1.8 - c.openAnim * 0.7), 0, Math.PI * 2);
            ctx.stroke();
          }
          continue;
        }
        const bob = Math.sin(t * 3.8 + c.x * 0.04) * 5;
        const rot = t * 1.4 + c.y * 0.02;
        ctx.save();
        ctx.translate(c.x, c.y + bob);
        ctx.fillStyle = 'rgba(255, 222, 118, 0.24)';
        ctx.beginPath();
        ctx.arc(0, 0, c.r * 1.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(rot);
        ctx.fillStyle = '#ffd966';
        ctx.strokeStyle = '#fff9df';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          const rad = i % 2 === 0 ? 17 : 8;
          if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const sp of cave.spores) {
      if (sp.y + sp.r * 2 < minY || sp.y - sp.r * 2 > maxY) continue;
      const s = 1 + sp.pulse * 0.35;
      ctx.fillStyle = sp.luminous
        ? `rgba(110, 245, 220, ${0.22 + sp.pulse * 0.35})`
        : `rgba(255, 134, 118, ${0.22 + sp.pulse * 0.3})`;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * s * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = sp.luminous ? '#4fd1ba' : '#e8685c';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.r * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff0d9';
      ctx.beginPath();
      ctx.arc(sp.x - 6, sp.y - 5, 4 * s, 0, Math.PI * 2);
      ctx.arc(sp.x + 7, sp.y + 4, 3 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    if (cave.wisps) {
      for (const w of cave.wisps) {
        if (w.y + 48 < minY || w.y - 48 > maxY) continue;
        const s = 1 + w.pulse * 0.32;
        ctx.save();
        ctx.translate(w.x, w.y + Math.sin(t * 3 + w.phase) * 4);
        ctx.scale(s, s);
        ctx.fillStyle = 'rgba(130, 242, 255, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, w.r * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(175, 248, 255, 0.65)';
        ctx.lineWidth = 2;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(k * 6, 4);
          ctx.quadraticCurveTo(k * 8 + Math.sin(t * 6 + k) * 4, 14, k * 5, 22);
          ctx.stroke();
        }
        ctx.fillStyle = '#7de8f5';
        ctx.beginPath();
        ctx.arc(0, 0, w.r * 0.9, Math.PI, 0, false);
        ctx.quadraticCurveTo(w.r * 0.4, 8, 0, 5);
        ctx.quadraticCurveTo(-w.r * 0.4, 8, -w.r * 0.9, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-5, -6, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (cave.harmonyBell && cave.harmonyBell.y + 60 >= minY && cave.harmonyBell.y - 60 <= maxY) {
      const hb = cave.harmonyBell;
      const pulse = 0.9 + 0.1 * Math.sin(t * 5);
      ctx.fillStyle = hb.rung ? 'rgba(255,255,255,0.22)' : 'rgba(126, 247, 255, 0.24)';
      ctx.beginPath();
      ctx.arc(hb.x, hb.y, hb.r * 1.6 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hb.rung ? '#e8ffff' : '#6cf0ff';
      ctx.beginPath();
      ctx.arc(hb.x, hb.y, hb.r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(hb.x - 5, hb.y - 5, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const g of cave.gates) {
      if (g.y + 60 < minY && g.bellY + 60 < minY) continue;
      if (g.y - 60 > maxY && g.bellY - 60 > maxY) continue;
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

      ctx.strokeStyle = g.open ? 'rgba(94, 242, 219, 0.45)' : 'rgba(245, 186, 82, 0.32)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(g.bellX, g.bellY);
      ctx.lineTo(cave.width / 2, g.y);
      ctx.stroke();
      ctx.setLineDash([]);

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

    for (const ch of cave.chimes) {
      if (ch.collected) continue;
      if (ch.y + 30 < minY || ch.y - 30 > maxY) continue;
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

    if (minY < 240) {
      if (!shaftGrad) {
        shaftGrad = ctx.createLinearGradient(0, 52, 0, 215);
        shaftGrad.addColorStop(0, 'rgba(255, 240, 195, 0.28)');
        shaftGrad.addColorStop(1, 'rgba(255, 240, 195, 0)');
      }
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
    }

    if (maxY > cave.relicPos.y - 80) {
      const drawPortal = (x: number, y: number, rad = 26): void => {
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
        ctx.fillStyle = cave.isMasteryRun ? '#fff0a3' : pal.accent;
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
    }

    if (p.pulseWave) {
      const pw = p.pulseWave;
      const alpha = Math.max(0, pw.life / pw.maxLife);
      ctx.strokeStyle = lantern
        ? `rgba(116, 248, 228, ${alpha * 0.9})`
        : `rgba(255, 224, 130, ${alpha * 0.9})`;
      ctx.lineWidth = 4.5 * alpha + 1.5;
      ctx.beginPath();
      ctx.arc(pw.x, pw.y, pw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 244, 198, ${alpha * 0.14})`;
      ctx.beginPath();
      ctx.arc(pw.x, pw.y, pw.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (p.trail.length > 2) {
      for (let i = 1; i < p.trail.length; i++) {
        const a = p.trail[i - 1];
        const b = p.trail[i];
        const frac = Math.max(0, b.life / 0.45);
        const alpha = frac * (p.surgeActive ? 0.65 : 0.45);
        ctx.strokeStyle = p.surgeActive
          ? `rgba(255, 232, 128, ${alpha})`
          : lantern
            ? `rgba(104, 242, 222, ${alpha})`
            : `rgba(255, 218, 128, ${alpha})`;
        ctx.lineWidth = frac * (p.surgeActive ? 13 : 9);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    const haloRad = p.surgeActive ? (lantern ? 140 : 108) : lantern ? 115 : 72;
    const haloSprite = p.surgeActive ? haloSurgeSprite : lantern ? haloLanternSprite : haloWarmSprite;
    if (haloSprite) {
      ctx.drawImage(haloSprite, p.x - haloRad, p.y - haloRad, haloRad * 2, haloRad * 2);
    } else {
      const halo = ctx.createRadialGradient(p.x, p.y, 6, p.x, p.y, haloRad);
      halo.addColorStop(
        0,
        p.surgeActive
          ? 'rgba(255, 232, 128, 0.46)'
          : lantern
            ? 'rgba(110, 242, 224, 0.34)'
            : 'rgba(255, 218, 128, 0.32)'
      );
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, haloRad, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.max(-0.28, Math.min(0.28, p.vx * 0.0014)));
    const sq = p.squash || 0;
    if (sq > 0.01) {
      ctx.scale(1 + sq * 0.22, 1 - sq * 0.16);
    }
    if (state.gear.glider) {
      ctx.fillStyle = '#9fe084';
      ctx.strokeStyle = '#314231';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -14, 21, 7.5, 0, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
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
    ctx.fillStyle = state.gear.cloak ? '#3d8073' : '#f2ede1';
    drawRoundRect(ctx, -8, -8, 16, 16, 7);
    ctx.fill();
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

    particles.render(ctx, {
      minX: drawCamX - viewW / 2 - 40,
      minY: drawCamY - viewH / 2 - 40,
      maxX: drawCamX + viewW / 2 + 40,
      maxY: drawCamY + viewH / 2 + 40
    });
    ctx.restore();

    const anyBandVisible = cave.darkBands.some((db) => {
      const sy0 = db.y0 * scale + offY;
      const sy1 = db.y1 * scale + offY;
      const feather = Math.max(54, (sy1 - sy0) * 0.28);
      return sy1 + feather > topPad && sy0 - feather < topPad + playH;
    });
    if (anyBandVisible && lightCanvas && lightCtx) {
      const ls = 0.5;
      const lw = Math.max(1, Math.round(width * ls));
      const lh = Math.max(1, Math.round(playH * ls));
      if (lightCanvas.width !== lw || lightCanvas.height !== lh) {
        lightCanvas.width = lw;
        lightCanvas.height = lh;
      }
      lightCtx.globalCompositeOperation = 'source-over';
      lightCtx.clearRect(0, 0, lw, lh);

      const featherSprite = lantern ? featherLanternSprite : featherDarkSprite;
      const mistAlpha = lantern ? 0.4 : 0.64;
      const mistRgb = lantern ? '10, 18, 22' : '8, 14, 18';
      for (const db of cave.darkBands) {
        const sy0 = (db.y0 * scale + offY - topPad) * ls;
        const sy1 = (db.y1 * scale + offY - topPad) * ls;
        const feather = Math.max(27, (sy1 - sy0) * 0.28);
        const top = sy0 - feather;
        const bot = sy1 + feather;
        const span = Math.max(1, bot - top);
        if (bot < 0 || top > lh) continue;
        if (featherSprite) {
          lightCtx.drawImage(featherSprite, 0, top, lw, span);
        } else {
          const grad = lightCtx.createLinearGradient(0, top, 0, bot);
          grad.addColorStop(0, `rgba(${mistRgb}, 0)`);
          grad.addColorStop(Math.min(0.45, feather / span), `rgba(${mistRgb}, ${mistAlpha})`);
          grad.addColorStop(Math.max(0.55, 1 - feather / span), `rgba(${mistRgb}, ${mistAlpha})`);
          grad.addColorStop(1, `rgba(${mistRgb}, 0)`);
          lightCtx.fillStyle = grad;
          lightCtx.fillRect(0, top, lw, span);
        }
      }

      lightCtx.globalCompositeOperation = 'destination-out';
      const punch = (wx: number, wy: number, rad: number): void => {
        const sx = (wx * scale + offX) * ls;
        const sy = (wy * scale + offY - topPad) * ls;
        const sr = rad * scale * ls;
        if (sx < -sr || sy < -sr || sx > lw + sr || sy > lh + sr) return;
        if (lightMaskSprite) {
          lightCtx.drawImage(lightMaskSprite, sx - sr, sy - sr, sr * 2, sr * 2);
        } else {
          const g = lightCtx.createRadialGradient(sx, sy, sr * 0.16, sx, sy, sr);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          lightCtx.fillStyle = g;
          lightCtx.beginPath();
          lightCtx.arc(sx, sy, sr, 0, Math.PI * 2);
          lightCtx.fill();
        }
      };

      punch(p.x, p.y + (lantern ? 42 : 22), lantern ? 265 : 145);
      if (p.pulseWave) punch(p.pulseWave.x, p.pulseWave.y, p.pulseWave.r * 1.45);
      if (cave.mistFlares) {
        for (const mf of cave.mistFlares) {
          punch(mf.x, mf.y, mf.r * Math.min(1, mf.life / 0.8));
        }
      }
      for (const ch of cave.chimes) {
        if (!ch.collected && ch.y >= minY && ch.y <= maxY) punch(ch.x, ch.y, 44);
      }
      for (const sp of cave.spores) {
        if (sp.y >= minY && sp.y <= maxY) punch(sp.x, sp.y, 58);
      }
      lightCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(lightCanvas, 0, topPad, width, playH);
    }

    ctx.restore();

    ctx.fillStyle = 'rgba(242, 232, 206, 0.14)';
    if (topPad > 0) ctx.fillRect(0, topPad, width, 1);
    if (botPad > 0) ctx.fillRect(0, height - botPad - 1, width, 1);

    let comboBottom = topPad;
    if (p.flowCombo >= 2) {
      ctx.font = comboFont;
      const comboText = p.surgeActive
        ? translate('canvas.surge', { combo: formatNumber(p.flowCombo) })
        : translate('canvas.flow', { combo: formatNumber(p.flowCombo) });
      const pw = Math.min(
        width - 24,
        Math.max(p.surgeActive ? 112 : 76, Math.ceil(labelCache.measure(ctx, comboText, comboFont)) + 22)
      );
      const ph = 30;
      const px = width - pw - 12;
      const py = topPad + 10;
      comboBottom = py + ph;
      ctx.fillStyle = p.surgeActive ? 'rgba(54, 42, 18, 0.9)' : 'rgba(24, 30, 26, 0.86)';
      ctx.strokeStyle = p.surgeActive ? '#ffd65c' : 'rgba(242, 232, 206, 0.25)';
      ctx.lineWidth = p.surgeActive ? 1.8 : 1;
      drawRoundRect(ctx, px, py, pw, ph, 10);
      ctx.fill();
      ctx.stroke();

      const maxWin = p.surgeActive ? DRIFT_TUNING.SURGE_GRACE : DRIFT_TUNING.COMBO_WINDOW;
      const frac = Math.max(0, Math.min(1, p.flowTimer / maxWin));
      ctx.fillStyle = p.surgeActive ? 'rgba(255, 214, 92, 0.85)' : 'rgba(110, 242, 224, 0.72)';
      drawRoundRect(ctx, px + 8, py + ph - 6, (pw - 16) * frac, 3, 2);
      ctx.fill();

      ctx.fillStyle = p.surgeActive ? '#ffe27a' : '#78f5e1';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(comboText, px + pw / 2, py + 12);
    }

    const closedGate = cave.gates.find((g) => !g.open);
    let labelTarget = cave.relicPos;
    let labelPrefix = cave.relicCollected
      ? translate('canvas.waypoint.exit')
      : cave.isMasteryRun
        ? translate('canvas.waypoint.crown')
        : translate('canvas.waypoint.relic');
    let labelColor = cave.relicCollected ? '#ffdf85' : pal.accent;
    if (closedGate && !cave.relicCollected && p.y < closedGate.y) {
      labelTarget = { x: closedGate.bellX, y: closedGate.bellY };
      labelPrefix = translate('canvas.waypoint.bell');
      labelColor = '#f5ba52';
    }
    const dx = labelTarget.x - p.x;
    const dy = labelTarget.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 160) {
      const arrow = dy >= 0 ? '↓' : '↑';
      const stepsAway = Math.max(1, Math.round(dist / 40));
      const waypointText = translate('canvas.waypoint.pill', {
        arrow,
        label: labelPrefix,
        distance: formatNumber(stepsAway)
      });
      ctx.font = waypointFont;
      const pillW = Math.min(
        width - 24,
        Math.max(84, Math.ceil(labelCache.measure(ctx, waypointText, waypointFont)) + 22)
      );
      const bx =
        dy < 0 && comboBottom > topPad && width / 2 + pillW / 2 > width - 132
          ? Math.max(pillW / 2 + 12, width / 2 - 48)
          : width / 2;
      const by = dy >= 0 ? topPad + playH - 20 : topPad + 20;
      ctx.fillStyle = 'rgba(24, 30, 26, 0.85)';
      ctx.strokeStyle = 'rgba(242, 232, 206, 0.2)';
      ctx.lineWidth = 1;
      drawRoundRect(ctx, bx - pillW / 2, by - 12, pillW, 24, 99);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = labelColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(waypointText, bx, by);
    }
  }

  return { render };
}
