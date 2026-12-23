// Tail: 0.99 m (Kerley et al. 2005 male mean), thick and furred to the end, hanging from the
// croup in a J whose tip turns up just above the ground. Its own part, pivoted at the root (a slow
// idle sway), the root buried in the body's tail stump. Rings and the black tip are coat.ts.

import type { Mesh, SculptEdit, Vec3 } from '@developerz.ai/ts23d';
import { place } from '@developerz.ai/ts23d';
import { arcT, pointAt, spline, v3 } from '../_lib/creature/curve.ts';
import { tubeMesh } from '../_lib/creature/lowpoly.ts';
import { sculptPart } from '../_lib/creature/sculpt-part.ts';
import { type SkinNode, skin } from '../_lib/creature/skin.ts';
import { facePainted } from '../_lib/surface/face-paint.ts';
import { tailPaint } from './coat.ts';
import { C } from './palette.ts';
import { SK } from './skeleton.ts';
import { farTailBands, TAIL_TIP } from './stripes.ts';

/** Pivot where the tail hangs from the body. */
export const TAIL_PIVOT: Vec3 = SK.tailRoot;

/** Centre line from inside the stump to the tip. */
export function tailPath(per = 6): Vec3[] {
  const inside: Vec3 = [SK.tailRoot[0] + 0.06, 0, SK.tailRoot[2] + 0.035];
  return spline([inside, ...SK.tail], per);
}

/** Radius along the tail (fur included), arc fraction t of the real tail (0 = root, 1 = tip). */
export function tailRadius(t: number): number {
  const r = SK.tailR;
  const x = Math.min(1, Math.max(0, t)) * (r.length - 1);
  const k = Math.floor(x);
  const a = r[Math.min(k, r.length - 1)] ?? 0.04;
  const b = r[Math.min(k + 1, r.length - 1)] ?? a;
  return a + (b - a) * (x - k);
}

/** Arc length of the visible tail (root → tip), metres. */
export function tailLength(): number {
  const p = spline(SK.tail, 8);
  let s = 0;
  for (let i = 1; i < p.length; i++) s += v3.len(v3.sub(p[i] ?? [0, 0, 0], p[i - 1] ?? [0, 0, 0]));
  // The furred tip rounds off one radius beyond the last node.
  return s + (SK.tailR[SK.tailR.length - 1] ?? 0);
}

function nodes(per: number): SkinNode[] {
  const path = tailPath(per);
  const n = path.length - 1;
  // The first span is inside the stump: keep the root radius there.
  return path.map((at, i) => ({ at, r: tailRadius(Math.max(0, (i - per) / (n - per))) }));
}

export function tailEdits(lod: number): SculptEdit[] {
  const out: SculptEdit[] = [skin(nodes(lod === 0 ? 6 : 4), { blend: 0 })];
  return out;
}

export const TAIL_RES = [0.011, 0.025, 0.05] as const;

/** Sides of the far tail. */
const SIDES = 6;

/** The far tail: a ring at either edge of each dark band and none between, so every stretch between two
 *  rings is one colour, band or coat. (A colour a ring blended them all to a brown.) */
function farTail(): Mesh {
  const path = tailPath(8);
  const ts = arcT(path);
  // The share of the real tail at a share of the path, whose first span is inside the stump.
  const inside = ts[8] ?? 0;
  const at = (t: number): SkinNode => ({
    at: pointAt(path, inside + t * (1 - inside)),
    r: tailRadius(t),
  });
  const edges = farTailBands().flatMap(({ t, w }) => [t - w, t + w]);
  const nodes: SkinNode[] = [
    { at: path[0] ?? TAIL_PIVOT, r: tailRadius(0) },
    ...edges.map(at),
    at(TAIL_TIP),
    at(0.96),
    at(1),
  ];
  const tube = tubeMesh(nodes, { sides: SIDES, colors: C.orange });
  const paint = tailPaint(2);
  return facePainted(tube, (_, corners) => {
    const mid = v3.mul(
      corners.reduce(
        (s, i): Vec3 =>
          v3.add(
            s,
            [0, 1, 2].map((k) => tube.positions[i * 3 + k] ?? 0) as [number, number, number],
          ),
        [0, 0, 0] as Vec3,
      ),
      1 / 3,
    );
    return paint(mid, C.orange);
  });
}

/** The tail about its pivot. */
export function tailMesh(lod: 0 | 1 | 2): Mesh {
  const back: Vec3 = [-TAIL_PIVOT[0], -TAIL_PIVOT[1], -TAIL_PIVOT[2]];
  if (lod === 2) return place(farTail(), { at: back });
  const m = sculptPart({
    edits: tailEdits(lod),
    res: TAIL_RES[lod],
    color: C.orange,
    paint: tailPaint(lod),
    tone: { reach: 0.03, ground: 0.25, strength: 0.7 },
  }).mesh;
  return place(m, { at: back });
}
