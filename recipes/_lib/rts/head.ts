// The Saltmarch head: one loft of horizontal outlines from the jaw to the crown whose front points
// carry the face (chin, lips, a nose that stands out of the cheeks, sockets under a brow), set
// closer together in front than behind. Low, but a face from any side, not a ball with a ball on it.

import { add, dmath, type Lod, loft, type Mesh, scale, sub, type Vec3 } from '@developerz.ai/ts23d';
import { flatOf, kept, type Surface, st } from './limb.ts';
import { SKIN, SKIN_DARK } from './style.ts';

const LIPS: Vec3 = [0.36, 0.13, 0.09];
const MOUTH: Vec3 = [0.09, 0.03, 0.025];
const FLUSH: Vec3 = [0.55, 0.22, 0.14];

/** Eye-height centre of the skull. */
export const HEAD: Vec3 = [0.03, 0, 1.668];
/** 6 % over life in plan, 3 % in height: a head that still reads under a helmet from above. */
const K = { plan: 1.06, tall: 1.03 } as const;
/** Skull radii (front to back, side, eye line to crown). */
export const HEAD_R: Vec3 = [0.099 * K.plan, 0.079 * K.plan, 0.123 * K.tall];

/** Degrees round the head from the nose per LOD; far away, four flats with one to the front. */
const COLUMNS: readonly (readonly number[])[] = [
  [0, 9, 22, 38, 60, 90, 128, 180, -128, -90, -60, -38, -22, -9],
  [0, 22, 60, 110, 180, -110, -60, -22],
  [42, 138, -138, -42],
];

/** One outline: height over the eyes, reach front / back / side, and what the face adds in front. */
interface Row {
  readonly z: number;
  readonly f: number;
  readonly b: number;
  readonly s: number;
  /** Extra reach at 0°, 9° and 22°: nose ridge, its flank, the eye socket. */
  readonly face?: readonly [number, number, number];
  /** Coarsest LOD that keeps the outline. */
  readonly lod: Lod;
}

const ROWS: readonly Row[] = [
  { z: -0.128, f: 0.05, b: 0.03, s: 0.036, lod: 1 },
  { z: -0.118, f: 0.08, b: 0.06, s: 0.048, face: [0.005, 0.004, 0], lod: 2 },
  { z: -0.092, f: 0.084, b: 0.078, s: 0.063, face: [0.008, 0.006, 0], lod: 0 },
  // The dent under the lip, two lips and the line between them, the lip's root under the nose.
  { z: -0.079, f: 0.085, b: 0.082, s: 0.067, face: [0.003, 0.002, 0], lod: 0 },
  { z: -0.07, f: 0.086, b: 0.084, s: 0.069, face: [0.011, 0.009, 0.001], lod: 1 },
  { z: -0.0645, f: 0.086, b: 0.086, s: 0.07, face: [0.004, 0.003, 0], lod: 0 },
  { z: -0.059, f: 0.087, b: 0.088, s: 0.071, face: [0.011, 0.008, 0.001], lod: 0 },
  { z: -0.049, f: 0.087, b: 0.09, s: 0.072, face: [0.007, 0.003, 0], lod: 0 },
  { z: -0.036, f: 0.089, b: 0.094, s: 0.075, face: [0.03, 0.014, 0], lod: 1 },
  { z: -0.012, f: 0.09, b: 0.099, s: 0.077, face: [0.019, 0.004, -0.004], lod: 0 },
  { z: 0.008, f: 0.09, b: 0.103, s: 0.078, face: [0.008, -0.003, -0.014], lod: 0 },
  { z: 0.03, f: 0.093, b: 0.105, s: 0.079, face: [0.01, 0.011, 0.009], lod: 2 },
  { z: 0.066, f: 0.088, b: 0.103, s: 0.077, lod: 1 },
  { z: 0.095, f: 0.07, b: 0.086, s: 0.063, lod: 2 },
  { z: 0.123, f: 0.014, b: 0.022, s: 0.014, lod: 1 },
];

