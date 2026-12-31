/**
 * Crafting recipes for placeable surface structures, consumables, and gear.
 */

import { RESOURCE, STRUCTURE } from './constants.js';

export const RECIPES = [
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
  // Consumable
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
  // Metroidvania + Survival gear
  {
    id: 'lantern',
    kind: 'gear',
    name: 'Moss Lantern',
    desc: 'Lights misty caverns ahead, softens cavern fog, slows cold.',
    cost: { [RESOURCE.WOOD]: 3, [RESOURCE.MOSS]: 3, [RESOURCE.AMBER_SHARD]: 2 },
    repeatable: false,
    icon: 'lantern'
  },
  {
    id: 'cloak',
    kind: 'gear',
    name: 'Traveler Cloak',
    desc: 'Cuts cold drain by 60% and slows cave fall speed with sharper air carving.',
    cost: { [RESOURCE.FIBER]: 5, [RESOURCE.MOSS]: 3, [RESOURCE.AMBER_SHARD]: 2 },
    repeatable: false,
    icon: 'cloak'
  },
  {
    id: 'wall_gloves',
    kind: 'gear',
    name: 'Wall-Grip Gloves',
    desc: 'Climb highland ledges; slows wall slides with crisp kick-offs in caves.',
    cost: { [RESOURCE.FIBER]: 4, [RESOURCE.STONE]: 3, [RESOURCE.ECHO_CRYSTAL]: 2 },
    repeatable: false,
    icon: 'gloves'
  },
  {
    id: 'spring_boots',
    kind: 'gear',
    name: 'Spring Boots',
    desc: 'Brisker overworld footing and higher spore-pad bounces in caves.',
    cost: { [RESOURCE.STONE]: 4, [RESOURCE.FIBER]: 3, [RESOURCE.GALE_FEATHER]: 2 },
    repeatable: false,
    icon: 'boots'
  },
  {
    id: 'glider',
    kind: 'gear',
    name: 'Leaf Glider',
    desc: 'Cross wind chasms; unlocks canopy slow-fall, updrafts, and climbing in caves.',
    cost: { [RESOURCE.WOOD]: 5, [RESOURCE.FIBER]: 4, [RESOURCE.GALE_FEATHER]: 3 },
    repeatable: false,
    icon: 'glider'
  }
];

export const RECIPE_BY_ID = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

export function canAfford(inventory, recipe) {
  for (const [res, amt] of Object.entries(recipe.cost)) {
    if ((inventory[res] || 0) < amt) return false;
  }
  return true;
}

export function spendCost(inventory, recipe) {
  if (!canAfford(inventory, recipe)) return false;
  for (const [res, amt] of Object.entries(recipe.cost)) {
    inventory[res] = (inventory[res] || 0) - amt;
  }
  return true;
}

export function missingItems(inventory, recipe) {
  const missing = {};
  for (const [res, amt] of Object.entries(recipe.cost)) {
    const have = inventory[res] || 0;
    if (have < amt) missing[res] = amt - have;
  }
  return missing;
}
