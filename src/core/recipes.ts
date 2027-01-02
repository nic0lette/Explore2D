/**
 * Crafting recipes for placeable surface structures, consumables, and gear.
 */

import { HEARTH_TIERS, RESOURCE, STRUCTURE } from './constants.ts';
import type { GameState, Inventory, NextHearthUpgrade, Recipe, ResourceCost, ResourceId } from './types.ts';

export const RECIPES: readonly Recipe[] = [
  // Placeable surface structures
  {
    id: 'campfire',
    kind: 'structure',
    structureType: STRUCTURE.CAMPFIRE,
    nameKey: 'recipe.campfire.name',
    descKey: 'recipe.campfire.desc',
    cost: { [RESOURCE.WOOD]: 4, [RESOURCE.STONE]: 2 },
    repeatable: true,
    icon: 'flame'
  },
  {
    id: 'bridge',
    kind: 'structure',
    structureType: STRUCTURE.BRIDGE,
    nameKey: 'recipe.bridge.name',
    descKey: 'recipe.bridge.desc',
    cost: { [RESOURCE.WOOD]: 5, [RESOURCE.FIBER]: 2 },
    repeatable: true,
    icon: 'bridge'
  },
  {
    id: 'waystone',
    kind: 'structure',
    structureType: STRUCTURE.WAYSTONE,
    nameKey: 'recipe.waystone.name',
    descKey: 'recipe.waystone.desc',
    cost: { [RESOURCE.STONE]: 3, [RESOURCE.AMBER_SHARD]: 1 },
    repeatable: true,
    icon: 'stone'
  },
  {
    id: 'wind_chime',
    kind: 'structure',
    structureType: STRUCTURE.WIND_CHIME,
    nameKey: 'recipe.wind_chime.name',
    descKey: 'recipe.wind_chime.desc',
    cost: { [RESOURCE.WOOD]: 3, [RESOURCE.CRYSTAL]: 1 },
    repeatable: true,
    icon: 'chime'
  },
  // Consumables
  {
    id: 'warm_treat',
    kind: 'consumable',
    nameKey: 'recipe.warm_treat.name',
    descKey: 'recipe.warm_treat.desc',
    cost: { [RESOURCE.BERRY]: 2 },
    requiresNearFire: true,
    repeatable: true,
    icon: 'berry'
  },
  {
    id: 'sunbeam_brew',
    kind: 'consumable',
    nameKey: 'recipe.sunbeam_brew.name',
    descKey: 'recipe.sunbeam_brew.desc',
    cost: { [RESOURCE.BERRY]: 2, [RESOURCE.CRYSTAL]: 1 },
    requiresNearFire: true,
    repeatable: true,
    icon: 'brew'
  },
  // Metroidvania + Survival gear
  {
    id: 'lantern',
    kind: 'gear',
    nameKey: 'recipe.lantern.name',
    descKey: 'recipe.lantern.desc',
    cost: { [RESOURCE.WOOD]: 3, [RESOURCE.MOSS]: 3, [RESOURCE.AMBER_SHARD]: 2 },
    repeatable: false,
    icon: 'lantern'
  },
  {
    id: 'cloak',
    kind: 'gear',
    nameKey: 'recipe.cloak.name',
    descKey: 'recipe.cloak.desc',
    cost: { [RESOURCE.FIBER]: 5, [RESOURCE.MOSS]: 3, [RESOURCE.AMBER_SHARD]: 2 },
    repeatable: false,
    icon: 'cloak'
  },
  {
    id: 'wall_gloves',
    kind: 'gear',
    nameKey: 'recipe.wall_gloves.name',
    descKey: 'recipe.wall_gloves.desc',
    cost: { [RESOURCE.FIBER]: 4, [RESOURCE.STONE]: 3, [RESOURCE.ECHO_CRYSTAL]: 2 },
    repeatable: false,
    icon: 'gloves'
  },
  {
    id: 'spring_boots',
    kind: 'gear',
    nameKey: 'recipe.spring_boots.name',
    descKey: 'recipe.spring_boots.desc',
    cost: { [RESOURCE.STONE]: 4, [RESOURCE.FIBER]: 3, [RESOURCE.GALE_FEATHER]: 2 },
    repeatable: false,
    icon: 'boots'
  },
  {
    id: 'glider',
    kind: 'gear',
    nameKey: 'recipe.glider.name',
    descKey: 'recipe.glider.desc',
    cost: { [RESOURCE.WOOD]: 5, [RESOURCE.FIBER]: 4, [RESOURCE.GALE_FEATHER]: 3 },
    repeatable: false,
    icon: 'glider'
  },
  {
    id: 'resonance_charm',
    kind: 'gear',
    nameKey: 'recipe.resonance_charm.name',
    descKey: 'recipe.resonance_charm.desc',
    cost: { [RESOURCE.FIBER]: 4, [RESOURCE.MOSS]: 3, [RESOURCE.CRYSTAL]: 3, [RESOURCE.ECHO_CRYSTAL]: 1 },
    repeatable: false,
    icon: 'charm'
  }
];

