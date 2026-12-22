// Far-LOD legs (LOD2): the lower legs are thinner than the sculpt's cell, so they come as 8-sided
// sleeves whose rings are cast onto the near sculpt of the same leg: forearm, knee, hock and tendon
// keep their outline at a few hundred triangles. A ring goes wherever the outline or the coat's
// colour turns. The sleeve starts under the trunk's skin and no point of it that lies in the trunk
// comes out through it (a bare tube end stood out of the shoulder as a pale slash). It ends inside
// a domed paw, flat on the ground.

import { dmath, type Mesh, MeshBuilder, merge, place, type Vec3 } from '../core/index.ts';
import { stripRect } from '../material/index.ts';
import { type Field, sculptField, transportFrames } from '../primitives/index.ts';
import type { Bones, Limb } from './creature-bones.ts';
import { smoothstep, v3 } from './creature-curve.ts';
import { legForms, limbNodes } from './creature-limbs.ts';

/** Sides of a far leg (6 read as a faceted stick against the sculpted trunk). */
export const LEG_SIDES = 8;
/** Samples per joint span, the most rings a leg keeps, and the shifts one ring may cost: of colour
 *  (linear RGB, summed) and of outline (a share of the leg's radius). */
const SAMPLES = 6;
const MAX_RINGS = 8;
const COLOUR_EPS = 0.05;
const SHAPE_EPS = 0.12;

/** One candidate ring: its centre and radius, a point per side, a colour, and whether all of it lies
 *  under the trunk's skin. */
interface Ring {
  readonly at: Vec3;
  readonly r: number;
  readonly points: readonly Vec3[];
  readonly color: Vec3;
  readonly buried: boolean;
}

/** Closer to a skin than this, metres, a point lies on it. */
const ON_SKIN = 2e-4;

/** How far from `from` along `dir` the field turns positive (`from` inside), at most `max`. */
function reach(f: Field, from: Vec3, dir: Vec3, max: number): number {
  let t = 0;
  for (let i = 0; i < 40 && t < max; i++) {
    const d = f(v3.add(from, v3.mul(dir, t)));
    if (d > -ON_SKIN) return t;
    t += Math.max(-d * 0.6, 3e-4);
  }
  return Math.min(t, max);
}

/** Every sample of a leg as a ring cast onto its near sculpt, kept under the trunk's skin. */
function ringsOf(b: Bones, l: Limb, paint: (p: Vec3) => Vec3, trunk: Field | undefined): Ring[] {
  const leg = sculptField(legForms(b, l, 1, [0, 0, 0]), { color: [0, 0, 0] }).field;
  const nodes = limbNodes(l, SAMPLES).map((n) => ({ at: n.at, r: n.r }));
  const last = nodes[nodes.length - 1];
  // On just under the paw's crown, so the sleeve's end never shows (deeper, a bear's rolling foot
  // cut through it).
  if (last) {
    const z = Math.min(last.at[2], l.footSize[2] * 0.9);
    nodes.push({ at: [last.at[0], last.at[1], z], r: last.r * 0.9 });
  }
  const frames = transportFrames(nodes.map((n) => n.at));
  return nodes.map((n, i): Ring => {
    const f = frames[i];
    const end = i === nodes.length - 1;
    const depth = trunk ? trunk(n.at) : 1;
    const points: Vec3[] = [];
    for (let j = 0; j < LEG_SIDES; j++) {
      const a = (j / LEG_SIDES) * Math.PI * 2;
      const dir = f
        ? v3.add(v3.mul(f.n, dmath.cos(a)), v3.mul(f.b, dmath.sin(a)))
        : ([0, 1, 0] as Vec3);
      let r = end || leg(n.at) >= 0 ? n.r : Math.max(n.r * 0.6, reach(leg, n.at, dir, n.r * 2));
      // (An axis on the trunk's very skin is out of it: every way would measure 0, and the leg be
      // pinched off to a point.)
      if (trunk && depth <= -ON_SKIN) {
        const out = reach(trunk, n.at, dir, r * 1.5);
        if (out < r * 1.5) r = Math.min(r, Math.max(out * 0.5, out - n.r * 0.25));
      }
      points.push(v3.add(n.at, v3.mul(dir, r)));
    }
    // The coat on the leg's outer face, where it is seen from.
    const color = paint(v3.add(n.at, [0, n.r, 0]));
    return { at: n.at, r: n.r, points, color, buried: depth < -0.4 * n.r };
  });
}

/** What dropping ring `i` between `a` and `z` costs, 1 = as much as a ring is worth. */
function cost(a: Ring, m: Ring, z: Ring, t: number): number {
  const c = v3.lerp(a.color, z.color, t);
  const colour =
    Math.abs(m.color[0] - c[0]) + Math.abs(m.color[1] - c[1]) + Math.abs(m.color[2] - c[2]);
  let shape = 0;
  m.points.forEach((p, j) => {
    const q = v3.lerp(a.points[j] ?? p, z.points[j] ?? p, t);
    shape = Math.max(shape, v3.len(v3.sub(p, q)));
  });
  return Math.max(colour / COLOUR_EPS, shape / (SHAPE_EPS * m.r));
}

/** The rings that stay: from the last one wholly under the trunk's skin to the paw, then (greedy,
 *  worst first) each whose colour or outline its neighbours would interpolate wrongly: a stocking
 *  edge between two joints gets a ring above and below it instead of a smear. */
