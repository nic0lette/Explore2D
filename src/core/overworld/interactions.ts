import { getBiomeDef } from '../../data/biomes.ts';
import { HEARTH_TIERS, OW_PLAYER, OW_TILE, RESOURCE, STRUCTURE, SURVIVAL, WORLD_SIZE } from '../constants.ts';
import { canAfford, getNextHearthUpgrade } from '../recipes.ts';
import type {
  BiomeId,
  ChimeShrine,
  GameEvent,
  GameState,
  Interactable,
  PlacementSpot,
  Structure,
  StructureType,
  WorldNode,
  WorldState
} from '../types.ts';
import { inBounds, tileIndex } from '../worldGen.ts';
import { isInsideSunbeam } from './weather.ts';

export function isNearLitFire(
  world: WorldState,
  px: number,
  py: number,
  hearthLevel: number | null = null,
  overrideRadiusTiles?: number
): Structure | null {
  for (const st of world.structures) {
    if (st.type === STRUCTURE.HEARTH || st.type === STRUCTURE.CAMPFIRE) {
      let radiusTiles: number = overrideRadiusTiles ?? SURVIVAL.FIRE_AURA_TILES;
      if (
        overrideRadiusTiles === undefined &&
        st.type === STRUCTURE.HEARTH &&
        typeof hearthLevel === 'number'
      ) {
        radiusTiles = HEARTH_TIERS[hearthLevel]?.aura || HEARTH_TIERS[1].aura;
      }
      const fx = (st.tx + 0.5) * OW_TILE;
      const fy = (st.ty + 0.5) * OW_TILE;
      if (Math.hypot(px - fx, py - fy) <= radiusTiles * OW_TILE) return st;
    }
  }
  return null;
}

export function isNearSolvedShrine(world: WorldState, px: number, py: number): ChimeShrine | null {
  if (!world.shrines) return null;
  for (const sh of world.shrines) {
    if (!sh.solved) continue;
    const sx = (sh.tx + 0.5) * OW_TILE;
    const sy = (sh.ty + 0.5) * OW_TILE;
    if (Math.hypot(px - sx, py - sy) <= 3.5 * OW_TILE) return sh;
  }
  return null;
}

