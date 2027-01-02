/**
 * Storybook top-down 2D overworld renderer.
 */

import {
  WORLD_SIZE,
  OW_TILE,
  BIOME,
  RESOURCE,
  STRUCTURE,
  TIER_INFO,
  WEATHER_TYPES
} from '../core/constants.ts';
import { tileIndex, inBounds } from '../core/worldGen.ts';
import { getPlacementTile } from '../core/overworldSim.ts';
import { ISLAND_DEFS } from '../core/islands.ts';
import { BIOME_DEFS } from '../data/biomes.ts';
import { hasNpcNewDialogue } from '../core/storyEngine.ts';
import { t as translate, tKey } from '../i18n/core.ts';
import type {
  BiomeId,
  ChimeShrine,
  DungeonEntrance,
  GameState,
  LorePoi,
  OverworldWisp,
  ParticleSystem,
  Portal,
  ShrineStone,
  Structure,
  WorldNode,
  WorldNpc
} from '../core/types.ts';

interface DrawEntry {
  y: number;
  kind: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  ref: WorldNode | Structure | DungeonEntrance | ShrineStone | OverworldWisp | Portal | WorldNpc | LorePoi | null;
  ref2: ChimeShrine | null;
}

function makeRadialSprite(pxSize: number, stops: ReadonlyArray<readonly [number, string]>): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = pxSize;
  c.height = pxSize;
  const gctx = c.getContext('2d');
  if (!gctx) return null;
  const r = pxSize / 2;
  const g = gctx.createRadialGradient(r, r, 0, r, r, r);
  for (let i = 0; i < stops.length; i++) {
    g.addColorStop(stops[i][0], stops[i][1]);
  }
  gctx.fillStyle = g;
  gctx.fillRect(0, 0, pxSize, pxSize);
  return c;
}

function compareDrawY(a: DrawEntry, b: DrawEntry): number {
  return a.y - b.y;
}

export interface OverworldRenderer {
  render: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: GameState,
    particles: ParticleSystem,
    t: number,
    isTitle?: boolean
  ) => void;
}

