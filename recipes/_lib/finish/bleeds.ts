// Rust that runs down a finished surface and fades into it. The strip of surface under a run is cut out of the
// mesh itself, texture and paint and all, laid a hair proud, and tinted: full where the water leaves the iron,
// nothing at the run's edges. So its rim is the wall, on boards, plate or a round post alike. (As slivers of
// one rust colour with a texture of their own, runs were stickers: D1434.)

import { dmath, type Mesh, MeshBuilder, type Rng, type Vec3 } from '@developerz.ai/ts23d';

export interface Bleed {
  /** Where the water leaves the iron: the middle of the run's upper end, on the surface. */
  readonly at: Vec3;
  /** The way the surface faces there: unit, level. */
  readonly out: Vec3;
  /** Widest and longest the run is, metres. */
  readonly width: number;
  readonly long: number;
  /** 0 … 1 at its strongest (default 0.85). */
  readonly by?: number;
}

interface Corner {
  /** Across the run (metres from its middle line), down it (0 … 1), and what the surface has there. */
  readonly x: number;
  readonly t: number;
  readonly p: Vec3;
  readonly n: Vec3;
  readonly uv: readonly [number, number];
  readonly c: Vec3;
}

/** Half-widths of a run at its cuts, as shares of its width: a short wet head, then a thread. */
const CUTS = [
  [0, 0.5],
  [0.3, 0.4],
  [1, 0.1],
] as const;

/** A piece smaller than this, m², is left out: a few square millimetres nobody sees. */
const CRUMB = 2e-5;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const lerp3 = (a: Vec3, b: Vec3, k: number): Vec3 => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k),
  lerp(a[2], b[2], k),
];

/** `poly` cut back to where `side` is not negative. (Sutherland–Hodgman.) */
function cut(poly: readonly Corner[], side: (q: Corner) => number): Corner[] {
  return poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const [da, db] = [side(a), side(b)];
    const out = da >= 0 ? [a] : [];
    if (da >= 0 === db >= 0) return out;
    const k = da / (da - db);
    out.push({
      x: lerp(a.x, b.x, k),
      t: lerp(a.t, b.t, k),
      p: lerp3(a.p, b.p, k),
      n: lerp3(a.n, b.n, k),
      uv: [lerp(a.uv[0], b.uv[0], k), lerp(a.uv[1], b.uv[1], k)],
      c: lerp3(a.c, b.c, k),
    });
    return out;
  });
}

const area = (poly: readonly Corner[], long: number): number =>
  Math.abs(
    poly.reduce((s, a, i) => {
      const b = poly[(i + 1) % poly.length] ?? a;
      return s + (a.x * b.t - b.x * a.t) * long;
    }, 0) / 2,
  );

/** The faces of `m` as loops of vertices: a rectangle's two triangles, flat and evenly mapped, as one. */
function facesOf(m: Mesh): number[][] {
  const out: number[][] = [];
  const six = (v: number): number[] => [
    ...m.positions.subarray(v * 3, v * 3 + 3),
    ...m.uvs.subarray(v * 2, v * 2 + 2),
  ];
  const paired = (a: readonly number[], b: readonly number[]): number[] | null => {
    for (let k = 0; k < 3; k++) {
      const [p = 0, q = 0, o = 0] = [a[k], a[(k + 1) % 3], a[(k + 2) % 3]];
      const j = b.indexOf(q);
      if (j < 0 || b[(j + 1) % 3] !== p) continue;
      const d = b[(j + 2) % 3] ?? 0;
      // The fourth corner of a parallelogram, in the room and on the sheet alike.
      const [P, Q, R, D] = [six(p), six(q), six(o), six(d)];
      const even = P.every(
        (v, i) => Math.abs(v + (Q[i] ?? 0) - (R[i] ?? 0) - (D[i] ?? 0)) < (i < 3 ? 1e-4 : 1e-5),
      );
      return even ? [p, d, q, o] : null;
    }
    return null;
  };
  for (let f = 0; f < m.indices.length; f += 3) {
    const [a, b] = [[...m.indices.subarray(f, f + 3)], [...m.indices.subarray(f + 3, f + 6)]];
    const both = b.length === 3 ? paired(a, b) : null;
    out.push(both ?? a);
    if (both) f += 3;
  }
  return out;
}

