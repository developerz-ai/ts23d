// What closes the chest: the lock plate with its keyhole, and the four hasps. A hasp hangs from its
// knuckle on the lid's edge, cranks in to the box and has a slot its staple comes through. Built
// closed; origin of each hasp = its knuckle line.

import {
  box,
  dmath,
  extrudeSvg,
  type Mesh,
  merge,
  place,
  type Rng,
  type Vec2,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { cutToBoard } from '../_lib/surface/sheet-map.ts';
import { smooth01 } from './box.ts';
import { drive, type Knot, knuckles, nailHeads, strap, wire } from './iron.ts';
import { IRON, IRON_RUBBED } from './materials.ts';
import { BODY, HASP, LOCK_HASP, PLATE, RUBBED_TINT } from './plan.ts';

const DARK: Vec3 = [0.012, 0.01, 0.009];

/** The plate: hammered sheet, a keyhole and the slot for the lock hasp's loop, four nails. */
export function lockPlate(rng: Rng, lod: number): Mesh {
  const [w, h] = [PLATE.width * 500, PLATE.height * 500];
  if (lod === 2)
    return box({
      size: [0.004, PLATE.width, PLATE.height],
      at: [BODY.front + 0.001, PLATE.y, PLATE.z - PLATE.height / 2],
      color: RUBBED_TINT,
      strip: IRON.rows[0] ?? 'iron',
      omit: ['back'],
    });
  // Millimetres round the plate's centre, y down as SVG draws it; edges a little out of true.
  const outline = `M ${-w + 1} ${-h} L ${-w * 0.3} ${-h + 1.2} L ${w * 0.4} ${-h} L ${w} ${-h + 1.6}
    L ${w - 1.4} ${-h * 0.2} L ${w} ${h - 1} L ${w * 0.35} ${h} L ${-w * 0.35} ${h - 1.4}
    L ${-w} ${h} L ${-w + 1.6} ${h * 0.25} Z`;
  const slot = 'M -36 -17 L -28 -17 L -28 5 L -36 5 Z';
  const keyhole =
    'M 6.5 13 A 6 6 0 1 1 13.5 13 L 13 18 L 17.5 20 L 16.5 32 L 3.5 32 L 2.5 20 L 7 18 Z';
  const sheet = extrudeSvg(`${outline} ${slot} ${keyhole}`, {
    depth: 0.0032,
    bevel: lod === 0 ? 0.0008 : 0,
    view: 'front',
    scale: 0.001,
    origin: [0, 0],
    at: [BODY.front + 0.0012, PLATE.y, PLATE.z],
    color: RUBBED_TINT,
    strip: IRON_RUBBED.rows[0] ?? 'iron',
  });
  const heads = nailHeads(rng.fork('plate_heads'), lod, RUBBED_TINT);
  const nails = [-1, 1].flatMap((a) =>
    [-1, 1].map((b) =>
      drive(
        heads,
        [
          BODY.front + 0.0028,
          PLATE.y + a * (PLATE.width / 2 - 0.012),
          PLATE.z + b * (PLATE.height / 2 - 0.012),
        ],
        [1, 0, 0],
        rng,
      ),
    ),
  );
  // The dark behind the openings: a pocket cut into the plank, not a painted patch.
  const pocket = box({
    size: [0.0006, 0.062, 0.062],
    at: [BODY.front + 0.0001, PLATE.y - 0.008, PLATE.z - 0.034],
    color: DARK,
  });
  const plate =
    lod > 0 ? sheet : cutToBoard(sheet, IRON_RUBBED, (p) => [p[1] + 0.4, p[2] - PLATE.z + 0.08]);
  return merge([lod === 0 ? weightedNormals(plate, { hardAngle: 40 }) : plate, pocket, ...nails]);
}

/** Side view of a hanging hasp: off the lid's edge, then in to stand `off` from the box. */
function hang(off: number, end: number): Knot[] {
  const at = (x: number, z: number, n: Vec2): Knot => ({
    p: [x - HASP.x, 0, z - HASP.z],
    n: [n[0], 0, n[1]],
  });
  const face = BODY.front + off;
  return [
    at(HASP.x + 0.0012, HASP.z - 0.004, [1, 0]),
    at(HASP.x - 0.0004, HASP.z - 0.02, [1, 0.05]),
    at(HASP.x - 0.004, HASP.z - 0.033, [0.95, 0.31]),
    at(face + 0.003, HASP.z - 0.054, [0.95, 0.31]),
    at(face, HASP.z - 0.068, [1, 0.05]),
    at(face, end, [1, 0]),
  ];
}

/** The far LOD's hasp: knuckle, crank, end. */
const outline = (path: readonly Knot[]): Knot[] => path.filter((_, i) => i === 0 || i > 3);

const SLOT = { half: 0.0062, tall: 0.0165 } as const;

/** A padlock hasp: waisted, widening round the slot, with a tail to lift it by. */
export function hasp(o: { staple: number; tail: number; seed: number; lod: number }): Mesh {
  const end = o.staple - o.tail;
  const path = hang(0.0072, end);
  const total = path.reduce((s, k, i) => {
    const q = path[i - 1];
    return q ? s + dmath.hypot(k.p[0] - q.p[0], k.p[2] - q.p[2]) : 0;
  }, 0);
  const slotAt = total - o.tail;
  const half = (d: number): number => {
    const eye = 1 - smooth01((Math.abs(d - slotAt) - SLOT.tall) / 0.018);
    const top = 1 - smooth01((d - 0.004) / 0.028);
    const left = total - d;
    const tip = left < 0.008 ? 0.55 + 0.45 * smooth01(left / 0.008) : 1;
    return (0.0118 + 0.0075 * top + 0.0072 * eye) * tip;
  };
  const common = {
    side: [0, 1, 0] as Vec3,
    thickness: 0.0036,
    step: [0.006, 0.05, 9][o.lod] ?? 9,
    lod: o.lod,
    seed: o.seed,
    tint: RUBBED_TINT,
    board: IRON_RUBBED,
  };
  if (o.lod === 2) return strap({ ...common, path: outline(path), edges: () => [-0.017, 0.017] });
  const [a, b] = [slotAt - SLOT.tall, slotAt + SLOT.tall];
  const piece = (from: number, to: number, edges: (d: number) => Vec2): Mesh =>
    strap({ ...common, path: clip(path, from, to), start: from, edges });
  return merge([
    piece(0, a, (d) => [-half(d), half(d)]),
    piece(a, b, (d) => [-half(d), -SLOT.half]),
    piece(a, b, (d) => [SLOT.half, half(d)]),
    piece(b, total, (d) => [-half(d), half(d)]),
    knuckles({
      at: [0, 0, 0],
      width: 0.039,
      radius: 0.0048,
      which: 'middle',
      segments: o.lod === 0 ? 12 : 5,
      tint: RUBBED_TINT,
    }),
  ]);
}

/** The lock's own hasp: it ends in a knob, and carries the loop that the bolt shoots through. */
export function lockHasp(seed: number, lod: number): Mesh {
  const path = hang(0.0062, LOCK_HASP.end);
  const common = {
    side: [0, 1, 0] as Vec3,
    thickness: 0.0036,
    seed,
    tint: RUBBED_TINT,
    board: IRON_RUBBED,
  };
  if (lod === 2)
    return strap({ ...common, path: outline(path), edges: () => [-0.013, 0.013], step: 9, lod });
  const body = strap({
    ...common,
    path,
    edges: (d, len) => {
      const h = 0.0185 - 0.0095 * (d / len);
      return [-h, h];
    },
    step: lod === 0 ? 0.007 : 0.05,
    lod,
  });
  const x = BODY.front + 0.0062 - HASP.x;
  const z = LOCK_HASP.end - HASP.z;
  const loopZ = PLATE.z + 0.006 - HASP.z;
  const bolt = wire(
    [
      [x, -0.012, loopZ + 0.008],
      [x - 0.006, -0.012, loopZ + 0.006],
      [x - 0.0095, -0.012, loopZ],
      [x - 0.006, -0.012, loopZ - 0.006],
      [x, -0.012, loopZ - 0.008],
    ],
    0.0022,
    lod === 0 ? 6 : 4,
    RUBBED_TINT,
  );
  const knob = place(
    wire(
      [
        [0, 0, 0.004],
        [0.002, 0, -0.002],
        [0.007, 0, -0.007],
        [0.012, 0, -0.008],
      ],
      0.0036,
      lod === 0 ? 8 : 4,
      RUBBED_TINT,
    ),
    { at: [x + 0.0015, 0, z] },
  );
  return merge([
    body,
    bolt,
    knob,
    knuckles({
      at: [0, 0, 0],
      width: 0.039,
      radius: 0.0048,
      which: 'middle',
      segments: lod === 0 ? 12 : 5,
      tint: RUBBED_TINT,
    }),
  ]);
}

/** The stretch [from, to] of a path by arc length, with new knots at both cuts. */
export function clip(path: readonly Knot[], from: number, to: number): Knot[] {
  const out: Knot[] = [];
  let d = 0;
  const at = (a: Knot, b: Knot, t: number): Knot => ({
    p: [0, 1, 2].map((k) => (a.p[k] ?? 0) + ((b.p[k] ?? 0) - (a.p[k] ?? 0)) * t) as unknown as Vec3,
    n: a.n,
  });
  path.forEach((a, i) => {
    const b = path[i + 1];
    if (!b) return;
    const len = dmath.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
    const [lo, hi] = [Math.max(from, d), Math.min(to, d + len)];
    if (hi > lo + 1e-7) {
      if (out.length === 0) out.push(at(a, b, (lo - d) / len));
      out.push(hi === d + len ? b : at(a, b, (hi - d) / len));
    }
    d += len;
  });
  return out;
}