export const RECIPE_BY_ID: Record<string, Recipe> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

function extractCost(
  recipeOrCost: Recipe | ResourceCost | { cost: ResourceCost | null } | null | undefined
): ResourceCost | null {
  if (!recipeOrCost || typeof recipeOrCost !== 'object') return null;
  if ('cost' in recipeOrCost) {
    return recipeOrCost.cost && typeof recipeOrCost.cost === 'object' ? recipeOrCost.cost : null;
  }
  return recipeOrCost;
}

export function canAfford(
  inventory: Partial<Inventory>,
  recipeOrCost: Recipe | ResourceCost | { cost: ResourceCost | null } | null | undefined
): boolean {
  const cost = extractCost(recipeOrCost);
  if (!cost) return false;
  for (const [res, amt] of Object.entries(cost) as Array<[ResourceId, unknown]>) {
    if (typeof amt !== 'number' || !Number.isFinite(amt) || amt < 0) return false;
    if (amt === 0) continue;
    if ((inventory[res] || 0) < amt) return false;
  }
  return true;
}

export function spendCost(
  inventory: Inventory,
  recipeOrCost: Recipe | ResourceCost | { cost: ResourceCost | null } | null | undefined
): boolean {
  const cost = extractCost(recipeOrCost);
  if (!cost || !canAfford(inventory, cost)) return false;
  for (const [res, amt] of Object.entries(cost) as Array<[ResourceId, unknown]>) {
    if (typeof amt !== 'number' || !Number.isFinite(amt) || amt <= 0) continue;
    inventory[res] = (inventory[res] || 0) - amt;
  }
  return true;
}

export function missingItems(
  inventory: Partial<Inventory>,
  recipeOrCost: Recipe | ResourceCost | { cost: ResourceCost | null } | null | undefined
): ResourceCost {
  const missing: ResourceCost = {};
  const cost = extractCost(recipeOrCost);
  if (!cost) return missing;
  for (const [res, amt] of Object.entries(cost) as Array<[ResourceId, unknown]>) {
    if (typeof amt !== 'number' || !Number.isFinite(amt) || amt <= 0) continue;
    const have = inventory[res] || 0;
    if (have < amt) missing[res] = amt - have;
  }
  return missing;
}

export function getNextHearthUpgrade(
  state: Pick<GameState, 'hearthLevel' | 'hasSunstone' | 'inventory'>
): NextHearthUpgrade | null {
  const curLevel = state.hearthLevel || 1;
  const next = HEARTH_TIERS[curLevel + 1];
  if (!next?.cost) return null;
  const cost = state.hasSunstone && next.sunstoneAltCost ? next.sunstoneAltCost : next.cost;
  return {
    ...next,
    cost,
    affordable: canAfford(state.inventory, cost)
  };
}
