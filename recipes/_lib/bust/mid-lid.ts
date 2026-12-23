// The upper lids at LOD1. A 5 mm face cell cannot hold a lid's 2 mm shell: it leaves the ball staring out
// of a ragged hole, and a lid line painted on such a mesh came out as black shards at the corners of
// the eye. So the lids are built, as the far ears are (./far-ear.ts): a strip on the ball's own curve
// from corner to corner, its lower edge the eye's real opening in the lash colour, its top sunk under
// the brow, in the colour of the skin it runs into.

import { dmath, type Mesh, MeshBuilder } from '@developerz.ai/ts23d';
import { onSkin } from '../face/skin-strip.ts';
import type { EyeSpec } from './eye.ts';
import { aperture, type FacePoints } from './face-forms.ts';
import { add, mul, norm, type V } from './kit.ts';

/** Steps from corner to corner, at LOD1 and at LOD2. */
const COLS = [9, 4] as const;
/** The strip's rows from the margin up: degrees over it round the ball, radius over the lid's own (× the
 *  ball's), and whether the row wears the lash colour. The two rows at 5° part line and skin. */
const ROWS: readonly { up: number; out: number; line?: true }[] = [
  { up: 0, out: -0.12, line: true },
  { up: 0, out: 0.02, line: true },
  { up: 5, out: 0.03, line: true },
  { up: 5, out: 0.03 },
  { up: 20, out: 0.03 },
  { up: 38, out: -0.02 },
  { up: 56, out: -0.2 },
];

/** LOD2's rows: no step at the margin, one bend. Its ball stands out of the far orbit by `FAR_PROUD` × its
 *  radius (bust.ts `farEye`), and the lid over it. */
const FAR_ROWS: typeof ROWS = [
  { up: 0, out: 0.02, line: true },
  { up: 9, out: 0.05, line: true },
  { up: 9, out: 0.05 },
  { up: 34, out: 0.02 },
  { up: 60, out: -0.25 },
];
const FAR_PROUD = 0.14;

/** Height of the upper arc over the corner line at `y`: bisected, as an arc is given by its sign. */
function onArc(arc: (y: number, z: number) => number, y: number, from: number, to: number): number {
  let [lo, hi] = [from, to];
  for (let i = 0; i < 20; i++) {
    const z = (lo + hi) / 2;
    if (arc(y, z) < 0) lo = z;
    else hi = z;
  }
  return (lo + hi) / 2;
}

/** The colour of the vertex of `m` nearest to `p`. */
function skinAt(m: Mesh, p: V): V {
  let best = Number.POSITIVE_INFINITY;
  let at = 0;
  for (let i = 0; i < m.positions.length; i += 3) {
    const d = dmath.hypot(
      (m.positions[i] ?? 0) - p[0],
      (m.positions[i + 1] ?? 0) - p[1],
      (m.positions[i + 2] ?? 0) - p[2],
    );
    if (d < best) [best, at] = [d, i];
  }
  return [m.colors[at] ?? 0, m.colors[at + 1] ?? 0, m.colors[at + 2] ?? 0];
}

/** Both upper lids for the head mesh `head` of LOD1 or LOD2, on the skin's own strip. */
export function midLids(head: Mesh, k: FacePoints, e: EyeSpec, lash: V, lod: 1 | 2 = 1): Mesh {
  const rows = lod === 1 ? ROWS : FAR_ROWS;
  const cols = COLS[lod - 1] ?? 9;
  const { upper } = aperture(k, e);
  const R = e.r;
  const ex = e.centre[0] + (lod === 1 ? 0 : FAR_PROUD * R);
  const [ey, ez] = [Math.abs(e.centre[1]), e.centre[2]];
  const [inner, outer] = [k.endocanthion, k.exocanthion];
  const [y0, y1] = [Math.abs(inner[1]), Math.abs(outer[1])];
  const mb = new MeshBuilder();
  for (const side of [1, -1] as const) {
    const grid: number[][] = [];
    for (const [j, row] of rows.entries()) {
      const line: number[] = [];
      // The lid's lower edge, on the line's upper one: two rows in one place, the colour steps there.
      const edge = !row.line && rows[j - 1]?.line === true;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const y = y0 + (y1 - y0) * u;
        const corner = inner[2] + (outer[2] - inner[2]) * u;
        const z = onArc(upper, y, corner, ez + 1.4 * R);
        // (Round the ball's level axis: the lid rises over it like a visor. It narrows to nothing at
        // the corners, where the two lids meet.)
        const taper = Math.min(1, 0.35 + 2.6 * Math.min(u, 1 - u));
        const r = R + e.lid * 0.6 + row.out * R;
        const flat = Math.sqrt(Math.max(0.12 * R * R, r * r - (y - ey) * (y - ey)));
        const tilt = dmath.asin(Math.max(-0.95, Math.min(0.95, (z - ez) / flat)));
        const a = tilt + (row.up * (row.line || edge ? taper : 1) * Math.PI) / 180;
        const p: V = [ex + flat * dmath.cos(a), side * y, ez + flat * dmath.sin(a)];
        const n = norm([p[0] - ex, p[1] - side * ey, p[2] - ez]);
        const skin = skinAt(head, add(p, mul(n, 0.2 * R)));
        line.push(mb.vertex({ p, n, uv: [0, 0], color: row.line ? lash : mul(skin, 0.86) }));
      }
      grid.push(line);
      if (j === 0 || edge) continue;
      const below = grid[j - 1] ?? [];
      for (let i = 0; i < cols; i++) {
        const [a, b, c, d] = [below[i] ?? 0, below[i + 1] ?? 0, line[i + 1] ?? 0, line[i] ?? 0];
        if (side > 0) mb.quad(a, b, c, d);
        else mb.quad(d, c, b, a);
      }
    }
  }
  return onSkin(mb.build());
}
