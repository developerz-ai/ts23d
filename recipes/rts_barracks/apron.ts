// The ground the hall's yard stands on: one low sheet of trodden earth round the plinth, reaching as far
// as whatever stands or lies out there. Without it pallets, poles and banners stood on nothing. It is
// darkest where feet and barrows go and thins out to dry salt dust along a worn rim (`rim.ts`).

import {
  dmath,
  hex,
  type Lod,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Rng,
  stripRect,
  type Vec2,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { rowUv } from '../_lib/surface/sheet-map.ts';
import { ROUND, YARD_EARTH } from './earth.ts';
import { litter } from './litter.ts';
import { feetOf, rimOf, toEdge } from './rim.ts';

/** Height of the earth over the bare ground (m): enough to bed a pole's foot, not to climb. */
export const EARTH = 0.03;

const TRODDEN: Vec3 = hex('#7b6c56');
/** Loose earth on top: what a heap in the yard thins out to. */
export const LOOSE: Vec3 = hex('#9d8e75');
const DRY: Vec3 = hex('#cdc3b0');

/** From the middle of the hall to where direction `a` leaves the plan outline of its plinth. */
function toOutline(a: number, outline: readonly Vec2[]): number {
  const [c, s] = [dmath.cos(a), dmath.sin(a)];
  let r = toEdge(a);
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length] ?? p;
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const det = c * dy - s * dx;
    if (Math.abs(det) < 1e-9) return;
    const along = (p[0] * dy - p[1] * dx) / det;
    const t = (p[0] * s - p[1] * c) / det;
    if (along > 0 && t >= 0 && t <= 1) r = Math.min(r, along);
  });
  return r;
}

/** What an LOD draws of it: rings from the plinth (0) to the rim (1) and the points on each. */
const RINGS: Record<Lod, readonly { readonly t: number; readonly n: number }[]> = {
  0: [
    { t: 0, n: 40 },
    { t: 0.5, n: 80 },
    { t: 0.82, n: 160 },
    { t: 1, n: 160 },
  ],
  1: [
    { t: 0, n: 32 },
    { t: 1, n: 32 },
  ],
  2: [{ t: 1, n: 28 }],
};

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export interface Yard {
  readonly earth: Mesh;
  /** Stones and tufts across its rim (LOD0). */
  readonly litter: Mesh | null;
}

/**
 * The earth under `yard`: everything outside the plinth, already in place. `broken`: the plan outline of
 * a plinth with a corner blown off, where the ground is open further in.
 */
export function apron(lod: Lod, rng: Rng, yard: readonly Mesh[], broken?: readonly Vec2[]): Yard {
  const rings = RINGS[lod];
  const n = rings.at(-1)?.n ?? 0;
  const far = rimOf(feetOf(yard), n, rng.fork('rim'));
  const lumps = valueNoise(rng.fork('lumps'), { scale: 0.9, octaves: 3 });
  const patches = valueNoise(rng.fork('patches'), { scale: 2.2, octaves: 3 });
  const row = stripRect(YARD_EARTH);
  // The strip closes round the hall a whole number of times.
  const metres = Math.round((2 * Math.PI * 9) / ROUND) * ROUND;
  const b = new MeshBuilder();
  const id = rings.map(({ t, n: of }) =>
    // One more than there are: the last lies on the first, at the strip's other end.
    Array.from({ length: of + 1 }, (_, i) => {
      const a = ((i % of) / of) * 2 * Math.PI;
      // It starts a hand in under the plinth, so no light gets between.
      const from =
        (broken
          ? // The nearest it comes between this spoke and the next ones: they are joined straight.
            Math.min(
              ...[-1, -0.5, 0, 0.5, 1].map((k) => toOutline(a + (k * 2 * Math.PI) / of, broken)),
            )
          : toEdge(a)) - 0.12;
      const r = from + ((far[((i % of) * n) / of] ?? from) - from) * t;
      const [x, y] = [dmath.cos(a) * r, dmath.sin(a) * r];
      const fall = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const z = t === 1 ? 0 : EARTH * (0.55 + 0.45 * fall) * (1 + 0.25 * lumps([x, y, 0]));
      // Trodden into humps and hollows a hand deep: the light shows them, the outline need not.
      const [tx, ty] = [0.3, 0].map(
        (dx) => lumps([x + dx, y + 0.3 - dx, 0]) - lumps([x - dx, y - 0.3 + dx, 0]),
      ) as [number, number];
      const l = dmath.hypot(0.22 * tx, 0.22 * ty, 1);
      // Far, the rim is its only ring and stands for all of the yard: dry as that is on the whole.
      const outer = lod === 2 ? 0.25 : (t - 0.45) * 1.6;
      const dry = Math.min(1, Math.max(0, outer + 0.35 * patches([x, y, 3])));
      const worn = Math.min(1, Math.max(0, 0.45 + 0.8 * patches([x, y, 9])));
      return b.vertex({
        p: [x, y, z],
        n: [(-0.22 * tx) / l, (-0.22 * ty) / l, 1 / l],
        uv: rowUv(row, (i / of) * metres, t),
        color: mix(mix(TRODDEN, LOOSE, worn), DRY, dry),
      });
    }),
  );
  for (let r = 0; r + 1 < rings.length; r++) {
    const [inner, outer] = [id[r] ?? [], id[r + 1] ?? []];
    // As many points outside as inside, or twice as many.
    const two = outer.length > inner.length;
    for (let i = 0; i + 1 < inner.length; i++) {
      const [p, q] = [inner[i] ?? 0, inner[i + 1] ?? 0];
      const at = (k: number): number => outer[two ? 2 * i + k : i + k] ?? 0;
      if (!two) b.quad(p, at(0), at(1), q);
      else {
        b.tri(p, at(0), at(1));
        b.tri(p, at(1), q);
        b.tri(q, at(1), at(2));
      }
    }
  }
  if (lod === 2) {
    // Far: one flat cone, most of it hidden under the hall.
    const rim = id[0] ?? [];
    for (let i = 0; i + 1 < rim.length; i++) {
      const uv = rowUv(row, ((i + 0.5) / n) * metres, 0);
      const mid = b.vertex({ p: [0, 0, EARTH], n: [0, 0, 1], uv, color: LOOSE });
      b.tri(mid, rim[i] ?? 0, rim[i + 1] ?? 0);
    }
  }
  return {
    earth: mappedOnto(b.build(), YARD_EARTH),
    litter: lod === 0 ? litter(rng.fork('litter'), far) : null,
  };
}
