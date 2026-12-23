// The battery that is also the counterweight: 3 t of cells in a steel box on four flanged wheels, with
// its own motor on the rack. Origin on the bridge's middle line at BALLAST.z; it slides along Y.

import {
  lathe,
  type Mesh,
  MeshBuilder,
  merge,
  place,
  text,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { bolts, hose } from './fittings.ts';
import { block, COLOR, type Corner, coat, grimy, plate, turned } from './kit.ts';
import { STEEL } from './materials.ts';
import { BALLAST, BRIDGE, type Lod } from './plan.ts';

const HALF = { x: 0.5, y: 0.48 } as const;
const LOW = 0.05;
const TOP = 0.68;
const RAIL = BRIDGE.top + 0.062 - BALLAST.z;

/** The part of a convex outline with `sign * x <= sign * at`. */
function trimmed(poly: readonly Vec2[], at: number, sign: 1 | -1): Vec2[] {
  // A corner on the line is kept once, not cut again a hair beside itself.
  const over = (p: Vec2): number => {
    const d = sign * (at - p[0]);
    return Math.abs(d) < 1e-9 ? 0 : d;
  };
  return poly.flatMap((a, i): Vec2[] => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const [da, db] = [over(a), over(b)];
    const kept = da >= 0 ? [a] : [];
    if (da * db >= 0) return kept;
    const t = da / (da - db);
    return [...kept, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
  });
}

/** Slanted bars on an end wall: this is the thing that moves, and it says so. */
export function hazard(side: 1 | -1, lod: Lod): Mesh[] {
  const [x0, x1, z0, z1] = [-HALF.x + 0.06, HALF.x - 0.06, LOW + 0.09, LOW + 0.24];
  const n = lod === 2 ? 4 : 8;
  const w = (x1 - x0) / n;
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = x0 + (i - 1) * w;
    const bar: Vec2[] = [
      [x, z0],
      [x + w, z0],
      [x + 2 * w, z1],
      [x + w, z1],
    ];
    const cut = trimmed(trimmed(bar, x1, 1), x0, -1);
    const b = new MeshBuilder();
    const ids = cut.map(([px, pz]) =>
      b.vertex({
        p: [px, side * (HALF.y + 0.0012), pz],
        n: [0, side, 0],
        uv: [0, 0],
        color: [1, 1, 1],
      }),
    );
    if (side > 0) ids.reverse();
    for (let k = 1; k + 1 < ids.length; k++) b.tri(ids[0] ?? 0, ids[k] ?? 0, ids[k + 1] ?? 0);
    return coat(b.build(), { color: i % 2 === 0 ? COLOR.dark : COLOR.body, lod });
  });
}

/** A steel wheel with its flange inside the rail. */
function wheel(at: Vec3, out: number, lod: Lod): Mesh {
  const r = 0.055;
  const about = lathe({
    profile: [
      [r * 1.25, -0.03],
      [r * 1.25, -0.02],
      [r, -0.018],
      [r, 0.024],
      [r * 0.6, 0.026],
      [r * 0.55, 0.034],
    ],
    segments: lod === 0 ? 22 : 8,
    axis: 'x',
    caps: true,
    color: [1, 1, 1],
  });
  return coat(place(about, { scale: [out, 1, 1], at }), {
    color: COLOR.steel,
    lod,
    board: STEEL,
  });
}

/** A lug with a hole for the crane that puts 3 t up here. */
const liftingEye = ([x, y, z]: Vec3, lod: Lod): Mesh[] =>
  lod === 2
    ? []
    : [
        plate({
          color: COLOR.body,
          lod,
          y,
          thick: 0.018,
          outline: [
            [x - 0.05, z - 0.01, 0],
            [x - 0.045, z + 0.07, 0.03],
            [x + 0.045, z + 0.07, 0.03],
            [x + 0.05, z - 0.01, 0],
          ],
          holes: [[x, z + 0.038, 0.016]],
        }),
      ];

