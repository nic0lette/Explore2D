/**
 * Storybook top-down 2D overworld renderer.
 * Renders textured biome tiles, animated water ripples & wind currents,
 * swaying resource nodes, dungeon arches with tier glows, flickering campfires,
 * placement preview, ambient day/night darkness with warm radial light cutouts,
 * and an expressive explorer character with scarf and active gear cues.
 */

import {
  WORLD_SIZE,
  OW_TILE,
  BIOME,
  RESOURCE,
  STRUCTURE,
  TIER_INFO,
  SURVIVAL
} from '../core/constants.js';
import { tileIndex, inBounds } from '../core/worldGen.js';
import { getPlacementTile } from '../core/overworldSim.js';

const BIOME_PALETTE = {
  [BIOME.WATER]: ['#4c98b5', '#468da9', '#55a2bf'],
  [BIOME.CHASM]: ['#27343e', '#232f39', '#2b3944'],
  [BIOME.MEADOW]: ['#7aab5f', '#72a357', '#80b265'],
  [BIOME.GROVE]: ['#4f7e4b', '#487444', '#578652'],
  [BIOME.HIGHLANDS]: ['#9aa191', '#909887', '#a3aa9a'],
  [BIOME.DRIFT_ISLES]: ['#a6c79c', '#9ec094', '#b0d1a6'],
  [BIOME.CLIFF_LEDGE]: ['#b8a586', '#ad997b', '#c2b091'],
  [BIOME.WIND_CHASM]: ['#3c5a6b', '#436375', '#375262']
};

