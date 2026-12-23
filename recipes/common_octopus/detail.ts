// What the sweeps cannot say: the web between the arm bases, two rows of suckers per arm, papillae,
// and the eyes with their horizontal slit pupils. Each repeated piece is built once and stamped, then
// bound to the bones under it, so all of it follows the arms. LOD-gated: suckers thin out at LOD1 and
// LOD2 keeps only the web and plain eyes.

import {
  type BodyPlanDefinition,
  type BuildContext,
  dmath,
  hex,
  lathe,
  type Mesh,
  MeshBuilder,
  merge,
  type Vec3,
} from '@developerz.ai/ts23d';
import { ARM_IDS, ARMS, AXIS, armLength, CROWN, NECK, radiusOf } from './anatomy.ts';
import { noise3, PAPILLA, papillaColour, SUCKER_CUP, SUCKER_RIM, WEB_TOP } from './skin.ts';
import { stamp } from './stamp.ts';

type Kit = Parameters<NonNullable<BodyPlanDefinition['detail']>>[2];

/** How far down the arms the web reaches, metres: deep at the base, as in photos of a resting animal. */
const WEB_REACH = 0.25;
/** Sucker radius as a share of the arm radius there. */
const SUCKER_SHARE = 0.46;
const SUCKER_ROW = 0.62;

