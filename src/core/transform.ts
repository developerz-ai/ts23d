// Affine transforms on meshes (normals by the inverse transpose): place a sub-mesh anywhere at any orientation, then merge. This is
// how detail is authored — build a rivet/hatch/bracket once in local space, place it N times.

import * as dmath from './dmath.ts';
import { Ts23dError } from './errors.ts';
import { checkMeshInput, type Mesh } from './mesh.ts';
import { checkKeys, type Keys } from './suggest.ts';
import { checkPoint, checkRadians, show } from './units-check.ts';
import type { Vec3 } from './vec.ts';

/** Row-major 3×3 rotation(·scale) + translation. */
export interface Affine {
  readonly m: readonly [number, number, number, number, number, number, number, number, number];
  readonly t: Vec3;
}

/** Where a mesh goes: scaled, then rolled, pitched and yawed about its own origin, then moved. */
export interface Placement {
  /** Metres; default [0, 0, 0]. */
  readonly at?: Vec3;
  /** Radians about Z, counter-clockwise seen from above: +X turns towards +Y. */
  readonly yaw?: number;
  /** Radians about Y: a positive pitch tips +X down. */
  readonly pitch?: number;
  /** Radians about X: a positive roll lifts +Y. */
  readonly roll?: number;
  /** One factor, or one per axis; default 1. A negative one mirrors (winding stays right). */
  readonly scale?: number | Vec3;
}

const KEYS: Keys<Placement> = { at: true, yaw: true, pitch: true, roll: true, scale: true };
const MEANT = {
  position: 'at',
  pos: 'at',
  offset: 'at',
  translate: 'at',
  translation: 'at',
  rotate: 'turn it with yaw (about Z), pitch (about Y) and roll (about X), in radians',
  rotation: 'turn it with yaw (about Z), pitch (about Y) and roll (about X), in radians',
  x: 'at',
  size: 'scale',
};

function checkPlacement(p: Placement): void {
  if (typeof p !== 'object' || p === null || Array.isArray(p))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `a placement is an object, got ${show(p)}`,
      fix: 'write place(mesh, { at: [0, 0, 1], yaw: Math.PI / 2 })',
    });
  checkKeys('a placement', p, KEYS, MEANT);
  if (p.at !== undefined) checkPoint('placement at', p.at, 'at: [x, y, z] in metres');
  for (const k of ['yaw', 'pitch', 'roll'] as const)
    if (p[k] !== undefined) checkRadians(`placement ${k}`, p[k]);
  const s: unknown = p.scale;
  if (s === undefined) return;
  const all: readonly unknown[] = Array.isArray(s) ? s : [s, s, s];
  if (all.length !== 3 || !all.every((v) => typeof v === 'number' && Number.isFinite(v) && v !== 0))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `placement scale is ${show(s)}, which flattens or loses the mesh`,
      fix: 'give one factor or three, none of them 0: scale: 2, or scale: [1, 1, 0.5]',
    });
}

export function affine(p: Placement): Affine {
  checkPlacement(p);
  const [cy, sy] = [dmath.cos(p.yaw ?? 0), dmath.sin(p.yaw ?? 0)];
  const [cp, sp] = [dmath.cos(p.pitch ?? 0), dmath.sin(p.pitch ?? 0)];
  const [cr, sr] = [dmath.cos(p.roll ?? 0), dmath.sin(p.roll ?? 0)];
  const [kx, ky, kz]: Vec3 =
    typeof p.scale === 'number' ? [p.scale, p.scale, p.scale] : (p.scale ?? [1, 1, 1]);
  // R = Rz(yaw) · Ry(pitch) · Rx(roll), columns scaled by (kx, ky, kz).
  return {
    m: [
      cy * cp * kx,
      (cy * sp * sr - sy * cr) * ky,
      (cy * sp * cr + sy * sr) * kz,
      sy * cp * kx,
      (sy * sp * sr + cy * cr) * ky,
      (sy * sp * cr - cy * sr) * kz,
      -sp * kx,
      cp * sr * ky,
      cp * cr * kz,
    ],
    t: p.at ?? [0, 0, 0],
  };
}

/** A basis from an explicit frame: local X→u, Y→v, Z→w (all world vectors). */
export const frame = (u: Vec3, v: Vec3, w: Vec3, at: Vec3 = [0, 0, 0]): Affine => ({
  m: [u[0], v[0], w[0], u[1], v[1], w[1], u[2], v[2], w[2]],
  t: at,
});

/**
 * The matrix that carries normals: M itself when M is a rotation times a uniform scale (exact,
 * and the historical bytes), else sign(det)·cof(M) = |det|·M⁻ᵀ (the inverse transpose without an
 * inversion, still pointing outward through a mirror). Normalised per vertex either way.
 */
