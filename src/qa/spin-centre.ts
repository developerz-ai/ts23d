// Gate `spin-centre`: a wheel turns about its own centre. When the mesh and the pivot were placed
// by two sums that disagree by a little, the wheel wobbles in the engine, and at rest nothing
// shows. Judged only for a spinner that is round seen along its axis (a crank or a propeller blade
// has no centre to miss), and only when it misses by a little: a cam or an eccentric stands far
// off its shaft, and is meant to. All that turns is judged as one wheel, and each round mesh of it
// alone: the outline of the whole is the biggest wheel's, and a small one hides in it. The pivot is
// the culprit only when all of them miss it by the same.

import {
  type CompiledAsset,
  dmath,
  type Mesh,
  merge,
  type Part,
  type Vec3,
  worldMeshes,
  worldTransforms,
} from '../core/index.ts';
import type { Finding, Gate } from './types.ts';

/** Directions the outline is measured in. */
const AROUND = 24;
/** An outline whose radius varies by less than this share is round: 16 segments and up. */
const ROUND = 0.02;
/** Misses judged, as a share of the radius: below, nobody sees it; above, it is an eccentric. */
const OFF_MIN = 0.02;
const OFF_MAX = 0.15;

/** Two unit vectors square to `axis` and to each other. */
function acrossOf(axis: Vec3): readonly [Vec3, Vec3] {
  const [x, y, z] = axis;
  const l = dmath.hypot(x, y) > 0.1 * Math.abs(z) ? dmath.hypot(x, y) : 0;
  const u: Vec3 = l > 0 ? [-y / l, x / l, 0] : [1, 0, 0];
  const w: Vec3 = [y * u[2] - z * u[1], z * u[0] - x * u[2], x * u[1] - y * u[0]];
  const n = dmath.hypot(w[0], w[1], w[2]);
  const v: Vec3 = [w[0] / n, w[1] / n, w[2] / n];
  // Square `u` to the axis too when it was only near it.
  return [[v[1] * z - v[2] * y, v[2] * x - v[0] * z, v[0] * y - v[1] * x], v];
}

/** Centre and radius of a round outline of `P` seen along `axis`, from `at`; null if not round. */
function outline(P: Float32Array, at: Vec3, axis: Vec3): { centre: Vec3; radius: number } | null {
  const [u, v] = acrossOf(axis);
  const n = P.length / 3;
  // Every point in the plane across the axis.
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const dx = (P[i * 3] ?? 0) - at[0];
    const dy = (P[i * 3 + 1] ?? 0) - at[1];
    const dz = (P[i * 3 + 2] ?? 0) - at[2];
    x[i] = dx * u[0] + dy * u[1] + dz * u[2];
    y[i] = dx * v[0] + dy * v[1] + dz * v[2];
  }
  const dirs = Array.from({ length: AROUND }, (_, i) => {
    const a = (i / AROUND) * 2 * Math.PI;
    return [dmath.cos(a), dmath.sin(a)] as const;
  });
  // How far the points go along each direction and, in the same pass, along the opposite one.
  const reach = new Float64Array(AROUND);
  for (const [i, [c, s]] of dirs.slice(0, AROUND / 2).entries()) {
    let far = -Infinity;
    let back = Infinity;
    for (let k = 0; k < n; k++) {
      const d = c * (x[k] ?? 0) + s * (y[k] ?? 0);
      if (d > far) far = d;
      if (d < back) back = d;
    }
    reach[i] = far;
    reach[i + AROUND / 2] = -back;
  }
  // The reach of a circle is its radius plus the centre along the direction: the first harmonic.
  let cu = 0;
  let cv = 0;
  dirs.forEach(([c, s], i) => {
    cu += ((reach[i] ?? 0) * c * 2) / AROUND;
    cv += ((reach[i] ?? 0) * s * 2) / AROUND;
  });
  const radii = dirs.map(([c, s], i) => (reach[i] ?? 0) - cu * c - cv * s);
  const radius = Math.max(...radii);
  if (!(radius > 0) || Math.min(...radii) < radius * (1 - ROUND)) return null;
  return {
    centre: [u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv, u[2] * cu + v[2] * cv],
    radius,
  };
}

/** The parts that hang on each, and each part's place in the list. */
interface Tree {
  readonly under: ReadonlyMap<string, readonly Part[]>;
  readonly place: ReadonlyMap<string, number>;
}

function treeOf(parts: readonly Part[]): Tree {
  const under = new Map<string, Part[]>();
  for (const p of parts) {
    const list = under.get(p.parent ?? '');
    if (list) list.push(p);
    else under.set(p.parent ?? '', [p]);
  }
  return { under, place: new Map(parts.map((p, i) => [p.name, i])) };
}

/** The spinner and what turns with it, but not what has a motion of its own: a planet gear turns
 *  about its own centre, and is judged there. In the order of the parts. */
function turning({ under, place }: Tree, root: Part): Part[] {
  const out = [root];
  // (One by one: a part may have more children than a call takes arguments.)
  for (const p of out) for (const q of under.get(p.name) ?? []) if (!q.motion) out.push(q);
  return out.sort((a, b) => (place.get(a.name) ?? 0) - (place.get(b.name) ?? 0));
}

/** A round mesh: where its centre stands from the axis. */
interface Round {
  readonly by: Vec3;
  readonly off: number;
  readonly radius: number;
}

function roundOf(m: Mesh, at: Vec3, axis: Vec3): Round | null {
  const o = m.indices.length > 0 ? outline(m.positions, at, axis) : null;
  return (
    o && { by: o.centre, off: dmath.hypot(o.centre[0], o.centre[1], o.centre[2]), radius: o.radius }
  );
}

