/**
 * Shared Canvas 2D rendering utilities: font tokens, rounded-rect fallback,
 * cached radial/feather sprites, and bounded text-measurement cache.
 */

export const CANVAS_SANS_FONT = 'ui-rounded, system-ui, -apple-system, sans-serif';

export type CornerRadius = number | readonly [number, number, number, number];

export function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: CornerRadius
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r as number | number[]);
    return;
  }
  const maxR = Math.max(0, Math.min(w, h) * 0.5);
  let tl: number;
  let tr: number;
  let br: number;
  let bl: number;
  if (typeof r === 'number') {
    const cr = Math.max(0, Math.min(r, maxR));
    tl = cr;
    tr = cr;
    br = cr;
    bl = cr;
  } else {
    tl = Math.max(0, Math.min(r[0], maxR));
    tr = Math.max(0, Math.min(r[1], maxR));
    br = Math.max(0, Math.min(r[2], maxR));
    bl = Math.max(0, Math.min(r[3], maxR));
  }
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

export function makeRadialSprite(
  pxSize: number,
  stops: ReadonlyArray<readonly [number, string]>
): HTMLCanvasElement | null {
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

export function makeVerticalFeatherSprite(
  height: number,
  stops: ReadonlyArray<readonly [number, string]>
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 1;
  c.height = Math.max(2, Math.round(height));
  const gctx = c.getContext('2d');
  if (!gctx) return null;
  const g = gctx.createLinearGradient(0, 0, 0, c.height);
  for (let i = 0; i < stops.length; i++) {
    g.addColorStop(stops[i][0], stops[i][1]);
  }
  gctx.fillStyle = g;
  gctx.fillRect(0, 0, 1, c.height);
  return c;
}

export interface LabelMeasureCache {
  measure: (ctx: CanvasRenderingContext2D, text: string, font?: string) => number;
  clear: () => void;
}

export function createLabelMeasureCache(maxEntries = 512): LabelMeasureCache {
  const map = new Map<string, number>();

  function measure(ctx: CanvasRenderingContext2D, text: string, font?: string): number {
    const activeFont = font ?? ctx.font;
    const key = `${activeFont}\0${text}`;
    const cached = map.get(key);
    if (cached !== undefined) return cached;
    if (font !== undefined && ctx.font !== font) {
      ctx.font = font;
    }
    const width = ctx.measureText(text).width;
    if (map.size >= maxEntries) {
      const oldest = map.keys().next().value;
      if (oldest !== undefined) map.delete(oldest);
    }
    map.set(key, width);
    return width;
  }

  function clear(): void {
    map.clear();
  }

  return { measure, clear };
}