/** Skin by zone: lips, a warmer nose and cheeks, shaded sockets, a day's beard along the jaw. */
function tone(p: Vec3): Vec3 {
  const [x, y, z] = [p[0] - HEAD[0], Math.abs(p[1]), (p[2] - HEAD[2]) / K.tall];
  const front = x > 0.05 ? 1 : 0;
  const near = (at: number, half: number): number => Math.max(0, 1 - Math.abs(z - at) / half);
  const mix = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));
  let c = SKIN;
  c = mix(c, SKIN_DARK, 0.4 * Math.max(0, Math.min(1, (-0.045 - z) / 0.03)));
  c = mix(c, LIPS, front * 0.75 * near(-0.0645, 0.014) * (y < 0.032 ? 1 : 0));
  c = mix(c, MOUTH, front * near(-0.0645, 0.004) * (y < 0.034 ? 1 : 0));
  // Shade under the nose and in the dent under the lip.
  c = mix(c, SKIN_DARK, front * 0.9 * near(-0.049, 0.006) * (y < 0.02 ? 1 : 0));
  c = mix(c, SKIN_DARK, front * 0.6 * near(-0.079, 0.006) * (y < 0.03 ? 1 : 0));
  c = mix(c, FLUSH, front * 0.45 * near(-0.03, 0.03) * (y < 0.05 ? 1 : 0));
  return mix(c, SKIN_DARK, front * 0.85 * near(0.008, 0.012) * (y > 0.02 && y < 0.05 ? 1 : 0));
}

export function head(lod: Lod): Mesh {
  const angles = COLUMNS[lod] ?? [];
  const rings = ROWS.filter((r) => r.lod >= lod).map((r) =>
    angles.map((deg): Vec3 => {
      const a = (deg * Math.PI) / 180;
      const col = [0, 9, 22].indexOf(Math.abs(deg));
      const out = r.face?.[col as 0 | 1 | 2] ?? 0;
      const [c, s] = [dmath.cos(a), dmath.sin(a)];
      return [
        HEAD[0] + (c * (c > 0 ? r.f : r.b) + out) * K.plan,
        HEAD[1] + s * r.s * K.plan,
        HEAD[2] + r.z * K.tall,
      ];
    }),
  );
  return loft({ rings, color: (_, __, p) => tone(p), capStart: lod < 2, capEnd: true });
}

/** The head's surface without its features (chin up), for what is worn on the face. */
export const headOn = (lod: Lod): Surface => ({
  stations: kept(
    ROWS.map((r) =>
      st([HEAD[0], 0, HEAD[2] + r.z * K.tall], r.f * K.plan, r.b * K.plan, r.s * K.plan, {
        lod: r.lod,
      }),
    ),
    lod,
  ),
  outside: [0, 1, 0],
  // In front its columns stand close: sunk as deep as on eight sides, the visor's edges are inside it.
  flat: flatOf(8),
});

/** The widest gap between two of its columns behind, degrees by LOD. */
const BACK_GAP = [52, 70, 96] as const;
/** `Surface.flat` at the back of the head, for the hair: its corners lie on its round, and the flat
 *  between two of them well inside it. */
export const headBack = (lod: Lod): number => 1 - dmath.cos(((BACK_GAP[lod] / 2) * Math.PI) / 180);
/** Metres along `headOn(lod)` of a height `z` over the eyes. */
export const headAlong = (lod: Lod, z: number): number =>
  z - (ROWS.find((r) => r.lod >= lod)?.z ?? 0) * K.tall;

/** Skin in the shade of what hangs over the face down to `z` over the eyes, fading out 5 cm below. */
export function faceShade(m: Mesh, z: number): Mesh {
  const colors = m.colors.slice();
  for (let v = 0; v < colors.length; v += 3) {
    const under = (HEAD[2] + z - (m.positions[v + 2] ?? 0)) / 0.05;
    const k = 1 - 0.68 * Math.max(0, Math.min(1, 1 - under));
    for (let c = 0; c < 3; c++) colors[v + c] = (colors[v + c] ?? 0) * k;
  }
  return { ...m, colors };
}
