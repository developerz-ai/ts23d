// The pointed ear at LOD2. The near ears are leaves of cartilage a few millimetres thick
// (./ear-graft.ts); a sculpt at the far head's 2 cm cell can hold a rod or a lump there, never a
// leaf. So the far ear is built, not sculpted: the same leaf's outline on the same frame, as a
// closed shell of a few triangles, dished on its face, notched once, its root sunk in the head.

import { dmath, type Mesh, MeshBuilder, merge, type Vec3 } from '@developerz.ai/ts23d';
import { onSkin } from '../face/skin-strip.ts';
import { type EarGraft, type EarPoints, graftFrame, leafOutline } from './ear-graft.ts';
import { add, mul, type V } from './kit.ts';

/** Where along the blade it has corners (0 root … 1 tip); the notch is the narrow one. */
const AT = [0, 0.2, 0.42, 0.52, 0.62, 0.84, 1.06] as const;
const NOTCH = 3;
/** How far the root runs on into the head, metres. */
const SUNK = 0.014;

type P2 = readonly [number, number];

/** One closed shell on the left ear: the face dished, the back full, sharp at the rim. */
function shell(k: EarPoints, g: EarGraft, skin: V, hollow: V): Mesh {
  const { f, length } = graftFrame(k, g);
  const at = ([u, v]: P2, w: number): Vec3 =>
    add(add(add(f.o, mul(f.u, u)), mul(f.v, v)), mul(f.w, w)) as Vec3;
  const deep = g.notches?.length ? 0.72 : 1;
  const rows = AT.map((t, i) => {
    const [lead, trail] = leafOutline(g, Math.min(1, t));
    const u = length * t - (i === 0 ? SUNK : 0);
    const edge = lead + (trail - lead) * (i === NOTCH ? deep : 1);
    // (Out over the base ear's own root, which the near leaf blends into.)
    const front = lead - 0.003 - 0.008 * (1 - t) * Math.max(0, 1 - t);
    // (The leading rim stands up off the dish; the thickest of the back is behind the concha.)
    // (At the tip the back runs out into the dish: one sharp end, not an open slot.)
    const thick = i === AT.length - 1 ? 0 : 0.006 + 0.008 * Math.max(0, 1 - t);
    const mid = front + (edge - front) * 0.5;
    return {
      lead: at([u, front], 0.004),
      trail: at([u, edge], 0.004),
      dish: at([u, mid], 0),
      back: at([u, mid], -thick),
      shade: dmath.sin(Math.PI * Math.min(1, 0.25 + t)) * 0.8,
    };
  });
  const mb = new MeshBuilder();
  const side = (face: boolean): void => {
    const ring = rows.map((r) => {
      const c = face ? r.dish : r.back;
      const dark = face ? Math.max(0, r.shade) : 0;
      const tone = (i: 0 | 1 | 2): number => skin[i] + (hollow[i] - skin[i]) * dark;
      const n = (lean: number): Vec3 => {
        const s = face ? 1 : -1;
        const q = add(mul(f.w, s), mul(f.v, lean));
        return mul(q, 1 / dmath.hypot(...q)) as Vec3;
      };
      // (A dished face leans in toward its middle, a full back out from it.)
      const v = (p: Vec3, lean: number, color: Vec3): number =>
        mb.vertex({ p, n: n(lean), uv: [0, 0], color });
      return [
        v(r.lead, face ? 0.35 : -0.6, [skin[0], skin[1], skin[2]]),
        v(c, 0, [tone(0), tone(1), tone(2)]),
        v(r.trail, face ? -0.35 : 0.6, [skin[0], skin[1], skin[2]]),
      ] as const;
    });
    ring.slice(1).forEach((b, i) => {
      const a = ring[i] ?? b;
      for (const k of [0, 1] as const) {
        const quad = [a[k], a[k + 1] ?? 0, b[k + 1] ?? 0, b[k]] as const;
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

/** Both far ears, on the skin's pore strip like the head they join. */
export function farEars(k: EarPoints, g: EarGraft, skin: V, hollow: V): Mesh {
  const left = shell(k, g, skin, hollow);
  return onSkin(merge([left, other(left)]));
}
