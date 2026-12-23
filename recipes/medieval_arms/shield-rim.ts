// The shield's edge: a strip of rawhide folded over the boards while wet and stitched through with
// sinew. It keeps the planks from splitting where blades come in. Same space as the boards: disc in the
// YZ plane, front towards +X.

import { dmath, type Mesh, merge, place, type Rng, type Vec2 } from '@developerz.ai/ts23d';
import { RAWHIDE } from './materials.ts';
import { dressed, quilt, type Stitch, smooth01, spots, tinted, wander } from './shape.ts';
import { cornersAt, faceAt, halfAt, type Lod, SHIELD } from './shield-board.ts';

const TURN = Math.PI * 2;
const RIM = 0.0145;
const HIDE = 0.0013;

interface Notch {
  readonly a: number;
  readonly deep: number;
}

/** Folded rawhide: up the face, round the edge, down the back; notched where blades came in. */
function rim(rng: Rng, lod: Lod): Mesh {
  const seed = rng.int(1, 1e6);
  const n = ([96, 24, 16] as const)[lod];
  const notches: Notch[] =
    lod === 0
      ? spots(rng, 5, -0.6, TURN - 1.4).map((a) => ({ a, deep: rng.range(0.003, 0.0068) }))
      : [];
  const wide = 0.0085;
  const angles = [
    ...cornersAt(n).filter((a) => notches.every((q) => Math.abs(q.a - a) > wide * 1.6)),
    ...notches.flatMap((q) => [q.a - wide, q.a - wide * 0.25, q.a, q.a + wide]),
  ].sort((a, b) => a - b);
  const profile = (a: number): Vec2[] => {
    const bite = notches.reduce((d, q) => {
      const t = (a - q.a) / wide;
      return Math.max(d, q.deep * Math.max(0, 1 - Math.abs(t)));
    }, 0);
    const run = a * SHIELD.radius;
    const wave = (k: number, size: number): number => (lod === 0 ? wander(run, size, seed + k) : 0);
    const r = SHIELD.radius - bite;
    const inner = SHIELD.radius - RIM;
    const front = inner - 0.0016 * wave(1, 0.05);
    const rear = inner - 0.0016 * wave(2, 0.06);
    const lift = HIDE + 0.0004 * wave(3, 0.024);
    const [f, b] = [faceAt(inner), halfAt(inner)];
    const mid = r - 0.0048 + 0.0008 * wave(4, 0.04);
    // Far off the fold is square, as thick as the near one at its fullest: edge on, that is the shield.
    const full = lift + 0.0007;
    if (lod === 2)
      return [
        [rear, -b - full],
        [r, -b - full],
        [r, f + full],
        [front, f + full],
      ];
    return [
      [rear, -b + 0.0004],
      [rear + 0.0006, -b - lift],
      [mid, -b - lift - 0.0003],
      [r - 0.0009, -b * 0.72],
      [r, 0],
      [r - 0.0009, f * 0.72],
      [mid, f + lift + 0.0003],
      [front + 0.0006, f + lift],
      [front, f - 0.0004],
    ];
  };
  // Rows run clockwise seen from the front, the profile from back to front: outside is out.
  const loop = [...angles, (angles[0] ?? 0) + TURN];
  const rows = loop.map((a0, i): Stitch[] => {
    const a = i === loop.length - 1 ? (angles[0] ?? 0) : a0;
    let run = 0;
    return profile(a).map(([r, x], k, all): Stitch => {
      const q = all[k - 1];
      if (q) run += dmath.hypot(r - q[0], x - q[1]);
      return { p: [x, r * dmath.cos(a), r * dmath.sin(a)], m: [a0 * SHIELD.radius, run] };
    });
  });
  const hide = tinted(quilt(rows.reverse()), ([, y, z]) => {
    const r = dmath.hypot(y, z);
    const worn = smooth01((r - SHIELD.radius + 0.006) / 0.005);
    const cut = r < SHIELD.radius - 0.0025 && r > SHIELD.radius - 0.008 ? 0.12 : 0;
    const k = 0.72 + 0.2 * worn - cut - 0.12 * smooth01(-z / 0.4);
    return [k, k * 0.97, k * 0.92];
  });
  return dressed(hide, { board: RAWHIDE, hardAngle: 50, lod });
}

/** Running stitch in sinew: over in front, under behind, one hole apart. */
function stitches(rng: Rng): Mesh {
  const count = 2 * Math.round((Math.PI * SHIELD.radius) / 0.017);
  const r = SHIELD.radius - 0.0096;
  const one = (i: number): Mesh => {
    const front = i % 2 === 0;
    const a = (i / count) * TURN;
    const half = ((0.5 * TURN) / count) * r * rng.range(0.86, 1.02);
    const face = (front ? faceAt(r) : halfAt(r)) + HIDE;
    const [h, w] = [0.0012, 0.0008];
    // A low roof over the hide, its ends diving into the holes.
    const at = (s: number, v: number, up: number): Stitch => ({
      p: [v, s * half, face + up],
      m: [s * half + 0.3, v + 0.015],
    });
    // From the far end back: the other way round the thread shows its inside.
    const rows = [1, 0.7, -0.7, -1].map((s) => {
      const k = Math.abs(s) === 1 ? 0 : 1;
      return [at(s, w, -0.0006), at(s, 0, k * h - (1 - k) * 0.0006), at(s, -w, -0.0006)];
    });
    const slant = rng.range(-0.05, 0.05);
    // Built along Y on +Z, then stood up: out of the face, along the rim.
    const stood = place(place(quilt(rows), { yaw: slant }), {
      pitch: front ? Math.PI / 2 : -Math.PI / 2,
    });
    const turned = place(stood, { at: [0, 0, r] });
    return place(turned, { roll: a });
  };
  const thread = tinted(merge(Array.from({ length: count }, (_, i) => one(i))), () => [
    0.62, 0.52, 0.4,
  ]);
  return dressed(thread, { board: RAWHIDE, hardAngle: 70, lod: 0 });
}

export function shieldRim(rng: Rng, lod: Lod): Mesh {
  const edge = rim(rng.fork('rim'), lod);
  return lod === 0 ? merge([edge, stitches(rng.fork('stitches'))]) : edge;
}