/** It wobbles where one sees it, and is no eccentric. */
const misses = ({ off, radius }: Round): boolean =>
  off >= OFF_MIN * radius && off <= OFF_MAX * radius;

/** Both stand off the axis by the same, as far as one sees on the smaller. */
const alike = (a: Round, b: Round): boolean =>
  dmath.hypot(a.by[0] - b.by[0], a.by[1] - b.by[1], a.by[2] - b.by[2]) <
  OFF_MIN * Math.min(a.radius, b.radius);

/** What is left of `a`'s way once it has gone `b`'s. */
const less = (a: Round, b: Round): Round => ({
  ...a,
  by: [a.by[0] - b.by[0], a.by[1] - b.by[1], a.by[2] - b.by[2]],
});

/** `by`, or the way back, in the axes of a frame turned by `yaw`: to a ten-thousandth of the radius,
 *  for a watch gear is off by hundredths of a millimetre. */
function wayIn(yaw: number, { by: [x, y, z], radius }: Round, sign: 1 | -1): string {
  const [c, s] = [dmath.cos(yaw), dmath.sin(yaw)];
  const digits = Math.min(12, Math.max(0, 4 - Math.floor(dmath.log10(radius))));
  return `[${[x * c + y * s, y * c - x * s, z].map((d) => +(sign * d).toFixed(digits) || 0).join(', ')}] m`;
}

export const spinCentre: Gate = (asset: CompiledAsset): Finding[] => {
  const spinners = asset.parts.filter((p) => p.motion?.kind === 'spin');
  if (spinners.length === 0) return [];
  const meshes = worldMeshes(asset.parts);
  const xf = worldTransforms(asset.parts);
  const tree = treeOf(asset.parts);
  const byName = new Map(asset.parts.map((q) => [q.name, q]));
  return spinners.flatMap((p): Finding[] => {
    const t = xf.get(p.name);
    if (p.motion?.kind !== 'spin' || !t) return [];
    const [x, y, z] = p.motion.axis;
    const l = dmath.hypot(x, y, z);
    if (!(l > 0)) return [];
    const c = dmath.cos(t.yaw);
    const s = dmath.sin(t.yaw);
    const axis: Vec3 = [(x * c - y * s) / l, (x * s + y * c) / l, z / l];
    const finding = (part: string, r: Round, fix: string): Finding => ({
      gate: 'spin-centre',
      code: 'T3D_QA_SPIN_CENTRE',
      part,
      message: `'${part}' is round but spins about a line ${+(r.off * 100).toPrecision(2)} cm beside its centre (${((100 * r.off) / r.radius).toFixed(0)}% of its radius): it wobbles`,
      fix: `${fix}, or build ${part === p.name ? 'the wheel' : 'it'} round its own origin and place it with \`at\``,
    });
    const drawn = turning(tree, p).flatMap((q) => {
      const mesh = meshes.get(q.name);
      return mesh ? [{ q, mesh, round: roundOf(mesh, t.origin, axis) }] : [];
    });
    const [only] = drawn;
    if (!only) return [];
    const whole =
      drawn.length === 1 ? only.round : roundOf(merge(drawn.map((d) => d.mesh)), t.origin, axis);
    const rounds = drawn.flatMap(({ q, round }) => (round ? [{ q, round }] : []));
    const off = rounds.filter(({ round }) => misses(round));
    // The pivot, when no wheel on it says otherwise. A spinner has no yaw of its own (scene.ts): the
    // way is the same in the axes its `at` and its mesh are written in.
    if (whole && misses(whole) && rounds.every((r) => alike(r.round, whole)))
      return [
        finding(
          p.name,
          whole,
          `move the pivot of '${p.name}' by ${wayIn(t.yaw, whole, 1)}, and its mesh and all that hangs on it back by as much`,
        ),
      ];
    if (whole && misses(whole) && off.length === 0) {
      // Every round mesh on it stands right: what is off is a rim in pieces, none of them round.
      const pieces = drawn.filter((d) => !d.round).map((d) => d.q);
      // One that hangs on a piece would go with the part: then the meshes alone move.
      const carry = pieces.some((q) => turning(tree, q).some((d) => rounds.some((r) => r.q === d)));
      const loose = carry
        ? pieces
        : pieces.filter((q) => !pieces.some((up) => up !== p && up.name === q.parent));
      const names = loose.map((q) =>
        carry || q === p ? `the mesh of '${q.name}'` : `'${q.name}'`,
      );
      return loose.length === 0
        ? []
        : [
            finding(
              p.name,
              whole,
              `move ${names.join(', ')} by ${wayIn(t.yaw, whole, -1)} (in the axes of '${p.name}')`,
            ),
          ];
    }
    const moved = new Map(off.flatMap(({ q, round }) => (q === p ? [] : [[q.name, round]])));
    return off.flatMap(({ q, round }): Finding[] => {
      // What hangs on a wheel that has to move goes with it: only the rest is its own to go.
      let up = q === p ? undefined : byName.get(q.parent ?? '');
      while (up && up !== p && !moved.has(up.name)) up = byName.get(up.parent ?? '');
      const carried = up && moved.get(up.name);
      if (carried && alike(round, carried)) return [];
      // The spinner's own mesh is written in its own axes, a part's `at` in those of its parent.
      const [what, frame] = q === p ? ['the mesh of ', q.name] : ['', q.parent ?? ''];
      const way = wayIn(xf.get(frame)?.yaw ?? 0, carried ? less(round, carried) : round, -1);
      const after = carried ? `, once '${up?.name}' is moved and takes it along` : '';
      return [
        finding(
          q.name,
          round,
          `move ${what}'${q.name}' by ${way} (in the axes of '${frame}')${after}`,
        ),
      ];
    });
  });
};