function keep(rings: readonly Ring[]): Ring[] {
  let top = 0;
  while (rings[top + 1]?.buried) top++;
  const kept = [top, rings.length - 1];
  while (kept.length < MAX_RINGS) {
    let worst = -1;
    let most = 1;
    for (let k = 0; k + 1 < kept.length; k++) {
      const [i, j] = [kept[k] ?? 0, kept[k + 1] ?? 0];
      const [a, z] = [rings[i], rings[j]];
      for (let q = i + 1; q < j; q++) {
        const m = rings[q];
        const d = a && z && m ? cost(a, m, z, (q - i) / (j - i)) : 0;
        if (d > most) [most, worst] = [d, q];
      }
    }
    if (worst < 0) break;
    kept.push(worst);
    kept.sort((p, q) => p - q);
  }
  return kept.map((i) => rings[i]).filter((r): r is Ring => r !== undefined);
}

const plainUv = (): [number, number] => {
  const rect = stripRect('plain');
  return [rect.u0 + 0.001, rect.v0 + 0.002];
};

/** The kept rings as one closed sleeve. */
function sleeve(rings: readonly Ring[]): Mesh {
  const uv = plainUv();
  const b = new MeshBuilder();
  const next = (j: number): number => (j + 1) % LEG_SIDES;
  const point = (i: number, j: number): Vec3 => {
    const ring = rings[Math.max(0, Math.min(rings.length - 1, i))];
    return ring?.points[(j + LEG_SIDES) % LEG_SIDES] ?? [0, 0, 0];
  };
  const rows = rings.map((r, i) =>
    r.points.map((p, j) => {
      const round = v3.sub(point(i, j + 1), point(i, j - 1));
      const n = v3.norm(v3.cross(round, v3.sub(point(i + 1, j), point(i - 1, j))));
      return b.vertex({ p, n, uv, color: r.color });
    }),
  );
  for (let i = 0; i + 1 < rows.length; i++)
    for (let j = 0; j < LEG_SIDES; j++)
      b.quad(
        rows[i]?.[j] ?? 0,
        rows[i]?.[next(j)] ?? 0,
        rows[i + 1]?.[next(j)] ?? 0,
        rows[i + 1]?.[j] ?? 0,
      );
  const cap = (r: Ring | undefined, beside: Ring | undefined, first: boolean): void => {
    if (!r || !beside) return;
    const n = v3.norm(v3.sub(r.at, beside.at));
    const centre = b.vertex({ p: r.at, n, uv, color: r.color });
    const ids = r.points.map((p) => b.vertex({ p, n, uv, color: r.color }));
    for (let j = 0; j < LEG_SIDES; j++) {
      const [p, q] = [ids[j] ?? 0, ids[next(j)] ?? 0];
      if (first) b.tri(centre, q, p);
      else b.tri(centre, p, q);
    }
  };
  cap(rings[0], rings[1], true);
  cap(rings[rings.length - 1], rings[rings.length - 2], false);
  return b.build();
}

/** A far paw: as long and wide as the foot, highest over the heel where the leg stands in it and
 *  sloping to the toes, its underside pressed flat on the ground (the flat is the support polygon),
 *  one colour per ring heel → toes. */
function pawMesh(l: Limb, paint: (p: Vec3) => Vec3): Mesh {
  const [sx, sy, sz] = l.footSize;
  const [rx, ry] = [sx, sy * 1.08];
  const c: Vec3 = [l.foot[0] + sx * 0.02, l.foot[1], sz * 0.3];
  const uv = plainUv();
  const [rings, sides] = [6, 10];
  const b = new MeshBuilder();
  const rows: number[][] = [];
  for (let i = 0; i <= rings; i++) {
    const th = (i / rings) * Math.PI;
    const s = dmath.sin(th);
    const x = c[0] - rx * dmath.cos(th);
    const crest = sz * (1.1 - 0.5 * smoothstep(-0.25, 0.8, -dmath.cos(th))) - c[2];
    const color = v3.mul(paint([x, c[1] + ry * s, sz * 0.5]), 0.85);
    const row: number[] = [];
    for (let j = 0; j <= sides; j++) {
      const ph = (j / sides) * Math.PI * 2;
      const up = dmath.sin(ph);
      const rz = up > 0 ? crest : c[2] * 1.4;
      const n = v3.norm([-dmath.cos(th) / rx, (s * dmath.cos(ph)) / ry, (s * up) / rz]);
      const z = c[2] + rz * Math.sqrt(s) * up;
      const p: Vec3 = [x, c[1] + ry * s * dmath.cos(ph), Math.max(0, z)];
      row.push(b.vertex({ p, n: z < 0 ? [0, 0, -1] : n, uv, color }));
    }
    rows.push(row);
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < sides; j++) {
      const [a, d] = [rows[i]?.[j] ?? 0, rows[i]?.[j + 1] ?? 0];
      const [e, f] = [rows[i + 1]?.[j] ?? 0, rows[i + 1]?.[j + 1] ?? 0];
      if (i > 0) b.tri(a, d, e);
      if (i < rings - 1) b.tri(d, f, e);
    }
  return b.build();
}

/** The far legs, both sides, painted. `trunk`: the LOD2 body sculpt they grow out of. */
export function farLegs(b: Bones, paint: (p: Vec3) => Vec3, trunk?: Field): Mesh | null {
  if (b.legs.length === 0) return null;
  const left = merge(
    b.legs.flatMap((l) => [sleeve(keep(ringsOf(b, l, paint, trunk))), pawMesh(l, paint)]),
  );
  return merge([left, place(left, { scale: [1, -1, 1] })]);
}