export function findNearestInteractable(state: GameState): Interactable | null {
  const { world, player } = state;
  const px = player.x;
  const py = player.y;
  const maxR = OW_PLAYER.INTERACT_RADIUS;

  let best: Interactable | null = null;
  let bestScore = Infinity;

  const consider = (inter: Interactable, radiusLimit: number, bias = 0): void => {
    if (inter.dist > radiusLimit) return;
    const score = inter.dist + bias;
    if (score < bestScore) {
      bestScore = score;
      best = inter;
    }
  };

  for (const s of world.droppedSatchels) {
    const sx = (s.tx + 0.5) * OW_TILE;
    const sy = (s.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - sx, py - sy);
    consider({ kind: 'satchel', target: s, x: sx, y: sy, dist: d }, maxR + 8, -10);
  }

  for (const e of world.entrances) {
    const ex = (e.tx + 0.5) * OW_TILE;
    const ey = (e.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - ex, py - ey);
    consider(
      { kind: 'entrance', target: e, x: ex, y: ey, dist: d, cleared: state.clearedDungeons.has(e.id) },
      40,
      -6
    );
  }

  const size = world.size || WORLD_SIZE;
  const ptx = Math.floor(px / OW_TILE);
  const pty = Math.floor(py / OW_TILE);
  for (let oy = -2; oy <= 2; oy++) {
    for (let ox = -2; ox <= 2; ox++) {
      const tx = ptx + ox;
      const ty = pty + oy;
      if (!inBounds(tx, ty, size)) continue;
      const node = world.nodeAt.get(tileIndex(tx, ty, size));
      if (!node || node.depleted) continue;
      const nx = (node.tx + 0.5) * OW_TILE;
      const ny = (node.ty + 0.5) * OW_TILE;
      const d = Math.hypot(px - nx, py - ny);
      consider({ kind: 'node', target: node, x: nx, y: ny, dist: d }, maxR, 0);
    }
  }

  if (world.npcs) {
    for (const npc of world.npcs) {
      const nx = (npc.tx + 0.5) * OW_TILE;
      const ny = (npc.ty + 0.5) * OW_TILE;
      const d = Math.hypot(px - nx, py - ny);
      consider({ kind: 'npc', target: npc, x: nx, y: ny, dist: d }, maxR, -3);
    }
  }
  if (world.lorePois) {
    for (const poi of world.lorePois) {
      const lx = (poi.tx + 0.5) * OW_TILE;
      const ly = (poi.ty + 0.5) * OW_TILE;
      const d = Math.hypot(px - lx, py - ly);
      const discovered = Boolean(state.story?.flags?.[`poi_read_${poi.id}`]);
      consider({ kind: 'lore', target: poi, x: lx, y: ly, dist: d, discovered }, maxR, -2);
    }
  }

  if (world.portals) {
    for (const pt of world.portals) {
      const px0 = (pt.tx + 0.5) * OW_TILE;
      const py0 = (pt.ty + 0.5) * OW_TILE;
      const d = Math.hypot(px - px0, py - py0);
      consider(
        pt.repaired
          ? { kind: 'portal_travel', target: pt, x: px0, y: py0, dist: d }
          : {
              kind: 'portal_repair',
              target: pt,
              x: px0,
              y: py0,
              dist: d,
              affordable: canAfford(state.inventory, pt.cost)
            },
        46,
        -2
      );
    }
  }

  const waystoneCount = world.structures.filter((s) => s.type === STRUCTURE.WAYSTONE).length;
  for (const st of world.structures) {
    const sx = (st.tx + 0.5) * OW_TILE;
    const sy = (st.ty + 0.5) * OW_TILE;
    const d = Math.hypot(px - sx, py - sy);
    if (d > maxR) continue;
    if (st.type === STRUCTURE.WAYSTONE) {
      consider({ kind: 'waystone', target: st, x: sx, y: sy, dist: d }, maxR, 2);
    } else if (st.type === STRUCTURE.HEARTH) {
      const nextH = getNextHearthUpgrade(state);
      if (nextH?.affordable) {
        consider({ kind: 'hearth_upgrade', target: st, x: sx, y: sy, dist: d }, maxR, 2);
      } else if ((state.hearthLevel || 1) >= 3 && waystoneCount > 0) {
        consider({ kind: 'hearth_warp', target: st, x: sx, y: sy, dist: d }, maxR, 2);
      } else if ((state.inventory[RESOURCE.BERRY] || 0) >= 2 && (state.warmth < 95 || state.energy < 95)) {
        consider({ kind: 'roast', target: st, x: sx, y: sy, dist: d }, maxR, 2);
      }
    } else if (st.type === STRUCTURE.CAMPFIRE) {
      if ((state.inventory[RESOURCE.BERRY] || 0) >= 2 && (state.warmth < 95 || state.energy < 95)) {
        consider({ kind: 'roast', target: st, x: sx, y: sy, dist: d }, maxR, 2);
      }
    }
  }

  return best;
}

