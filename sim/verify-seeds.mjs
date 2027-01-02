import { generateDriftCave } from '../src/core/driftDungeon.ts';
import { generateIsland, ISLAND_ORDER } from '../src/core/islands.ts';
import { getWorldReachabilityReport } from '../src/core/worldGen.ts';

const NUM_SEEDS = 100;
let worldsPassed = 0;
let totalCaves = 0;
let cavesPassed = 0;
const failures = [];
const starterTotals = { wood: 0, stone: 0, berry: 0, fiber: 0, moss: 0 };
const tierCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };

const t0 = Date.now();
for (let s = 1; s <= NUM_SEEDS; s++) {
  const seed = `sim-seed-${s}`;
  const world = generateIsland(seed, 'hearth_isle');
  const report = getWorldReachabilityReport(world);

  for (const k of Object.keys(starterTotals)) {
    starterTotals[k] += report.starterCounts[k];
  }

  const starterOk =
    report.starterCounts.wood >= 10 &&
    report.starterCounts.stone >= 6 &&
    report.starterCounts.berry >= 8 &&
    report.starterCounts.fiber >= 4;

  const hearthOk =
    report.allEntrancesReachable &&
    report.gatingOk &&
    report.allShrinesReachable &&
    report.allPortalsReachable &&
    report.allNpcsReachable &&
    report.allLoreReachable &&
    report.exitStandableOk &&
    report.returnStandableOk &&
    starterOk;

  if (hearthOk) {
    worldsPassed++;
  } else {
    failures.push({
      seed,
      kind: 'overworld',
      allEntrancesReachable: report.allEntrancesReachable,
      gatingOk: report.gatingOk,
      allShrinesReachable: report.allShrinesReachable,
      allPortalsReachable: report.allPortalsReachable,
      allNpcsReachable: report.allNpcsReachable,
      allLoreReachable: report.allLoreReachable,
      exitStandableOk: report.exitStandableOk,
      returnStandableOk: report.returnStandableOk,
      starterCounts: report.starterCounts,
      entranceChecks: report.entranceChecks.filter((c) => !c.reachable)
    });
  }

  for (const ent of world.entrances) {
    totalCaves++;
    tierCounts[ent.tier]++;
    const cave = generateDriftCave(seed, ent.id, ent.tier);
    const ok =
      cave.currents.length >= 4 &&
      cave.spores.length >= 4 &&
      cave.chimes.length >= 6 &&
      cave.gates.length === 1 &&
      cave.relicPos.y > cave.gates[0].y &&
      cave.portalPos.x === cave.relicPos.x &&
      cave.portalPos.y === cave.relicPos.y;
    if (ok) {
      cavesPassed++;
    } else {
      failures.push({
        seed,
        kind: 'drift_cave',
        entranceId: ent.id,
        tier: ent.tier,
        currents: cave.currents.length,
        spores: cave.spores.length,
        chimes: cave.chimes.length,
        gates: cave.gates.length
      });
    }
  }
}
let archipelagoPassed = 0;
let archipelagoTotal = 0;
const ARCHIPELAGO_SEEDS = 40;
const extraIslands = ISLAND_ORDER.filter((id) => id !== 'hearth_isle');
for (let s = 1; s <= ARCHIPELAGO_SEEDS; s++) {
  const seed = `sim-arch-${s}`;
  for (const islandId of extraIslands) {
    archipelagoTotal++;
    const world = generateIsland(seed, islandId);
    const report = getWorldReachabilityReport(world);
    const islandOk =
      report.allEntrancesReachable &&
      report.gatingOk &&
      report.allShrinesReachable &&
      report.allPortalsReachable &&
      report.allNpcsReachable &&
      report.allLoreReachable &&
      report.exitStandableOk &&
      report.returnStandableOk;
    if (islandOk) {
      archipelagoPassed++;
    } else {
      failures.push({
        seed,
        kind: 'archipelago_island',
        islandId,
        allEntrancesReachable: report.allEntrancesReachable,
        gatingOk: report.gatingOk,
        allShrinesReachable: report.allShrinesReachable,
        allPortalsReachable: report.allPortalsReachable,
        allNpcsReachable: report.allNpcsReachable,
        allLoreReachable: report.allLoreReachable,
        exitStandableOk: report.exitStandableOk,
        returnStandableOk: report.returnStandableOk
      });
    }
    for (const ent of world.entrances) {
      totalCaves++;
      tierCounts[ent.tier]++;
      const cave = generateDriftCave(seed, ent.id, ent.tier);
      const ok =
        cave.currents.length >= 4 &&
        cave.spores.length >= 4 &&
        cave.chimes.length >= 6 &&
        cave.gates.length === 1 &&
        cave.relicPos.y > cave.gates[0].y &&
        cave.portalPos.x === cave.relicPos.x &&
        cave.portalPos.y === cave.relicPos.y;
      if (ok) {
        cavesPassed++;
      } else {
        failures.push({
          seed,
          kind: 'drift_cave',
          islandId,
          entranceId: ent.id,
          tier: ent.tier
        });
      }
    }
  }
}
const elapsed = Date.now() - t0;

console.log(
  `=== Procedural Seed & Lantern Drift Verification (${NUM_SEEDS} Hearth + ${ARCHIPELAGO_SEEDS}×${extraIslands.length} Archipelago, ${elapsed}ms) ===`
);
console.log(
  `Overworlds passed:    ${worldsPassed}/${NUM_SEEDS} (${((worldsPassed / NUM_SEEDS) * 100).toFixed(1)}%)`
);
console.log(
  `Archipelago passed:   ${archipelagoPassed}/${archipelagoTotal} (${((archipelagoPassed / archipelagoTotal) * 100).toFixed(1)}%)`
);
console.log(
  `Lantern Drift passed: ${cavesPassed}/${totalCaves} (${((cavesPassed / totalCaves) * 100).toFixed(1)}%)`
);
console.log(
  `Tier breakdown:       T1=${tierCounts[1]}, T2=${tierCounts[2]}, T3=${tierCounts[3]}, T4=${tierCounts[4]}`
);
console.log(
  `Avg starter nodes (<=14 tiles): wood=${(starterTotals.wood / NUM_SEEDS).toFixed(1)}, stone=${(starterTotals.stone / NUM_SEEDS).toFixed(1)}, berry=${(starterTotals.berry / NUM_SEEDS).toFixed(1)}, fiber=${(starterTotals.fiber / NUM_SEEDS).toFixed(1)}, moss=${(starterTotals.moss / NUM_SEEDS).toFixed(1)}`
);

if (failures.length > 0) {
  console.error('\nFAILURES (first 10):');
  for (const f of failures.slice(0, 10)) {
    console.error(JSON.stringify(f));
  }
  process.exit(1);
}
console.log('\n100% of overworlds and Lantern Drift caves verified!');
