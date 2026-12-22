// Flat iron castings cut from a traced outline: a web with a raised, rounded bead along its outer
// edge and round its window (the section every cast bench leg has), standing in the XZ plane and
// thick along Y. Without a bead (the far LODs) it is a plain plate. Also `wrapOnto`, which bends
// flat lettering round a drum.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  type StripId,
  stripRect,
  triangulate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { bandOf, faceNormals, INSET } from './turned.ts';

export interface PlateOptions {
  /** Outer outline, counter-clockwise in (x, z), metres. */
  readonly outline: readonly Vec2[];
  /** Openings through the plate, clockwise. */
  readonly windows?: readonly (readonly Vec2[])[];
  /** Half thickness of the web, metres. */
  readonly web: number;
  /** Half thickness at the bead and how far in from the edge it reaches; omit for a plain plate. */
  readonly bead?: { readonly half: number; readonly lip: number };
  readonly color: Vec3;
  readonly strip: StripId;
}

/** Share of the strip's band the bead's girth (about 4 cm) covers. */
const RIM = 0.35;

const area = (p: readonly Vec2[]): number =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length] ?? a;
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2;

/** `loop` moved `d` metres to its left (into the metal: the outline runs CCW, windows CW). */
function inset(loop: readonly Vec2[], d: number): Vec2[] {
  const n = loop.length;
  return loop.map((p, i) => {
    const a = loop[(i + n - 1) % n] ?? p;
    const b = loop[(i + 1) % n] ?? p;
    const [ux, uz, vx, vz] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]];
    const [lu, lv] = [dmath.hypot(ux, uz) || 1, dmath.hypot(vx, vz) || 1];
    const [nx, nz] = [-uz / lu - vz / lv, ux / lu + vx / lv];
    // Mitre, limited so a tight corner does not shoot a spike across the web.
    const k = Math.min(1.6, 2 / Math.max(0.6, nx * nx + nz * nz));
    return [p[0] + nx * d * k, p[1] + nz * d * k];
  });
}

/** The outline with each window joined to it by a zero-width cut at their closest points. */
function bridged(outline: readonly Vec2[], windows: readonly (readonly Vec2[])[]): Vec2[] {
  let out = [...outline];
  for (const w of windows) {
    let [bi, bj, best] = [0, 0, Infinity];
    out.forEach((p, i) => {
      w.forEach((q, j) => {
        const d = dmath.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < best) [bi, bj, best] = [i, j, d];
      });
    });
    const loop = [...w.slice(bj), ...w.slice(0, bj + 1)];
    out = [...out.slice(0, bi + 1), ...loop, ...out.slice(bi)];
  }
  return out;
}

