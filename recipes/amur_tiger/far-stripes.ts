// The far tiger's stripes: tapered strips draped on the coat, along the near coat's own stripe lines
// (stripes.ts), so the far animal keeps narrow dark stripes where its 10 cm cells could only carry fat
// bands. Seven triangles a stripe. No straight cut anywhere: a stripe wavers down its length, is rooted
// in the hide at both ends and fades into the coat's colour there.

import {
  type Field,
  type Mesh,
  MeshBuilder,
  stripRect,
  triBvh,
  type Vec3,
} from '@developerz.ai/ts23d';
import { mixRgb, v3 } from '../_lib/creature/curve.ts';
import { bodyPaint, heightGrade } from './coat.ts';
import { C } from './palette.ts';
import { farStripeLines } from './stripes.ts';

/** Where a stripe's points lie down its length, and its width there ÷ the near one's: even down the flank,
 *  a point at the belly. The last clear one lies low: from there it sinks to its root in the hide, and the
 *  flank bulges between (evenly spread, its lower half was under the coat). */
export const DOWN = [
  [0, 0.7],
  [0.28, 1.2],
  [0.55, 1.1],
  [0.82, 0.8],
  [1, 0],
] as const;
/** Off the hide, metres: clear of the bend of its cells between two points of a stripe. */
const PROUD = 0.012;
/** How deep a stripe is rooted at its ends, metres. */
const ROOT = 0.0015;
/** How far a stripe swings to one side and the other, × its half-width. */
const WAVER = 0.14;
/** Share of the coat's own colour at the top end and at the tip. */
const FADE = [0.3, 0.45] as const;

/** The strips on `hide`, the far body as it is meshed; `skin`, its field, says which way is out. (Laid at
 *  one height over the field they hung up to 17 mm off the coarse cells.) */
export function farStripes(skin: Field, hide: Mesh): Mesh {
  const rect = stripRect('plain');
  const uv: [number, number] = [rect.u0 + 0.001, rect.v0 + 0.002];
  const b = new MeshBuilder();
  const coat = bodyPaint(2, false);
  const mesh = triBvh(hide);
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
  /** The hide nearest to p, `up` metres off it along n. */
  const draped = (p: Vec3, n: Vec3, up: number): Vec3 => {
    const on: [number, number, number] = [0, 0, 0];
    mesh.closest(p, on);
    return v3.add(on, v3.mul(n, up));
  };
  farStripeLines(DOWN).forEach(({ side, points }, k) => {
    const at = points.flatMap((q) => {
      const p = onCoat(q.x, q.z, side);
      return p ? [{ p, w: q.w, n: normal(p) }] : [];
    });
    if (at.length < 3) return;
    const last = at.length - 1;
    const rows = at.map(({ p, w, n }, i) => {
      const along = v3.sub(at[Math.min(last, i + 1)]?.p ?? p, at[Math.max(0, i - 1)]?.p ?? p);
      const across = v3.norm(v3.cross(n, along));
      const fade = i === 0 ? FADE[0] : i === last ? FADE[1] : 0;
      const color = mixRgb(heightGrade(C.stripe, p), coat(p, C.orange), fade);
      const swing = i === 0 || i === last ? 0 : (i + k) % 2 ? WAVER : -WAVER;
      const edge = (s: number, up: number): number =>
        b.vertex({ p: draped(v3.add(p, v3.mul(across, (s + swing) * w)), n, up), n, uv, color });
      if (i === last) return [edge(0, -ROOT)];
      return [edge(1, i === 0 ? -ROOT : PROUD), edge(-1, PROUD)];
    });
    for (let i = 0; i < last; i++) {
      const [a = 0, c = 0] = rows[i] ?? [];
      const [d, e] = rows[i + 1] ?? [];
      if (d === undefined) continue;
      if (e === undefined) b.tri(a, c, d);
      else b.quad(a, c, e, d);
    }
  });
  return b.build();
}
