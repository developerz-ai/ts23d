// Behind the bridge: electric motor, pump and oil cooler under a hood, the oil tank beside them. Louvres
// on both sides, the cooler's fan behind a guard at the back. Asset space, standing.

import { dmath, type Mesh, merge, place, sweep, type Vec3 } from '@developerz.ai/ts23d';
import { bolts, hose } from './fittings.ts';
import { block, COLOR, type Corner, grimy, plate, turned } from './kit.ts';
import type { Lod } from './plan.ts';

const DIRT = grimy(0, 3.2, 0.35);
const HOOD = { front: -0.42, rear: -1.36, low: 2.33, top: 3.0, half: 0.43 } as const;
/** Middle of the cooler's fan. */
export const FAN: Vec3 = [HOOD.rear - 0.032, 0, 2.66];

/** Slats over a dark recess on the wall at ±Y. */
function louvres(s: 1 | -1, lod: Lod): Mesh[] {
  const [x, z, w, h] = [-0.82, 2.66, 0.52, 0.34];
  const y = s * HOOD.half;
  const dark = { color: COLOR.dark, lod };
  const well = block([w, 0.012, h], [x, y + s * 0.001, z], { ...dark, bevel: 0.002 });
  if (lod === 2) return [well];
  const rim = [
    block([w + 0.06, 0.026, 0.03], [x, y + s * 0.006, z + h / 2 + 0.012], {
      color: COLOR.body,
      lod,
    }),
    block([w + 0.06, 0.026, 0.03], [x, y + s * 0.006, z - h / 2 - 0.012], {
      color: COLOR.body,
      lod,
    }),
    block([0.03, 0.026, h], [x + w / 2 + 0.014, y + s * 0.006, z], {
      color: COLOR.body,
      lod,
      dirt: DIRT,
    }),
    block([0.03, 0.026, h], [x - w / 2 - 0.014, y + s * 0.006, z], {
      color: COLOR.body,
      lod,
      dirt: DIRT,
    }),
  ];
  const n = lod === 0 ? 9 : 4;
  const slats = Array.from({ length: n }, (_, i) =>
    place(block([w, 0.032, 0.006], [0, 0, 0], { ...dark, bevel: 0.0015, color: COLOR.frame }), {
      roll: -s * 0.75,
      at: [x, y + s * 0.008, z - h / 2 + ((i + 0.6) / n) * h],
    }),
  );
  return [well, ...rim, ...slats];
}

/** Rings and spokes in front of the fan: fingers out, air in. */
function guard(lod: Lod): Mesh[] {
  if (lod === 2) return [];
  const x = HOOD.rear - 0.078;
  const wire = (path: readonly Vec3[], r: number): Mesh =>
    sweep({
      section: { radius: r, segments: lod === 0 ? 6 : 4 },
      path,
      caps: false,
      color: [0.3, 0.3, 0.3],
      strip: 'steel_galvanised',
    });
  const ring = (r: number): Vec3[] => {
    const n = lod === 0 ? 28 : 12;
    return Array.from({ length: n + 1 }, (_, i): Vec3 => {
      const a = ((i % n) / n) * Math.PI * 2;
      return [x, r * dmath.cos(a), FAN[2] + r * dmath.sin(a)];
    });
  };
  const spokes = [0, 1, 2, 3].map((i) => {
    const a = (i / 4) * Math.PI + 0.4;
    const [y, z] = [0.232 * dmath.cos(a), 0.232 * dmath.sin(a)];
    return wire(
      [
        [x + 0.024, y, FAN[2] + z],
        [x, y * 0.98, FAN[2] + z * 0.98],
        [x - 0.004, 0, FAN[2]],
        [x, -y * 0.98, FAN[2] - z * 0.98],
        [x + 0.024, -y, FAN[2] - z],
      ],
      0.005,
    );
  });
  const rings = lod === 0 ? [0.225, 0.185, 0.145, 0.105, 0.065] : [0.225, 0.13];
  return [...rings.map((r) => wire(ring(r), r > 0.2 ? 0.007 : 0.0035)), ...spokes];
}

export function fan(lod: Lod): Mesh {
  const blades = Array.from({ length: lod === 0 ? 7 : 4 }, (_, i) =>
    place(
      place(block([0.004, 0.085, 0.17], [0, 0, 0.115], { color: COLOR.dark, lod, bevel: 0.001 }), {
        yaw: 0.5,
      }),
      { roll: (i / (lod === 0 ? 7 : 4)) * Math.PI * 2 },
    ),
  );
  const hub = turned(
    [
      [0.045, -0.02],
      [0.045, 0.02],
      [0.018, 0.021],
      [0.018, 0.036],
    ],
    [0, 0, 0],
    { color: COLOR.frame, lod, axis: 'x', segments: [16, 8, 6] },
  );
  return merge([...blades, hub]);
}

