// Orc warrior's knot: a scalp lock combed up into a coil wound round the knot, bound with cord, and a
// tail out of the binding that rises, falls behind the skull and comes apart into locks. The locks are
// a thin dark core; the strands over them are cards (`tailCards`). Stacked in equal rings and laid in
// one smooth bundle it read as a bent hose.

import type { BuildContext, Mesh, SculptEdit, Vec3 } from '@developerz.ai/ts23d';
import { createRng, dmath } from '@developerz.ai/ts23d';
import { add, chain, crease, type Surface, spline, taper, type V } from '../_lib/bust/kit.ts';
import { styleCards } from '../_lib/face/hair-cards.ts';
import { keepLarge } from '../_lib/face/lod2.ts';
import { C } from './palette.ts';
import { skinMesh } from './skin.ts';

const mix = (a: V, b: V, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** One lock: a tapered chain along a smooth path, split into colour segments root → tip. */
function lock(pts: readonly V[], r0: number, r1: number, belly: number, seg = 3): SculptEdit[] {
  const n = pts.length;
  const radii = taper(n, r0, r1, belly);
  const out: SculptEdit[] = [];
  const per = Math.ceil((n - 1) / seg);
  for (let s = 0; s < seg; s++) {
    const a = s * per;
    const b = Math.min(n - 1, a + per);
    if (b <= a) break;
    const t = (s + 0.5) / seg;
    out.push(
      chain(pts.slice(a, b + 1), radii.slice(a, b + 1), {
        color: mix(C.hairRoot, C.hairTip, t * t),
        blend: 0.006,
        join: 0.002,
      }),
    );
  }
  return out;
}

/** The knot (the point all scalp locks converge on), just behind the crown. */
export const KNOT: V = [-0.058, 0, 0.584];

export function hairKnot(ctx: BuildContext, skull: Surface): Mesh {
  const edits: SculptEdit[] = [];
  const lod = ctx.lod;
  // The scalp lock: hair pulled up from a patch on the crown into the knot — a low cap with
  // lock separations converging on the knot (the rest of the head is shaved).
  edits.push({
    group: [
      { shape: 'ellipsoid', at: skull.off([-0.045, 0, 0.585], -0.012), size: [0.05, 0.036, 0.022] },
      {
        shape: 'ellipsoid',
        at: add(KNOT, [0, 0, 0.002]),
        size: [0.018, 0.016, 0.014],
        blend: 0.012,
      },
    ],
    color: C.hairRoot,
  });
  if (lod < 2)
    for (let i = 0; i < 7; i++) {
      const t = i / 6 - 0.5;
      const pts = [
        skull.off([0.0 - Math.abs(t) * 0.03, t * 0.06, 0.58], 0.002),
        skull.off([-0.03, t * 0.034, 0.6], 0.009),
        add(KNOT, [0.012, t * 0.02, 0.012]),
      ];
      edits.push(crease(pts, 0.0024, { n: 8, mirror: false, color: C.hairRoot }));
    }
  // The coil: one lock wound twice round the knot, thinning as it climbs, each turn off the last's
  // axis. (LOD1/2: one rounded bun — turns thinner than the coarse cell fold inside out.)
  if (lod === 0)
    edits.push(
      chain(
        coil(),
        coil().map((_, i, all) => 0.0086 - (0.0036 * i) / all.length),
        { color: mix(C.hairRoot, C.hairTip, 0.12), blend: 0.0012 },
      ),
    );
  else
    edits.push({
      shape: 'ellipsoid',
      at: add(KNOT, [0, 0, 0.008]),
      size: [0.023, 0.023, 0.015],
      color: C.hairRoot,
    });
  // The tail's root standing out of the coil, bound with three turns of cord.
  edits.push(
    chain(
      [add(KNOT, [0, 0, 0.01]), add(KNOT, [-0.006, 0, lod === 2 ? 0.05 : 0.04])],
      [0.011, 0.0095],
      {
        color: C.hairRoot,
        blend: 0.004,
      },
    ),
  );
  if (lod === 0)
    for (const dz of [0.0245, 0.0295, 0.0345])
      edits.push({
        shape: 'torus',
        at: add(KNOT, [-0.003, 0, dz]),
        size: [0.0112, 0.0027],
        color: C.hairBand,
        blend: 0.0008,
      });
  // Tail: slim separate locks at LOD0, three thicker at LOD1 (a lock thinner than ~1.5 cells, or a gap
  // between locks under a cell, folds inside out), and one at LOD2, over a flatter arch.
  if (lod === 2) edits.push(...lock(spline(farTail(skull), 16), 0.019, 0.0022, 0.0048, 3));
  else
    for (const [dy, dz, r] of TAILS.slice(0, lod === 0 ? 5 : 3)) {
      const thick = r * (lod === 0 ? 0.8 : 1.28);
      edits.push(...lock(spline(tailPath(skull, dy, dz), 18), thick, 0.002, r * 0.35, 3));
    }
  // 5 mm at LOD0: the coil's turns and the cord hold, and the strands hide the locks.
  const knot = skinMesh(edits, ctx.pick([0.005, 0.009, 0.022]), {
    rng: ctx.rng.fork('hair'),
    color: C.hairRoot,
    mirror: false,
  });
  // (A lock's thin end falls apart at a coarse cell: what broke off hung in the air behind the neck.)
  return lod === 0 ? knot : keepLarge(knot, 0.05);
}

/** The tail's locks: sideways and up from its middle, metres, and how thick. */
export const TAILS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0.0072],
  [0.015, 0.001, 0.0062],
  [-0.015, -0.003, 0.0064],
  [0.008, -0.009, 0.0056],
  [-0.007, 0.007, 0.0058],
];