export function createOverworldRenderer() {
  const lightCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const lightCtx = lightCanvas ? lightCanvas.getContext('2d') : null;
  let camX = 0;
  let camY = 0;
  let camInit = false;

  function drawResourceNode(ctx, node, t) {
    const x = (node.tx + 0.5) * OW_TILE;
    const y = (node.ty + 0.5) * OW_TILE;
    const sway = Math.sin(t * 2 + node.tx * 0.9 + node.ty * 0.7) * 1.4;

    if (node.depleted) {
      ctx.fillStyle = 'rgba(26, 36, 22, 0.22)';
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    // Ground contact shadow
    ctx.fillStyle = 'rgba(18, 28, 16, 0.26)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (node.type === RESOURCE.WOOD) {
      // Cozy rounded tree
      ctx.fillStyle = '#755033';
      ctx.fillRect(x - 3.5, y - 3, 7, 12);
      ctx.fillStyle = '#3b6b38';
      ctx.beginPath();
      ctx.arc(x + sway * 0.7, y - 8, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = node.variant === 0 ? '#5c944c' : '#6aa356';
      ctx.beginPath();
      ctx.arc(x - 2 + sway, y - 10, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8cc26c';
      ctx.beginPath();
      ctx.arc(x - 4 + sway, y - 12, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.type === RESOURCE.STONE) {
      ctx.fillStyle = '#6f7982';
      ctx.beginPath();
      ctx.ellipse(x - 2, y + 2, 10, 7.5, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9aa4ad';
      ctx.beginPath();
      ctx.ellipse(x - 3, y - 1, 7.5, 5.5, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c5ced4';
      ctx.beginPath();
      ctx.ellipse(x - 5, y - 3, 3.5, 2, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.type === RESOURCE.BERRY) {
      ctx.fillStyle = '#3c703b';
      ctx.beginPath();
      ctx.arc(x, y + 1, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#53944c';
      ctx.beginPath();
      ctx.arc(x - 2 + sway * 0.4, y - 1, 7.2, 0, Math.PI * 2);
      ctx.fill();
      // Bright berries
      ctx.fillStyle = '#eb5d6c';
      for (const [bx, by] of [[-4, -2], [3, -1], [0, 4], [4, 4]]) {
        ctx.beginPath();
        ctx.arc(x + bx + sway * 0.3, y + by, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ffd1d6';
      ctx.beginPath();
      ctx.arc(x - 4.7, y - 3, 0.9, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.type === RESOURCE.FIBER) {
      ctx.strokeStyle = '#9fd175';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (const ang of [-0.55, -0.2, 0.15, 0.5]) {
        ctx.beginPath();
        ctx.moveTo(x + ang * 7, y + 7);
        ctx.quadraticCurveTo(x + ang * 11 + sway, y - 1, x + ang * 15 + sway * 1.2, y - 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#f2e8b3';
      ctx.beginPath();
      ctx.arc(x + sway, y - 6, 2.3, 0, Math.PI * 2);
      ctx.fill();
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

  function drawStructure(ctx, st, t) {
    const x = (st.tx + 0.5) * OW_TILE;
    const y = (st.ty + 0.5) * OW_TILE;

    if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
      const isHearth = st.type === STRUCTURE.HEARTH;
      const rRing = isHearth ? 16 : 12;
      // Warm ground halo
      const flick = 0.92 + 0.1 * Math.sin(t * 9 + st.tx);
      const grad = ctx.createRadialGradient(x, y, 4, x, y, (isHearth ? 64 : 50) * flick);
      grad.addColorStop(0, 'rgba(255, 196, 102, 0.34)');
      grad.addColorStop(0.55, 'rgba(255, 148, 66, 0.12)');
      grad.addColorStop(1, 'rgba(255, 148, 66, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, (isHearth ? 64 : 50) * flick, 0, Math.PI * 2);
      ctx.fill();

      // Stone ring
      const stones = isHearth ? 8 : 6;
      for (let i = 0; i < stones; i++) {
        const ang = (i / stones) * Math.PI * 2;
        ctx.fillStyle = i % 2 ? '#8f9691' : '#7a827d';
        ctx.beginPath();
        ctx.arc(x + Math.cos(ang) * rRing, y + Math.sin(ang) * rRing * 0.78, isHearth ? 5 : 4, 0, Math.PI * 2);
        ctx.fill();
      }
      // Crossed logs
      ctx.strokeStyle = '#6b4326';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 4);
      ctx.lineTo(x + 7, y - 3);
      ctx.moveTo(x - 7, y - 3);
      ctx.lineTo(x + 7, y + 4);
      ctx.stroke();

      // Animated flame
      const h = (isHearth ? 17 : 13) + Math.sin(t * 14 + st.ty) * 2.5;
      ctx.fillStyle = '#f27d29';
      ctx.beginPath();
      ctx.moveTo(x - 7, y + 2);
      ctx.quadraticCurveTo(x - 6, y - h * 0.7, x, y - h);
      ctx.quadraticCurveTo(x + 6, y - h * 0.7, x + 7, y + 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffd561';
      ctx.beginPath();
      ctx.moveTo(x - 4, y + 1);
      ctx.quadraticCurveTo(x, y - h * 0.5, x, y - h * 0.68);
      ctx.quadraticCurveTo(x + 3, y - h * 0.4, x + 4, y + 1);
      ctx.closePath();
      ctx.fill();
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
    }
  }

  function drawEntrance(ctx, ent, cleared, t) {
    const x = (ent.tx + 0.5) * OW_TILE;
    const y = (ent.ty + 0.5) * OW_TILE;
    const info = TIER_INFO[ent.tier];
    const pulse = 0.75 + 0.25 * Math.sin(t * 3.2 + ent.tier);

    // Warm stone platform
    ctx.fillStyle = 'rgba(20, 26, 20, 0.32)';
    ctx.beginPath();
    ctx.ellipse(x, y + 10, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft tier glow
    ctx.fillStyle = cleared ? 'rgba(255, 226, 130, 0.18)' : info.accent + '33';
    ctx.beginPath();
    ctx.arc(x, y, 26 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Stone arch frame
    ctx.fillStyle = ent.tier === 4 ? '#dfe6e1' : ent.tier === 3 ? '#7f898f' : '#6c736b';
    ctx.beginPath();
    ctx.arc(x, y - 2, 19, Math.PI, 0, false);
    ctx.lineTo(x + 19, y + 12);
    ctx.lineTo(x - 19, y + 12);
    ctx.closePath();
    ctx.fill();

    // Dark inviting doorway
    ctx.fillStyle = '#1b2224';
    ctx.beginPath();
    ctx.arc(x, y + 1, 12, Math.PI, 0, false);
    ctx.lineTo(x + 12, y + 12);
    ctx.lineTo(x - 12, y + 12);
    ctx.closePath();
    ctx.fill();

    // Glowing inner runes/lantern
    ctx.fillStyle = cleared ? '#ffd666' : info.accent;
    ctx.beginPath();
    ctx.arc(x, y + 3, 4.5 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Small tier pip badge above arch
    ctx.fillStyle = 'rgba(22, 26, 22, 0.8)';
    ctx.beginPath();
    ctx.roundRect(x - 14, y - 32, 28, 13, 6);
    ctx.fill();
    ctx.fillStyle = cleared ? '#ffe07a' : info.accent;
    ctx.font = '800 9px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleared ? `★ T${ent.tier}` : `T${ent.tier}`, x, y - 25.5);
  }

  function drawPlayer(ctx, state, t) {
    const p = state.player;
    const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 3.5 : Math.sin(t * 2.5) * 1.1;
    const x = p.x;
    const y = p.y - (p.gliding ? 7 : 0);

    // Shadow
    ctx.fillStyle = 'rgba(15, 22, 16, 0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 8, p.gliding ? 11 : 9, p.gliding ? 3.5 : 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Unfurled Leaf Glider wings when crossing wind chasm
    if (p.gliding) {
      ctx.fillStyle = '#a4e386';
      ctx.strokeStyle = '#3d6938';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(x, y - 10, 20, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Trailing scarf
    ctx.strokeStyle = state.gear.cloak ? '#4b9e8d' : '#e07a5f';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - p.faceX * 3, y - 2 - bob);
    ctx.quadraticCurveTo(
      x - p.faceX * 10,
      y - 1 - bob + Math.sin(t * 10) * 2.5,
      x - p.faceX * 15,
      y + 3 - bob + Math.cos(t * 9) * 2.5
    );
    ctx.stroke();

    // Body cloak
    ctx.fillStyle = state.gear.cloak ? '#3d8073' : '#f2ede1';
    ctx.beginPath();
    ctx.ellipse(x, y - bob, 8.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = '#f9e1c6';
    ctx.beginPath();
    ctx.arc(x, y - 9 - bob, 7.2, 0, Math.PI * 2);
    ctx.fill();

    // Traveler hat
    ctx.fillStyle = '#4c6348';
    ctx.beginPath();
    ctx.ellipse(x, y - 13 - bob, 9.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y - 14 - bob, 5.8, Math.PI, 0, false);
    ctx.fill();

    // Eyes facing direction
    const ex = x + p.faceX * 2.6;
    const ey = y - 8.5 - bob + p.faceY * 1.1;
    ctx.fillStyle = '#252924';
    ctx.beginPath();
    ctx.arc(ex - 2.2, ey, 1.3, 0, Math.PI * 2);
    ctx.arc(ex + 2.2, ey, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Glowing lantern dot if owned
    if (state.gear.lantern) {
      const lx = x + p.faceX * 9 + 3;
      const ly = y - 2 - bob;
      ctx.fillStyle = '#6cf2de';
      ctx.beginPath();
      ctx.arc(lx, ly, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render(ctx, width, height, state, particles, t, isTitle = false) {
    const world = state.world;
    const targetX = isTitle ? (world.spawn.tx + 0.5) * OW_TILE + Math.sin(t * 0.22) * 90 : state.player.x;
    const targetY = isTitle ? (world.spawn.ty + 0.5) * OW_TILE + Math.cos(t * 0.18) * 65 : state.player.y;

    if (!camInit) {
      camX = targetX;
      camY = targetY;
      camInit = true;
    } else {
      camX += (targetX - camX) * 0.14;
      camY += (targetY - camY) * 0.14;
    }

    const halfW = width / 2;
    const halfH = height / 2;
    const minTx = Math.max(0, Math.floor((camX - halfW) / OW_TILE) - 1);
    const maxTx = Math.min(WORLD_SIZE - 1, Math.ceil((camX + halfW) / OW_TILE) + 1);
    const minTy = Math.max(0, Math.floor((camY - halfH) / OW_TILE) - 1);
    const maxTy = Math.min(WORLD_SIZE - 1, Math.ceil((camY + halfH) / OW_TILE) + 1);

    ctx.fillStyle = '#232f39';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(Math.round(halfW - camX), Math.round(halfH - camY));

    // 1. Terrain tiles
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const idx = tileIndex(tx, ty);
        const b = world.tiles[idx];
        const v = world.tileVar[idx] % 3;
        const px = tx * OW_TILE;
        const py = ty * OW_TILE;

        ctx.fillStyle = BIOME_PALETTE[b][v];
        ctx.fillRect(px, py, OW_TILE + 0.5, OW_TILE + 0.5);

        if (b === BIOME.WATER) {
          // Gentle animated water shimmer
          const wave = Math.sin(t * 2.2 + tx * 1.1 + ty * 0.8);
          if (wave > 0.35) {
            ctx.fillStyle = 'rgba(220, 246, 255, 0.25)';
            ctx.fillRect(px + 6 + wave * 3, py + 12, 12, 2.5);
          }
        } else if (b === BIOME.WIND_CHASM) {
          // Swirling updraft wind ribbons showing glider access
          const off = (t * 26 + tx * 13 + ty * 17) % OW_TILE;
          ctx.strokeStyle = 'rgba(186, 236, 255, 0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 6, py + OW_TILE - off);
          ctx.quadraticCurveTo(px + 16, py + OW_TILE - off - 6, px + 26, py + OW_TILE - off - 2);
          ctx.stroke();
        } else if (b === BIOME.CLIFF_LEDGE) {
          // Carved stepping stones signaling climbable pass
          ctx.fillStyle = 'rgba(250, 240, 215, 0.32)';
          ctx.fillRect(px + 4, py + 6, 24, 5);
          ctx.fillRect(px + 6, py + 18, 20, 5);
        } else if (b === BIOME.MEADOW && (world.tileVar[idx] & 15) === 3) {
          // Tiny wildflower tuft
          ctx.fillStyle = '#fff5cf';
          ctx.beginPath();
          ctx.arc(px + 12, py + 16, 2, 0, Math.PI * 2);
          ctx.arc(px + 19, py + 11, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }

        // Wood bridge overlay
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

    // 2. Dropped satchels
    for (const s of world.droppedSatchels) {
      const sx = (s.tx + 0.5) * OW_TILE;
      const sy = (s.ty + 0.5) * OW_TILE + Math.sin(t * 4) * 2;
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

    // 3. Build placement preview halo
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

    // 4. Contextual interactable halo + auto-gather/auto-enter progress ring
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

    // 5. Depth-sorted entities (nodes, structures, entrances, player)
    const drawList = [];
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (!inBounds(tx, ty)) continue;
        const n = world.nodeAt.get(tileIndex(tx, ty));
        if (n) drawList.push({ y: (n.ty + 0.5) * OW_TILE, fn: () => drawResourceNode(ctx, n, t) });
      }
    }
    for (const st of world.structures) {
      if (st.tx < minTx - 2 || st.tx > maxTx + 2 || st.ty < minTy - 2 || st.ty > maxTy + 2) continue;
      drawList.push({ y: (st.ty + 0.5) * OW_TILE, fn: () => drawStructure(ctx, st, t) });
    }
    for (const ent of world.entrances) {
      if (ent.tx < minTx - 2 || ent.tx > maxTx + 2 || ent.ty < minTy - 2 || ent.ty > maxTy + 2) continue;
      const cleared = state.clearedDungeons.has(ent.id);
      drawList.push({ y: (ent.ty + 0.5) * OW_TILE, fn: () => drawEntrance(ctx, ent, cleared, t) });
    }
    if (!isTitle) {
      drawList.push({ y: state.player.y + 4, fn: () => drawPlayer(ctx, state, t) });
    }
    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.fn();

    // 6. Particles & callouts in world coordinates
    particles.render(ctx);

    ctx.restore();

    // 7. Day/night tint + radial fire/lantern light cutouts
    if (lightCanvas && lightCtx) {
      // Smooth darkness factor from timeOfDay (0.0 midnight, 0.5 noon)
      const dayCurve = Math.cos((state.timeOfDay - 0.5) * Math.PI * 2); // +1 noon, -1 midnight
      const duskWarmth = Math.max(0, 1 - Math.abs(Math.abs(dayCurve) - 0.15) * 3.5);
      const nightAlpha = Math.max(0, Math.min(0.68, (-dayCurve + 0.12) * 0.65));

      if (duskWarmth > 0.05) {
        ctx.fillStyle = `rgba(242, 152, 76, ${duskWarmth * 0.14})`;
        ctx.fillRect(0, 0, width, height);
      }

      if (nightAlpha > 0.04) {
        const lw = Math.max(1, Math.round(width));
        const lh = Math.max(1, Math.round(height));
        if (lightCanvas.width !== lw || lightCanvas.height !== lh) {
          lightCanvas.width = lw;
          lightCanvas.height = lh;
        }
        lightCtx.globalCompositeOperation = 'source-over';
        lightCtx.clearRect(0, 0, lw, lh);
        lightCtx.fillStyle = `rgba(18, 28, 44, ${nightAlpha})`;
        lightCtx.fillRect(0, 0, lw, lh);

        lightCtx.globalCompositeOperation = 'destination-out';
        const punchLight = (wx, wy, rad) => {
          const sx = wx - camX + halfW;
          const sy = wy - camY + halfH;
          if (sx < -rad || sy < -rad || sx > lw + rad || sy > lh + rad) return;
          const g = lightCtx.createRadialGradient(sx, sy, rad * 0.15, sx, sy, rad);
          g.addColorStop(0, 'rgba(0,0,0,1)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          lightCtx.fillStyle = g;
          lightCtx.beginPath();
          lightCtx.arc(sx, sy, rad, 0, Math.PI * 2);
          lightCtx.fill();
        };

        for (const st of world.structures) {
          const r = st.type === STRUCTURE.HEARTH ? 185 : st.type === STRUCTURE.CAMPFIRE ? 150 : 120;
          punchLight((st.tx + 0.5) * OW_TILE, (st.ty + 0.5) * OW_TILE, r + Math.sin(t * 7 + st.tx) * 6);
        }
        for (const ent of world.entrances) {
          punchLight((ent.tx + 0.5) * OW_TILE, (ent.ty + 0.5) * OW_TILE, 86);
        }
        if (!isTitle) {
          const playerLight = state.hasSunstone ? 200 : state.gear.lantern ? 148 : 88;
          punchLight(state.player.x, state.player.y, playerLight);
        }
        ctx.drawImage(lightCanvas, 0, 0, width, height);
      }
    }

    // Subtle chill vignette when warmth is low in Cozy mode
    if (state.mode === 'cozy' && state.warmth < 35 && !isTitle) {
      const chill = (35 - state.warmth) / 35;
      const g = ctx.createRadialGradient(halfW, halfH, Math.min(width, height) * 0.25, halfW, halfH, Math.max(width, height) * 0.7);
      g.addColorStop(0, 'rgba(120, 190, 240, 0)');
      g.addColorStop(1, `rgba(110, 185, 240, ${chill * 0.35})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    }
  }

  return { render };
}
