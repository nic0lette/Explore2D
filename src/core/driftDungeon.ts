/**
 * Floating Lantern Drift cavern generator & buoyant kinetic flow simulation.
 * Subsystems live under ./drift/.
 */

export { DRIFT_RADIUS, generateDriftCave } from './drift/driftGen.ts';
export type { DriftTuning } from './drift/driftMastery.ts';
export { stepDriftCave } from './drift/driftPhysics.ts';
