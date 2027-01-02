import { DRIFT_TUNING, RESOURCE } from '../constants.ts';
import type { DriftCave, GameEvent, GameState, ResourceId } from '../types.ts';

export type DriftTuning = {
  -readonly [K in keyof typeof DRIFT_TUNING]: number;
};

export function addFlowCombo(
  state: GameState,
  cave: DriftCave,
  amount: number,
  events: GameEvent[],
  tuning: DriftTuning = DRIFT_TUNING
): void {
  const p = cave.player;
  const prevSurge = p.surgeActive;
  p.flowCombo += amount;
  p.chimeCombo = Math.min(8, p.flowCombo);
  p.flowTimer = p.surgeActive ? Math.max(p.flowTimer, tuning.SURGE_GRACE) : tuning.COMBO_WINDOW;
  p.chimeComboTimer = p.flowTimer;
  if (p.flowCombo > p.peakCombo) p.peakCombo = p.flowCombo;

  if (!prevSurge && p.flowCombo >= tuning.SURGE_THRESHOLD) {
    p.surgeActive = true;
    p.flowTimer = tuning.SURGE_GRACE;
    events.push({ type: 'surge_start', combo: p.flowCombo, x: p.x, y: p.y });
  }

  const milestone = Math.floor(p.flowCombo / 5);
  const claimed = p.comboRewardsClaimed ?? 0;
  if (milestone > p.lastMilestone && claimed < tuning.MAX_COMBO_REWARDS) {
    p.lastMilestone = milestone;
    p.comboRewardsClaimed = claimed + 1;
    const bonusRes: ResourceId =
      cave.tier >= 3 ? RESOURCE.CRYSTAL : cave.tier === 2 ? RESOURCE.FIBER : RESOURCE.MOSS;
    state.inventory[bonusRes] = (state.inventory[bonusRes] || 0) + 1;
    events.push({ type: 'pickup', resource: bonusRes, amount: 1, x: p.x, y: p.y, bonus: true });
  } else if (milestone > p.lastMilestone) {
    p.lastMilestone = milestone;
  }
}

export function claimRelicMastery(state: GameState, cave: DriftCave, events: GameEvent[]): void {
  const p = cave.player;
  cave.relicCollected = true;
  const moteRatio = p.totalMotes > 0 ? Math.min(1, p.motesCollected / p.totalMotes) : 0;
  const allCaches = cave.caches.length > 0 && p.cachesOpened >= cave.caches.length;
  let stars = 1;
  if (moteRatio >= 0.55 || p.cachesOpened >= 1 || p.peakCombo >= 6) stars = 2;
  if (allCaches && (p.peakCombo >= 8 || moteRatio >= 0.72)) stars = 3;

  if (!state.caveMastery) state.caveMastery = {};
  const prev = state.caveMastery[cave.entranceId] || {
    stars: 0,
    bestCombo: 0,
    bestMotes: 0,
    totalMotes: p.totalMotes,
    bestTime: Infinity,
    bonusClaimed: false
  };
  const isNewBest = stars > prev.stars;
  let masteryBonus = false;

  if (!cave.isMasteryRun) {
    state.inventory[cave.reward] = (state.inventory[cave.reward] || 0) + cave.rewardCount;
    if (cave.reward === RESOURCE.SUNSTONE) {
      state.hasSunstone = true;
    }
    state.clearedDungeons.add(cave.entranceId);
    state.stats.dungeonsCleared = state.clearedDungeons.size;
  }

  if (stars === 3 && !prev.bonusClaimed) {
    masteryBonus = true;
    state.inventory[RESOURCE.CRYSTAL] = (state.inventory[RESOURCE.CRYSTAL] || 0) + 2;
    if (cave.reward !== RESOURCE.SUNSTONE) {
      state.inventory[cave.reward] = (state.inventory[cave.reward] || 0) + 1;
    }
  }

  // Keep bestMotes / totalMotes paired consistently so bestMotes never exceeds totalMotes
  const keepNewMotes = p.motesCollected > prev.bestMotes;
  const bestMotes = keepNewMotes ? p.motesCollected : prev.bestMotes;
  const totalMotes = keepNewMotes ? Math.max(p.totalMotes, bestMotes) : Math.max(prev.totalMotes, bestMotes);
  const prevBestTime = Number.isFinite(prev.bestTime) ? prev.bestTime : Infinity;

  state.caveMastery[cave.entranceId] = {
    stars: Math.max(prev.stars, stars),
    bestCombo: Math.max(prev.bestCombo, p.peakCombo),
    bestMotes,
    totalMotes,
    bestTime: Math.min(prevBestTime, Number(p.elapsed.toFixed(1))),
    bonusClaimed: prev.bonusClaimed || masteryBonus
  };

  events.push({
    type: 'relic',
    entranceId: cave.entranceId,
    tier: cave.tier,
    reward: cave.reward,
    rewardCount: cave.isMasteryRun ? 0 : cave.rewardCount,
    isMasteryRun: cave.isMasteryRun,
    stars,
    peakCombo: p.peakCombo,
    motesCollected: p.motesCollected,
    totalMotes: p.totalMotes,
    cachesOpened: p.cachesOpened,
    totalCaches: cave.caches.length,
    isNewBest,
    masteryBonus,
    x: cave.relicPos.x,
    y: cave.relicPos.y
  });
}
