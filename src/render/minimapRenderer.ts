/**
 * Crisp minimap and expandable full world map renderer.
 */

import { WORLD_SIZE, OW_TILE, BIOME, STRUCTURE, TIER_INFO } from '../core/constants.ts';
import { tileIndex } from '../core/worldGen.ts';
import type { BiomeId, GameState, WorldState } from '../core/types.ts';

const MAP_COLORS: Record<BiomeId, string> = {
  [BIOME.WATER]: '#4f99b8',
  [BIOME.CHASM]: '#23303a',
  [BIOME.MEADOW]: '#7daa62',
  [BIOME.GROVE]: '#4f7d4b',
  [BIOME.HIGHLANDS]: '#9da394',
  [BIOME.DRIFT_ISLES]: '#b3d1a3',
  [BIOME.CLIFF_LEDGE]: '#bfa984',
  [BIOME.WIND_CHASM]: '#4a7085',
  [BIOME.DUNES]: '#d9b56c',
  [BIOME.CANYON]: '#c27955',
  [BIOME.OASIS]: '#6fb565',
  [BIOME.TUNDRA]: '#d4e2ea',
  [BIOME.TAIGA]: '#5b7f76',
  [BIOME.MIST_BOG]: '#5e7e68',
  [BIOME.HOT_SPRING]: '#62c8c9'
};

type Rgb = readonly [number, number, number];
const FOG_RGB: Rgb = [27, 36, 44];
const BRIDGE_RGB: Rgb = [181, 132, 80];

function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const MAP_RGB: Record<number, Rgb> = {};
for (const [k, v] of Object.entries(MAP_COLORS)) {
  MAP_RGB[Number(k)] = hexToRgb(v);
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
      const ty = mapDim === size ? py : Math.floor((py * size) / mapDim);
      for (let px = 0; px < mapDim; px++) {
        const tx = mapDim === size ? px : Math.floor((px * size) / mapDim);
        const idx = tileIndex(tx, ty, size);
        const rgb = !world.discovered[idx]
          ? FOG_RGB
          : world.bridgeTiles.has(idx)
            ? BRIDGE_RGB
            : (MAP_RGB[world.tiles[idx]] || FOG_RGB);
        setPixel(data, mapDim, px, py, rgb);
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
      const rgb = !world.discovered[idx]
        ? FOG_RGB
        : world.bridgeTiles.has(idx)
          ? BRIDGE_RGB
          : (MAP_RGB[world.tiles[idx]] || FOG_RGB);
      setPixel(data, mapDim, px, py, rgb);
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
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(cache.canvas, 0, 0, sizePx, sizePx);
    ctx.imageSmoothingEnabled = prevSmooth ?? true;
  } else {
    ctx.fillStyle = '#1b242c';
    ctx.fillRect(0, 0, sizePx, sizePx);
    for (let ty = 0; ty < size; ty++) {
      for (let tx = 0; tx < size; tx++) {
        const idx = tileIndex(tx, ty, size);
        if (!world.discovered[idx]) continue;
        ctx.fillStyle = world.bridgeTiles.has(idx) ? '#b58450' : MAP_COLORS[world.tiles[idx] as BiomeId];
        ctx.fillRect(tx * scale, ty * scale, scale + 0.35, scale + 0.35);
      }
    }
  }

  for (const st of world.structures) {
    ctx.fillStyle = st.type === STRUCTURE.WAYSTONE ? '#ffd36b' : st.type === STRUCTURE.WIND_CHIME ? '#68f0df' : '#ff8c3a';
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
