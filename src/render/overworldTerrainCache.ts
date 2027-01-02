/**
 * 16x16-tile chunked offscreen terrain cache for the overworld renderer.
 * Caches static biome fills, static tile accents, and bridge planks per chunk.
 * Animated tiles (water glints, hot spring steam, wind drafts) draw on top each frame.
 */

import { BIOME, OW_TILE } from '../core/constants.ts';
import type { BiomeId, WorldState } from '../core/types.ts';
import { tileIndex } from '../core/worldGen.ts';
import { BIOME_DEFS } from '../data/biomes.ts';

export const TERRAIN_CHUNK_TILES = 16;

interface ChunkEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  dirty: boolean;
}

interface WorldChunkState {
  size: number;
  chunksPerRow: number;
  bridgeCount: number;
  chunks: Map<number, ChunkEntry>;
  dirtyKeys: Set<number>;
}

export interface OverworldTerrainCache {
  invalidateTile: (world: WorldState, tx: number, ty: number) => void;
  getDirtyChunkCount: (world: WorldState) => number;
  clearWorld: (world: WorldState) => void;
  drawVisible: (
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    minTx: number,
    maxTx: number,
    minTy: number,
    maxTy: number
  ) => boolean;
}

function drawStaticTile(
  cctx: CanvasRenderingContext2D,
  world: WorldState,
  tx: number,
  ty: number,
  px: number,
  py: number,
  size: number
): void {
  const idx = tileIndex(tx, ty, size);
  const rawVar = world.tileVar[idx];
  const b = world.tiles[idx] as BiomeId;
  const v = rawVar % 3;

  cctx.fillStyle = BIOME_DEFS[b].palette[v];
  cctx.fillRect(px, py, OW_TILE + 0.5, OW_TILE + 0.5);

  if (b === BIOME.CLIFF_LEDGE) {
    cctx.fillStyle = 'rgba(250, 240, 215, 0.32)';
    cctx.fillRect(px + 4, py + 6, 24, 5);
    cctx.fillRect(px + 6, py + 18, 20, 5);
  } else if (b === BIOME.MEADOW && (rawVar & 15) === 3) {
    cctx.fillStyle = '#fff5cf';
    cctx.beginPath();
    cctx.arc(px + 12, py + 16, 2, 0, Math.PI * 2);
    cctx.arc(px + 19, py + 11, 1.7, 0, Math.PI * 2);
    cctx.fill();
  } else if (b === BIOME.DUNES && (rawVar & 7) === 2) {
    cctx.fillStyle = 'rgba(255, 242, 196, 0.32)';
    cctx.fillRect(px + 4, py + 11, 18, 2);
    cctx.fillRect(px + 10, py + 21, 16, 2);
  } else if (b === BIOME.CANYON && (rawVar & 3) === 1) {
    cctx.fillStyle = 'rgba(130, 58, 32, 0.24)';
    cctx.fillRect(px + 2, py + 8, 26, 3);
    cctx.fillRect(px + 6, py + 22, 20, 2.5);
  } else if (b === BIOME.TUNDRA && (rawVar & 15) === 4) {
    cctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    cctx.beginPath();
    cctx.arc(px + 10, py + 14, 2, 0, Math.PI * 2);
    cctx.arc(px + 22, py + 20, 1.5, 0, Math.PI * 2);
    cctx.fill();
  } else if (b === BIOME.MIST_BOG && (rawVar & 7) === 5) {
    cctx.fillStyle = 'rgba(92, 152, 148, 0.34)';
    cctx.beginPath();
    cctx.ellipse(px + 16, py + 17, 9, 4.5, 0, 0, Math.PI * 2);
    cctx.fill();
  }

  if (world.bridgeTiles.has(idx)) {
    cctx.fillStyle = '#9c6e3f';
    cctx.fillRect(px, py + 2, OW_TILE, OW_TILE - 4);
    cctx.fillStyle = '#7a522b';
    for (let s = 4; s < OW_TILE; s += 8) {
      cctx.fillRect(px + s, py + 2, 2, OW_TILE - 4);
    }
    cctx.fillStyle = '#c49660';
    cctx.fillRect(px, py + 2, OW_TILE, 3);
    cctx.fillRect(px, py + OW_TILE - 5, OW_TILE, 3);
  }
}

