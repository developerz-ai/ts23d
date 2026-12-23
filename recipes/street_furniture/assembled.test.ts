// The four assets as they stand, at all three LODs. An engine culls the backs of faces, so from
// wherever a passer-by looks the nearest surface must show him its front: `backsSeen` finds castings
// turned inside out and holes that look into one. A slit with only sky behind it shows no back at all:
// rays through the axis and through every joint (`throughJoint`) find those.

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  dmath,
  type Lod,
  type Mesh,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { connectionReport } from '@developerz.ai/ts23d/qa';
import { compiled } from '@developerz.ai/ts23d/testing';
import { basket } from './basket.ts';
import { BAND_R, BAND_Z, BIN } from './bin-parts.ts';
import { IN, rows } from './inches.ts';
import { CAP, DOME, FINIAL, SHAFT } from './lamp-profiles.ts';
import * as street from './street_furniture.ts';

const LODS: readonly Lod[] = [0, 1, 2];
/** Bearings and elevations, degrees: across the street, from a window, from right under the lamp. */
const VIEWS: readonly (readonly [number, number])[] = [-50, -15, 4, 30, 62].flatMap((el, i) =>
  [11, 101, 158, 217, 331].map((az) => [az + 3 * i, el] as const),
);
const PIXEL = 0.002;
/** Decals: letters lie on a surface and have no back of their own. */
const DECALS = ['main_size', 'lettering'];
/** Pixels along a silhouette, where a front and a back share the sample: 1.6 cm² of a whole asset.
 *  Finer slits than that are the business of `throughJoint`. */
const STRAY = 40;

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const vertex = (a: ArrayLike<number>, i: number): Vec3 => [
  a[i * 3] ?? 0,
  a[i * 3 + 1] ?? 0,
  a[i * 3 + 2] ?? 0,
];

/** Where the row `y` enters and leaves a triangle. */
function crossing(t: readonly Vec3[], y: number): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  t.forEach((a, k) => {
    const b = t[(k + 1) % 3] ?? a;
    if ((y < a[1] && y < b[1]) || (y > a[1] && y > b[1])) return;
    const f = a[1] === b[1] ? 0 : (y - a[1]) / (b[1] - a[1]);
    const x = a[0] + (b[0] - a[0]) * f;
    lo = Math.min(lo, x, a[1] === b[1] ? b[0] : x);
    hi = Math.max(hi, x, a[1] === b[1] ? b[0] : x);
  });
  return [lo, hi];
}

/** Pixels per part whose nearest surface is seen from behind, in one orthographic view. */
function backsSeen(asset: CompiledAsset, az: number, el: number): Map<string, number> {
  const [a, e] = [(az * Math.PI) / 180, (el * Math.PI) / 180];
  const [ca, sa, ce, se] = [dmath.cos(a), dmath.sin(a), dmath.cos(e), dmath.sin(e)];
  const right: Vec3 = [-sa, ca, 0];
  const up: Vec3 = [-ca * se, -sa * se, ce];
  const eye: Vec3 = [ca * ce, sa * ce, se];
  // A cutout sheet is drawn from both sides and seen through: it has no back and hides none.
  const solid = [...worldMeshes(asset.parts)].filter(
    ([name]) => asset.parts.find((p) => p.name === name)?.surface !== 'cutout',
  );
  // Screen x, y in pixels and depth toward the eye, for every vertex of every part.
  const parts = solid.map(([name, mesh]) => ({
    name,
    mesh,
    decal: DECALS.includes(name),
    seen: Array.from({ length: mesh.positions.length / 3 }, (_, i): Vec3 => {
      const p = vertex(mesh.positions, i);
      return [dot(p, right) / PIXEL, dot(p, up) / PIXEL, dot(p, eye)];
    }),
  }));
  const all = parts.flatMap((p) => p.seen);
  const span = (k: 0 | 1): [number, number] => {
    const [lo, hi] = all.reduce(
      (m, v) => [Math.min(m[0], v[k]), Math.max(m[1], v[k])],
      [Infinity, -Infinity],
    );
    return [Math.floor(lo), Math.ceil(hi) - Math.floor(lo) + 1];
  };
  const [[left, wide], [low, high]] = [span(0), span(1)];
  const depths = new Float32Array(wide * high).fill(-Infinity);
  /** 1 + index of the part whose back is the nearest surface, 0 for a front or the sky. */
  const backs = new Uint8Array(wide * high);
  parts.forEach(({ mesh, decal, seen }, part) => {
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => seen[mesh.indices[t + k] ?? 0]);
      if (!p || !q || !r) continue;
      const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
      if (Math.abs(area) < 1e-9) continue;
      const [y0, y1] = [Math.ceil(Math.min(p[1], q[1], r[1])), Math.max(p[1], q[1], r[1])];
      for (let y = y0; y <= y1; y++) {
        const [x0, x1] = crossing([p, q, r], y);
        for (let x = Math.ceil(x0); x <= x1; x++) {
          const u = ((q[0] - x) * (r[1] - y) - (r[0] - x) * (q[1] - y)) / area;
          const v = ((r[0] - x) * (p[1] - y) - (p[0] - x) * (r[1] - y)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const depth = u * p[2] + v * q[2] + (1 - u - v) * r[2];
          const i = (y - low) * wide + x - left;
          if (depth <= (depths[i] ?? 0) + 1e-6) continue;
          depths[i] = depth;
          // From below, the pavement hides whatever stands lower than a man looks up from.
          const shown = el > 0 || up[2] * y * PIXEL + eye[2] * depth > 1.7;
          backs[i] = area < 0 && !decal && shown ? part + 1 : 0;
        }
      }
    }
  });
  const out = new Map<string, number>();
  for (const b of backs) {
    const name = parts[b - 1]?.name;
    if (name) out.set(name, (out.get(name) ?? 0) + 1);
  }
  return out;
}

