// The pointed ear at LOD1 and LOD2. The near ears are leaves of cartilage a few millimetres thick
// (./ear-graft.ts); a sculpt at the 1 cm and 2 cm cells of the heads further off can hold a rod or a
// lump there, never a leaf. So those ears are built, not sculpted: the same leaf's outline on the
// same frame, as a closed shell of a few triangles, dished on its face, notched, its root sunk in the
// head. LOD1's has the rim's fold too, and stands where the base mesh's own ear is cut off (`earCut`).

import {
  dmath,
  type Mesh,
  MeshBuilder,
  merge,
  type SculptEdit,
  type Vec3,
} from '@developerz.ai/ts23d';
import { onSkin } from '../face/skin-strip.ts';
import { type EarGraft, type EarPoints, graftFrame, leafOutline } from './ear-graft.ts';
import { add, dot, mul, sub, type V } from './kit.ts';

/** Where along the blade it has corners (0 root … 1 tip); the notch is the narrow one. */
const AT = [0, 0.2, 0.42, 0.52, 0.62, 0.84, 1.06] as const;
const NOTCH = [3] as const;
/** LOD1's corners: the curve of the edge, and a second notch. */
const AT_MID = [0, 0.1, 0.22, 0.34, 0.42, 0.47, 0.53, 0.62, 0.67, 0.73, 0.86, 1.05] as const;
const NOTCH_MID = [5, 8] as const;
/** An ear without notches needs fewer. */
const AT_PLAIN = [0, 0.14, 0.34, 0.58, 0.82, 1.05] as const;
/** How far the root runs on into the head, metres. */
const SUNK = 0.014;

type P2 = readonly [number, number];

/** One closed shell on the left ear: the face dished, the back full, sharp at the rim. */
function shell(k: EarPoints, g: EarGraft, skin: V, hollow: V, mid: boolean): Mesh {
  const { f, length } = graftFrame(k, g);
  const at = ([u, v]: P2, w: number): Vec3 =>
    add(add(add(f.o, mul(f.u, u)), mul(f.v, v)), mul(f.w, w)) as Vec3;
  const ts: readonly number[] = !mid ? AT : g.notches?.length ? AT_MID : AT_PLAIN;
  const notched: readonly number[] = g.notches?.length ? (mid ? NOTCH_MID : NOTCH) : [];
  const rows = ts.map((t, i) => {
    const [lead, trail] = leafOutline(g, Math.min(1, t));
    const u = length * t - (i === 0 ? SUNK : 0);
    // (LOD1's root is drawn in: at its full width the lower corner stood out under the ear.)
    const wide = notched.includes(i) ? 0.72 : mid && i < 2 ? 0.55 + 0.3 * i : 1;
    const edge = lead + (trail - lead) * wide;
    // (Out over the base ear's own root, which the near leaf blends into.)
    const front = lead - 0.003 - 0.008 * (1 - t) * Math.max(0, 1 - t);
    // (The leading rim stands up off the dish; the thickest of the back is behind the concha.)
    // (At the tip the back runs out into the dish: one sharp end, not an open slot.)
    const thick = i === ts.length - 1 ? 0 : 0.006 + 0.008 * Math.max(0, 1 - t);
    const on = (q: number): number => front + (edge - front) * q;
    const deep = i === ts.length - 1 ? 0 : 1;
    return {
      lead: at([u, front], 0.004),
      trail: at([u, edge], 0.004),
      // (The helix: the rim's fold, a step down inside the leading edge.)
      fold: at([u, on(0.2)], 0.0045 * deep),
      dish: at([u, on(mid ? 0.42 : 0.5)], mid ? -0.002 * deep : 0),
      back: at([u, on(0.5)], -thick),
      shade: dmath.sin(Math.PI * Math.min(1, 0.25 + t)) * 0.8,
    };
  });
  const mb = new MeshBuilder();
  const side = (face: boolean): void => {
    const ring = rows.map((r) => {
      const c = face ? r.dish : r.back;
      const dark = face ? Math.max(0, r.shade) : 0;
      const tone = (i: 0 | 1 | 2, d: number): number => skin[i] + (hollow[i] - skin[i]) * d;
      const n = (lean: number): Vec3 => {
        const s = face ? 1 : -1;
        const q = add(mul(f.w, s), mul(f.v, lean));
        return mul(q, 1 / dmath.hypot(...q)) as Vec3;
      };
      // (A dished face leans in toward its middle, a full back out from it.)
      const v = (p: Vec3, lean: number, d: number): number =>
        mb.vertex({
          p,
          n: n(lean),
          uv: [0, 0],
          color: d === 0 ? [skin[0], skin[1], skin[2]] : [tone(0, d), tone(1, d), tone(2, d)],
        });
      return [
        v(r.lead, face ? 0.35 : -0.6, 0),
        ...(face && mid ? [v(r.fold, 0.7, dark * 0.25)] : []),
        v(c, 0, mid ? dark * 0.6 : dark),
        v(r.trail, face ? -0.35 : 0.6, 0),
      ];
    });
    ring.slice(1).forEach((b, i) => {
      const a = ring[i] ?? b;
      for (let k = 0; k + 1 < a.length; k++) {
        const quad = [a[k] ?? 0, a[k + 1] ?? 0, b[k + 1] ?? 0, b[k] ?? 0] as const;
        if (face) mb.quad(quad[0], quad[1], quad[2], quad[3]);
        else mb.quad(quad[3], quad[2], quad[1], quad[0]);
      }
    });
  };
  side(true);
  side(false);
  // The root's end, inside the head: the leaf is a solid, not a pocket.
  const [root] = rows;
  if (root) {
    const n = mul(f.u, -1) as Vec3;
    const [a, b, c, d] = [root.lead, root.back, root.trail, root.dish].map((p) =>
      mb.vertex({ p, n, uv: [0, 0], color: [skin[0], skin[1], skin[2]] }),
    );
    // (Split from the back to the dish, which lies in under the rims.)
    mb.tri(a ?? 0, b ?? 0, d ?? 0);
    mb.tri(b ?? 0, c ?? 0, d ?? 0);
  }
  return mb.build();
}