export function createOverworldRenderer(): OverworldRenderer {
  const lightCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const lightCtx = lightCanvas ? lightCanvas.getContext('2d') : null;
  const lightMaskSprite = makeRadialSprite(64, [
    [0, 'rgba(0,0,0,1)'],
    [0.15, 'rgba(0,0,0,1)'],
    [1, 'rgba(0,0,0,0)']
  ]);
  const fireGlowWarmSprite = makeRadialSprite(64, [
    [0, 'rgba(255, 196, 102, 0.34)'],
    [0.55, 'rgba(255, 148, 66, 0.12)'],
    [1, 'rgba(255, 148, 66, 0)']
  ]);
  const fireGlowLv4Sprite = makeRadialSprite(64, [
    [0, 'rgba(130, 245, 224, 0.30)'],
    [0.55, 'rgba(255, 214, 108, 0.18)'],
    [1, 'rgba(255, 148, 66, 0)']
  ]);
  const sunbeamSprite = makeRadialSprite(64, [
    [0, 'rgba(255, 242, 160, 0.34)'],
    [0.12, 'rgba(255, 242, 160, 0.34)'],
    [1, 'rgba(255, 232, 130, 0)']
  ]);
  const portalGlowSprite = makeRadialSprite(64, [
    [0, 'rgba(94, 242, 219, 0.45)'],
    [0.6, 'rgba(255, 224, 122, 0.16)'],
    [1, 'rgba(94, 242, 219, 0)']
  ]);
  let chillGrad: CanvasGradient | null = null;
  let chillGradW = 0;
  let chillGradH = 0;
  let camX = 0;
  let camY = 0;
  let camInit = false;
  let lastT: number | null = null;
  let lastIslandId: string | null = null;
  const drawList: DrawEntry[] = [];
  const drawPool: DrawEntry[] = [];
  let drawPoolCount = 0;

  function pushDraw(
    y: number,
    kind: DrawEntry['kind'],
    ref: DrawEntry['ref'],
    ref2: ChimeShrine | null = null
  ): void {
    let it = drawPool[drawPoolCount];
    if (!it) {
      it = { y: 0, kind: 0, ref: null, ref2: null };
      drawPool.push(it);
    }
    drawPoolCount++;
    it.y = y;
    it.kind = kind;
    it.ref = ref;
    it.ref2 = ref2;
    drawList.push(it);
  }

  function drawResourceNode(ctx: CanvasRenderingContext2D, node: WorldNode, t: number, biome: number = BIOME.MEADOW): void {
    const x = (node.tx + 0.5) * OW_TILE;
    const y = (node.ty + 0.5) * OW_TILE;
    const sway = Math.sin(t * 2 + node.tx * 0.9 + node.ty * 0.7) * 1.4;
    const theme = BIOME_DEFS[biome as BiomeId]?.floraTheme ?? 'temperate';
    const isHot = theme === 'hot';
    const isCold = theme === 'cold';
    const isBog = theme === 'bog';

    if (node.depleted) {
      ctx.fillStyle = 'rgba(26, 36, 22, 0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    ctx.fillStyle = 'rgba(18, 28, 16, 0.26)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (node.type === RESOURCE.WOOD) {
      if (isHot) {
        ctx.strokeStyle = '#9b6e42';
        ctx.lineWidth = 4.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y + 8);
        ctx.quadraticCurveTo(x + (node.variant === 0 ? 5 : -4), y - 2, x + sway * 0.8, y - 12);
        ctx.stroke();
        const tx = x + sway * 0.8;
        const ty = y - 12;
        ctx.strokeStyle = '#4e9144';
        ctx.lineWidth = 3.2;
        for (const [fx, fy] of [[-12, -1], [-8, -8], [1, -9], [10, -6], [12, 2], [-3, 3]]) {
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(tx + fx * 0.6, ty + fy - 3, tx + fx, ty + fy + 3);
          ctx.stroke();
        }
      } else if (isCold) {
        ctx.fillStyle = '#5c402c';
        ctx.fillRect(x - 3, y - 1, 6, 10);
        ctx.fillStyle = '#2d5952';
        ctx.beginPath();
        ctx.moveTo(x, y - 19);
        ctx.lineTo(x + 12, y + 2);
        ctx.lineTo(x - 12, y + 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#3f736a';
        ctx.beginPath();
        ctx.moveTo(x + sway * 0.4, y - 22);
        ctx.lineTo(x + 9, y - 5);
        ctx.lineTo(x - 9, y - 5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e6f3fa';
        ctx.beginPath();
        ctx.moveTo(x + sway * 0.4, y - 22);
        ctx.lineTo(x + 5, y - 13);
        ctx.lineTo(x - 5, y - 13);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = isBog ? '#5d4a3a' : '#755033';
        ctx.fillRect(x - 3.5, y - 3, 7, 12);
        ctx.fillStyle = isBog ? '#365e4d' : '#3b6b38';
        ctx.beginPath();
        ctx.arc(x + sway * 0.7, y - 8, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isBog ? '#4e8068' : (node.variant === 0 ? '#5c944c' : '#6aa356');
        ctx.beginPath();
        ctx.arc(x - 2 + sway, y - 10, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isBog ? '#74ab90' : '#8cc26c';
        ctx.beginPath();
        ctx.arc(x - 4 + sway, y - 12, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (node.type === RESOURCE.STONE) {
      ctx.fillStyle = isHot ? '#99583c' : isCold ? '#6b7e8c' : '#6f7982';
      ctx.beginPath();
      ctx.ellipse(x - 2, y + 2, 10, 7.5, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isHot ? '#c27b56' : isCold ? '#9eb2bf' : '#9aa4ad';
      ctx.beginPath();
      ctx.ellipse(x - 3, y - 1, 7.5, 5.5, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isHot ? '#e6ad86' : isCold ? '#e8f4fa' : '#c5ced4';
      ctx.beginPath();
      ctx.ellipse(x - 5, y - 3, 3.5, 2, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.type === RESOURCE.BERRY) {
      ctx.fillStyle = isCold ? '#346158' : '#3c703b';
      ctx.beginPath();
      ctx.arc(x, y + 1, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isCold ? '#487f73' : '#53944c';
      ctx.beginPath();
      ctx.arc(x - 2 + sway * 0.4, y - 1, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isHot ? '#f59f3d' : isCold ? '#7ad2ff' : '#eb5d6c';
      for (const [bx, by] of [[-4, -2], [3, -1], [0, 4], [4, 4]]) {
        ctx.beginPath();
        ctx.arc(x + bx + sway * 0.3, y + by, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isHot ? '#ffe8b8' : isCold ? '#e0f7ff' : '#ffd1d6';
      ctx.beginPath();
      ctx.arc(x - 4.7, y - 3, 0.9, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.type === RESOURCE.FIBER) {
      ctx.strokeStyle = isHot ? '#74a875' : isBog ? '#6c9c72' : '#9fd175';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (const ang of [-0.55, -0.2, 0.15, 0.5]) {
        ctx.beginPath();
        ctx.moveTo(x + ang * 7, y + 7);
        ctx.quadraticCurveTo(x + ang * 11 + sway, y - 1, x + ang * 15 + sway * 1.2, y - 8);
        ctx.stroke();
      }
      if (isBog) {
        ctx.fillStyle = '#734d34';
        ctx.fillRect(x - 2 + sway * 0.6, y - 10, 4, 7);
      } else {
        ctx.fillStyle = isHot ? '#ffd280' : '#f2e8b3';
        ctx.beginPath();
        ctx.arc(x + sway, y - 6, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (node.type === RESOURCE.MOSS) {
      const glow = 0.55 + 0.3 * Math.sin(t * 3 + node.tx);
      ctx.fillStyle = `rgba(74, 219, 198, ${0.22 * glow})`;
      ctx.beginPath();
      ctx.arc(x, y + 1, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2c8a80';
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 9, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5ee8d4';
      for (const [ox, oy] of [[-4, 0], [3, -2], [1, 4]]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (node.type === RESOURCE.CRYSTAL) {
      const glow = 0.65 + 0.25 * Math.sin(t * 2.8 + node.ty);
      ctx.fillStyle = `rgba(148, 218, 255, ${0.25 * glow})`;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#73c2eb';
      ctx.beginPath();
      ctx.moveTo(x - 6, y + 6);
      ctx.lineTo(x - 2, y - 10);
      ctx.lineTo(x + 4, y + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c4ecff';
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 6);
      ctx.lineTo(x + 5, y - 6);
      ctx.lineTo(x + 9, y + 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawStructure(ctx: CanvasRenderingContext2D, st: Structure, hearthLevel: number, t: number): void {
    const x = (st.tx + 0.5) * OW_TILE;
    const y = (st.ty + 0.5) * OW_TILE;

    if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
      const isHearth = st.type === STRUCTURE.HEARTH;
      const lvl = isHearth ? (hearthLevel || 1) : 1;
      const rRing = isHearth ? 16 : 12;
      const flick = 0.92 + 0.1 * Math.sin(t * 9 + st.tx);
      const auraR = (isHearth ? 58 + lvl * 18 : 50) * flick;

      const glowSprite = lvl >= 4 ? fireGlowLv4Sprite : fireGlowWarmSprite;
      if (glowSprite) {
        ctx.drawImage(glowSprite, x - auraR, y - auraR, auraR * 2, auraR * 2);
      } else {
        const grad = ctx.createRadialGradient(x, y, 4, x, y, auraR);
        grad.addColorStop(0, lvl >= 4 ? 'rgba(130, 245, 224, 0.30)' : 'rgba(255, 196, 102, 0.34)');
        grad.addColorStop(0.55, lvl >= 4 ? 'rgba(255, 214, 108, 0.18)' : 'rgba(255, 148, 66, 0.12)');
        grad.addColorStop(1, 'rgba(255, 148, 66, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (isHearth && lvl >= 2) {
        ctx.strokeStyle = lvl >= 4 ? 'rgba(126, 247, 232, 0.55)' : 'rgba(255, 196, 92, 0.48)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 24, 0, Math.PI * 2);
        ctx.stroke();
      }

      const stones = isHearth ? 8 : 6;
      for (let i = 0; i < stones; i++) {
        const ang = (i / stones) * Math.PI * 2;
        ctx.fillStyle = i % 2 ? '#8f9691' : '#7a827d';
        ctx.beginPath();
        ctx.arc(x + Math.cos(ang) * rRing, y + Math.sin(ang) * rRing * 0.78, isHearth ? 5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#6b4326';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 4);
      ctx.lineTo(x + 7, y - 3);
      ctx.moveTo(x - 7, y - 3);
      ctx.lineTo(x + 7, y + 4);
      ctx.stroke();

      const h = (isHearth ? 17 + (lvl - 1) * 2.5 : 13) + Math.sin(t * 14 + st.ty) * 2.5;
      ctx.fillStyle = lvl >= 4 ? '#f5b042' : '#f27d29';
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 2);
      ctx.quadraticCurveTo(x - 6, y - h * 0.7, x, y - h);
      ctx.quadraticCurveTo(x + 6, y - h * 0.7, x + 7, y + 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = lvl >= 4 ? '#e8fffb' : '#ffd561';
      ctx.beginPath();
      ctx.moveTo(x - 4, y + 1);
      ctx.quadraticCurveTo(x, y - h * 0.5, x, y - h * 0.68);
      ctx.quadraticCurveTo(x + 3, y - h * 0.4, x + 4, y + 1);
      ctx.closePath();
      ctx.fill();

      if (isHearth && lvl >= 3) {
        for (let k = 0; k < 3; k++) {
          const ang = t * 1.1 + k * ((Math.PI * 2) / 3);
          const qx = x + Math.cos(ang) * 29;
          const qy = y + Math.sin(ang) * 18 - 6;
          ctx.fillStyle = '#9ce6ff';
          ctx.beginPath();
          ctx.moveTo(qx, qy - 5);
          ctx.lineTo(qx + 3.5, qy);
          ctx.lineTo(qx, qy + 5);
          ctx.lineTo(qx - 3.5, qy);
          ctx.closePath();
          ctx.fill();
        }
      }

      if (isHearth && lvl >= 4) {
        ctx.fillStyle = '#fff5bd';
        for (let k = 0; k < 3; k++) {
          const ang = -t * 1.9 + k * 2.1;
          const mx = x + Math.cos(ang) * (36 + Math.sin(t * 4 + k) * 6);
          const my = y + Math.sin(ang) * 24 - 10;
          ctx.beginPath();
          ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (st.type === STRUCTURE.WAYSTONE) {
      const pulse = 0.6 + 0.35 * Math.sin(t * 3 + st.tx);
      ctx.fillStyle = `rgba(243, 186, 86, ${0.22 * pulse})`;
      ctx.beginPath();
      ctx.arc(x, y - 2, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#697278';
      ctx.beginPath();
      ctx.moveTo(x - 9, y + 10);
      ctx.lineTo(x - 6, y - 12);
      ctx.lineTo(x, y - 18);
      ctx.lineTo(x + 6, y - 12);
      ctx.lineTo(x + 9, y + 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd36b';
      ctx.beginPath();
      ctx.arc(x, y - 4, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.type === STRUCTURE.WIND_CHIME) {
      const sway = Math.sin(t * 3.8 + st.tx) * 2.8;
      ctx.fillStyle = 'rgba(104, 240, 223, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, 24 + Math.sin(t * 2.8) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#755033';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x, y - 16);
      ctx.moveTo(x - 10, y - 14);
      ctx.lineTo(x + 10, y - 14);
      ctx.stroke();
      ctx.strokeStyle = '#a8f8ef';
      ctx.lineWidth = 2.2;
      for (const ox of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y - 13);
        ctx.lineTo(x + ox + sway, y - 2);
        ctx.stroke();
      }
    }
  }

  function drawShrineStone(ctx: CanvasRenderingContext2D, stone: ShrineStone, shrine: ChimeShrine, t: number): void {
    const x = (stone.tx + 0.5) * OW_TILE;
    const y = (stone.ty + 0.5) * OW_TILE;
    const lit = stone.lit || shrine.solved;

    ctx.fillStyle = 'rgba(18, 24, 18, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (lit) {
      const pulse = 0.8 + 0.2 * Math.sin(t * 4.5 + stone.tx);
      ctx.fillStyle = shrine.solved ? `rgba(255, 224, 122, ${0.32 * pulse})` : `rgba(184, 156, 255, ${0.35 * pulse})`;
      ctx.beginPath();
      ctx.arc(x, y - 4, 18 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = lit ? '#8e98a6' : '#5e6661';
    ctx.beginPath();
    ctx.moveTo(x - 7, y + 8);
    ctx.lineTo(x - 5, y - 11);
    ctx.lineTo(x, y - 16);
    ctx.lineTo(x + 5, y - 11);
    ctx.lineTo(x + 7, y + 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shrine.solved ? '#ffe07a' : stone.lit ? '#cfa8ff' : '#96a89b';
    ctx.beginPath();
    ctx.arc(x, y - 4, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawEntrance(ctx: CanvasRenderingContext2D, ent: DungeonEntrance, state: GameState, t: number): void {
    const x = (ent.tx + 0.5) * OW_TILE;
    const y = (ent.ty + 0.5) * OW_TILE;
    const info = TIER_INFO[ent.tier];
    const cleared = state.clearedDungeons.has(ent.id);
    const stars = state.caveMastery?.[ent.id]?.stars || 0;
    const pulse = 0.75 + 0.25 * Math.sin(t * 3.2 + ent.tier);

    ctx.fillStyle = 'rgba(20, 26, 20, 0.32)';
    ctx.beginPath();
    ctx.ellipse(x, y + 10, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = cleared ? 'rgba(255, 226, 130, 0.18)' : info.accent + '33';
    ctx.beginPath();
    ctx.arc(x, y, 26 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = ent.tier === 4 ? '#dfe6e1' : ent.tier === 3 ? '#7f898f' : '#6c736b';
    ctx.beginPath();
    ctx.arc(x, y - 2, 19, Math.PI, 0, false);
    ctx.lineTo(x + 19, y + 12);
    ctx.lineTo(x - 19, y + 12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1b2224';
    ctx.beginPath();
    ctx.arc(x, y + 1, 12, Math.PI, 0, false);
    ctx.lineTo(x + 12, y + 12);
    ctx.lineTo(x - 12, y + 12);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = cleared ? '#ffd666' : info.accent;
    ctx.beginPath();
    ctx.arc(x, y + 3, 4.5 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '800 9px "Nunito", system-ui, sans-serif';
    const tierShort = translate('canvas.tierShort', { tier: ent.tier });
    const label = stars > 0 ? `${'★'.repeat(stars)} ${tierShort}` : tierShort;
    const badgeW = Math.max(28, Math.ceil(ctx.measureText(label).width) + 12);
    ctx.fillStyle = 'rgba(22, 26, 22, 0.8)';
    ctx.beginPath();
    ctx.roundRect(x - badgeW / 2, y - 32, badgeW, 13, 6);
    ctx.fill();
    ctx.fillStyle = cleared ? '#ffe07a' : info.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y - 25.5);
  }

  function drawPortal(ctx: CanvasRenderingContext2D, portal: Portal, t: number): void {
    const x = (portal.tx + 0.5) * OW_TILE;
    const y = (portal.ty + 0.5) * OW_TILE;
    const active = Boolean(portal.repaired);
    const pulse = 0.8 + 0.2 * Math.sin(t * 3.8 + portal.tx);

    ctx.fillStyle = 'rgba(18, 22, 20, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y + 11, 24, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = active ? '#66757f' : '#585f66';
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 21, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (active) {
      const r = 34 * pulse;
      if (portalGlowSprite) {
        ctx.drawImage(portalGlowSprite, x - r, y - 4 - r, r * 2, r * 2);
      } else {
        const aura = ctx.createRadialGradient(x, y - 4, 4, x, y - 4, r);
        aura.addColorStop(0, 'rgba(94, 242, 219, 0.45)');
        aura.addColorStop(0.6, 'rgba(255, 224, 122, 0.16)');
        aura.addColorStop(1, 'rgba(94, 242, 219, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(x, y - 4, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = active ? '#8798a3' : '#6c7379';
    ctx.beginPath();
    ctx.arc(x, y - 4, 20, Math.PI, 0, false);
    ctx.lineTo(x + 20, y + 8);
    ctx.lineTo(x + 12, y + 8);
    ctx.lineTo(x + 12, y - 4);
    ctx.arc(x, y - 4, 12, 0, Math.PI, true);
    ctx.lineTo(x - 12, y + 8);
    ctx.lineTo(x - 20, y + 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = active ? '#28b8b0' : '#252c33';
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 11.5, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (active) {
      ctx.fillStyle = '#7bf5e4';
      ctx.beginPath();
      ctx.ellipse(x, y - 2, 7.5 * pulse, 9.5 * pulse, t * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff5bd';
      ctx.beginPath();
      ctx.arc(x + Math.cos(t * 2.6) * 2, y - 2 + Math.sin(t * 2.6) * 2, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(240, 168, 63, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 5, y - 9);
      ctx.lineTo(x + 1, y - 1);
      ctx.lineTo(x - 3, y + 6);
      ctx.stroke();
    }

    const targetDef = ISLAND_DEFS[portal.targetIslandId];
    const targetName = targetDef ? tKey(targetDef.shortNameKey) : translate('portal.fallback');
    const badgeText = active
      ? translate('canvas.portalTarget', { island: targetName })
      : translate('canvas.portalRepair');
    ctx.font = '800 9px "Nunito", system-ui, sans-serif';
    const badgeW = Math.max(42, Math.ceil(ctx.measureText(badgeText).width) + 14);
    ctx.fillStyle = 'rgba(18, 24, 22, 0.86)';
    ctx.beginPath();
    ctx.roundRect(x - badgeW / 2, y - 36, badgeW, 14, 7);
    ctx.fill();
    ctx.fillStyle = active ? '#7bf5e4' : '#ffcf70';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, x, y - 29);
  }

  function drawNpc(ctx: CanvasRenderingContext2D, npc: WorldNpc, state: GameState, t: number): void {
    const x = (npc.tx + 0.5) * OW_TILE;
    const y = (npc.ty + 0.5) * OW_TILE;
    const bob = Math.sin(t * 2.4 + npc.tx * 0.7) * 1.4;
    const hasNew = hasNpcNewDialogue(state, npc);

    ctx.fillStyle = 'rgba(15, 22, 16, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 9.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y - bob);

    // Subtle companion aura ring
    ctx.strokeStyle = npc.accent + '66';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 6, 13, 6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Cloak & body
    ctx.fillStyle = npc.cloakColor;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8.8, 9.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Scarf accent
    ctx.strokeStyle = npc.accent;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -3);
    ctx.quadraticCurveTo(0, -1, 6, -3);
    ctx.stroke();

    // Face
    ctx.fillStyle = '#f9e1c6';
    ctx.beginPath();
    ctx.arc(0, -9, 7, 0, Math.PI * 2);
    ctx.fill();

    // Role headwear
    ctx.fillStyle = npc.role === 'stargazer' ? '#2c3d59' : npc.role === 'archivist' ? '#6e3d30' : '#4a3c32';
    ctx.beginPath();
    ctx.arc(0, -12, 6.2, Math.PI, 0, false);
    ctx.fill();
    if (npc.role === 'keeper') {
      ctx.beginPath();
      ctx.ellipse(0, -12.5, 9.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (npc.role === 'stargazer') {
      ctx.fillStyle = '#ffe58a';
      ctx.beginPath();
      ctx.arc(0, -18, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Friendly eyes
    ctx.fillStyle = '#252924';
    ctx.beginPath();
    ctx.arc(-2.1, -8.3, 1.2, 0, Math.PI * 2);
    ctx.arc(2.1, -8.3, 1.2, 0, Math.PI * 2);
    ctx.fill();

    // Role prop
    if (npc.role === 'keeper') {
      ctx.fillStyle = '#ffcf66';
      ctx.beginPath();
      ctx.arc(9.5, -1, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (npc.role === 'archivist') {
      ctx.fillStyle = '#f2e3bc';
      ctx.fillRect(6, -3, 5.5, 7);
      ctx.strokeStyle = '#6e3d30';
      ctx.lineWidth = 1;
      ctx.strokeRect(6, -3, 5.5, 7);
    } else {
      ctx.strokeStyle = '#d4e8ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(8, 5);
      ctx.lineTo(10, -11);
      ctx.stroke();
    }
    ctx.restore();

    // Overhead name/quest badge
    const label = hasNew ? `! ${tKey(npc.nameKey)}` : tKey(npc.nameKey);
    ctx.font = '800 9px "Nunito", system-ui, sans-serif';
    const badgeW = Math.max(38, Math.ceil(ctx.measureText(label).width) + 12);
    const by = y - 28 - (hasNew ? Math.abs(Math.sin(t * 3.8)) * 3 : 0);
    ctx.fillStyle = 'rgba(20, 26, 22, 0.86)';
    ctx.beginPath();
    ctx.roundRect(x - badgeW / 2, by - 7, badgeW, 14, 7);
    ctx.fill();
    ctx.fillStyle = hasNew ? '#ffe07a' : '#e6dfd0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, by);
  }

  function drawLorePoi(ctx: CanvasRenderingContext2D, poi: LorePoi, state: GameState, t: number): void {
    const x = (poi.tx + 0.5) * OW_TILE;
    const y = (poi.ty + 0.5) * OW_TILE;
    const discovered = Boolean(state.story?.discoveredEntries?.includes(poi.entryId));
    const pulse = 0.72 + 0.28 * Math.sin(t * 3.2 + poi.tx * 0.9);

    ctx.fillStyle = 'rgba(18, 22, 18, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!discovered) {
      ctx.fillStyle = poi.accent + '36';
      ctx.beginPath();
      ctx.arc(x, y - 3, 18 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    if (poi.kind === 'tablet') {
      ctx.fillStyle = discovered ? '#6e767c' : '#7b8794';
      ctx.beginPath();
      ctx.roundRect(x - 9, y - 16, 18, 24, [8, 8, 3, 3]);
      ctx.fill();
      ctx.strokeStyle = discovered ? '#a2acb5' : poi.accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y - 10);
      ctx.lineTo(x, y + 2);
      ctx.moveTo(x - 4, y - 6);
      ctx.lineTo(x + 4, y - 6);
      ctx.stroke();
    } else if (poi.kind === 'lantern_post') {
      ctx.strokeStyle = '#6e4f34';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 3, y + 8);
      ctx.lineTo(x - 3, y - 14);
      ctx.lineTo(x + 6, y - 14);
      ctx.stroke();
      ctx.fillStyle = discovered ? '#ffd880' : poi.accent;
      ctx.beginPath();
      ctx.arc(x + 6, y - 9, 4.5 * (discovered ? 1 : pulse), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // cairn
      ctx.fillStyle = '#737c80';
      ctx.beginPath();
      ctx.ellipse(x, y + 5, 9, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8b9499';
      ctx.beginPath();
      ctx.ellipse(x, y - 1, 6.5, 3.8, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = discovered ? '#b0bcc2' : poi.accent;
      ctx.beginPath();
      ctx.arc(x, y - 7, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!discovered) {
      const by = y - 26 - Math.abs(Math.sin(t * 3.4 + poi.ty)) * 2.5;
      ctx.fillStyle = 'rgba(20, 24, 24, 0.86)';
      ctx.beginPath();
      ctx.roundRect(x - 9, by - 7, 18, 14, 7);
      ctx.fill();
      ctx.fillStyle = poi.accent;
      ctx.font = '800 10px "Nunito", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', x, by);
    }
  }

  function drawWisp(ctx: CanvasRenderingContext2D, ws: OverworldWisp, t: number): void {
    const bob = Math.sin(t * 4.2 + ws.phase) * 4;
    const x = ws.x;
    const y = ws.y + bob;
    const isGuide = ws.kind === 'guide';
    ctx.fillStyle = isGuide ? 'rgba(104, 242, 222, 0.28)' : 'rgba(255, 214, 110, 0.28)';
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isGuide ? '#72f7e4' : '#ffdb73';
    ctx.beginPath();
    ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - 1.5, y - 1.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlayer(ctx: CanvasRenderingContext2D, state: GameState, t: number): void {
    const p = state.player;
    const hopLift = p.hopActive ? Math.sin(Math.min(1, p.hopProgress) * Math.PI) * 24 : 0;
    const bob = p.hopActive ? 0 : p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3.5 : Math.sin(t * 2.5) * 1.1;
    const x = p.x;
    const y = p.y - (p.gliding ? 7 : 0) - hopLift;

    if (p.forageStreak >= 3) {
      const aPulse = 0.78 + 0.22 * Math.sin(t * 6);
      ctx.strokeStyle = `rgba(255, 216, 102, ${0.42 * aPulse})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 6, 15 * aPulse, 7 * aPulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (p.dashTimer > 0) {
      ctx.fillStyle = 'rgba(255, 232, 156, 0.34)';
      ctx.beginPath();
      ctx.ellipse(x - p.dashDirX * 14, y - p.dashDirY * 14, 9, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const shScale = p.hopActive ? Math.max(0.45, 1 - hopLift / 38) : 1;
    ctx.fillStyle = 'rgba(15, 22, 16, 0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 8, (p.gliding ? 11 : 9) * shScale, (p.gliding ? 3.5 : 4.5) * shScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y - bob);
    const sq = p.squash || 0;
    if (sq > 0.01) ctx.scale(1 + sq * 0.2, 1 - sq * 0.14);

    if (p.gliding) {
      ctx.fillStyle = '#a4e386';
      ctx.strokeStyle = '#3d6938';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -10, 20, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.strokeStyle = state.gear.cloak ? '#4b9e8d' : '#e07a5f';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-p.faceX * 3, -2);
    ctx.quadraticCurveTo(
      -p.faceX * 10,
      -1 + Math.sin(t * 10) * 2.5,
      -p.faceX * 15,
      3 + Math.cos(t * 9) * 2.5
    );
    ctx.stroke();

    ctx.fillStyle = state.gear.cloak ? '#3d8073' : '#f2ede1';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f9e1c6';
    ctx.beginPath();
    ctx.arc(0, -9, 7.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4c6348';
    ctx.beginPath();
    ctx.ellipse(0, -13, 9.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -14, 5.8, Math.PI, 0, false);
    ctx.fill();

    const ex = p.faceX * 2.6;
    const ey = -8.5 + p.faceY * 1.1;
    ctx.fillStyle = '#252924';
    ctx.beginPath();
    ctx.arc(ex - 2.2, ey, 1.3, 0, Math.PI * 2);
    ctx.arc(ex + 2.2, ey, 1.3, 0, Math.PI * 2);
    ctx.fill();

    if (state.gear.lantern) {
      const lx = p.faceX * 9 + 3;
      const ly = -2;
      ctx.fillStyle = '#6cf2de';
      ctx.beginPath();
      ctx.arc(lx, ly, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: GameState,
    particles: ParticleSystem,
    t: number,
    isTitle = false
  ): void {
    const world = state.world;
    const size = world.size || WORLD_SIZE;
    const targetX = isTitle ? (world.spawn.tx + 0.5) * OW_TILE + Math.sin(t * 0.22) * 90 : state.player.x;
    const targetY = isTitle ? (world.spawn.ty + 0.5) * OW_TILE + Math.cos(t * 0.18) * 65 : state.player.y;

    const dt = lastT === null ? 1 / 60 : Math.min(0.05, Math.max(0, t - lastT));
    lastT = t;
    if (!camInit || lastIslandId !== world.islandId || Math.hypot(targetX - camX, targetY - camY) > 360) {
      camX = targetX;
      camY = targetY;
      camInit = true;
      lastIslandId = world.islandId;
    } else {
      const alpha = 1 - Math.exp(-9.0 * dt);
      camX += (targetX - camX) * alpha;
      camY += (targetY - camY) * alpha;
    }

    const halfW = width / 2;
    const halfH = height / 2;
    const minTx = Math.max(0, Math.floor((camX - halfW) / OW_TILE) - 1);
    const maxTx = Math.min(size - 1, Math.ceil((camX + halfW) / OW_TILE) + 1);
    const minTy = Math.max(0, Math.floor((camY - halfH) / OW_TILE) - 1);
    const maxTy = Math.min(size - 1, Math.ceil((camY + halfH) / OW_TILE) + 1);

    ctx.fillStyle = '#232f39';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(Math.round(halfW - camX), Math.round(halfH - camY));

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const idx = tileIndex(tx, ty, size);
        const b = world.tiles[idx] as BiomeId;
        const v = world.tileVar[idx] % 3;
        const px = tx * OW_TILE;
        const py = ty * OW_TILE;

        ctx.fillStyle = BIOME_DEFS[b].palette[v];
        ctx.fillRect(px, py, OW_TILE + 0.5, OW_TILE + 0.5);

        if (b === BIOME.WATER) {
          const wave = Math.sin(t * 2.2 + tx * 1.1 + ty * 0.8);
          if (wave > 0.35) {
            ctx.fillStyle = 'rgba(220, 246, 255, 0.25)';
            ctx.fillRect(px + 6 + wave * 3, py + 12, 12, 2.5);
          }
        } else if (b === BIOME.HOT_SPRING) {
          const steam = (t * 14 + tx * 9 + ty * 13) % 24;
          ctx.fillStyle = 'rgba(218, 255, 250, 0.34)';
          ctx.fillRect(px + 7 + Math.sin(t * 2 + tx) * 3, py + 14, 14, 2.5);
          ctx.fillStyle = `rgba(240, 255, 252, ${Math.max(0, 0.32 - steam * 0.013)})`;
          ctx.beginPath();
          ctx.arc(px + 16 + Math.sin(t * 1.8 + ty) * 4, py + 24 - steam, 4.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (b === BIOME.WIND_CHASM) {
          const off = (t * 26 + tx * 13 + ty * 17) % OW_TILE;
          ctx.strokeStyle = 'rgba(186, 236, 255, 0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 6, py + OW_TILE - off);
          ctx.quadraticCurveTo(px + 16, py + OW_TILE - off - 6, px + 26, py + OW_TILE - off - 2);
          ctx.stroke();
        } else if (b === BIOME.CLIFF_LEDGE) {
          ctx.fillStyle = 'rgba(250, 240, 215, 0.32)';
          ctx.fillRect(px + 4, py + 6, 24, 5);
          ctx.fillRect(px + 6, py + 18, 20, 5);
        } else if (b === BIOME.MEADOW && (world.tileVar[idx] & 15) === 3) {
          ctx.fillStyle = '#fff5cf';
          ctx.beginPath();
          ctx.arc(px + 12, py + 16, 2, 0, Math.PI * 2);
          ctx.arc(px + 19, py + 11, 1.7, 0, Math.PI * 2);
          ctx.fill();
        } else if (b === BIOME.DUNES && (world.tileVar[idx] & 7) === 2) {
          ctx.fillStyle = 'rgba(255, 242, 196, 0.32)';
          ctx.fillRect(px + 4, py + 11, 18, 2);
          ctx.fillRect(px + 10, py + 21, 16, 2);
        } else if (b === BIOME.CANYON && (world.tileVar[idx] & 3) === 1) {
          ctx.fillStyle = 'rgba(130, 58, 32, 0.24)';
          ctx.fillRect(px + 2, py + 8, 26, 3);
          ctx.fillRect(px + 6, py + 22, 20, 2.5);
        } else if (b === BIOME.TUNDRA && (world.tileVar[idx] & 15) === 4) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
          ctx.beginPath();
          ctx.arc(px + 10, py + 14, 2, 0, Math.PI * 2);
          ctx.arc(px + 22, py + 20, 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (b === BIOME.MIST_BOG && (world.tileVar[idx] & 7) === 5) {
          ctx.fillStyle = 'rgba(92, 152, 148, 0.34)';
          ctx.beginPath();
          ctx.ellipse(px + 16, py + 17, 9, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        if (world.bridgeTiles.has(idx)) {
          ctx.fillStyle = '#9c6e3f';
          ctx.fillRect(px, py + 2, OW_TILE, OW_TILE - 4);
          ctx.fillStyle = '#7a522b';
          for (let s = 4; s < OW_TILE; s += 8) {
            ctx.fillRect(px + s, py + 2, 2, OW_TILE - 4);
          }
          ctx.fillStyle = '#c49660';
          ctx.fillRect(px, py + 2, OW_TILE, 3);
          ctx.fillRect(px, py + OW_TILE - 5, OW_TILE, 3);
        }
      }
    }

    if (state.weather?.type === WEATHER_TYPES.SUNBEAM && state.weather.sunbeams) {
      for (const sb of state.weather.sunbeams) {
        if (Math.abs(sb.x - camX) > halfW + sb.r || Math.abs(sb.y - camY) > halfH + sb.r) continue;
        if (sunbeamSprite) {
          ctx.drawImage(sunbeamSprite, sb.x - sb.r, sb.y - sb.r, sb.r * 2, sb.r * 2);
        } else {
          const sg = ctx.createRadialGradient(sb.x, sb.y, sb.r * 0.12, sb.x, sb.y, sb.r);
          sg.addColorStop(0, 'rgba(255, 242, 160, 0.34)');
          sg.addColorStop(1, 'rgba(255, 232, 130, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sb.x, sb.y, sb.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (world.shrines) {
      for (const sh of world.shrines) {
        const cx = (sh.tx + 0.5) * OW_TILE;
        const cy = (sh.ty + 0.5) * OW_TILE;
        if (Math.abs(cx - camX) > halfW + 200 || Math.abs(cy - camY) > halfH + 200) continue;
        ctx.strokeStyle = sh.solved ? 'rgba(255, 224, 122, 0.55)' : sh.activeTimer > 0 ? 'rgba(205, 166, 255, 0.55)' : 'rgba(200, 215, 205, 0.24)';
        ctx.lineWidth = sh.solved ? 2.6 : 1.8;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        for (let i = 0; i < sh.stones.length; i++) {
          const a = sh.stones[i];
          const b = sh.stones[(i + 1) % sh.stones.length];
          ctx.moveTo((a.tx + 0.5) * OW_TILE, (a.ty + 0.5) * OW_TILE);
          ctx.lineTo((b.tx + 0.5) * OW_TILE, (b.ty + 0.5) * OW_TILE);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        if (sh.solved) {
          ctx.fillStyle = 'rgba(255, 220, 120, 0.14)';
          ctx.beginPath();
          ctx.arc(cx, cy, 48, 0, Math.PI * 2);
          ctx.fill();
        } else if (sh.activeTimer > 0) {
          const frac = Math.max(0, sh.activeTimer / (sh.maxTimer || 9));
          ctx.strokeStyle = '#d4adff';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(cx, cy, 24, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    for (const s of world.droppedSatchels) {
      const sx = (s.tx + 0.5) * OW_TILE;
      const sy = (s.ty + 0.5) * OW_TILE + Math.sin(t * 4) * 2;
      if (Math.abs(sx - camX) > halfW + 40 || Math.abs(sy - camY) > halfH + 40) continue;
      ctx.fillStyle = 'rgba(255, 224, 130, 0.35)';
      ctx.beginPath();
      ctx.arc(sx, sy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c48342';
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2cb72';
      ctx.fillRect(sx - 4, sy - 2, 8, 3);
    }

    if (state.weather?.starfalls) {
      for (const sf of state.weather.starfalls) {
        if (sf.collected) continue;
        if (sf.fallProgress < 1) {
          const dropY = sf.y - (1 - sf.fallProgress) * 260;
          ctx.strokeStyle = 'rgba(255, 240, 165, 0.85)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(sf.x + (1 - sf.fallProgress) * 90, dropY - 36);
          ctx.lineTo(sf.x, dropY);
          ctx.stroke();
          ctx.fillStyle = '#fff5b8';
          ctx.beginPath();
          ctx.arc(sf.x, dropY, 6, 0, Math.PI * 2);
          ctx.fill();
        } else if (Math.abs(sf.x - camX) <= halfW + 40 && Math.abs(sf.y - camY) <= halfH + 40) {
          const pulse = 0.8 + 0.2 * Math.sin(t * 5 + sf.x);
          ctx.fillStyle = `rgba(255, 232, 130, ${0.32 * pulse})`;
          ctx.beginPath();
          ctx.arc(sf.x, sf.y, 20 * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff39e';
          ctx.beginPath();
          ctx.moveTo(sf.x, sf.y - 10);
          ctx.lineTo(sf.x + 7, sf.y);
          ctx.lineTo(sf.x, sf.y + 10);
          ctx.lineTo(sf.x - 7, sf.y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    if (state.placementMode && !isTitle) {
      const spot = getPlacementTile(state, state.placementMode);
      const px = spot.tx * OW_TILE;
      const py = spot.ty * OW_TILE;
      ctx.fillStyle = spot.valid ? 'rgba(116, 232, 166, 0.36)' : 'rgba(235, 102, 102, 0.36)';
      ctx.strokeStyle = spot.valid ? '#a6ffca' : '#ff9e9e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(px + 2, py + 2, OW_TILE - 4, OW_TILE - 4, 6);
      ctx.fill();
      ctx.stroke();
    }

    if (state.player.pingTimer > 0 && !isTitle) {
      const frac = 1 - state.player.pingTimer / 0.38;
      const pr = 16 + frac * state.player.pingRadius;
      ctx.strokeStyle = `rgba(255, 224, 130, ${(1 - frac) * 0.72})`;
      ctx.lineWidth = 3 * (1 - frac) + 1;
      ctx.beginPath();
      ctx.arc(state.player.pingX, state.player.pingY, pr, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (state.interactable && !state.placementMode && !isTitle) {
      const it = state.interactable;
      const r = 19 + Math.sin(t * 6) * 2;
      ctx.strokeStyle = it.kind === 'entrance' ? '#ffe07a' : 'rgba(255, 248, 220, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(it.x, it.y, r, 0, Math.PI * 2);
      ctx.stroke();

      const auto = state.player.autoInteract;
      if (auto && auto.progress > 0.02) {
        const clamped = Math.min(1, auto.progress);
        ctx.strokeStyle = it.kind === 'entrance' ? '#5ef2db' : '#ffd86b';
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(auto.x, auto.y, r + 4, -Math.PI / 2, -Math.PI / 2 + clamped * Math.PI * 2);
        ctx.stroke();
      }
    }

    drawList.length = 0;
    drawPoolCount = 0;
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (!inBounds(tx, ty, size)) continue;
        const n = world.nodeAt.get(tileIndex(tx, ty, size));
        if (n) pushDraw((n.ty + 0.5) * OW_TILE, 0, n);
      }
    }
    for (const st of world.structures) {
      if (st.tx < minTx - 2 || st.tx > maxTx + 2 || st.ty < minTy - 2 || st.ty > maxTy + 2) continue;
      pushDraw((st.ty + 0.5) * OW_TILE, 1, st);
    }
    for (const ent of world.entrances) {
      if (ent.tx < minTx - 2 || ent.tx > maxTx + 2 || ent.ty < minTy - 2 || ent.ty > maxTy + 2) continue;
      pushDraw((ent.ty + 0.5) * OW_TILE, 2, ent);
    }
    if (world.shrines) {
      for (const sh of world.shrines) {
        for (const stone of sh.stones) {
          if (stone.tx < minTx - 2 || stone.tx > maxTx + 2 || stone.ty < minTy - 2 || stone.ty > maxTy + 2) continue;
          pushDraw((stone.ty + 0.5) * OW_TILE, 3, stone, sh);
        }
      }
    }
    if (world.wisps) {
      for (const ws of world.wisps) {
        if (ws.respawnTimer > 0) continue;
        if (Math.abs(ws.x - camX) > halfW + 40 || Math.abs(ws.y - camY) > halfH + 40) continue;
        pushDraw(ws.y + 2, 4, ws);
      }
    }
    if (world.portals) {
      for (const pt of world.portals) {
        if (pt.tx < minTx - 2 || pt.tx > maxTx + 2 || pt.ty < minTy - 2 || pt.ty > maxTy + 2) continue;
        pushDraw((pt.ty + 0.5) * OW_TILE + 2, 6, pt);
      }
    }
    if (world.npcs) {
      for (const npc of world.npcs) {
        if (npc.tx < minTx - 2 || npc.tx > maxTx + 2 || npc.ty < minTy - 2 || npc.ty > maxTy + 2) continue;
        pushDraw((npc.ty + 0.5) * OW_TILE + 3, 7, npc);
      }
    }
    if (world.lorePois) {
      for (const poi of world.lorePois) {
        if (poi.tx < minTx - 2 || poi.tx > maxTx + 2 || poi.ty < minTy - 2 || poi.ty > maxTy + 2) continue;
        pushDraw((poi.ty + 0.5) * OW_TILE + 1, 8, poi);
      }
    }
    if (!isTitle) {
      pushDraw(state.player.y + 4, 5, null);
    }
    drawList.sort(compareDrawY);
    for (let i = 0; i < drawList.length; i++) {
      const it = drawList[i];
      if (it.kind === 0) {
        const node = it.ref as WorldNode;
        drawResourceNode(ctx, node, t, world.tiles[tileIndex(node.tx, node.ty, size)]);
      } else if (it.kind === 1) {
        drawStructure(ctx, it.ref as Structure, state.hearthLevel, t);
      } else if (it.kind === 2) {
        drawEntrance(ctx, it.ref as DungeonEntrance, state, t);
      } else if (it.kind === 3 && it.ref2) {
        drawShrineStone(ctx, it.ref as ShrineStone, it.ref2, t);
      } else if (it.kind === 4) {
        drawWisp(ctx, it.ref as OverworldWisp, t);
      } else if (it.kind === 6) {
        drawPortal(ctx, it.ref as Portal, t);
      } else if (it.kind === 7) {
        drawNpc(ctx, it.ref as WorldNpc, state, t);
      } else if (it.kind === 8) {
        drawLorePoi(ctx, it.ref as LorePoi, state, t);
      } else {
        drawPlayer(ctx, state, t);
      }
    }

    particles.render(ctx);
    ctx.restore();

    if (state.weather?.type === WEATHER_TYPES.BREEZE) {
      const wx = state.weather.windX;
      const wy = state.weather.windY;
      ctx.strokeStyle = 'rgba(235, 250, 255, 0.24)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let i = 0; i < 10; i++) {
        const px = (((i * 173 + t * wx * 220) % width) + width) % width;
        const py = (((i * 137 + t * wy * 220) % height) + height) % height;
        ctx.beginPath();
        ctx.moveTo(px - wx * 22, py - wy * 22);
        ctx.lineTo(px + wx * 22, py + wy * 22);
        ctx.stroke();
      }
    }

    if (world.climate === 'cold') {
      ctx.fillStyle = 'rgba(240, 250, 255, 0.55)';
      for (let i = 0; i < 20; i++) {
        const px = (((i * 131 + t * (16 + (i % 3) * 6) + Math.sin(t * 1.4 + i) * 18) % width) + width) % width;
        const py = (((i * 97 + t * (34 + (i % 4) * 9)) % height) + height) % height;
        ctx.beginPath();
        ctx.arc(px, py, 1.5 + (i % 2) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (world.climate === 'hot') {
      ctx.fillStyle = 'rgba(255, 224, 152, 0.24)';
      for (let i = 0; i < 14; i++) {
        const px = (((i * 157 + t * (28 + (i % 3) * 10)) % width) + width) % width;
        const py = (((i * 109 + Math.sin(t * 1.1 + i) * 14) % height) + height) % height;
        ctx.beginPath();
        ctx.arc(px, py, 1.8 + (i % 2) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (lightCanvas && lightCtx) {
      const dayCurve = Math.cos((state.timeOfDay - 0.5) * Math.PI * 2);
      const duskWarmth = Math.max(0, 1 - Math.abs(Math.abs(dayCurve) - 0.15) * 3.5);
      const nightAlpha = Math.max(0, Math.min(0.68, (-dayCurve + 0.12) * 0.65));

      if (duskWarmth > 0.05 || state.weather?.type === WEATHER_TYPES.FIREFLIES) {
        ctx.fillStyle = `rgba(242, 152, 76, ${Math.max(duskWarmth * 0.14, state.weather?.type === WEATHER_TYPES.FIREFLIES ? 0.1 : 0)})`;
        ctx.fillRect(0, 0, width, height);
      }

      if (nightAlpha > 0.04) {
        const ls = 0.5;
        const lw = Math.max(1, Math.round(width * ls));
        const lh = Math.max(1, Math.round(height * ls));
        if (lightCanvas.width !== lw || lightCanvas.height !== lh) {
          lightCanvas.width = lw;
          lightCanvas.height = lh;
        }
        lightCtx.globalCompositeOperation = 'source-over';
        lightCtx.clearRect(0, 0, lw, lh);
        lightCtx.fillStyle = `rgba(18, 28, 44, ${nightAlpha})`;
        lightCtx.fillRect(0, 0, lw, lh);

        lightCtx.globalCompositeOperation = 'destination-out';
        const punchLight = (wx: number, wy: number, rad: number): void => {
          const sx = (wx - camX + halfW) * ls;
          const sy = (wy - camY + halfH) * ls;
          const sr = rad * ls;
          if (sx < -sr || sy < -sr || sx > lw + sr || sy > lh + sr) return;
          if (lightMaskSprite) {
            lightCtx.drawImage(lightMaskSprite, sx - sr, sy - sr, sr * 2, sr * 2);
          } else {
            const g = lightCtx.createRadialGradient(sx, sy, sr * 0.15, sx, sy, sr);
            g.addColorStop(0, 'rgba(0,0,0,1)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            lightCtx.fillStyle = g;
            lightCtx.beginPath();
            lightCtx.arc(sx, sy, sr, 0, Math.PI * 2);
            lightCtx.fill();
          }
        };

        for (const st of world.structures) {
          const r = st.type === STRUCTURE.HEARTH ? 185 + ((state.hearthLevel || 1) - 1) * 35 : st.type === STRUCTURE.CAMPFIRE ? 150 : 120;
          punchLight((st.tx + 0.5) * OW_TILE, (st.ty + 0.5) * OW_TILE, r + Math.sin(t * 7 + st.tx) * 6);
        }
        for (const ent of world.entrances) {
          punchLight((ent.tx + 0.5) * OW_TILE, (ent.ty + 0.5) * OW_TILE, 86);
        }
        if (world.portals) {
          for (const pt of world.portals) {
            punchLight((pt.tx + 0.5) * OW_TILE, (pt.ty + 0.5) * OW_TILE, pt.repaired ? 148 : 88);
          }
        }
        if (world.npcs) {
          for (const npc of world.npcs) {
            punchLight((npc.tx + 0.5) * OW_TILE, (npc.ty + 0.5) * OW_TILE, 95);
          }
        }
        if (world.lorePois) {
          for (const poi of world.lorePois) {
            punchLight((poi.tx + 0.5) * OW_TILE, (poi.ty + 0.5) * OW_TILE, 72);
          }
        }
        if (world.shrines) {
          for (const sh of world.shrines) {
            if (sh.solved || sh.activeTimer > 0) punchLight((sh.tx + 0.5) * OW_TILE, (sh.ty + 0.5) * OW_TILE, 110);
          }
        }
        if (state.weather?.starfalls) {
          for (const sf of state.weather.starfalls) {
            if (!sf.collected) punchLight(sf.x, sf.y, 76);
          }
        }
        if (!isTitle) {
          const playerLight = state.hasSunstone ? 205 : state.gear.lantern ? 155 : 94;
          punchLight(state.player.x, state.player.y, playerLight);
        }
        ctx.drawImage(lightCanvas, 0, 0, width, height);
      }
    }

    if (state.weather?.starfalls && !isTitle) {
      for (const sf of state.weather.starfalls) {
        if (sf.collected) continue;
        const sx = sf.x - camX + halfW;
        const sy = sf.y - camY + halfH;
        if (sx >= 16 && sx <= width - 16 && sy >= 76 && sy <= height - 56) continue;
        const ang = Math.atan2(sy - halfH, sx - halfW);
        const ex = Math.max(24, Math.min(width - 24, halfW + Math.cos(ang) * (halfW - 28)));
        const ey = Math.max(92, Math.min(height - 72, halfH + Math.sin(ang) * (halfH - 80)));
        ctx.fillStyle = '#fff099';
        ctx.strokeStyle = '#3b2e10';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(ex, ey, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (state.mode === 'cozy' && state.warmth < 35 && !isTitle) {
      const chill = (35 - state.warmth) / 35;
      if (!chillGrad || chillGradW !== width || chillGradH !== height) {
        chillGrad = ctx.createRadialGradient(halfW, halfH, Math.min(width, height) * 0.25, halfW, halfH, Math.max(width, height) * 0.7);
        chillGrad.addColorStop(0, 'rgba(120, 190, 240, 0)');
        chillGrad.addColorStop(1, 'rgba(110, 185, 240, 1)');
        chillGradW = width;
        chillGradH = height;
      }
      ctx.globalAlpha = chill * 0.35;
      ctx.fillStyle = chillGrad;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
  }

  return { render };
}