describe.each(Object.values(street).map((a) => [a.name, a] as const))('%s, assembled', (_, a) => {
  it.each(LODS.map((lod) => [lod] as const))('shows no back at LOD%i', (lod) => {
    const asset = compiled(a, lod);
    const open: string[] = [];
    for (const [az, el] of VIEWS)
      for (const [part, px] of backsSeen(asset, az, el))
        if (px > STRAY) open.push(`${part}: ${px} px from ${az}°/${el}°`);
    expect(open).toEqual([]);
  });

  // The `connections` gate reads LOD0 only; a coarser ring can leave a neighbour's surface.
  it.each(LODS.map((lod) => [lod] as const))('leaves no piece hovering at LOD%i', (lod) => {
    const loose = connectionReport(compiled(a, lod)).issues.filter((i) => i.severity === 'error');
    expect(loose.map((i) => i.message)).toEqual([]);
  });
});

type Face = readonly Vec3[];
const facesOf = (m: Mesh): Face[] =>
  Array.from({ length: m.indices.length / 3 }, (_, t) =>
    [0, 1, 2].map((k) => vertex(m.positions, m.indices[t * 3 + k] ?? 0)),
  );

/** First surface on the line through `aim` as an eye out along `way` sees it: how far beyond `aim`
 *  toward the eye it lies (-Infinity: none), and whether it shows its front. */
function firstHit(faces: readonly Face[], aim: Vec3, way: Vec3): { depth: number; front: boolean } {
  let [depth, front] = [-Infinity, false];
  for (const [p, q, t] of faces) {
    if (!p || !q || !t) continue;
    const [u, v] = [minus(q, p), minus(t, p)];
    const n = cross(u, v);
    const facing = dot(n, way);
    if (Math.abs(facing) < 1e-12) continue;
    const d = dot(n, minus(p, aim)) / facing;
    if (d <= depth) continue;
    const w = minus([aim[0] + way[0] * d, aim[1] + way[1] * d, aim[2] + way[2] * d], p);
    const [uu, uv, vv, wu, wv] = [dot(u, u), dot(u, v), dot(v, v), dot(w, u), dot(w, v)];
    const area = uu * vv - uv * uv;
    const [a, b] = [(wu * vv - wv * uv) / area, (wv * uu - wu * uv) / area];
    if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue;
    [depth, front] = [d, facing > 0];
  }
  return { depth, front };
}

/** Bearings, degrees, at which a ray aimed through the ring (`r`, `z`) meets a back or nothing first. */
function throughJoint(asset: CompiledAsset, r: number, z: number): number[] {
  const near = [...worldMeshes(asset.parts).values()]
    .flatMap(facesOf)
    .filter((f) => f.some((p) => p[2] > z - 0.3) && f.some((p) => p[2] < z + 0.3));
  const open: number[] = [];
  for (let b = 0.7; b < 360; b += 5)
    for (const el of [-35, -12, 35])
      for (let k = 0; k < 8; k++) {
        const [a, e] = [(b * Math.PI) / 180, (el * Math.PI) / 180];
        const eye: Vec3 = [dmath.cos(a) * dmath.cos(e), dmath.sin(a) * dmath.cos(e), dmath.sin(e)];
        // Eight points across the lip: a slit between two polygons lies just inside their radius.
        const lip = r * (0.999 - 0.006 * k);
        if (!firstHit(near, [lip * dmath.cos(a), lip * dmath.sin(a), z], eye).front) open.push(b);
      }
  return [...new Set(open)];
}