/**
 * The runs over `m`, as a mesh `proud` metres off it. Each wanders a little, by `rng`. Only surface within
 * `deep` metres of a run's upper end counts, so what stands behind or before the wall stays clean.
 */
export function bleeding(
  m: Mesh,
  runs: readonly Bleed[],
  color: Vec3,
  rng: Rng,
  o: { readonly proud?: number; readonly deep?: number } = {},
): Mesh {
  const { proud = 0.003, deep = 0.05 } = o;
  const mb = new MeshBuilder();
  const read = (a: Float32Array, v: number): Vec3 => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  const faces = facesOf(m);
  for (const { at, out, width, long, by = 0.85 } of runs) {
    const wander = width * rng.range(-0.4, 0.4);
    // Level and to the right as one looks at the wall.
    const right: Vec3 = [-out[1], out[0], 0];
    const half = (t: number): number => {
      const k = t < CUTS[1][0] ? 0 : 1;
      const [a, b] = [CUTS[k], CUTS[k + 1] ?? CUTS[2]] as const;
      return width * lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0]));
    };
    const strength = (q: Corner): number =>
      by * Math.max(0, 1 - Math.abs(q.x) / half(q.t)) * (1 - dmath.pow(Math.max(0, q.t), 3));
    for (const loop of faces) {
      const face = loop.map((v): Corner => {
        const p = read(m.positions, v);
        const d: Vec3 = [p[0] - at[0], p[1] - at[1], p[2] - at[2]];
        const t = -d[2] / long;
        return {
          x: d[0] * right[0] + d[1] * right[1] - wander * t,
          t,
          p,
          n: read(m.normals, v),
          uv: [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0],
          c: read(m.colors, v),
        };
      });
      const reach = 0.5 * width;
      if (face.every((q) => q.t < 0) || face.every((q) => q.t > 1)) continue;
      if (face.every((q) => q.x < -reach) || face.every((q) => q.x > reach)) continue;
      if (face.some((q) => q.n[0] * out[0] + q.n[1] * out[1] < 0.35)) continue;
      const depth = (q: Corner): number => (q.p[0] - at[0]) * out[0] + (q.p[1] - at[1]) * out[1];
      if (face.some((q) => Math.abs(depth(q)) > deep)) continue;
      for (const [k, lower] of [
        [0, CUTS[1][0]],
        [CUTS[1][0], 1],
      ] as const)
        for (const s of [-1, 1]) {
          // One half of one stretch: straight sides, so its tint is straight between its corners.
          const [w0, w1] = [half(k), half(lower - 1e-9)];
          const rim = (q: Corner): number =>
            lerp(w0, w1, (q.t - k) / (lower - k)) - Math.abs(q.x) * 1;
          let poly = cut(face, (q) => q.t - k);
          poly = cut(poly, (q) => lower - q.t);
          poly = cut(poly, (q) => s * q.x);
          poly = cut(poly, rim);
          if (poly.length < 3 || area(poly, long) < CRUMB) continue;
          const ids = poly.map((q) => {
            const l = dmath.norm(q.n) || 1;
            const n: Vec3 = [q.n[0] / l, q.n[1] / l, q.n[2] / l];
            // It holds on by its foot, a millimetre in the wall, where nothing of it shows any more.
            const off = q.t > 1 - 1e-6 ? -0.001 : proud;
            return mb.vertex({
              p: [q.p[0] + n[0] * off, q.p[1] + n[1] * off, q.p[2] + n[2] * off],
              n,
              uv: q.uv,
              color: lerp3(q.c, color, Math.min(1, Math.max(0, strength(q)))),
            });
          });
          for (let i = 1; i + 1 < ids.length; i++)
            mb.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
        }
    }
  }
  const runsMesh = mb.build();
  return m.mapped ? { ...runsMesh, mapped: m.mapped } : runsMesh;
}
