/**
 * Crisp minimap and expandable full world map renderer.
 */

import { OW_TILE, STRUCTURE, TIER_INFO, WORLD_SIZE } from '../core/constants.ts';
import { isLorePoiRead } from '../core/storyEngine.ts';
import type { BiomeId, GameState, WorldState } from '../core/types.ts';
import { tileIndex } from '../core/worldGen.ts';
import { BIOME_DEFS } from '../data/biomes.ts';

export type Rgb = readonly [number, number, number];
const FOG_RGB: Rgb = [27, 36, 44];
const BRIDGE_RGB: Rgb = [181, 132, 80];
const BRIDGE_CSS = `rgb(${BRIDGE_RGB[0]}, ${BRIDGE_RGB[1]}, ${BRIDGE_RGB[2]})`;

export function hexToRgb(hex: string): Rgb {
  if (typeof hex !== 'string') return FOG_RGB;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = parseInt(trimmed[1] + trimmed[1], 16);
    const g = parseInt(trimmed[2] + trimmed[2], 16);
    const b = parseInt(trimmed[3] + trimmed[3], 16);
    return [r, g, b];
  }
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    const n = parseInt(trimmed.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return FOG_RGB;
}

const MAP_RGB: Record<number, Rgb> = {};
for (const def of Object.values(BIOME_DEFS)) {
  MAP_RGB[def.id] = hexToRgb(def.mapColor);
}

interface TerrainMapCache {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imgData: ImageData;
  mapDim: number;
  worldSize: number;
}

const mapCacheByWorld = new WeakMap<WorldState, TerrainMapCache>();

function setPixel(data: Uint8ClampedArray, mapDim: number, px: number, py: number, rgb: Rgb): void {
  const o = (py * mapDim + px) * 4;
  data[o] = rgb[0];
  data[o + 1] = rgb[1];
  data[o + 2] = rgb[2];
  data[o + 3] = 255;
}

function sampleTileRgb(world: WorldState, size: number, tx: number, ty: number): Rgb {
  const idx = tileIndex(tx, ty, size);
  if (!world.discovered[idx]) return FOG_RGB;
  if (world.bridgeTiles.has(idx)) return BRIDGE_RGB;
  return MAP_RGB[world.tiles[idx]] || FOG_RGB;
}

function sampleCellRgb(world: WorldState, size: number, mapDim: number, px: number, py: number): Rgb {
  if (mapDim === size) return sampleTileRgb(world, size, px, py);
  const x0 = Math.floor((px * size) / mapDim);
  const y0 = Math.floor((py * size) / mapDim);
  const x1 = Math.min(size - 1, Math.max(x0, Math.floor(((px + 1) * size) / mapDim) - 1));
  const y1 = Math.min(size - 1, Math.max(y0, Math.floor(((py + 1) * size) / mapDim) - 1));
  // Prioritize bridges and discovered terrain when downsampling >256 maps
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const idx = tileIndex(tx, ty, size);
      if (world.discovered[idx] && world.bridgeTiles.has(idx)) return BRIDGE_RGB;
    }
  }
  const cx = (x0 + x1) >> 1;
  const cy = (y0 + y1) >> 1;
  return sampleTileRgb(world, size, cx, cy);
}

function getOrUpdateTerrainCache(world: WorldState, size: number): TerrainMapCache | null {
  if (typeof document === 'undefined') return null;
  const mapDim = Math.min(size, 256);
  let cache = mapCacheByWorld.get(world);
  let needsFull = false;

  if (!cache || cache.worldSize !== size || cache.mapDim !== mapDim) {
    const off = document.createElement('canvas');
    off.width = mapDim;
    off.height = mapDim;
    const offCtx = off.getContext('2d');
    if (!offCtx) return null;
    const imgData = offCtx.createImageData(mapDim, mapDim);
    cache = { canvas: off, ctx: offCtx, imgData, mapDim, worldSize: size };
    mapCacheByWorld.set(world, cache);
    needsFull = true;
  } else if (world.mapFullDirty) {
    needsFull = true;
  }

  const data = cache.imgData.data;

  if (needsFull) {
    for (let py = 0; py < mapDim; py++) {
      for (let px = 0; px < mapDim; px++) {
        setPixel(data, mapDim, px, py, sampleCellRgb(world, size, mapDim, px, py));
      }
    }
    cache.ctx.putImageData(cache.imgData, 0, 0);
    world.mapFullDirty = false;
    if (world.dirtyMapTiles) world.dirtyMapTiles.length = 0;
  } else if (world.dirtyMapTiles && world.dirtyMapTiles.length > 0) {
    let minPx = mapDim;
    let minPy = mapDim;
    let maxPx = -1;
    let maxPy = -1;
    const dirty = world.dirtyMapTiles;
    for (let i = 0; i < dirty.length; i++) {
      const idx = dirty[i];
      if (idx < 0 || idx >= size * size) continue;
      const ty = Math.floor(idx / size);
      const tx = idx - ty * size;
      const px = mapDim === size ? tx : Math.floor((tx * mapDim) / size);
      const py = mapDim === size ? ty : Math.floor((ty * mapDim) / size);
      setPixel(data, mapDim, px, py, sampleCellRgb(world, size, mapDim, px, py));
      if (px < minPx) minPx = px;
      if (py < minPy) minPy = py;
      if (px > maxPx) maxPx = px;
      if (py > maxPy) maxPy = py;
    }
    if (maxPx >= minPx && maxPy >= minPy) {
      cache.ctx.putImageData(cache.imgData, 0, 0, minPx, minPy, maxPx - minPx + 1, maxPy - minPy + 1);
    }
    dirty.length = 0;
  }

  return cache;
}