export function normalMatrix(m: Affine['m']): Affine['m'] {
  const c0 = m[0] * m[0] + m[3] * m[3] + m[6] * m[6];
  const c1 = m[1] * m[1] + m[4] * m[4] + m[7] * m[7];
  const c2 = m[2] * m[2] + m[5] * m[5] + m[8] * m[8];
  const d01 = m[0] * m[1] + m[3] * m[4] + m[6] * m[7];
  const d02 = m[0] * m[2] + m[3] * m[5] + m[6] * m[8];
  const d12 = m[1] * m[2] + m[4] * m[5] + m[7] * m[8];
  const tol = 1e-9 * Math.max(c0, c1, c2);
  const similar =
    Math.abs(c0 - c1) <= tol &&
    Math.abs(c0 - c2) <= tol &&
    Math.abs(d01) <= tol &&
    Math.abs(d02) <= tol &&
    Math.abs(d12) <= tol;
  if (similar) return m;
  const s = determinant(m) < 0 ? -1 : 1;
  return [
    s * (m[4] * m[8] - m[5] * m[7]),
    s * (m[5] * m[6] - m[3] * m[8]),
    s * (m[3] * m[7] - m[4] * m[6]),
    s * (m[2] * m[7] - m[1] * m[8]),
    s * (m[0] * m[8] - m[2] * m[6]),
    s * (m[1] * m[6] - m[0] * m[7]),
    s * (m[1] * m[5] - m[2] * m[4]),
    s * (m[2] * m[3] - m[0] * m[5]),
    s * (m[0] * m[4] - m[1] * m[3]),
  ];
}

const determinant = (m: Affine['m']): number =>
  m[0] * (m[4] * m[8] - m[5] * m[7]) -
  m[1] * (m[3] * m[8] - m[5] * m[6]) +
  m[2] * (m[3] * m[7] - m[4] * m[6]);

/** A copy of the mesh through `a`: normals by the inverse transpose, winding kept in a mirror. */
export function applyAffine(mesh: Mesh, a: Affine): Mesh {
  checkMeshInput('place', mesh);
  const { m, t } = a;
  const k = normalMatrix(m);
  const positions = new Float32Array(mesh.positions.length);
  const normals = new Float32Array(mesh.normals.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = mesh.positions[i] ?? 0;
    const y = mesh.positions[i + 1] ?? 0;
    const z = mesh.positions[i + 2] ?? 0;
    positions[i] = m[0] * x + m[1] * y + m[2] * z + t[0];
    positions[i + 1] = m[3] * x + m[4] * y + m[5] * z + t[1];
    positions[i + 2] = m[6] * x + m[7] * y + m[8] * z + t[2];
    const nx = mesh.normals[i] ?? 0;
    const ny = mesh.normals[i + 1] ?? 0;
    const nz = mesh.normals[i + 2] ?? 0;
    const rx = k[0] * nx + k[1] * ny + k[2] * nz;
    const ry = k[3] * nx + k[4] * ny + k[5] * nz;
    const rz = k[6] * nx + k[7] * ny + k[8] * nz;
    const l = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
    normals[i] = rx / l;
    normals[i + 1] = ry / l;
    normals[i + 2] = rz / l;
  }
  // Morph deltas are displacements: they turn and scale with the mesh but do not translate.
  const morphs = mesh.morphs?.map((target) => {
    const d = new Float32Array(target.positions.length);
    for (let i = 0; i < d.length; i += 3) {
      const x = target.positions[i] ?? 0;
      const y = target.positions[i + 1] ?? 0;
      const z = target.positions[i + 2] ?? 0;
      d[i] = m[0] * x + m[1] * y + m[2] * z;
      d[i + 1] = m[3] * x + m[4] * y + m[5] * z;
      d[i + 2] = m[6] * x + m[7] * y + m[8] * z;
    }
    return { ...target, positions: d };
  });
  const moved = { ...mesh, positions, normals, ...(morphs ? { morphs } : {}) };
  // A mirror (det < 0) turns counter-clockwise triangles clockwise: flip each one back, or
  // engines cull the outside and draw the inside.
  if (determinant(m) >= 0) return moved;
  const indices = mesh.indices.slice();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const b = indices[t + 1] ?? 0;
    indices[t + 1] = indices[t + 2] ?? 0;
    indices[t + 2] = b;
  }
  return { ...moved, indices };
}

/**
 * A copy of `mesh` placed by `p`; the input stays as it is. Build a bolt once, place it N times,
 * `merge` the copies: `merge(spots.map((at) => place(bolt, { at })))`.
 */
export const place = (mesh: Mesh, p: Placement): Mesh => applyAffine(mesh, affine(p));
