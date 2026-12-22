// Turned castings with relief round the axis: a surface of revolution whose radius is modulated by
// angle (flutes, gadroons, beads, panels), which `lathe` cannot do. Normals come from the displaced
// faces, split only where the profile creases. U runs up the profile at true metres (it repeats
// freely), V folds round the girth at whole segments, so no triangle ever spans a fold of the band.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  materialOf,
  type StripId,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

export interface TurnedOptions {
  /** [radius, height] from the bottom up (so faces point out), metres. */
  readonly profile: readonly Vec2[];
  readonly segments: number;
  readonly color: Vec3;
  readonly strip: StripId;
  /** Radius added at angle `a` (radians, 0 = +X) and profile point `i`. */
  readonly relief?: (a: number, i: number, z: number) => number;
  /** Profile turns sharper than this split the normals. Default 40°. */
  readonly creaseDeg?: number;
  /** Angle of the first vertex: puts a flute's crest or groove on a vertex. */
  readonly phase?: number;
  /** UV from (fraction round the axis, fraction up the profile), for a painted band; default:
   *  true-scale metres. */
  readonly uv?: (round: number, up: number) => readonly [number, number];
}

/** Rows of the strip kept off its padded edges, as a fraction. */
export const INSET = 0.14;
/** Metres of surface the usable rows of a strip cover. */
export const bandOf = (strip: StripId): number =>
  (materialOf(strip).recipe.scaleMetres ?? 1) * (1 - 2 * INSET);

/** Profile points that crease appear twice: the end of one smooth run and the start of the next. */
function runs(profile: readonly Vec2[], creaseDeg: number): number[] {
  const limit = dmath.cos((creaseDeg * Math.PI) / 180);
  const out: number[] = [];
  profile.forEach((p, i) => {
    out.push(i);
    const a = profile[i - 1];
    const b = profile[i + 1];
    if (!a || !b) return;
    const [ux, uz, vx, vz] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]];
    const l = dmath.hypot(ux, uz) * dmath.hypot(vx, vz);
    if (l > 0 && (ux * vx + uz * vz) / l < limit) out.push(i);
  });
  return out;
}

export function turned(o: TurnedOptions): Mesh {
  const S = o.segments;
  const rings = runs(o.profile, o.creaseDeg ?? 40);
  const rect = stripRect(o.strip);
  const du = (rect.u1 - rect.u0) / rect.metres;
  const width = Math.max(...o.profile.map((p) => p[0]));
  // Bands round the girth: whole folds, each a whole number of segments.
  const band = bandOf(o.strip);
  const per = Math.max(1, Math.round(S / Math.max(2, 2 * Math.round((Math.PI * width) / band))));
  // A slender part takes only the share of the band its girth covers, so its grain keeps true scale.
  const share = Math.min(1, ((Math.PI * 2 * width) / S) * (per / band));
  const fold = (s: number): number => {
    const x = (s / per) % 2;
    return x <= 1 ? x : 2 - x;
  };
  const run: number[] = [0];
  for (let i = 1; i < o.profile.length; i++) {
    const [a, b] = [o.profile[i - 1] ?? [0, 0], o.profile[i] ?? [0, 0]];
    run.push((run[i - 1] ?? 0) + dmath.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const pos: Vec3[] = [];
  for (const i of rings) {
    const [r = 0, z = 0] = o.profile[i] ?? [];
    for (let s = 0; s <= S; s++) {
      const a = ((s % S) / S) * Math.PI * 2 + (o.phase ?? 0);
      const q = r > 1e-6 ? r + (o.relief?.(a, i, z) ?? 0) : 0;
      pos.push([q * dmath.cos(a), q * dmath.sin(a), z]);
    }
  }
  const at = (k: number, s: number): number => k * (S + 1) + s;
  const tris: [number, number, number][] = [];
  for (let k = 0; k + 1 < rings.length; k++) {
    if (rings[k] === rings[k + 1]) continue;
    const low = (o.profile[rings[k] ?? 0]?.[0] ?? 0) <= 1e-6;
    const high = (o.profile[rings[k + 1] ?? 0]?.[0] ?? 0) <= 1e-6;
    for (let s = 0; s < S; s++) {
      if (!low) tris.push([at(k, s), at(k, s + 1), at(k + 1, s + 1)]);
      if (!high) tris.push([at(k, s), at(k + 1, s + 1), at(k + 1, s)]);
    }
  }
  const nrm = faceNormals(pos, tris);
  // The seam's two columns are one line of the surface.
  for (let k = 0; k < rings.length; k++) {
    const [a, b] = [nrm[at(k, 0)] ?? [0, 0, 1], nrm[at(k, S)] ?? [0, 0, 1]];
    const sum: Vec3 = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    nrm[at(k, 0)] = sum;
    nrm[at(k, S)] = sum;
  }
  const b = new MeshBuilder();
  pos.forEach((p, v) => {
    const n = nrm[v] ?? [0, 0, 1];
    const l = dmath.hypot(n[0], n[1], n[2]) || 1;
    const k = Math.floor(v / (S + 1));
    b.vertex({
      p,
      n: [n[0] / l, n[1] / l, n[2] / l],
      uv: o.uv
        ? o.uv((v % (S + 1)) / S, (run[rings[k] ?? 0] ?? 0) / (run[run.length - 1] || 1))
        : [
            rect.u0 + (run[rings[k] ?? 0] ?? 0) * du,
            rect.v0 + (INSET + (1 - 2 * INSET) * share * fold(v % (S + 1))) * (rect.v1 - rect.v0),
          ],
      color: o.color,
    });
  });
  for (const [x, y, z] of tris) b.tri(x, y, z);
  return mappedOnto(b.build(), o.strip);
}

/** Area-weighted normal sums per vertex (not normalised). */
export function faceNormals(
  pos: readonly Vec3[],
  tris: readonly (readonly [number, number, number])[],
): Vec3[] {
  const out = pos.map((): [number, number, number] => [0, 0, 0]);
  for (const t of tris) {
    const [a, b, c] = t.map((i) => pos[i] ?? [0, 0, 0]) as [Vec3, Vec3, Vec3];
    const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: Vec3 = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    for (const i of t) {
      const q = out[i];
      if (q) for (let k = 0; k < 3; k++) q[k] = (q[k] ?? 0) + (n[k] ?? 0);
    }
  }
  return out;
}
