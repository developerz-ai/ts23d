// The rock's fracture network: the faces of a warped 3D Voronoi pattern. One network drives all that
// breaks along it, so it agrees: blocks stand a little proud of each other (body.ts), barren faces
// are open cracks, filled ones carry ore veins (veins.ts), and crystals grow out of the filled ones
// (crystals.ts).

import { type Rng, type Vec3, valueNoise } from '@developerz.ai/ts23d';

/** 32-bit integer hash of three integers and a seed, 0..1. */
export function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export class FractureNetwork {
  /** Of the last `seek`: the block the point is in, its two nearest neighbours, and the distance to
   * the face shared with the first, m. (Fields, not a returned object: the body's field asks a million times.) */
  block = 0;
  next = 0;
  third = 0;
  gap = 0;
  readonly #cell: number;
  readonly #n: number;
  readonly #half: number;
  readonly #sites: Float64Array;
  readonly #seed: number;
  readonly #fill: number;
  readonly #bend: (p: Vec3) => number;

  /** Blocks about `cell` m across, `fill` of the faces between them filled, out to `reach` m. */
  constructor(rng: Rng, o: { cell: number; fill: number; reach: number }) {
    this.#cell = o.cell;
    this.#fill = o.fill;
    this.#seed = rng.int(0, 0x7fffffff);
    this.#bend = valueNoise(rng.fork('bend'), { scale: 2.2, octaves: 2 });
    this.#half = Math.ceil(o.reach / o.cell) + 2;
    this.#n = 2 * this.#half + 1;
    const n = this.#n;
    this.#sites = new Float64Array(n * n * n * 3);
    for (let k = 0; k < n; k++)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++)
          for (let c = 0; c < 3; c++)
            this.#sites[((k * n + j) * n + i) * 3 + c] =
              ([i, j, k][c] ?? 0) - this.#half + 0.12 + 0.76 * hash3(i, j, k, this.#seed + 977 * c);
  }

  /** `p` in cell units, bent a little so faces undulate instead of meeting as crisp polyhedra. */
  #bent(p: Vec3): Vec3 {
    const w = 0.3 * this.#cell * this.#bend(p);
    const s = 1 / this.#cell;
    return [(p[0] + w) * s, (p[1] - w * 0.6) * s, (p[2] + w * 0.4) * s];
  }

  /** Set `block`, `next` and `gap` for the point `p`. */
  seek(p: Vec3): void {
    const q = this.#bent(p);
    const [n, S] = [this.#n, this.#sites];
    const at = (v: number): number => Math.min(n - 2, Math.max(1, Math.floor(v) + this.#half));
    const [ci, cj, ck] = [at(q[0]), at(q[1]), at(q[2])];
    let [d1, d2, d3, a, b, c] = [Infinity, Infinity, Infinity, 0, 0, 0];
    for (let k = ck - 1; k <= ck + 1; k++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (let i = ci - 1; i <= ci + 1; i++) {
          const s = (k * n + j) * n + i;
          const dx = q[0] - (S[s * 3] ?? 0);
          const dy = q[1] - (S[s * 3 + 1] ?? 0);
          const dz = q[2] - (S[s * 3 + 2] ?? 0);
          const d = dx * dx + dy * dy + dz * dz;
          if (d < d1) {
            d3 = d2;
            c = b;
            d2 = d1;
            b = a;
            d1 = d;
            a = s;
          } else if (d < d2) {
            d3 = d2;
            c = b;
            d2 = d;
            b = s;
          } else if (d < d3) {
            d3 = d;
            c = s;
          }
        }
    this.block = a;
    this.next = b;
    this.third = c;
    this.gap = Math.abs(this.side(p, a, b, q));
  }

  /** Signed distance (m) from `p` to the face between blocks `a` and `b`: negative on `a`'s side. */
  side(p: Vec3, a: number, b: number, q: Vec3 = this.#bent(p)): number {
    const S = this.#sites;
    let [dot, len] = [0, 0];
    for (let c = 0; c < 3; c++) {
      const [sa, sb] = [S[a * 3 + c] ?? 0, S[b * 3 + c] ?? 0];
      dot += ((q[c] ?? 0) - (sa + sb) / 2) * (sb - sa);
      len += (sb - sa) * (sb - sa);
    }
    return (dot / (Math.sqrt(len) || 1)) * this.#cell;
  }

  /** Whether the face between two blocks is filled with ore (the same asked from either side). */
  filled(a: number, b: number): boolean {
    return hash3(Math.min(a, b), Math.max(a, b), 7, this.#seed) < this.#fill;
  }

  /** 0..1, a block's own draw number `k`: its tone, how proud it stands. */
  draw(block: number, k: number): number {
    return hash3(block, k, 3, this.#seed);
  }
}