export function plate(o: PlateOptions): Mesh {
  const rect = stripRect(o.strip);
  const du = (rect.u1 - rect.u0) / rect.metres;
  const dv = (rect.v1 - rect.v0) * (1 - 2 * INSET);
  const v0 = rect.v0 + (rect.v1 - rect.v0) * INSET;
  const loops = [
    area(o.outline) > 0 ? o.outline : [...o.outline].reverse(),
    ...(o.windows ?? []).map((w) => (area(w) < 0 ? w : [...w].reverse())),
  ];
  const { half, lip } = o.bead ?? { half: o.web, lip: 0 };
  // [inset, y] across the edge, from the +Y face round to the −Y face.
  const section: Vec2[] = o.bead
    ? [
        [lip, o.web],
        [lip * 0.6, half],
        [0, half * 0.5],
        [0, -half * 0.5],
        [lip * 0.6, -half],
        [lip, -o.web],
      ]
    : [
        [0, half],
        [0, -half],
      ];
  const parts: Mesh[] = [];
  for (const loop of loops) {
    const n = loop.length;
    const lines = section.map(([d]) => (d > 0 ? inset(loop, d) : [...loop]));
    const pos: Vec3[] = [];
    const uvs: Vec2[] = [];
    let along = 0;
    for (let i = 0; i <= n; i++) {
      const [p, q] = [loop[i % n] ?? [0, 0], loop[(i + 1) % n] ?? [0, 0]];
      section.forEach(([, y], k) => {
        const c = lines[k]?.[i % n] ?? p;
        pos.push([c[0], y, c[1]]);
        uvs.push([rect.u0 + along * du, v0 + (k / section.length) * RIM * dv]);
      });
      along += dmath.hypot(q[0] - p[0], q[1] - p[1]);
    }
    const W = section.length;
    const tris: [number, number, number][] = [];
    for (let i = 0; i < n; i++)
      for (let k = 0; k + 1 < W; k++) {
        const [a, b, c, d] = [i * W + k, (i + 1) * W + k, (i + 1) * W + k + 1, i * W + k + 1];
        tris.push([a, b, c], [a, c, d]);
      }
    const nrm = faceNormals(pos, tris);
    const mb = new MeshBuilder();
    pos.forEach((p, i) => {
      const seam = i < W ? i + n * W : i >= n * W ? i - n * W : i;
      const [a, b] = [nrm[i] ?? [0, 0, 1], seam === i ? [0, 0, 0] : (nrm[seam] ?? [0, 0, 0])];
      const s: Vec3 = [a[0] + (b[0] ?? 0), a[1] + (b[1] ?? 0), a[2] + (b[2] ?? 0)];
      const l = dmath.hypot(s[0], s[1], s[2]) || 1;
      mb.vertex({
        p,
        n: [s[0] / l, s[1] / l, s[2] / l],
        uv: uvs[i] ?? [0, 0],
        color: o.color,
      });
    });
    for (const [a, b, c] of tris) mb.tri(a, b, c);
    parts.push(mb.build());
  }
  const [first = [], ...rest] = loops.map((l) => (lip > 0 ? inset(l, lip) : [...l]));
  const face = bridged(first, rest);
  const band = bandOf(o.strip);
  const caps = new MeshBuilder();
  for (const side of [1, -1] as const)
    for (const t of triangulate(face)) {
      const ps = t.map((k) => face[k] ?? [0, 0]);
      const low = [0, 1].map((k) => Math.min(...ps.map((q) => q[k] ?? 0)));
      const span = [0, 1].map((k) => Math.max(...ps.map((q) => q[k] ?? 0)) - (low[k] ?? 0));
      // The strip runs along the triangle's longer side and its band starts at the triangle, so
      // the grain keeps its scale on a leg five bands tall.
      const [ku, kv] = (span[0] ?? 0) >= (span[1] ?? 0) ? [0, 1] : [1, 0];
      const fit = Math.max(band, span[kv] ?? 0);
      const ids = ps.map((q) =>
        caps.vertex({
          p: [q[0], side * o.web, q[1]],
          n: [0, side, 0],
          uv: [rect.u0 + (q[ku] ?? 0) * du, v0 + (((q[kv] ?? 0) - (low[kv] ?? 0)) / fit) * dv],
          color: o.color,
        }),
      );
      const [a = 0, b = 0, c = 0] = ids;
      // (x, z) seen from −Y is right-handed: the triangle as listed faces −Y.
      if (side < 0) caps.tri(a, b, c);
      else caps.tri(a, c, b);
    }
  return mappedOnto(merge([...parts, caps.build()]), o.strip);
}

/**
 * Lettering laid flat (facing +X, reading along +Y, on the plane x = 0) bent round a drum of
 * `radius` about Z, its middle at bearing `yaw`, following `relief` (metres added at a bearing).
 */
export function wrapOnto(
  flat: Mesh,
  radius: number,
  yaw: number,
  relief?: (a: number) => number,
): Mesh {
  const positions = new Float32Array(flat.positions);
  const normals = new Float32Array(flat.normals);
  for (let i = 0; i < positions.length; i += 3) {
    const a = yaw + (positions[i + 1] ?? 0) / radius;
    const r = radius + (positions[i] ?? 0) + (relief?.(a) ?? 0);
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    positions[i] = r * c;
    positions[i + 1] = r * s;
    const [nx, ny] = [normals[i] ?? 0, normals[i + 1] ?? 0];
    normals[i] = nx * c - ny * s;
    normals[i + 1] = nx * s + ny * c;
  }
  return { ...flat, positions, normals };
}