const v = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  norm(a: Vec3): Vec3 {
    const l = dmath.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  cross: (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  lerp: (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
};

/** The cup: stalk, raised rim, dished centre, on +Z from the skin. Radius 1. */
const suckerUnit = (lod: number): Mesh =>
  lathe({
    profile:
      lod === 0
        ? [
            [1.06, -0.22],
            [1.0, 0.14],
            [0.9, 0.34],
            [0.68, 0.36],
            [0.44, 0.16],
            [0.18, 0.05],
            [0, 0.03],
          ]
        : [
            [1.06, -0.22],
            [0.84, 0.35],
            [0, 0.05],
          ],
    // Eight segments: the cups face the seabed, so their triangles went to the mantle instead.
    segments: lod === 0 ? 8 : 6,
    color: SUCKER_RIM,
    creaseDeg: 70,
  });

/** Dark inside the rim: colour by profile radius. */
function tintCup(m: Mesh): Mesh {
  const colors = m.colors.slice();
  for (let i = 0; i < m.positions.length / 3; i++) {
    const r = dmath.hypot(m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0);
    const c = r < 0.62 ? SUCKER_CUP : SUCKER_RIM;
    colors.set(c, i * 3);
  }
  return { ...m, colors };
}

/** Oral side of the arm: the angle of the section facing away from `bend`, either side of it. */
function suckers(kit: Kit, lod: number): Mesh | null {
  if (lod >= 2) return null;
  const unit = tintCup(suckerUnit(lod));
  // LOD1: three in four, down to where they are a pixel. (Fewer than half, and only half way out, they were
  // lost buttons.)
  const reach = lod === 0 ? 0.985 : 0.87;
  const pieces: Mesh[] = [];
  ARM_IDS.forEach((id, k) => {
    const out: Mesh[] = [];
    const length = armLength(k);
    let s = 0.03;
    let row = 0;
    while (s / length < reach) {
      const u = s / length;
      const r = radiusOf(k, u);
      // The largest suckers sit a little out from the base, as on the real arm.
      const size = SUCKER_SHARE * r * (0.72 + 0.34 * Math.min(1, u / 0.14));
      const side = row % 2 === 0 ? 1 : -1;
      const q = kit.surface(id, u, Math.PI + side * SUCKER_ROW);
      out.push(stamp(unit, v.sub(q.p, v.mul(q.n, size * 0.05)), q.n, size, row * 0.7));
      s += size * (lod === 0 ? 1.18 : 1.6);
      row++;
    }
    pieces.push(kit.bindPieces(merge(out), [id]));
  });
  return merge(pieces);
}

/** One web sector between two neighbouring arms, a double skin closed along its free edge. */
function webSector(
  kit: Kit,
  a: string,
  b: string,
  rows: number,
  cols: number,
  flat: boolean,
): Mesh {
  const tb = new MeshBuilder();
  const reachOf = (id: string): number => armLength(ARM_IDS.indexOf(id));
  const sideOf = (id: string, other: string, u: number): number => {
    const toOther = v.sub(kit.surface(other, u, 0).p, kit.surface(id, u, 0).p);
    // Across the section, not a normal: a normal on a fillet leans toward the neighbouring arm.
    const plus = v.sub(kit.surface(id, u, Math.PI / 2).p, kit.surface(id, u, -Math.PI / 2).p);
    // The membrane leaves the arm below its side, toward the sucker face.
    return v.dot(plus, toOther) > 0 ? Math.PI / 2 + 0.55 : (3 * Math.PI) / 2 - 0.55;
  };
  const point = (w: number, t: number): Vec3 => {
    const edge = WEB_REACH * (1 - 0.34 * dmath.pow(dmath.sin(Math.PI * t), 0.8));
    const dist = 0.018 + w * (edge * reachOf(a) - 0.018);
    const [ua, ub] = [dist / reachOf(a), dist / reachOf(b)];
    // Anchored on the swept arms: their fillets would fold the membrane, and bury its root anyway.
    const qa = kit.surface(a, ua, sideOf(a, b, ua));
    const qb = kit.surface(b, ub, sideOf(b, a, ub));
    const [pa, pb] = [qa.swept ?? qa.p, qb.swept ?? qb.p];
    const m = v.lerp(pa, pb, t);
    // The membrane hangs a little between the arms.
    return [m[0], m[1], m[2] - 0.012 * w * dmath.sin(Math.PI * t)];
  };
  const grid: Vec3[][] = [];
  for (let i = 0; i <= rows; i++) {
    const row: Vec3[] = [];
    for (let j = 0; j <= cols; j++) row.push(point(i / rows, j / cols));
    grid.push(row);
  }
  const rawNormal = (i: number, j: number): Vec3 => {
    const p = (r: number, c: number): Vec3 =>
      grid[Math.max(0, Math.min(rows, r))]?.[Math.max(0, Math.min(cols, c))] ?? [0, 0, 0];
    return v.norm(v.cross(v.sub(p(i, j + 1), p(i, j - 1)), v.sub(p(i + 1, j), p(i - 1, j))));
  };
  // One sign for the whole sector, so the two layers never swap across a steep fold.
  const sign = rawNormal(Math.round(rows / 2), Math.round(cols / 2))[2] < 0 ? -1 : 1;
  const normalAt = (i: number, j: number): Vec3 => v.mul(rawNormal(i, j), sign);
  const skinAt = (p: Vec3, up: boolean, w: number): Vec3 => {
    const m = noise3([p[0] * 40, p[1] * 40, p[2] * 40]);
    const top: Vec3 = v.lerp(WEB_TOP, [0.42, 0.24, 0.17], m * 0.6);
    return up ? top : v.lerp([0.62, 0.42, 0.36], top, 0.25 + 0.3 * (1 - w));
  };
  const thick = 0.0016;
  const layer = (up: boolean): number[][] =>
    grid.map((row, i) =>
      row.map((p, j) => {
        const n = normalAt(i, j);
        const s = up ? 1 : -1;
        return tb.vertex({
          p: v.add(p, v.mul(n, thick * s)),
          n: v.mul(n, s),
          uv: [0, 0],
          color: skinAt(p, up, i / rows),
        });
      }),
    );
  const [top, under] = [layer(true), layer(false)];
  const above = new Set(top.flat());
  const posOf = new Map<number, Vec3>();
  const noteLayer = (ids: number[][], up: boolean): void => {
    ids.forEach((row, i) => {
      row.forEach((id, j) => {
        const p = grid[i]?.[j] ?? [0, 0, 0];
        posOf.set(id, v.add(p, v.mul(normalAt(i, j), up ? thick : -thick)));
      });
    });
  };
  noteLayer(top, true);
  noteLayer(under, false);
  /** One triangle in the grid's own order, the whole sector turned at once: judged one by one by a
   *  vertex normal, those on a steep fold or on the free edge faced inward, and an engine drops them.
   *  `flat` gives it its own facet. */
  const face = (p: number, i: number, j: number): void => {
    const [q, r] = sign > 0 ? [j, i] : [i, j];
    const [a, b, c] = [posOf.get(p), posOf.get(q), posOf.get(r)];
    if (!a || !b || !c) return;
    if (!flat) {
      tb.tri(p, q, r);
      return;
    }
    const f = v.norm(v.cross(v.sub(b, a), v.sub(c, a)));
    // By its layer: beside the normal at the corner a top face down the fold looks like the underside.
    const color = skinAt(a, above.has(p), 0.5);
    const [x, y, z] = [a, b, c].map((pos) => tb.vertex({ p: pos, n: f, uv: [0, 0], color }));
    tb.tri(x ?? 0, y ?? 0, z ?? 0);
  };
  const quad = (p: number, q: number, r: number, s: number): void => {
    face(p, q, r);
    face(p, r, s);
  };
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const [t, d] = [top[i] ?? [], top[i + 1] ?? []];
      quad(t[j] ?? 0, d[j] ?? 0, d[j + 1] ?? 0, t[j + 1] ?? 0);
      const [e, f] = [under[i] ?? [], under[i + 1] ?? []];
      quad(e[j] ?? 0, e[j + 1] ?? 0, f[j + 1] ?? 0, f[j] ?? 0);
    }
  const [lastTop, lastUnder] = [top[rows] ?? [], under[rows] ?? []];
  for (let j = 0; j < cols; j++)
    quad(lastTop[j] ?? 0, lastUnder[j] ?? 0, lastUnder[j + 1] ?? 0, lastTop[j + 1] ?? 0);
  return tb.build();
}

function web(kit: Kit, lod: number): Mesh {
  const [rows, cols] = [
    [9, 16],
    [4, 8],
    [2, 3],
  ][lod] ?? [2, 3];
  const out = ARM_IDS.map((id, k) => {
    const next = ARM_IDS[(k + 1) % ARMS] ?? id;
    const sector = webSector(kit, id, next, rows ?? 2, cols ?? 3, lod > 0);
    return kit.bindSmooth(sector, [id, next], 0.03);
  });
  return merge(out);
}

/** A piece in one colour. */
function tinted(m: Mesh, c: Vec3): Mesh {
  const colors = new Float32Array(m.colors.length);
  for (let i = 0; i < colors.length; i += 3) [colors[i], colors[i + 1], colors[i + 2]] = c;
  return { ...m, colors };
}

/** Papillae: little cones on the mantle, head and arm bases, scattered by a noise test. */
function papillae(kit: Kit, ctx: BuildContext): Mesh | null {
  if (ctx.lod === 2) return null;
  const rng = ctx.rng.fork('papillae');
  // LOD1 keeps every wart where it is, as a pyramid: without them the mantle was a smooth balloon.
  const cone = lathe({
    profile:
      ctx.lod === 0
        ? [
            [1, -0.2],
            [0.72, 0.42],
            [0.3, 0.95],
            [0, 1.15],
          ]
        : [
            // Rooted deep: the coarse skin lies up to 4 mm under the near one.
            [1.3, -1.4],
            [0, 1.15],
          ],
    segments: ctx.lod === 0 ? 6 : 4,
    color: PAPILLA,
  });
  const out: Mesh[] = [];
  const scatter = (
    id: string,
    n: number,
    umin: number,
    umax: number,
    size: number,
    aboral = Math.PI,
  ): void => {
    const here: Mesh[] = [];
    for (let i = 0; i < n; i++) {
      const u = umin + (umax - umin) * dmath.pow(rng.range(0, 1), 1.6);
      const q = kit.surface(id, u, rng.range(-aboral, aboral));
      // Sizes vary a lot, as on the animal: a few big cirri among many small bumps.
      const s = size * rng.range(0.4, 1.1) * (rng.next() < 0.12 ? 1.7 : 1);
      here.push(tinted(stamp(cone, q.p, q.n, s, rng.range(0, 6)), papillaColour(q.p)));
    }
    if (here.length > 0) out.push(kit.bindPieces(merge(here), [id]));
  };
  scatter('mantle', 300, 0.08, 0.9, 0.0042);
  // The head as studded as the mantle round it (40 left it a bare band under the eyes).
  scatter('head', 110, 0.1, 0.9, 0.0034);
  // Papillae ride the aboral face of the arms, thinning out toward the tips.
  for (const id of ARM_IDS) scatter(id, 44, 0.02, 0.62, 0.0024, 0.9);
  return merge(out);
}

/** A sphere that keeps a clean horizontal band of latitude rings, poles on its look axis. */
function eyeball(segments: number, rings: number, iris: Vec3): Mesh {
  const b = new MeshBuilder();
  const rim: number[][] = [];
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) * Math.PI;
    const row: number[] = [];
    for (let j = 0; j <= segments; j++) {
      const t = (j / segments) * Math.PI * 2;
      const n: Vec3 = [dmath.sin(a) * dmath.cos(t), dmath.sin(a) * dmath.sin(t), dmath.cos(a)];
      const iriss = Math.min(1, a / 0.95);
      const c = v.lerp(
        v.lerp(iris, hex('#7a5c2a'), iriss * iriss),
        hex('#1c120e'),
        iriss * iriss * (iriss * iriss),
      );
      row.push(b.vertex({ p: n, n, uv: [0, 0], color: c }));
    }
    rim.push(row);
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segments; j++) {
      const [p, q] = [rim[i] ?? [], rim[i + 1] ?? []];
      if (i > 0) b.tri(p[j] ?? 0, q[j + 1] ?? 0, p[j + 1] ?? 0);
      if (i < rings - 1) b.tri(p[j] ?? 0, q[j] ?? 0, q[j + 1] ?? 0);
    }
  return b.build();
}