export function renderWorldMap(
  ctx: CanvasRenderingContext2D,
  sizePx: number,
  state: GameState,
  showAllEntrances = false
): void {
  const world = state.world;
  const size = world.size || WORLD_SIZE;
  const scale = sizePx / size;

  const cache = getOrUpdateTerrainCache(world, size);
  if (cache) {
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = size > sizePx;
    ctx.drawImage(cache.canvas, 0, 0, sizePx, sizePx);
    ctx.imageSmoothingEnabled = prevSmooth ?? true;
  } else {
    ctx.fillStyle = `rgb(${FOG_RGB[0]}, ${FOG_RGB[1]}, ${FOG_RGB[2]})`;
    ctx.fillRect(0, 0, sizePx, sizePx);
    for (let ty = 0; ty < size; ty++) {
      for (let tx = 0; tx < size; tx++) {
        const idx = tileIndex(tx, ty, size);
        if (!world.discovered[idx]) continue;
        ctx.fillStyle = world.bridgeTiles.has(idx)
          ? BRIDGE_CSS
          : BIOME_DEFS[world.tiles[idx] as BiomeId].mapColor;
        ctx.fillRect(tx * scale, ty * scale, scale + 0.35, scale + 0.35);
      }
    }
  }

  for (const st of world.structures) {
    ctx.fillStyle =
      st.type === STRUCTURE.WAYSTONE ? '#ffd36b' : st.type === STRUCTURE.WIND_CHIME ? '#68f0df' : '#ff8c3a';
    ctx.beginPath();
    ctx.arc((st.tx + 0.5) * scale, (st.ty + 0.5) * scale, Math.max(2.3, scale * 1.1), 0, Math.PI * 2);
    ctx.fill();
  }

  if (world.shrines) {
    for (const sh of world.shrines) {
      const disc = world.discovered[tileIndex(sh.tx, sh.ty, size)];
      if (!disc && !showAllEntrances) continue;
      const sx = (sh.tx + 0.5) * scale;
      const sy = (sh.ty + 0.5) * scale;
      const r = Math.max(2.8, scale * 1.25);
      ctx.globalAlpha = disc ? 1 : 0.45;
      ctx.fillStyle = sh.solved ? '#ffe07a' : '#b89cff';
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  if (state.weather?.starfalls) {
    for (const sf of state.weather.starfalls) {
      if (sf.collected) continue;
      const sx = (sf.tx + 0.5) * scale;
      const sy = (sf.ty + 0.5) * scale;
      ctx.fillStyle = '#fff3a8';
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(3.0, scale * 1.35), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffbf52';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  for (const ent of world.entrances) {
    const disc = world.discovered[tileIndex(ent.tx, ent.ty, size)];
    if (!disc && !showAllEntrances && ent.tier > 2) continue;
    const ex = (ent.tx + 0.5) * scale;
    const ey = (ent.ty + 0.5) * scale;
    const cleared = state.clearedDungeons.has(ent.id);
    const stars = state.caveMastery?.[ent.id]?.stars || 0;
    ctx.globalAlpha = disc ? 1 : 0.45;
    ctx.fillStyle = stars >= 3 ? '#fff3a1' : cleared ? '#ffe07a' : TIER_INFO[ent.tier].accent;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(2.8, scale * 1.35), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stars >= 3 ? '#ff9d2e' : '#182019';
    ctx.lineWidth = stars >= 3 ? 1.5 : 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (world.portals) {
    for (const pt of world.portals) {
      const disc = world.discovered[tileIndex(pt.tx, pt.ty, size)];
      if (!disc && !showAllEntrances) continue;
      const ptx = (pt.tx + 0.5) * scale;
      const pty = (pt.ty + 0.5) * scale;
      const r = Math.max(3.2, scale * 1.5);
      ctx.globalAlpha = disc ? 1 : 0.6;
      ctx.fillStyle = pt.repaired ? '#5ef2db' : '#7b8794';
      ctx.beginPath();
      ctx.arc(ptx, pty, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = pt.repaired ? '#ffe07a' : '#253038';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  if (world.lorePois) {
    for (const poi of world.lorePois) {
      const disc = world.discovered[tileIndex(poi.tx, poi.ty, size)];
      if (!disc && !showAllEntrances) continue;
      const lx = (poi.tx + 0.5) * scale;
      const ly = (poi.ty + 0.5) * scale;
      const isRead = isLorePoiRead(state, poi);
      ctx.globalAlpha = disc ? 1 : 0.5;
      ctx.fillStyle = isRead ? '#9c8db8' : '#d2a8ff';
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(2.3, scale * 1.15), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  if (world.npcs) {
    for (const npc of world.npcs) {
      const disc = world.discovered[tileIndex(npc.tx, npc.ty, size)];
      if (!disc && !showAllEntrances) continue;
      const nx = (npc.tx + 0.5) * scale;
      const ny = (npc.ty + 0.5) * scale;
      ctx.globalAlpha = disc ? 1 : 0.55;
      ctx.fillStyle = '#fff3d6';
      ctx.beginPath();
      ctx.arc(nx, ny, Math.max(2.8, scale * 1.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#49d4c2';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  const px = (state.player.x / OW_TILE) * scale;
  const py = (state.player.y / OW_TILE) * scale;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3, scale * 1.45), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e2820';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