/** Where one shell takes over from the next: radius and height, inches. */
const JOINTS: Record<string, Record<string, readonly [number, number]>> = {
  street_lamp: {
    'shaft foot': [SHAFT.r, SHAFT.z0],
    'shaft head': [SHAFT.r, SHAFT.z1],
    'cup rim': [4.5, CAP + 2.4],
    'cup wall': [4.46, CAP + 2.5],
    collar: [6.75, CAP + 17.75],
  },
  fire_hydrant: {
    'ring to barrel': [3.9, 3.35],
    'brim to dome': [4.6, 24.75],
    'crown foot': [2.5, 28.15],
    'dome to crown': [2.38, 28.3],
    'crown to nut': [0.8, 29.1],
  },
  litter_bin: {
    'foot to drum': [BIN.bottom / IN, 0.03 / IN],
    'drum to band': [BAND_R / IN, BAND_Z / IN],
  },
};

describe.each(
  [street.street_lamp, street.fire_hydrant, street.litter_bin].map((a) => [a.name, a] as const),
)('%s, closed', (name, a) => {
  it.each(LODS.map((lod) => [lod] as const))('lets no ray through its joints at LOD%i', (lod) => {
    const asset = compiled(a, lod);
    const open = Object.entries(JOINTS[name] ?? {}).flatMap(([joint, [r, z]]) =>
      throughJoint(asset, r * IN, z * IN).map((b) => `${joint} at ${b.toFixed(0)}°`),
    );
    expect(open).toEqual([]);
  });

  it.each(LODS.map((lod) => [lod] as const))('shows no sky through its axis at LOD%i', (lod) => {
    const asset = compiled(a, lod);
    const faces = [...worldMeshes(asset.parts).values()].flatMap(facesOf);
    const spans = faces.map((f): [number, number] => {
      const zs = f.map((p) => p[2]);
      return [Math.min(...zs), Math.max(...zs)];
    });
    const top = Math.max(...spans.map((s) => s[1]));
    const open: string[] = [];
    for (let z = 0.0013; z < top - 0.002; z += 0.003) {
      const level = faces.filter((_, i) => {
        const [low, high] = spans[i] ?? [0, 0];
        return low <= z && z <= high;
      });
      for (const b of [7, 128, 251]) {
        const way: Vec3 = [dmath.cos((b * Math.PI) / 180), dmath.sin((b * Math.PI) / 180), 0];
        if (!firstHit(level, [0, 0, z], way).front) open.push(`${z.toFixed(3)} m at ${b}°`);
      }
    }
    expect(open).toEqual([]);
  });
});

describe('street_lamp lantern', () => {
  it('stands the whole foot of the finial inside the dome', () => {
    for (const lod of LODS) {
      // It stands on the dome's last slope, whose sides are nearest the axis at the coarsest eight.
      const [lo = [0, 0], hi = [0, 0]] = rows(DOME, lod).slice(-2);
      const [r, z] = rows(FINIAL, lod)[0] ?? [Infinity, Infinity];
      expect(z).toBeWithin(lo[1], hi[1]);
      const wide = lo[0] + ((hi[0] - lo[0]) * (z - lo[1])) / (hi[1] - lo[1]);
      expect(wide * dmath.cos(Math.PI / 8)).toBeGreaterThan(r);
    }
  });

  it('shades every face by its own plane, the ends of the ribs too', () => {
    for (const lod of LODS) {
      const m = basket(lod, 0);
      let worst = 1;
      facesOf(m).forEach(([p, q, r], t) => {
        if (!p || !q || !r) return;
        const n = cross(minus(q, p), minus(r, p));
        const lit = [0, 1, 2].map((k) => dot(n, vertex(m.normals, m.indices[t * 3 + k] ?? 0)));
        worst = Math.min(worst, Math.min(...lit) / dmath.hypot(n[0], n[1], n[2]));
      });
      // A bend shares its normals between two runs, up to 61° off either; an end has its own.
      expect(worst).toBeGreaterThan(0.45);
    }
  });

  it.each(LODS.map((lod) => [lod] as const))(
    'springs all eight ribs from the cup at LOD%i',
    (lod) => {
      const parts = compiled(street.street_lamp, lod).parts;
      const key = (p: Vec3): string => p.map((v) => Math.round(v * 1e5)).join();
      const ribs = basket(lod, CAP * IN);
      const mine = new Set(facesOf(ribs).flat().map(key));
      const iron = parts
        .filter((p) => p.name === 'post' || p.name === 'lantern')
        .flatMap((p) => (p.mesh ? facesOf(p.mesh) : []))
        .filter((f) => !f.every((p) => mine.has(key(p))));
      // The inner corners of the ribs' feet, two to each foot: they must lie inside the casting.
      const feet = facesOf(ribs)
        .flat()
        .filter((p) => p[2] < (CAP + 3.4) * IN && dmath.hypot(p[0], p[1]) < 4.5 * IN);
      expect(new Set(feet.map(key)).size).toBeGreaterThanOrEqual(12);
      for (const p of feet) {
        const r = dmath.hypot(p[0], p[1]);
        expect(firstHit(iron, p, [p[0] / r, p[1] / r, 0]).depth).toBeGreaterThan(0);
      }
    },
  );
});
