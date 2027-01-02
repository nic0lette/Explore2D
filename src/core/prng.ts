/**
 * Deterministic PRNG and 2D value noise utilities.
 * Shared between browser runtime and Node.js headless simulations.
 */

export type Rng = () => number;

export interface Noise2D {
  value: (x: number, y: number) => number;
  fbm: (x: number, y: number, octaves?: number, lacunarity?: number, gain?: number) => number;
}

export function hashSeed(input: string | number | null | undefined): number {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return input >>> 0 || 1;
  }
  const str = String(input ?? 'hearth-1');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

export function mulberry32(seed: string | number | null | undefined): Rng {
  let a = hashSeed(seed);
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randRange(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

export function randInt(rng: Rng, min: number, max: number): number {
  return Math.floor(min + rng() * (max - min + 1));
}

export function pick<T>(rng: Rng, arr: readonly T[]): T | undefined {
  if (!arr || arr.length === 0) return undefined;
  return arr[Math.floor(rng() * arr.length)];
}

export function shuffle<T>(rng: Rng, arr: readonly T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function makeSeedString(rng: Rng = Math.random): string {
  const wordsA = [
    'moss',
    'amber',
    'drift',
    'fern',
    'pine',
    'reed',
    'dawn',
    'vale',
    'gust',
    'glow',
    'lark',
    'sage'
  ];
  const wordsB = ['meadow', 'hollow', 'spire', 'brook', 'hearth', 'glade', 'ridge', 'grove', 'cairn', 'isle'];
  const a = wordsA[Math.floor(rng() * wordsA.length)];
  const b = wordsB[Math.floor(rng() * wordsB.length)];
  const n = 10 + Math.floor(rng() * 90);
  return `${a}-${b}-${n}`;
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function createNoise2D(seed: string | number | null | undefined): Noise2D {
  const s = hashSeed(seed);

  function value(x: number, y: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = smoothstep(x - ix);
    const fy = smoothstep(y - iy);

    const v00 = hash2D(ix, iy, s);
    const v10 = hash2D(ix + 1, iy, s);
    const v01 = hash2D(ix, iy + 1, s);
    const v11 = hash2D(ix + 1, iy + 1, s);

    const top = v00 + (v10 - v00) * fx;
    const bot = v01 + (v11 - v01) * fx;
    return top + (bot - top) * fy;
  }

  function fbm(x: number, y: number, octaves = 3, lacunarity = 2.0, gain = 0.5): number {
    if (octaves <= 0) return 0;
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += value(x * freq + i * 17.3, y * freq - i * 31.7) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  return { value, fbm };
}