export function powerUnit(lod: Lod): Mesh {
  const paint = { color: COLOR.body, lod, dirt: DIRT };
  const frame = { color: COLOR.frame, lod, dirt: DIRT };
  const { front, rear, low, top, half } = HOOD;
  const side: Corner[] = [
    [front, low, 0.01],
    [front, top, 0.02],
    [rear + 0.16, top, 0.1],
    [rear, top - 0.16, 0.08],
    [rear, low + 0.1, 0.04],
    [rear + 0.1, low, 0.04],
  ];
  const hood = plate({ ...paint, outline: side, thick: half * 2, bevel: 0.0115 });
  const skid = [0.3, -0.3].flatMap((y) => [
    block([1.02, 0.08, 0.1], [-0.78, y, low - 0.04], frame),
    block([0.16, 0.05, 0.3], [-0.34, y, 2.6], frame),
  ]);
  const walls = [...louvres(1, lod), ...louvres(-1, lod)];
  // The cooler's face: a dark round opening, seen through guard and fan.
  const mouth = turned(
    [
      [0.235, -0.004],
      [0.235, 0.004],
    ],
    [rear - 0.0005, 0, FAN[2]],
    { color: COLOR.dark, lod, axis: 'x', segments: [28, 12, 8] },
  );
  if (lod === 2) return merge([hood, ...skid.slice(0, 1), skid[2] ?? hood, ...walls, mouth]);
  const collar = turned(
    [
      [0.232, -0.07],
      [0.248, -0.07],
      [0.248, 0.006],
      [0.232, 0.006],
      [0.232, -0.07],
    ],
    [rear, 0, FAN[2]],
    { ...frame, axis: 'x', hollow: true, segments: [32, 14, 8] },
  );
  // Oil tank on the right, with its cap, a sight glass strap and two ribs.
  const tank = [
    block([0.5, 0.13, 0.36], [-0.86, -half - 0.075, low + 0.12], {
      ...paint,
      color: COLOR.cream,
      bevel: 0.018,
    }),
    turned(
      [
        [0.035, 0],
        [0.035, 0.03],
        [0.03, 0.036],
      ],
      [-0.7, -half - 0.075, low + 0.3],
      { color: COLOR.dark, lod, axis: 'z', segments: [16, 8, 6] },
    ),
  ];
  const latches = [1, -1].flatMap((s) =>
    [-0.5, -1.16].flatMap((x) => [
      block([0.05, 0.014, 0.03], [x, s * (half + 0.006), top - 0.09], { ...frame, bevel: 0.003 }),
      ...bolts([[x, s * (half + 0.013), top - 0.09]], 0.013, s > 0 ? 'y' : '-y', { lod }),
    ]),
  );
  const lines = [0, 1, 2].flatMap((i) => [
    ...hose(
      [
        [-0.44, 0.2 + i * 0.045, 2.66],
        [-0.38, 0.2 + i * 0.045, 2.66],
      ],
      0.02,
      lod,
      { pipe: true },
    ),
    ...hose(
      [
        [-0.44, -0.2 - i * 0.045, 2.66],
        [-0.38, -0.2 - i * 0.045, 2.66],
      ],
      0.02,
      lod,
      { pipe: true },
    ),
  ]);
  const rails = [1, -1].flatMap((s) =>
    hose(
      [
        [-0.55, s * 0.36, top - 0.01],
        [-0.55, s * 0.36, top + 0.09],
        [-1.1, s * 0.36, top + 0.09],
        [-1.1, s * 0.36, top - 0.01],
      ],
      0.013,
      lod,
      { pipe: true },
    ),
  );
  const lamps = [1, -1].map((s) =>
    block([0.02, 0.11, 0.05], [rear - 0.006, s * 0.33, low + 0.18], {
      color: [0.6, 0.03, 0.02],
      lod,
      bevel: 0.006,
    }),
  );
  return merge([
    hood,
    ...skid,
    ...walls,
    mouth,
    collar,
    ...guard(lod),
    ...tank,
    ...latches,
    ...lines,
    ...rails,
    ...lamps,
  ]);
}