/** The horizontal slit pupil: a dark lens-shaped patch lying just on the cornea, local XY plane. */
function slitPupil(segments: number): Mesh {
  const b = new MeshBuilder();
  const black: Vec3 = [0.008, 0.007, 0.009];
  const n: Vec3 = [0, 0, 1];
  // Concentric rings, so the patch follows the curve of the cornea instead of cutting through it.
  const onCornea = (x: number, y: number): Vec3 => [
    x,
    y,
    Math.sqrt(Math.max(0, 1.05 - x * x - y * y)),
  ];
  const c = b.vertex({ p: onCornea(0, 0), n, uv: [0, 0], color: black });
  const rings = [0.35, 0.7, 1].map((k) =>
    Array.from({ length: segments + 1 }, (_, i) => {
      const t = (i / segments) * Math.PI * 2;
      // A rounded bar: wide along X, narrow along Y.
      const x = 0.7 * k * Math.sign(dmath.cos(t)) * dmath.pow(Math.abs(dmath.cos(t)), 0.6);
      const y = 0.2 * k * Math.sign(dmath.sin(t)) * dmath.pow(Math.abs(dmath.sin(t)), 0.75);
      return b.vertex({ p: onCornea(x, y), n, uv: [0, 0], color: black });
    }),
  );
  const first = rings[0] ?? [];
  for (let i = 0; i < segments; i++) b.tri(c, first[i] ?? 0, first[i + 1] ?? 0);
  rings.slice(1).forEach((row, r) => {
    const inner = rings[r] ?? [];
    for (let i = 0; i < segments; i++) {
      b.tri(inner[i] ?? 0, row[i] ?? 0, row[i + 1] ?? 0);
      b.tri(inner[i] ?? 0, row[i + 1] ?? 0, inner[i + 1] ?? 0);
    }
  });
  return b.build();
}

