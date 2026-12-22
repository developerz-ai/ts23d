// The far tiger's stripes: tapered strips laid a hair over the coat, along the near coat's own stripe
// lines (stripes.ts), so the far animal keeps narrow dark stripes where its 8 cm cells could only
// carry fat bands. About eight triangles a stripe.

import { type Field, type Mesh, MeshBuilder, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { v3 } from '../_lib/creature/curve.ts';
import { heightGrade } from './coat.ts';
import { C } from './palette.ts';
import { farStripeLines } from './stripes.ts';

/** Points down a stripe. */
const STEPS = 5;

/** The strips over `skin` (the far body's field, unfolded), `proud` metres off it. */
export function farStripes(skin: Field, proud: number): Mesh {
  const rect = stripRect('plain');
  const uv: [number, number] = [rect.u0 + 0.001, rect.v0 + 0.002];
  const b = new MeshBuilder();
  const h = 0.02;
  const normal = (p: Vec3): Vec3 =>
    v3.norm([
      skin([p[0] + h, p[1], p[2]]) - skin([p[0] - h, p[1], p[2]]),
      skin([p[0], p[1] + h, p[2]]) - skin([p[0], p[1] - h, p[2]]),
      skin([p[0], p[1], p[2] + h]) - skin([p[0], p[1], p[2] - h]),
    ]);
  /** The coat at (x, z) on one side, coming in from outside; null past its outline. */
  const onCoat = (x: number, z: number, side: 1 | -1): Vec3 | null => {
    for (let y = 0.4; y > 0; y -= 0.004) if (skin([x, y * side, z]) < 0) return [x, y * side, z];
    return null;
  };
  for (const { side, points } of farStripeLines(STEPS)) {
    const at = points.flatMap((q) => {
      const p = onCoat(q.x, q.z, side);
      return p ? [{ p, w: q.w, n: normal(p) }] : [];
    });
    if (at.length < 3) continue;
    const rows = at.map(({ p, w, n }, i) => {
      const along = v3.sub(
        at[Math.min(at.length - 1, i + 1)]?.p ?? p,
        at[Math.max(0, i - 1)]?.p ?? p,
      );
      const across = v3.norm(v3.cross(n, along));
      const lift = v3.add(p, v3.mul(n, proud));
      const color = heightGrade(C.stripe, p);
      const edge = (k: number): number =>
        b.vertex({ p: v3.add(lift, v3.mul(across, k * w)), n, uv, color });
      return i === at.length - 1 ? [edge(0)] : [edge(1), edge(-1)];
    });
    for (let i = 0; i + 1 < rows.length; i++) {
      const [a = 0, c = 0] = rows[i] ?? [];
      const [d, e] = rows[i + 1] ?? [];
      if (d === undefined) continue;
      if (e === undefined) b.tri(a, c, d);
      else b.quad(a, c, e, d);
    }
  }
  return b.build();
}