export function createOverworldTerrainCache(): OverworldTerrainCache {
  const byWorld = new WeakMap<WorldState, WorldChunkState>();

  function getOrCreateWorld(world: WorldState): WorldChunkState {
    const size = world.size;
    const chunksPerRow = Math.ceil(size / TERRAIN_CHUNK_TILES);
    let state = byWorld.get(world);
    if (!state || state.size !== size) {
      state = {
        size,
        chunksPerRow,
        bridgeCount: world.bridgeTiles.size,
        chunks: new Map(),
        dirtyKeys: new Set()
      };
      byWorld.set(world, state);
    }
    return state;
  }

  function chunkKeyForTile(chunksPerRow: number, tx: number, ty: number): number {
    const cx = Math.floor(tx / TERRAIN_CHUNK_TILES);
    const cy = Math.floor(ty / TERRAIN_CHUNK_TILES);
    return cy * chunksPerRow + cx;
  }

  function invalidateTile(world: WorldState, tx: number, ty: number): void {
    const state = getOrCreateWorld(world);
    if (tx < 0 || ty < 0 || tx >= state.size || ty >= state.size) return;
    const key = chunkKeyForTile(state.chunksPerRow, tx, ty);
    state.dirtyKeys.add(key);
    const existing = state.chunks.get(key);
    if (existing) existing.dirty = true;
  }

  function getDirtyChunkCount(world: WorldState): number {
    const state = byWorld.get(world);
    return state ? state.dirtyKeys.size : 0;
  }

  function clearWorld(world: WorldState): void {
    byWorld.delete(world);
  }

  function drawVisible(
    ctx: CanvasRenderingContext2D,
    world: WorldState,
    minTx: number,
    maxTx: number,
    minTy: number,
    maxTy: number
  ): boolean {
    if (typeof document === 'undefined') return false;
    const state = getOrCreateWorld(world);
    const size = state.size;
    const chunkPx = TERRAIN_CHUNK_TILES * OW_TILE;

    // If bridge tiles changed without explicit invalidateTile, invalidate dirty map tiles or all chunks
    if (world.bridgeTiles.size !== state.bridgeCount) {
      state.bridgeCount = world.bridgeTiles.size;
      if (world.dirtyMapTiles && world.dirtyMapTiles.length > 0) {
        for (let i = 0; i < world.dirtyMapTiles.length; i++) {
          const idx = world.dirtyMapTiles[i];
          const ty = Math.floor(idx / size);
          const tx = idx - ty * size;
          invalidateTile(world, tx, ty);
        }
      } else {
        for (const [k, entry] of state.chunks.entries()) {
          entry.dirty = true;
          state.dirtyKeys.add(k);
        }
      }
    }

    const minCx = Math.max(0, Math.floor(minTx / TERRAIN_CHUNK_TILES));
    const maxCx = Math.min(state.chunksPerRow - 1, Math.floor(maxTx / TERRAIN_CHUNK_TILES));
    const minCy = Math.max(0, Math.floor(minTy / TERRAIN_CHUNK_TILES));
    const maxCy = Math.min(state.chunksPerRow - 1, Math.floor(maxTy / TERRAIN_CHUNK_TILES));

    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = cy * state.chunksPerRow + cx;
        let entry = state.chunks.get(key);
        if (!entry) {
          const off = document.createElement('canvas');
          off.width = chunkPx;
          off.height = chunkPx;
          const offCtx = off.getContext('2d');
          if (!offCtx) return false;
          entry = { canvas: off, ctx: offCtx, dirty: true };
          state.chunks.set(key, entry);
        }

        if (entry.dirty) {
          const startTx = cx * TERRAIN_CHUNK_TILES;
          const startTy = cy * TERRAIN_CHUNK_TILES;
          const endTx = Math.min(size, startTx + TERRAIN_CHUNK_TILES);
          const endTy = Math.min(size, startTy + TERRAIN_CHUNK_TILES);
          entry.ctx.clearRect(0, 0, chunkPx, chunkPx);
          for (let ty = startTy; ty < endTy; ty++) {
            for (let tx = startTx; tx < endTx; tx++) {
              drawStaticTile(
                entry.ctx,
                world,
                tx,
                ty,
                (tx - startTx) * OW_TILE,
                (ty - startTy) * OW_TILE,
                size
              );
            }
          }
          entry.dirty = false;
          state.dirtyKeys.delete(key);
        }

        ctx.drawImage(entry.canvas, cx * chunkPx, cy * chunkPx);
      }
    }
    return true;
  }

  return { invalidateTile, getDirtyChunkCount, clearWorld, drawVisible };
}
