// What lies and grows on the salt flat: blown salt banked against walls and plinths, and a little
// saltbush where nobody goes.

import {
  type BuildContext,
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { PLATE, SALT } from './flat.ts';

/** Fresh blown salt, at the top of a bank. */
const BLOWN = hex('#d8d0bd');
/** Saltbush: grey-green going red at the tips, as glasswort does late in the year. */
const BUSH = hex('#5d6640');
const BUSH_TIP = hex('#8c4a35');

/** Blown salt banked against the foot of something from `a` to `b`; it lies on the left of a → b. */
export function drift(ctx: BuildContext, key: string, a: Vec2, b: Vec2, deep: number): Mesh {
  const rng = ctx.rng.fork(`drift_${key}`);
  const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(2, Math.round(len / ctx.pick([0.8, 1.8, 6])));
  const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const mb = new MeshBuilder();
  const rect = stripRect('concrete');
  const row = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    // Banked in the middle of a run, nothing at its ends, uneven along the way.
    const k = dmath.sin(Math.PI * Math.min(1, Math.max(0, t))) * rng.range(0.55, 1.1);
    const [x, y] = [a[0] + ux * len * t, a[1] + uy * len * t];
    const reach = deep * (0.15 + k);
    const high = 0.34 * deep * k;
    const slope: Vec3 = [-uy * 0.32, ux * 0.32, 0.95];
    const uv = (v: number): [number, number] => [
      rect.u0 + (len * t) / rect.metres,
      rect.v0 + v * (rect.v1 - rect.v0),
    ];
    return [
      mb.vertex({ p: [x, y, high], n: slope, uv: uv(0.7), color: BLOWN }),
      mb.vertex({
        p: [x - uy * reach, y + ux * reach, 0.002],
        n: [0, 0, 1],
        uv: uv(0.2),
        color: SALT,
      }),
    ] as const;
  });
  for (let i = 0; i + 1 < row.length; i++) {
    const [p, q] = [row[i], row[i + 1]];
    if (p && q) mb.quad(p[0], q[0], q[1], p[1]);
  }
  return mb.build();
}

/** Saltbush: tufts of three-sided stems leaning out of one root, at the quiet edges of the plate. */
export function saltbush(ctx: BuildContext, quiet: (p: Vec3) => boolean): Mesh | null {
  if (ctx.lod === 2) return null;
  const rng = ctx.rng.fork('saltbush');
  const b = new MeshBuilder();
  const rect = stripRect('plain');
  const { x0, x1, y0, y1 } = PLATE;
  let grown = 0;
  for (let tries = 0; tries < 900 && grown < ctx.pick([46, 30, 0]); tries++) {
    const root: Vec3 = [rng.range(x0 + 0.6, x1 - 0.6), rng.range(y0 + 0.6, y1 - 0.6), 0];
    if (!quiet(root)) continue;
    grown++;
    const tall = rng.range(0.16, 0.38);
    const stems = ctx.pick([7, 4, 0]);
    for (let i = 0; i < stems; i++) {
      const a = (i / stems) * Math.PI * 2 + rng.range(-0.4, 0.4);
      const [c, s] = [dmath.cos(a), dmath.sin(a)];
      const out = tall * rng.range(0.25, 0.75);
      const w = tall * 0.13;
      const tip: Vec3 = [root[0] + c * out, root[1] + s * out, tall * rng.range(0.75, 1.1)];
      // A blade leaning out has two faces: the upper one looks back over the root and up, the under
      // one outward; both catch some sky.
      for (const f of [1, -1]) {
        const n: Vec3 = f > 0 ? [-c * 0.6, -s * 0.6, 0.8] : [c * 0.95, s * 0.95, 0.31];
        const v = (p: Vec3, color: Vec3): number =>
          b.vertex({ p, n, uv: [rect.u0, (rect.v0 + rect.v1) / 2], color });
        const left = v([root[0] - s * w, root[1] + c * w, 0], BUSH);
        const right = v([root[0] + s * w, root[1] - c * w, 0], BUSH);
        const top = v(tip, BUSH_TIP);
        if (f > 0) b.tri(left, right, top);
        else b.tri(right, left, top);
      }
    }
  }
  return b.build();
}
