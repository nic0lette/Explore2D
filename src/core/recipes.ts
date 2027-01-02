/**
 * Crafting recipes for placeable surface structures, consumables, and gear.
 */

import { RESOURCE, STRUCTURE, HEARTH_TIERS } from './constants.ts';
import type {
  GameState,
  Inventory,
  NextHearthUpgrade,
  Recipe,
  ResourceCost,
  ResourceId
} from './types.ts';

export const RECIPES: Recipe[] = [
  // Placeable surface structures
  {
    id: 'campfire',
    kind: 'structure',
    structureType: STRUCTURE.CAMPFIRE,
    name: 'Campfire',
    desc: 'Warm resting circle that lights the night and cooks berries.',
    cost: { [RESOURCE.WOOD]: 4, [RESOURCE.STONE]: 2 },
    repeatable: true,
    icon: 'flame'
  },
  {
    id: 'bridge',
    kind: 'structure',
    structureType: STRUCTURE.BRIDGE,
    name: 'Wood Bridge',
    desc: 'Span across brooks or shallow mist gaps.',
    cost: { [RESOURCE.WOOD]: 5, [RESOURCE.FIBER]: 2 },
    repeatable: true,
    icon: 'bridge'
  },
  {
    id: 'waystone',
    kind: 'structure',
    structureType: STRUCTURE.WAYSTONE,
    name: 'Waystone',
    desc: 'Reveals nearby land and lets you warp back to camp.',
    cost: { [RESOURCE.STONE]: 3, [RESOURCE.AMBER_SHARD]: 1 },
    repeatable: true,
    icon: 'stone'
  },
  {
    id: 'wind_chime',
    kind: 'structure',
    structureType: STRUCTURE.WIND_CHIME,
    name: 'Wind Chime Post',
    desc: 'Pass near for 4s Tailwind (+30% speed) and instant Dash reset.',
    cost: { [RESOURCE.WOOD]: 3, [RESOURCE.CRYSTAL]: 1 },
    repeatable: true,
    icon: 'chime'
  },
  // Consumables
  {
    id: 'warm_treat',
    kind: 'consumable',
    name: 'Roasted Berries',
    desc: 'Restores +45 Warmth & +45 Energy.',
    cost: { [RESOURCE.BERRY]: 2 },
    requiresNearFire: true,
    repeatable: true,
    icon: 'berry'
  },
  {
    id: 'sunbeam_brew',
    kind: 'consumable',
    name: 'Sunbeam Brew',
    desc: '+60 Warmth/Energy & 90s Flow Elixir (+15% speed, start caves at ×3 combo).',
    cost: { [RESOURCE.BERRY]: 2, [RESOURCE.CRYSTAL]: 1 },
    requiresNearFire: true,
    repeatable: true,
    icon: 'brew'
  },
  // Metroidvania + Survival gear
  {
    id: 'lantern',
    kind: 'gear',
    name: 'Moss Lantern',
    desc: 'Lights misty caverns, widens Dash Ping & Pulse ring, slows cold.',
    cost: { [RESOURCE.WOOD]: 3, [RESOURCE.MOSS]: 3, [RESOURCE.AMBER_SHARD]: 2 },
    repeatable: false,
    icon: 'lantern'
  },
  {
    id: 'cloak',
    kind: 'gear',
    name: 'Traveler Cloak',
    desc: 'Cuts cold drain by 60%, slows cave fall, and trims Pulse cooldown.',
    cost: { [RESOURCE.FIBER]: 5, [RESOURCE.MOSS]: 3, [RESOURCE.AMBER_SHARD]: 2 },
    repeatable: false,
    icon: 'cloak'
  },
  {
    id: 'wall_gloves',
    kind: 'gear',
    name: 'Wall-Grip Gloves',
    desc: 'Climb highland ledges; wall kicks refund 50% Pulse cooldown & +1 combo.',
    cost: { [RESOURCE.FIBER]: 4, [RESOURCE.STONE]: 3, [RESOURCE.ECHO_CRYSTAL]: 2 },
    repeatable: false,
    icon: 'gloves'
  },
  {
    id: 'spring_boots',
    kind: 'gear',
    name: 'Spring Boots',
    desc: 'Brook-Hop over water, -26% Dash cooldown, higher spore bounces.',
    cost: { [RESOURCE.STONE]: 4, [RESOURCE.FIBER]: 3, [RESOURCE.GALE_FEATHER]: 2 },
    repeatable: false,
    icon: 'boots'
  },
  {
    id: 'glider',
    kind: 'gear',
    name: 'Leaf Glider',
    desc: 'Cross wind chasms, 1.45× wind-dash, canopy hover-climb & swoop Pulse.',
    cost: { [RESOURCE.WOOD]: 5, [RESOURCE.FIBER]: 4, [RESOURCE.GALE_FEATHER]: 3 },
    repeatable: false,
    icon: 'glider'
  },
  {
    id: 'resonance_charm',
    kind: 'gear',
    name: 'Resonance Charm',
    desc: 'Widens Pulse & Ping, stronger Surge magnet, +35% Forage Streak window.',
    cost: { [RESOURCE.FIBER]: 4, [RESOURCE.MOSS]: 3, [RESOURCE.CRYSTAL]: 3, [RESOURCE.ECHO_CRYSTAL]: 1 },
    repeatable: false,
    icon: 'charm'
  }
];

export const RECIPE_BY_ID: Record<string, Recipe> = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

function extractCost(recipeOrCost: Recipe | ResourceCost | null | undefined): ResourceCost | null {
  if (!recipeOrCost) return null;
  if ('cost' in recipeOrCost && recipeOrCost.cost && typeof recipeOrCost.cost === 'object') {
    return recipeOrCost.cost as ResourceCost;
  }
  return recipeOrCost as ResourceCost;
}

export function canAfford(inventory: Partial<Inventory>, recipeOrCost: Recipe | ResourceCost | null | undefined): boolean {
  const cost = extractCost(recipeOrCost);
  if (!cost) return false;
  for (const [res, amt] of Object.entries(cost) as Array<[ResourceId, number]>) {
    if ((inventory[res] || 0) < amt) return false;
  }
  return true;
}

export function spendCost(inventory: Inventory, recipeOrCost: Recipe | ResourceCost | null | undefined): boolean {
  const cost = extractCost(recipeOrCost);
  if (!cost || !canAfford(inventory, cost)) return false;
  for (const [res, amt] of Object.entries(cost) as Array<[ResourceId, number]>) {
    inventory[res] = (inventory[res] || 0) - amt;
  }
  return true;
}

export function missingItems(inventory: Partial<Inventory>, recipe: { cost: ResourceCost }): ResourceCost {
  const missing: ResourceCost = {};
  for (const [res, amt] of Object.entries(recipe.cost) as Array<[ResourceId, number]>) {
    const have = inventory[res] || 0;
    if (have < amt) missing[res] = amt - have;
  }
  return missing;
}

export function getNextHearthUpgrade(state: Pick<GameState, 'hearthLevel' | 'hasSunstone' | 'inventory'>): NextHearthUpgrade | null {
  const curLevel = state.hearthLevel || 1;
  const next = HEARTH_TIERS[curLevel + 1];
  if (!next || !next.cost) return null;
  const cost = state.hasSunstone && next.sunstoneAltCost ? next.sunstoneAltCost : next.cost;
  return {
    ...next,
    cost,
    affordable: canAfford(state.inventory, cost)
  };
}