/** A soft lid ring round the eye: skin colour, seated on the head. */
const lidRing = (segments: number, color: Vec3): Mesh =>
  lathe({
    profile: [
      [1.2, -0.6],
      [1.16, -0.2],
      [1.04, 0.14],
      [0.9, 0.3],
      [0.8, 0.34],
    ],
    segments,
    color,
  });

export const EYE_RADIUS = 0.0235;

/** Eye centre, on the side of the head and a little toward the crown from the neck. */
export function eyeFrame(side: 1 | -1): { at: Vec3; look: Vec3 } {
  const mid = v.lerp(CROWN, NECK, 0.52);
  const look = v.norm([0.34, side * 0.86, 0.38]);
  const lift = v.mul(AXIS, 0.008);
  return { at: v.add(v.add(mid, lift), v.mul(look, 0.0635)), look };
}

function eyes(kit: Kit, lod: number): Mesh {
  const iris = hex('#c9a24a');
  const skin = hex('#6a3d2c');
  const [seg, rings, lidSeg] = [
    [36, 22, 28],
    [18, 10, 14],
    [9, 5, 7],
  ][lod] ?? [9, 5, 7];
  const ball = eyeball(seg ?? 9, rings ?? 5, iris);
  const pupil = slitPupil(lod === 0 ? 28 : 12);
  const lid = lidRing(lidSeg ?? 7, skin);
  const parts: Mesh[] = [];
  for (const side of [1, -1] as const) {
    const { at, look } = eyeFrame(side);
    // Spin the local frame so the slit's long axis lies level in the world.
    const level = v.norm(v.cross([0, 0, 1], look));
    const ref: Vec3 = Math.abs(look[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const x0 = v.norm(v.cross(ref, look));
    const y0 = v.cross(look, x0);
    const spin = dmath.atan2(v.dot(level, y0), v.dot(level, x0));
    parts.push(stamp(ball, at, look, EYE_RADIUS));
    parts.push(stamp(pupil, at, look, EYE_RADIUS, spin));
    parts.push(stamp(lid, at, look, EYE_RADIUS));
  }
  return kit.bindBone(merge(parts), 'head_0');
}

export function octopusDetail(ctx: BuildContext, kit: Kit): void {
  ctx.part('web', web(kit, ctx.lod), { paint: 'skin' });
  ctx.part('eyes', eyes(kit, ctx.lod));
  const s = suckers(kit, ctx.lod);
  if (s) ctx.part('suckers', s, { paint: 'skin' });
  const p = papillae(kit, ctx);
  if (p) ctx.part('papillae', p, { paint: 'skin' });
}
