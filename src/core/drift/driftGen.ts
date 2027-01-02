import { DRIFT_TUNING, RESOURCE, TIER_INFO } from '../constants.ts';
import { hashSeed, mulberry32, randRange } from '../prng.ts';
import type {
  DriftBud,
  DriftCache,
  DriftCave,
  DriftChime,
  DriftCrossGust,
  DriftCurrent,
  DriftGate,
  DriftHoop,
  DriftIsland,
  DriftSpore,
  DriftWisp,
  HarmonyBell,
  MistFlare,
  ResourceId,
  TierNumber
} from '../types.ts';

export const DRIFT_RADIUS = 13;

export function generateDriftCave(
  worldSeed: string,
  entranceId: string,
  tier: TierNumber = 1,
  nameKey?: string,
  nameParams?: Record<string, string | number>
): DriftCave {
  const seed = hashSeed(`${worldSeed}::drift::${entranceId}::t${tier}`);
  const rng = mulberry32(seed);
  const info = TIER_INFO[tier];

  const width = 620;
  const height = 1480 + tier * 240;

  const islands: DriftIsland[] = [];
  const currents: DriftCurrent[] = [];
  const spores: DriftSpore[] = [];
  const chimes: DriftChime[] = [];
  const hoops: DriftHoop[] = [];
  const buds: DriftBud[] = [];
  const caches: DriftCache[] = [];
  const wisps: DriftWisp[] = [];
  const crossGusts: DriftCrossGust[] = [];
  const mistFlares: MistFlare[] = [];
  const gates: DriftGate[] = [];
  const darkBands: Array<{ y0: number; y1: number }> = [];

  const spawn = { x: width * 0.5, y: 110 };
  const relicPos = { x: width * 0.5, y: height - 82 };
  const portalPos = { x: relicPos.x, y: relicPos.y };
  const gateY = height - 265;

  const pathPoints: Array<{ x: number; y: number }> = [];
  const segments = 7 + tier;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const py = 120 + t * (height - 260);
    const sway = Math.sin(t * Math.PI * (2 + tier * 0.35) + seed * 0.01) * 145;
    const px =
      i === 0 || i === segments ? width * 0.5 : Math.max(130, Math.min(width - 130, width * 0.5 + sway));
    pathPoints.push({ x: px, y: py });
  }

  function distToCenterPath(x: number, y: number): number {
    let best = Infinity;
    for (let i = 0; i < pathPoints.length - 1; i++) {
      const a = pathPoints[i];
      const b = pathPoints[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (len2 || 1)));
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      best = Math.min(best, Math.hypot(x - cx, y - cy));
    }
    return best;
  }

  const islandCount = 12 + tier * 4;
  for (let tries = 0; tries < islandCount * 14 && islands.length < islandCount; tries++) {
    const ir = randRange(rng, 34, 58);
    const ix = randRange(rng, 30 + ir + 42, width - 30 - ir - 42);
    const iy = randRange(rng, 250, gateY - 190);
    if (distToCenterPath(ix, iy) < ir + 68) continue;
    if (islands.some((o) => Math.hypot(ix - o.x, iy - o.y) < ir + o.r + 42)) continue;
    islands.push({ x: ix, y: iy, r: ir });
  }

  for (let i = 1; i < pathPoints.length - 1; i++) {
    if (pathPoints[i].y > gateY - 150) continue;
    const a = pathPoints[i - 1];
    const b = pathPoints[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    currents.push({
      id: `cur-${i}`,
      x: pathPoints[i].x,
      y: pathPoints[i].y,
      r: 76,
      vx: ((b.x - a.x) / len) * 120,
      vy: ((b.y - a.y) / len) * 120
    });
  }

  const upperPoints = pathPoints.filter((pt) => pt.y < gateY - 170 && pt.y > 160);
  const sporeSource = upperPoints.length > 0 ? upperPoints : pathPoints.slice(1, -1);
  const sporeCount = 6 + tier * 2;
  for (let i = 0; i < sporeCount; i++) {
    const segIdx = Math.min(
      sporeSource.length - 1,
      Math.floor((i + 0.5) * (sporeSource.length / sporeCount))
    );
    const pt = sporeSource[segIdx];
    for (let attempt = 0; attempt < 6; attempt++) {
      const side = (i + attempt) % 2 === 0 ? -1 : 1;
      const sx = Math.max(70, Math.min(width - 70, pt.x + side * randRange(rng, 58, 128)));
      const sy = Math.max(185, Math.min(gateY - 174, pt.y + randRange(rng, -55, 55)));
      if (islands.some((o) => Math.hypot(sx - o.x, sy - o.y) < o.r + 24)) continue;
      if (spores.some((s) => Math.hypot(sx - s.x, sy - s.y) < 44)) continue;
      spores.push({ id: `sp-${i}`, x: sx, y: sy, r: 22, pulse: 0, luminous: tier >= 2, bounceCd: 0 });
      break;
    }
  }

  const hoopCount = 3 + tier;
  for (let i = 0; i < hoopCount; i++) {
    const frac = (i + 0.65) / (hoopCount + 0.35);
    const targetY = 210 + frac * (gateY - 400);
    let pt = pathPoints[1];
    let tx = 0;
    let ty = 1;
    for (let s = 0; s < pathPoints.length - 1; s++) {
      const a = pathPoints[s];
      const b = pathPoints[s + 1];
      if (targetY >= a.y && targetY <= b.y) {
        const f = (targetY - a.y) / Math.max(1, b.y - a.y);
        pt = { x: a.x + (b.x - a.x) * f, y: targetY };
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        tx = (b.x - a.x) / len;
        ty = (b.y - a.y) / len;
        break;
      }
    }
    const hx = Math.max(85, Math.min(width - 85, pt.x + (i % 2 === 0 ? 1 : -1) * randRange(rng, 10, 38)));
    if (islands.some((o) => Math.hypot(hx - o.x, pt.y - o.y) < o.r + 28)) continue;
    hoops.push({
      id: `hoop-${i + 1}`,
      x: hx,
      baseX: hx,
      y: pt.y,
      r: 36,
      tx,
      ty,
      angle: Math.atan2(ty, tx),
      triggered: false,
      flash: 0,
      cooldown: 0,
      driftAmp: tier === 4 ? randRange(rng, 28, 52) : 0,
      driftFreq: tier === 4 ? randRange(rng, 0.9, 1.4) : 0,
      phase: rng() * Math.PI * 2
    });
  }

  const budCount = 3 + tier;
  for (let i = 0; i < budCount; i++) {
    const segIdx = Math.min(sporeSource.length - 1, Math.floor((i + 0.4) * (sporeSource.length / budCount)));
    const pt = sporeSource[segIdx];
    for (let attempt = 0; attempt < 10; attempt++) {
      const side = (i + attempt) % 2 === 0 ? 1 : -1;
      const bx = Math.max(92, Math.min(width - 92, pt.x + side * randRange(rng, 48, 120)));
      const by = Math.max(195, Math.min(gateY - 195, pt.y + randRange(rng, -55, 55)));
      if (islands.some((o) => Math.hypot(bx - o.x, by - o.y) < o.r + 56)) continue;
      if (spores.some((s) => Math.hypot(bx - s.x, by - s.y) < 52)) continue;
      if (buds.some((b) => Math.hypot(bx - b.x, by - b.y) < 92)) continue;
      buds.push({
        id: `bud-${i + 1}`,
        x: bx,
        y: by,
        r: 20,
        bloomed: false,
        bloomAnim: 0,
        updraftTimer: 0,
        bumpCd: 0
      });
      break;
    }
  }

  const cacheCount = tier === 4 ? 3 : 2;
  const cacheMinY = 260;
  const cacheMaxY = Math.max(cacheMinY + 120, gateY - 220);
  for (let i = 0; i < cacheCount; i++) {
    const cyTarget = cacheMinY + ((i + 0.5) / cacheCount) * (cacheMaxY - cacheMinY);
    const side = i % 2 === 0 ? 1 : -1;
    let cx = side > 0 ? width - 92 : 92;
    let cy = cyTarget;
    for (let tries = 0; tries < 14; tries++) {
      const testX = side > 0 ? randRange(rng, width - 135, width - 66) : randRange(rng, 66, 135);
      const testY = Math.max(cacheMinY, Math.min(cacheMaxY, cyTarget + randRange(rng, -70, 70)));
      if (islands.some((o) => Math.hypot(testX - o.x, testY - o.y) < o.r + 30)) continue;
      if (caches.some((c) => Math.hypot(testX - c.x, testY - c.y) < 160)) continue;
      cx = testX;
      cy = testY;
      break;
    }
    for (let j = islands.length - 1; j >= 0; j--) {
      if (Math.hypot(islands[j].x - cx, islands[j].y - cy) < islands[j].r + 36) {
        islands.splice(j, 1);
      }
    }
    caches.push({
      id: `cache-${i + 1}`,
      x: cx,
      y: cy,
      r: 23,
      opened: false,
      resource: tier >= 2 ? RESOURCE.CRYSTAL : RESOURCE.MOSS,
      amount: tier >= 2 ? 1 : 2,
      bonusResource: tier >= 3 ? RESOURCE.GALE_FEATHER : tier === 2 ? RESOURCE.ECHO_CRYSTAL : RESOURCE.BERRY,
      bonusAmount: 1,
      openAnim: 0
    });
  }

  if (tier >= 2) {
    const wispCount = tier + 1;
    for (let i = 0; i < wispCount; i++) {
      const wy = 280 + ((i + 0.5) / wispCount) * Math.max(200, gateY - 490);
      const baseX = width * 0.5 + (i % 2 === 0 ? -1 : 1) * randRange(rng, 30, 95);
      wisps.push({
        id: `jw-${i + 1}`,
        baseX,
        x: baseX,
        y: wy,
        r: 18,
        amp: randRange(rng, 58, 98),
        freq: randRange(rng, 1.1, 1.85),
        phase: rng() * Math.PI * 2,
        pulse: 0,
        bounceCd: 0
      });
    }
  }

  if (tier >= 3) {
    const gustCount = tier;
    for (let i = 0; i < gustCount; i++) {
      const gy = 300 + ((i + 0.5) / gustCount) * Math.max(220, gateY - 520);
      crossGusts.push({
        id: `gust-${i + 1}`,
        y: gy,
        h: 112,
        dir: i % 2 === 0 ? 1 : -1,
        period: 3.2,
        phase: i * 1.1,
        strength: 165
      });
    }
  }

  const bonusRes: ResourceId =
    tier === 1 ? RESOURCE.MOSS : tier === 2 ? RESOURCE.FIBER : tier === 3 ? RESOURCE.CRYSTAL : RESOURCE.MOSS;
  let chimeSeq = 1;
  for (let i = 0; i < pathPoints.length - 1; i++) {
    const a = pathPoints[i];
    const b = pathPoints[i + 1];
    for (let s = 1; s <= 2; s++) {
      const f = s / 3;
      const cx = a.x + (b.x - a.x) * f + randRange(rng, -28, 28);
      const cy = a.y + (b.y - a.y) * f;
      chimes.push({
        id: `ch-${chimeSeq++}`,
        x: Math.max(60, Math.min(width - 60, cx)),
        y: cy,
        resource: s === 1 ? bonusRes : i % 2 === 0 ? RESOURCE.BERRY : RESOURCE.MOSS,
        amount: 1,
        collected: false,
        magnetTimer: 0
      });
    }
  }

  const bellX = Math.max(
    120,
    Math.min(width - 120, pathPoints[pathPoints.length - 2].x + (rng() < 0.5 ? -80 : 80))
  );
  const bellY = gateY - 82;
  gates.push({
    id: 'gate-1',
    y: gateY,
    bellX,
    bellY,
    bellR: 24,
    open: false,
    alpha: 1
  });

  let harmonyBell: HarmonyBell | null = null;
  if (tier >= 3) {
    harmonyBell = {
      x: width - bellX,
      y: gateY - 215,
      r: 22,
      rung: false,
      anim: 0
    };
  }

  for (let i = islands.length - 1; i >= 0; i--) {
    const isl = islands[i];
    if (isl.y + isl.r > gateY - 150) {
      islands.splice(i, 1);
      continue;
    }
    if (
      harmonyBell &&
      Math.hypot(isl.x - harmonyBell.x, isl.y - harmonyBell.y) < isl.r + harmonyBell.r + 24
    ) {
      islands.splice(i, 1);
    }
  }
  for (let i = spores.length - 1; i >= 0; i--) {
    if (spores[i].y + spores[i].r > gateY - 215) spores.splice(i, 1);
  }
  for (let i = currents.length - 1; i >= 0; i--) {
    if (currents[i].vy > 0 && currents[i].y + currents[i].r > gateY - 140) currents.splice(i, 1);
  }
  for (let i = wisps.length - 1; i >= 0; i--) {
    if (wisps[i].y + wisps[i].r > gateY - 165) wisps.splice(i, 1);
  }

  currents.push({
    id: 'cur-gate-bell',
    gateId: 'gate-1',
    x: bellX,
    y: gateY - 56,
    r: 105,
    vx: 0,
    vy: -320
  });

  if (tier >= 2) {
    darkBands.push({ y0: height * 0.28, y1: height * 0.62 });
  } else {
    darkBands.push({ y0: height * 0.36, y1: height * 0.54 });
  }

  return {
    style: 'drift',
    id: `${worldSeed}:drift:${entranceId}`,
    worldSeed,
    entranceId,
    tier,
    nameKey: nameKey || info.nameKey,
    ...(nameParams !== undefined ? { nameParams } : {}),
    reward: info.reward,
    rewardCount: info.rewardCount,
    width,
    height,
    spawn,
    portalPos,
    relicPos,
    relicCollected: false,
    isMasteryRun: false,
    islands,
    currents,
    spores,
    chimes,
    hoops,
    buds,
    caches,
    wisps,
    crossGusts,
    mistFlares,
    harmonyBell,
    gates,
    darkBands,
    pathPoints,
    simTime: 0,
    chimeSeq,
    player: {
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      facing: 1,
      trail: [],
      chimeCombo: 0,
      chimeComboTimer: 0,
      flowCombo: 0,
      flowTimer: 0,
      peakCombo: 0,
      surgeActive: false,
      surgeTime: 0,
      lastMilestone: 0,
      pulseCooldown: 0,
      pulseMaxCd: DRIFT_TUNING.PULSE_CD_BASE,
      pulseWave: null,
      pulseResets: 0,
      wallKickCd: 0,
      elapsed: 0,
      motesCollected: 0,
      totalMotes: chimes.length,
      cachesOpened: 0,
      comboRewardsClaimed: 0,
      impulseTimer: 0,
      nearPortal: false,
      sway: 0,
      squash: 0,
      shake: 0
    }
  };
}
