// Gate `spin-centre`: a wheel turns about its own centre. When the mesh and the pivot were placed
// by two sums that disagree by a little, the wheel wobbles in the engine, and at rest nothing
// shows. Judged only for a spinner that is round seen along its axis (a crank or a propeller blade
// has no centre to miss), and only when it misses by a little: a cam or an eccentric stands far
// off its shaft, and is meant to. All that turns is judged as one wheel first, then each mesh of it
// alone: the outline of the whole is the biggest wheel's, and a small one hides in it.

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
import { subtree } from './clash.ts';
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

/** The spinner and what turns with it, but not what has a motion of its own: a planet gear turns
 *  about its own centre, and is judged there. */
function turning(parts: readonly Part[], root: string): string[] {
  const own = new Set(parts.filter((p) => p.motion && p.name !== root).map((p) => p.name));
  const out = new Set([root]);
  for (const p of parts) if (p.parent && out.has(p.parent) && !own.has(p.name)) out.add(p.name);
  return [...out];
}

/** How far the centre of a round mesh stands from the axis; null when it is not round, when nobody
 *  sees the miss, or when it is an eccentric. */
function missOf(m: Mesh, at: Vec3, axis: Vec3): { by: Vec3; off: number; radius: number } | null {
  if (m.indices.length === 0) return null;
  const o = outline(m.positions, at, axis);
  if (!o) return null;
  const off = dmath.hypot(o.centre[0], o.centre[1], o.centre[2]);
  if (off < OFF_MIN * o.radius || off > OFF_MAX * o.radius) return null;
  return { by: o.centre, off, radius: o.radius };
}

export const spinCentre: Gate = (asset: CompiledAsset): Finding[] => {
  const meshes = worldMeshes(asset.parts);
  const xf = worldTransforms(asset.parts);
  return asset.parts.flatMap((p): Finding[] => {
    const t = xf.get(p.name);
    if (p.motion?.kind !== 'spin' || !t) return [];
    const [x, y, z] = p.motion.axis;
    const l = dmath.hypot(x, y, z);
    if (!(l > 0)) return [];
    const c = dmath.cos(t.yaw);
    const s = dmath.sin(t.yaw);
    const axis: Vec3 = [(x * c - y * s) / l, (x * s + y * c) / l, z / l];
    const finding = (part: string, m: Mesh): Finding[] => {
      const miss = missOf(m, t.origin, axis);
      if (!miss) return [];
      const { by, off, radius } = miss;
      // In the axes the spinner and its mesh are written in: it has no yaw of its own.
      const own = [by[0] * c + by[1] * s, by[1] * c - by[0] * s, by[2]];
      // To a ten-thousandth of the radius: a watch gear is off by hundredths of a millimetre.
      const digits = Math.min(12, Math.max(0, 4 - Math.floor(dmath.log10(radius))));
      const way = (sign: 1 | -1): string =>
        `[${own.map((d) => +(sign * d).toFixed(digits) || 0).join(', ')}] m`;
      return [
        {
          gate: 'spin-centre',
          code: 'T3D_QA_SPIN_CENTRE',
          part,
          message: `'${part}' is round but spins about a line ${+(off * 100).toPrecision(2)} cm beside its centre (${((100 * off) / radius).toFixed(0)}% of its radius): it wobbles`,
          fix:
            part === p.name
              ? `move the pivot of '${part}' by ${way(1)}, and its mesh and all that hangs on it back by as much, or build the wheel round its own origin and place it with \`at\``
              : `move '${part}' by ${way(-1)} (in the axes of '${p.name}', which it turns with), or build it round its own origin and place it with \`at\``,
        },
      ];
    };
    const under = [...subtree(asset.parts, p.name)].flatMap((n) => meshes.get(n) ?? []);
    const whole = finding(p.name, merge(under));
    // One mesh is the whole of it.
    if (whole.length > 0 || under.length < 2) return whole;
    return turning(asset.parts, p.name).flatMap((n) => {
      const m = meshes.get(n);
      return m ? finding(n, m) : [];
    });
  });
};
