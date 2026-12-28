import { generateOverworld, getWorldReachabilityReport } from '../src/core/worldGen.js';
import { generateDungeon } from '../src/core/dungeonGen.js';

const NUM_SEEDS = 100;
let worldsPassed = 0;
let totalDungeons = 0;
let dungeonsPassed = 0;
let retriesUsed = 0;
let failures = [];
const starterTotals = { wood: 0, stone: 0, berry: 0, fiber: 0, moss: 0 };
const tierCounts = { 1: 0, 2: 0, 3: 0, 4: 0 };

const t0 = Date.now();
for (let s = 1; s <= NUM_SEEDS; s++) {
  const seed = `sim-seed-${s}`;
  const world = generateOverworld(seed);
  const report = getWorldReachabilityReport(world);

  for (const k of Object.keys(starterTotals)) {
    starterTotals[k] += report.starterCounts[k];
  }

  const starterOk =
    report.starterCounts.wood >= 10 &&
    report.starterCounts.stone >= 6 &&
    report.starterCounts.berry >= 8 &&
    report.starterCounts.fiber >= 4;

  if (report.allEntrancesReachable && starterOk) {
    worldsPassed++;
  } else {
    failures.push({
      seed,
      kind: 'overworld',
      allEntrancesReachable: report.allEntrancesReachable,
      starterCounts: report.starterCounts,
      entranceChecks: report.entranceChecks.filter((c) => !c.reachable)
    });
  }

  for (const ent of world.entrances) {
    totalDungeons++;
    tierCounts[ent.tier]++;
    const dg = generateDungeon(seed, ent.id, ent.tier);
    if (dg.attempt > 0) retriesUsed++;
    if (dg.solverResult && dg.solverResult.solvable) {
      dungeonsPassed++;
    } else {
      failures.push({
        seed,
        kind: 'dungeon',
        entranceId: ent.id,
        tier: ent.tier,
        solverResult: dg.solverResult
      });
    }
  }
}
const elapsed = Date.now() - t0;

console.log(`=== Procedural Seed & Solvability Verification (${NUM_SEEDS} seeds, ${elapsed}ms) ===`);
console.log(`Overworlds passed: ${worldsPassed}/${NUM_SEEDS} (${((worldsPassed / NUM_SEEDS) * 100).toFixed(1)}%)`);
console.log(`Dungeons passed:   ${dungeonsPassed}/${totalDungeons} (${((dungeonsPassed / totalDungeons) * 100).toFixed(1)}%)`);
console.log(`Tier breakdown:    T1=${tierCounts[1]}, T2=${tierCounts[2]}, T3=${tierCounts[3]}, T4=${tierCounts[4]}`);
console.log(`Retries needed:    ${retriesUsed} (${((retriesUsed / totalDungeons) * 100).toFixed(2)}%)`);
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
console.log('\n100% of overworlds and dungeons verified solvable!');
