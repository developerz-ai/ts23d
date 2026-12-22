// What still tells a unit far away, 30 to 60 pixels tall: blocks of the right colour in the right
// place. Near, a greave, a glove or a lamp is a part of its own; far, it is a face of the limb under it
// painted hard-edged (../surface/face-paint.ts), or a few triangles taken from where nobody looks.

import {
  cross,
  dmath,
  dot,
  type Mesh,
  MeshBuilder,
  scale,
  spanOf,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { facePainted } from '../surface/face-paint.ts';
import { drawnAt, type Surface } from './limb.ts';
import { framedOn, ringAt } from './panel.ts';

/** One triangle of a far mesh: where it looks, and its corners. */
export interface FarFace {
  readonly n: Vec3;
  readonly at: readonly [Vec3, Vec3, Vec3];
}

const faceOf = (m: Mesh, corners: readonly number[]): FarFace => {
  const p = (k: number): Vec3 => {
    const v = (corners[k] ?? 0) * 3;
    return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
  };
  const at = [p(0), p(1), p(2)] as const;
  const n = cross(sub(at[1], at[0]), sub(at[2], at[0]));
  const l = dmath.norm(n) || 1;
  return { n: [n[0] / l, n[1] / l, n[2] / l], at };
};

/** `m` with the faces `pick` names in `color`, edge to edge. */
export const marked = (m: Mesh, color: Vec3, pick: (f: FarFace) => boolean): Mesh =>
  facePainted(m, (_t, corners) => (pick(faceOf(m, corners)) ? color : undefined));

/** `m` without the faces `hidden` names: against another part or inside it. */
export function without(m: Mesh, hidden: (f: FarFace) => boolean): Mesh {
  const indices: number[] = [];
  for (let i = 0; i < m.indices.length; i += 3) {
    const corners = [m.indices[i] ?? 0, m.indices[i + 1] ?? 0, m.indices[i + 2] ?? 0];
    if (!hidden(faceOf(m, corners))) indices.push(...corners);
  }
  return { ...m, indices: new Uint32Array(indices) };
}

/** One line across far cloth: metres along the body, and its points' angles round it. */
export interface Row {
  readonly along: number;
  readonly angles: readonly number[];
}

export interface FarCloth {
  readonly on: Surface;
  /** Sides the body is drawn with. */
  readonly sides: number;
  /** Rows of as many points each, from one end to the other: one on every ring of the body between
   *  them, and a point on every corner, or the body comes through. */
  readonly rows: readonly Row[];
  /** Metres it stands off the flats. */
  readonly lift: number;
  readonly color: Vec3;
}

/**
 * Cloth, a strap or a belt far away: quads on the flats of the body as it is drawn. Laid on its round
 * instead (panel.ts), a corner of six comes through the cloth, or the cloth's own corner sinks beside it.
 */
export function farCloth({ on, sides, rows, lift, color }: FarCloth): Mesh {
  const b = new MeshBuilder();
  const { u0, v0, v1 } = stripRect('plain');
  const placed = framedOn(on);
  const lines = rows.map(({ along, angles }) => {
    const ring = ringAt(placed, along);
    return { along, at: ring.s.at, points: angles.map((a) => drawnAt(ring, a, sides, lift)) };
  });
  // (From the lower end, whichever the rows are given from.)
  const alongs = rows.map((r) => r.along);
  const start = Math.min(...alongs);
  const tall = Math.max(0.5, Math.max(...alongs) - start);
  lines.forEach((low, r) => {
    const high = lines[r + 1];
    for (let c = 0; high && c + 1 < low.points.length; c++) {
      const q = [low.points[c], low.points[c + 1], high.points[c + 1], high.points[c]].map(
        (p) => p ?? low.at,
      ) as [Vec3, Vec3, Vec3, Vec3];
      const across = cross(sub(q[2], q[0]), sub(q[3], q[1]));
      const flip = dot(across, sub(q[0], low.at)) < 0;
      const n = scale(across, (flip ? -1 : 1) / (dmath.norm(across) || 1));
      const ids = q.map((p, k) =>
        b.vertex({
          p,
          n,
          uv: [
            u0 + (k === 1 || k === 2 ? dmath.norm(sub(q[1], q[0])) : 0) / spanOf('plain'),
            v0 + (0.01 + (0.98 * ((k < 2 ? low : high).along - start)) / tall) * (v1 - v0),
          ],
          color,
        }),
      ) as [number, number, number, number];
      if (flip) b.quad(ids[0], ids[3], ids[2], ids[1]);
      else b.quad(...ids);
    }
  });
  return b.build();
}

/** The sides of the far torso, and the angle of its first corner: a flat to the front. */
export const TORSO_SIDES = 6;
export const CORNER = Math.PI / TORSO_SIDES;

/** A belt round the far torso. */
export const farBelt = (on: Surface, from: number, to: number, lift: number, color: Vec3): Mesh => {
  const angles = Array.from({ length: TORSO_SIDES + 1 }, (_, k) => CORNER * (2 * k + 1));
  return farCloth({
    on,
    sides: TORSO_SIDES,
    rows: [from, to].map((along) => ({ along, angles })),
    lift,
    color,
  });
};

/** A lamp or a cell far away: four faces over the base `base`, counter-clockwise from outside, to
 *  `top`; open where it stands on something. */
export function peak(base: readonly [Vec3, Vec3, Vec3, Vec3], top: Vec3, color: Vec3): Mesh {
  const b = new MeshBuilder();
  const { u0, v0, v1 } = stripRect('plain');
  base.forEach((p, i) => {
    const q = base[(i + 1) % 4] ?? p;
    const n = cross(sub(q, p), sub(top, p));
    const l = dmath.norm(n) || 1;
    const vertex = (at: Vec3): number =>
      b.vertex({ p: at, n: [n[0] / l, n[1] / l, n[2] / l], uv: [u0, (v0 + v1) / 2], color });
    b.tri(vertex(p), vertex(q), vertex(top));
  });
  return b.build();
}
