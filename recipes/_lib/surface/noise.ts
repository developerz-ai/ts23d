// Lattice noise that repeats in both directions: the chest's textures are painted as one board that
// spans several sheet rows, so a row must continue in the next one and the last in the first.

/** Integer hash of a lattice point to [0, 1). */
export function hash(ix: number, iy: number, seed: number): number {
  let h =
    Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const wrap = (i: number, n: number): number => ((i % n) + n) % n;

/** Value noise in [0, 1]; `px` × `py` cells is the period. */
export function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = wrap(xi, px);
  const x1 = wrap(xi + 1, px);
  const y0 = wrap(yi, py);
  const y1 = wrap(yi + 1, py);
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * sx + (c - a + (d - c - b + a) * sx) * sy;
}

/** A tile in metres and the noises that repeat on it. Sizes snap to whole cells per tile. */
export class Tile {
  readonly u: number;
  readonly v: number;

  constructor(u: number, v: number) {
    this.u = u;
    this.v = v;
  }

  cells(size: number, axis: 'u' | 'v'): number {
    return Math.max(1, Math.round(this[axis] / size));
  }

  /** Noise with features `su` × `sv` metres, in [-1, 1], `octaves` deep. */
  fbm(x: number, y: number, su: number, sv: number, seed: number, octaves = 1): number {
    let nu = this.cells(su, 'u');
    let nv = this.cells(sv, 'v');
    let sum = 0;
    let amp = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * noise((x / this.u) * nu, (y / this.v) * nv, nu, nv, seed + o * 101);
      norm += amp;
      amp *= 0.5;
      nu *= 2;
      nv *= 2;
    }
    return (sum / norm) * 2 - 1;
  }

  /**
   * One stamp per `su` × `sv` cell: `draw` gets the offset from the stamp's centre in metres and its
   * three random numbers, and returns 0..1. The largest of the neighbouring stamps wins.
   */
  stamps(
    x: number,
    y: number,
    su: number,
    sv: number,
    seed: number,
    draw: (dx: number, dy: number, r: readonly [number, number, number]) => number,
  ): number {
    const nu = this.cells(su, 'u');
    const nv = this.cells(sv, 'v');
    const cu = this.u / nu;
    const cv = this.v / nv;
    const i = Math.floor(x / cu);
    const j = Math.floor(y / cv);
    let best = 0;
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++) {
        const ka = wrap(a, nu);
        const kb = wrap(b, nv);
        const cx = (a + 0.2 + 0.6 * hash(ka, kb, seed)) * cu;
        const cy = (b + 0.2 + 0.6 * hash(ka, kb, seed + 1)) * cv;
        const r = [hash(ka, kb, seed + 2), hash(ka, kb, seed + 3), hash(ka, kb, seed + 4)] as const;
        best = Math.max(best, draw(x - cx, y - cy, r));
      }
    return best;
  }
}

/** Metres to the nearest border of a cracked surface whose flakes are about `size` across. */
export function toCrack(t: Tile, x: number, y: number, size: number, seed: number): number {
  const nu = t.cells(size, 'u');
  const nv = t.cells(size, 'v');
  const [cu, cv] = [t.u / nu, t.v / nv];
  const [i, j] = [Math.floor(x / cu), Math.floor(y / cv)];
  let [first, second] = [9, 9];
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++) {
      const [ka, kb] = [wrap(a, nu), wrap(b, nv)];
      const dx = x - (a + hash(ka, kb, seed)) * cu;
      const dy = y - (b + hash(ka, kb, seed + 1)) * cv;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < first) [first, second] = [d, first];
      else if (d < second) second = d;
    }
  return (second - first) / 2;
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