/** Over the hazard bars: two rows of cooling slots, on the left also the flap of the charging port. */
function endWall(side: 1 | -1, lod: Lod): Mesh[] {
  const y = side * HALF.y;
  const slots = [-0.2, 0.2].flatMap((x) =>
    [0.41, 0.45, 0.49].map((z) =>
      block([0.24, 0.012, 0.018], [x, y, z], { color: COLOR.dark, lod, bevel: 0.003 }),
    ),
  );
  if (side < 0) return slots;
  return [
    ...slots.slice(3),
    block([0.2, 0.024, 0.15], [-0.2, y, 0.45], { color: COLOR.body, lod, bevel: 0.008 }),
    block([0.06, 0.02, 0.018], [-0.2, y + 0.018, 0.405], { color: COLOR.dark, lod, bevel: 0.004 }),
  ];
}

/** What it weighs, for whoever stands behind the hood; in front the branch guard hides it. */
const label = (): Mesh =>
  coat(
    text('3000 kg', {
      origin: [-HALF.x, 0, 0.34],
      along: [0, -1, 0],
      height: 0.11,
      font: 'sans',
      align: 'centre',
      weight: 0.15,
      segments: 1,
      color: [1, 1, 1],
    }),
    { color: COLOR.dark, lod: 1 },
  );

export function ballast(lod: Lod): Mesh {
  const paint = { color: COLOR.cream, lod, dirt: grimy(BALLAST.z, 9, 0.12) };
  const frame = { color: COLOR.frame, lod };
  const end: Corner[] = [
    [HALF.x, LOW, 0.05],
    [HALF.x, TOP - 0.1, 0.06],
    [HALF.x - 0.1, TOP, 0.06],
    [-HALF.x + 0.1, TOP, 0.06],
    [-HALF.x, TOP - 0.1, 0.06],
    [-HALF.x, LOW, 0.05],
  ];
  const box = plate({ ...paint, outline: end, thick: HALF.y * 2, bevel: 0.014 });
  const walls = [box, ...hazard(1, lod), ...hazard(-1, lod)];
  if (lod === 2) return merge(walls);
  const ribs = [-0.4, 0.4].flatMap((y) =>
    [1, -1].map((s) => block([0.03, 0.05, 0.44], [s * (HALF.x + 0.008), y, LOW + 0.28], paint)),
  );
  const carts = [0.36, -0.36].flatMap((y) =>
    [0.24, -0.24].flatMap((x) => [
      block([0.042, 0.17, 0.1], [x + Math.sign(x) * 0.049, y, LOW - 0.03], frame),
      wheel([x, y, RAIL + 0.055], Math.sign(x), lod),
    ]),
  );
  const lid = [
    block([0.72, 0.8, 0.012], [0, 0, TOP + 0.004], paint),
    ...bolts(
      lod === 0
        ? [-0.32, 0, 0.32].flatMap((x) => [-0.36, 0.36].map((y): Vec3 => [x, y, TOP + 0.01]))
        : [],
      0.026,
      'z',
      { lod },
    ),
    ...[0.3, -0.3].flatMap((x) => [0.22, -0.22].flatMap((y) => liftingEye([x, y, TOP], lod))),
  ];
  // Motor and pinion on the rack; the cable runs up into the box.
  const drive = [
    turned(
      [
        [0.05, 0.05],
        [0.05, 0.26],
      ],
      [0.0, 0, LOW - 0.028],
      { color: COLOR.dark, lod, segments: [18, 8, 6] },
    ),
    turned(
      [
        [0.032, -0.022],
        [0.032, 0.022],
      ],
      [0, 0, LOW - 0.045],
      { color: COLOR.steel, lod, board: STEEL, segments: [14, 8, 6] },
    ),
    ...hose(
      [
        [0, 0.26, LOW - 0.02],
        [0.06, 0.32, LOW - 0.015],
        [0.12, 0.33, LOW + 0.01],
      ],
      0.012,
      lod,
    ),
  ];
  return merge([
    ...walls,
    ...ribs,
    block([0.86, 0.9, 0.05], [0, 0, LOW - 0.005], frame),
    ...carts,
    ...lid,
    ...drive,
    ...(lod === 0 ? [label(), ...endWall(1, lod), ...endWall(-1, lod)] : []),
  ]);
}
