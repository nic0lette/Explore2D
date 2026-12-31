/**
 * Crisp minimap and expandable full world map renderer.
 */

import { WORLD_SIZE, OW_TILE, BIOME, STRUCTURE, TIER_INFO } from '../core/constants.js';
import { tileIndex } from '../core/worldGen.js';

const MAP_COLORS = {
  [BIOME.WATER]: '#4f99b8',
  [BIOME.CHASM]: '#23303a',
  [BIOME.MEADOW]: '#7daa62',
  [BIOME.GROVE]: '#4f7d4b',
  [BIOME.HIGHLANDS]: '#9da394',
  [BIOME.DRIFT_ISLES]: '#b3d1a3',
  [BIOME.CLIFF_LEDGE]: '#bfa984',
  [BIOME.WIND_CHASM]: '#4a7085'
};

export function renderWorldMap(ctx, sizePx, state, showAllEntrances = false) {
  const world = state.world;
  const scale = sizePx / WORLD_SIZE;

  ctx.fillStyle = '#1b242c';
  ctx.fillRect(0, 0, sizePx, sizePx);

  for (let ty = 0; ty < WORLD_SIZE; ty++) {
    for (let tx = 0; tx < WORLD_SIZE; tx++) {
      const idx = tileIndex(tx, ty);
      if (!world.discovered[idx]) continue;
      ctx.fillStyle = world.bridgeTiles.has(idx) ? '#b58450' : MAP_COLORS[world.tiles[idx]];
      ctx.fillRect(tx * scale, ty * scale, scale + 0.35, scale + 0.35);
    }
  }

  // Draw structures (campfires, hearth, waystones, wind chimes)
  for (const st of world.structures) {
    ctx.fillStyle = st.type === STRUCTURE.WAYSTONE ? '#ffd36b' : st.type === STRUCTURE.WIND_CHIME ? '#68f0df' : '#ff8c3a';
    ctx.beginPath();
    ctx.arc((st.tx + 0.5) * scale, (st.ty + 0.5) * scale, Math.max(2.3, scale * 1.1), 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw Chime Shrines (diamond icon, bright gold when solved)
  if (world.shrines) {
    for (const sh of world.shrines) {
      const disc = world.discovered[tileIndex(sh.tx, sh.ty)];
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

  // Draw active Starfall Shards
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

  // Draw dungeon entrances (discovered, or all Tier 1-2 faintly as compass hints)
  for (const ent of world.entrances) {
    const disc = world.discovered[tileIndex(ent.tx, ent.ty)];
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

  // Player dot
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