/** One tail lock's control path: up out of the binding, over, and down behind the skull, the locks
 *  drawing apart as they fall. */
export function tailPath(skull: Surface, dy: number, dz: number): V[] {
  return [
    add(KNOT, [-0.005, dy * 0.3, 0.034]),
    add(KNOT, [-0.016, dy * 0.9, 0.053 + dz * 0.6]),
    add(KNOT, [-0.04, dy * 1.5, 0.048 + dz]),
    add(KNOT, [-0.063, dy * 1.9, 0.02 + dz]),
    skull.off([-0.118, dy * 2.2, 0.52], 0.018 + dz * 0.6),
    skull.off([-0.128, dy * 2.8, 0.45], 0.012 + dz * 0.5),
    skull.off([-0.122, dy * 3.4, 0.39 + dy * 0.8], 0.012),
  ];
}

/** The far LOD's one thick lock: in the near ones' tight arch it folded inside out. */
const farTail = (skull: Surface): V[] => [
  add(KNOT, [-0.004, 0, 0.048]),
  add(KNOT, [-0.026, 0, 0.046]),
  add(KNOT, [-0.05, 0, 0.024]),
  skull.off([-0.105, 0, 0.54], 0.01),
  skull.off([-0.123, 0, 0.47], 0.009),
  skull.off([-0.12, 0, 0.41], 0.011),
];

/** The coil's middle line, twice round the knot. */
export function coil(): V[] {
  return Array.from({ length: 26 }, (_, i): V => {
    const t = i / 25;
    const a = t * 4 * Math.PI + 0.6;
    const r = 0.0185 - 0.007 * t;
    return add(KNOT, [r * dmath.cos(a) - 0.002 * t, r * dmath.sin(a), 0.019 * t + 0.002]);
  });
}

/** Strands growing along each lock of the tail and past its end, so that no smooth core shows. */
export function tailCards(skull: Surface, lod: number): Mesh | null {
  const lines = TAILS.map(([dy, dz, r]) => {
    const at = spline(tailPath(skull, dy, dz), 20);
    return { at, r: taper(at.length, r * 0.8, 0.002, r * 0.35) };
  });
  /** The lock nearest a point: how far its surface is, the way it runs, how far along it is. */
  const near = (p: Vec3): { d: number; way: Vec3; i: number } => {
    let best: { d: number; way: Vec3; i: number } = { d: 1, way: [0, 0, -1], i: 0 };
    for (const { at, r } of lines)
      at.forEach((q, i) => {
        const d = dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) - (r[i] ?? 0);
        if (d >= best.d) return;
        const [a, b] = [at[Math.max(0, i - 1)] ?? q, at[Math.min(at.length - 1, i + 1)] ?? q];
        best = { d, way: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], i };
      });
    return best;
  };
  const low = Math.min(...lines.flatMap(({ at }) => at.map((q) => q[2])));
  return styleCards(
    {
      field: (p) => near(p).d,
      bounds: [
        [-0.2, -0.07, low - 0.02],
        [KNOT[0] + 0.02, 0.07, KNOT[2] + 0.09],
      ],
      cell: 0.004,
      comb: (p) => near(p).way,
      color: mix(C.hairRoot, C.hairTip, 0.45),
      locks: {},
      layers: [
        {
          name: 'tail',
          kind: 'beard',
          // (Out of the binding, not over it; and at LOD1, whose locks lose their thin ends, not past
          // where they stop: a tuft hung in the air behind the neck.)
          region: (p) => {
            const { i } = near(p);
            return i < 1 || (lod > 0 && i > 11) ? 0.004 : -0.004;
          },
          density: 3600,
          length: 0.07,
          width: 0.011,
          lift: 0.1,
          bend: 0.7,
          droop: 0.2,
          clump: 3,
          fold: 0.4,
          hug: 0.3,
          tone: [0.6, 1.6],
        },
      ],
    },
    lod,
    createRng(7).fork('tail'),
  );
}