/** The same mesh on the head's other side. */
function other(m: Mesh): Mesh {
  const flip = (a: Float32Array): Float32Array =>
    Float32Array.from(a, (x, i) => (i % 3 === 1 ? -x : x));
  return {
    ...m,
    positions: flip(m.positions),
    normals: flip(m.normals),
    indices: m.indices.toReversed(),
  };
}

/** Both ears of the head at `lod` (1 or 2), on the skin's pore strip like the head they join. */
export function farEars(k: EarPoints, g: EarGraft, skin: V, hollow: V, lod = 2): Mesh {
  const left = shell(k, g, skin, hollow, lod === 1);
  return onSkin(merge([left, other(left)]));
}

/** The base mesh's own ear cut off a head that gets `farEars`: past its root it is a film the cell
 *  tears to a stump with horns, beside the leaf. (A slab in the leaf's plane: the skull behind it
 *  stays.) */
export function earCut(k: EarPoints, g: EarGraft): SculptEdit {
  const { f, length } = graftFrame(k, g);
  const [lead, trail] = [-g.lead - 0.014, g.width + 0.014];
  return {
    field: (p) => {
      const d = sub([p[0], Math.abs(p[1]), p[2]], f.o);
      const [u, v, w] = [dot(d, f.u), dot(d, f.v), dot(d, f.w)];
      // (Minus the slab's own distance: what is inside it goes.)
      return -Math.max(0.008 - u, u - length - 0.03, lead - v, v - trail, -0.011 - w, w - 0.02);
    },
    bounds: [
      [-2, -2, -1],
      [2, 2, 3],
    ],
    op: 'intersect',
    blend: 0.004,
  };
}
