// A wound a tree has all but closed (LOD0): where a limb was torn off long ago the bark has rolled in over the
// bare wood from both sides; on a conifer dried resin runs down from its lower lip. Laid by ray on the bole as
// it is, flutes and all.

import {
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  type StripId,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { rayHit } from '../finish/field.ts';

const LIP: Vec3 = [0.62, 0.53, 0.44];
const HOLLOW: Vec3 = [0.24, 0.2, 0.17];
const WOOD: Vec3 = [1, 0.86, 0.66];
const RESIN: Vec3 = hex('#dccfa8');

export interface Scar {
  /** Compass angle of its middle, radians, and its height, metres. */
  readonly yaw: number;
  readonly z: number;
  /** Half its width and half its height, metres. */
  readonly half: Vec2;
  /** Radius of the bole there, metres: what turns a way round it into an angle. */
  readonly radius: number;
  readonly resin?: boolean;
}

/** From the outside in: share of the way out, metres off the bark, colour. The last ring is bare wood. */
const LIPS: readonly (readonly [number, number, Vec3])[] = [
  [1, -0.012, LIP],
  [0.86, 0.034, LIP],
  [0.7, 0.038, LIP],
  [0.56, 0.004, HOLLOW],
];

export function scar(bole: Mesh, { yaw, z, half, radius, resin = false }: Scar): Mesh {
  /** The point `off` metres over the bark at `a` metres round from the middle and `up` over it. */
  const on = (a: number, up: number, off: number): { p: Vec3; n: Vec3 } => {
    const at = (da: number, dz: number): Vec3 => {
      const turn = yaw + (a + da) / radius;
      const [c, s] = [dmath.cos(turn), dmath.sin(turn)];
      return (
        rayHit(bole, [3 * c, 3 * s, z + up + dz], [-c, -s, 0]) ?? [radius * c, radius * s, z + up]
      );
    };
    const p = at(0, 0);
    const turn = yaw + a / radius;
    const n: Vec3 = [dmath.cos(turn), dmath.sin(turn), 0];
    return { p: [p[0] + n[0] * off, p[1] + n[1] * off, p[2]], n };
  };
  const K = 18;
  /** Pointed above and below, as bark closes along the grain. */
  const rim = (k: number, t: number): Vec2 => {
    const a = (k / K) * 2 * Math.PI;
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    const wobble = 1 + 0.07 * dmath.sin(3 * a + 0.7);
    return [half[0] * t * c * wobble, half[1] * (0.45 + 0.55 * t) * s];
  };
  const piece = (
    strip: StripId,
    draw: (b: MeshBuilder, uv: (x: number, y: number) => Vec2) => void,
  ) => {
    const r = stripRect(strip);
    const b = new MeshBuilder();
    draw(b, (x, y) => [
      r.u0 + (x / r.metres) * (r.u1 - r.u0),
      r.v0 + (0.2 + 0.6 * y) * (r.v1 - r.v0),
    ]);
    return mappedOnto(b.build(), strip);
  };
  // Callus is smooth and runs round the wound, so its grain does too.
  const lips = piece('wood_weathered', (b, uv) => {
    const rings = LIPS.map(([t, off, color], i) =>
      Array.from({ length: K + 1 }, (_, k) => {
        const [x, y] = rim(k % K, t);
        const { p, n } = on(x, y, off);
        // The roll leans out at its outer side and in at its inner one.
        const [ox, oy] = [x / half[0], y / half[1]];
        const lean = i === 0 ? 0.9 : i === 1 ? 0.5 : i === 2 ? -0.5 : -1.1;
        const side: Vec3 = [-n[1], n[0], 0];
        const m: Vec3 = [n[0] + side[0] * ox * lean, n[1] + side[1] * ox * lean, oy * lean];
        const l = dmath.norm(m);
        return b.vertex({
          p,
          n: [m[0] / l, m[1] / l, m[2] / l],
          uv: uv(k * 0.11, i / 3),
          color,
        });
      }),
    );
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < K; k++) {
        const [out, inn] = [rings[i] ?? [], rings[i + 1] ?? []];
        b.quad(out[k] ?? 0, out[k + 1] ?? 0, inn[k + 1] ?? 0, inn[k] ?? 0);
      }
  });
  const inside = LIPS.at(-1) ?? LIPS[0];
  const wood = piece('wood_weathered', (b, uv) => {
    // Upright rows, so the grain of the bared wood runs up the bole.
    const ids = Array.from({ length: K }, (_, k) => {
      const [x, y] = rim(k, inside?.[0] ?? 0.5);
      const { p, n } = on(x, y, inside?.[1] ?? 0);
      return b.vertex({ p, n, uv: uv(y + half[1], 0.5 + x / (2 * half[0])), color: WOOD });
    });
    const mid = on(0, 0, 0.004);
    const hub = b.vertex({ p: mid.p, n: mid.n, uv: uv(half[1], 0.5), color: WOOD });
    for (let k = 0; k < K; k++) b.tri(hub, ids[k] ?? 0, ids[(k + 1) % K] ?? 0);
  });
  if (!resin) return merge([lips, wood]);
  const runs = piece('plain', (b, uv) => {
    for (const [x, wide, long] of [
      [-0.045, 0.034, 0.52],
      [0.04, 0.022, 0.3],
    ] as const) {
      const steps = 5;
      const top = -half[1] * 0.86;
      const rows = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        const w = (wide / 2) * (t < 1 ? 1 - 0.55 * t + (t > 0.7 ? 0.35 : 0) : 0.3);
        return [-1, 0, 1].map((s) => {
          const { p, n } = on(x + s * w, top - long * t, s === 0 ? 0.007 : 0.001);
          return b.vertex({ p, n, uv: uv(0, 0.5), color: RESIN });
        });
      });
      for (let i = 0; i < steps; i++)
        for (const c of [0, 1]) {
          const [hi, lo] = [rows[i] ?? [], rows[i + 1] ?? []];
          b.quad(lo[c] ?? 0, lo[c + 1] ?? 0, hi[c + 1] ?? 0, hi[c] ?? 0);
        }
    }
  });
  return merge([lips, wood, runs]);
}
