/**
 * Unified game state orchestrator and public barrel.
 * Subsystems live under ./state/ for cohesion and testability.
 */

export {
  craftRecipe,
  eatBerry,
  enterDungeonInstant,
  exitDungeonInstant,
  placeStructure,
  startTransition,
  stepGame,
  travelToIsland,
  triggerAction,
  upgradeHearth
} from './state/actions.ts';
export { repairPortal } from './state/islandTravel.ts';
export { deserializeState, serializeState } from './state/serialization.ts';
export { type CreateGameStateOptions, createGameState, getActivePlayerPos } from './state/stateFactory.ts';
