// Gate `spin-centre`: a wheel turns about its own centre. When the mesh and the pivot were placed
// by two sums that disagree by a little, the wheel wobbles in the engine, and at rest nothing
// shows. Judged only for a spinner that is round seen along its axis (a crank or a propeller blade
// has no centre to miss), and only when it misses by a little: a cam or an eccentric stands far
// off its shaft, and is meant to.

import {
  type CompiledAsset,
  dmath,
  merge,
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
  const dirs = Array.from({ length: AROUND }, (_, i) => {
    const a = (i / AROUND) * 2 * Math.PI;
    return [dmath.cos(a), dmath.sin(a)] as const;
  });
  const reach = dirs.map(([c, s]) => {
    const [dx, dy, dz] = [0, 1, 2].map((k) => c * (u[k] ?? 0) + s * (v[k] ?? 0));
    let far = -Infinity;
    for (let i = 0; i < P.length; i += 3)
      far = Math.max(
        far,
        ((P[i] ?? 0) - at[0]) * (dx ?? 0) +
          ((P[i + 1] ?? 0) - at[1]) * (dy ?? 0) +
          ((P[i + 2] ?? 0) - at[2]) * (dz ?? 0),
      );
    return far;
  });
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

export const spinCentre: Gate = (asset: CompiledAsset): Finding[] => {
  const meshes = worldMeshes(asset.parts);
  const xf = worldTransforms(asset.parts);
  return asset.parts.flatMap((p): Finding[] => {
    const t = xf.get(p.name);
    if (p.motion?.kind !== 'spin' || !t) return [];
    const body = merge([...subtree(asset.parts, p.name)].flatMap((n) => meshes.get(n) ?? []));
    const [x, y, z] = p.motion.axis;
    const l = dmath.hypot(x, y, z);
    if (body.indices.length === 0 || !(l > 0)) return [];
    const c = dmath.cos(t.yaw);
    const s = dmath.sin(t.yaw);
    const o = outline(body.positions, t.origin, [(x * c - y * s) / l, (x * s + y * c) / l, z / l]);
    if (!o) return [];
    const off = dmath.hypot(o.centre[0], o.centre[1], o.centre[2]);
    if (off < OFF_MIN * o.radius || off > OFF_MAX * o.radius) return [];
    // In the axes of its parent, which `at` and the mesh are written in: a spinner has no yaw of its own.
    const [dx, dy, dz] = o.centre;
    const by = [dx * c + dy * s, dy * c - dx * s, dz];
    // To a ten-thousandth of the radius: a watch gear is off by hundredths of a millimetre.
    const digits = Math.min(12, Math.max(0, 4 - Math.floor(dmath.log10(o.radius))));
    return [
      {
        gate: 'spin-centre',
        code: 'T3D_QA_SPIN_CENTRE',
        part: p.name,
        message: `'${p.name}' is round but spins about a line ${+(off * 100).toPrecision(2)} cm beside its centre (${((100 * off) / o.radius).toFixed(0)}% of its radius): it wobbles`,
        fix: `move the pivot of '${p.name}' by [${by.map((d) => +d.toFixed(digits) || 0).join(', ')}] m and its mesh back by as much, or build the wheel round its own origin and place it with \`at\``,
      },
    ];
  });
};