export function getPlacementTile(state: GameState, structureType: StructureType): PlacementSpot {
  const { world, player } = state;
  const size = world.size || WORLD_SIZE;
  const fx = player.x + player.faceX * OW_TILE * 1.15;
  const fy = player.y + player.faceY * OW_TILE * 1.15;
  const tx = Math.max(1, Math.min(size - 2, Math.floor(fx / OW_TILE)));
  const ty = Math.max(1, Math.min(size - 2, Math.floor(fy / OW_TILE)));
  const idx = tileIndex(tx, ty, size);
  const biome = world.tiles[idx] as BiomeId;

  let valid = false;
  if (structureType === STRUCTURE.BRIDGE) {
    valid = Boolean(getBiomeDef(biome)?.bridgeable) && !world.bridgeTiles.has(idx);
    if (!valid) {
      const ptx = Math.floor(player.x / OW_TILE);
      const pty = Math.floor(player.y / OW_TILE);
      let bestD = Infinity;
      let bestSpot: PlacementSpot | null = null;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const cx = ptx + ox;
          const cy = pty + oy;
          if (!inBounds(cx, cy, size)) continue;
          const cIdx = tileIndex(cx, cy, size);
          const cb = world.tiles[cIdx] as BiomeId;
          if (getBiomeDef(cb)?.bridgeable && !world.bridgeTiles.has(cIdx)) {
            const d = Math.hypot(cx + 0.5 - player.x / OW_TILE, cy + 0.5 - player.y / OW_TILE);
            if (d < bestD) {
              bestD = d;
              bestSpot = { tx: cx, ty: cy, valid: true, biome: cb };
            }
          }
        }
      }
      if (bestSpot) return bestSpot;
    }
  } else {
    const isLand = Boolean(getBiomeDef(biome)?.buildable);
    const hasStruct = world.structures.some((s) => s.tx === tx && s.ty === ty);
    const hasEnt = world.entrances.some((e) => Math.abs(e.tx - tx) <= 1 && Math.abs(e.ty - ty) <= 1);
    const hasPortal = (world.portals || []).some((p) => Math.abs(p.tx - tx) <= 1 && Math.abs(p.ty - ty) <= 1);
    const hasNpc = (world.npcs || []).some((n) => n.tx === tx && n.ty === ty);
    const hasLore = (world.lorePois || []).some((p) => p.tx === tx && p.ty === ty);
    const hasShrine = (world.shrines || []).some((sh) =>
      sh.stones.some((st) => st.tx === tx && st.ty === ty)
    );
    // Reject ANY node tile (including depleted nodes that will regrow)
    const hasNode = Boolean(world.nodeAt.get(idx));
    valid = isLand && !hasStruct && !hasEnt && !hasPortal && !hasNpc && !hasLore && !hasShrine && !hasNode;
  }

  return { tx, ty, valid, biome };
}

export function gatherNode(
  state: GameState,
  node: WorldNode,
  events: GameEvent[] = [],
  { fromDash = false }: { fromDash?: boolean } = {}
): { resource: typeof node.type; amount: number; streak: number; bonus: number } {
  const p = state.player;
  const nx = (node.tx + 0.5) * OW_TILE;
  const ny = (node.ty + 0.5) * OW_TILE;
  node.depleted = true;
  node.regrowTimer = SURVIVAL.RESOURCE_REGROW_SEC;
  if (state.world.depletedNodes) state.world.depletedNodes.add(node);

  let totalAmount = node.amount;
  const inBeam = isInsideSunbeam(state, nx, ny);
  if (inBeam) totalAmount *= 2;

  const streakWin =
    OW_PLAYER.FORAGE_STREAK_WINDOW * (state.gear.resonance_charm ? OW_PLAYER.FORAGE_STREAK_CHARM_MULT : 1.0);
  p.forageStreak = (p.forageTimer > 0 ? p.forageStreak : 0) + 1;
  p.forageTimer = streakWin;
  p.streakGatherCount = (p.streakGatherCount || 0) + 1;
  if (state.stats && p.forageStreak > (state.stats.maxForageStreak || 0)) {
    state.stats.maxForageStreak = p.forageStreak;
  }

  let bonus = 0;
  const bonusEvery = (state.hearthLevel || 1) >= 4 ? 2 : 3;
  if (p.forageStreak >= 3 && p.streakGatherCount % bonusEvery === 0) {
    bonus = 1;
    totalAmount += 1;
    events.push({
      type: 'forage_bonus',
      resource: node.type,
      amount: 1,
      streak: p.forageStreak,
      x: nx,
      y: ny
    });
  }

  if (p.forageStreak >= 5) {
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 6);
    state.warmth = Math.min(SURVIVAL.MAX_WARMTH, state.warmth + 4);
  }
  if (fromDash) {
    state.energy = Math.min(SURVIVAL.MAX_ENERGY, state.energy + 2);
  }

  state.inventory[node.type] = (state.inventory[node.type] || 0) + totalAmount;
  state.stats.gathered += totalAmount;
  p.squash = 0.45;
  events.push({
    type: 'gather',
    resource: node.type,
    amount: totalAmount,
    streak: p.forageStreak,
    fromDash,
    sunbeam: inBeam,
    bonus,
    x: nx,
    y: ny
  });
  return { resource: node.type, amount: totalAmount, streak: p.forageStreak, bonus };
}
