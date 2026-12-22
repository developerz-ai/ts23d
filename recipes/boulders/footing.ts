// The ground each rock sits in: a low apron of grus banked against its foot and run out to a ragged
// edge, stones and crumbs strewn over it and past it, and a few tufts of grass in its lee.

import {
  type BuildContext,
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  merge,
  type Rng,
  sd,
  sdf,
  stripRect,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { projectStripUV, trueBand } from '../_lib/terrain/strip-inset.ts';
import { GRAIN, GRANITE, GRUS } from './granite.ts';

/** Grus: dark and damp under the rock, drying to a warm grey-tan. */
const DAMP = hex('#6e5c49');
const DRY = hex('#b7a58a');
const STONES = [hex('#8d8a85'), hex('#a08a72'), hex('#6c6762'), hex('#b0a897')] as const;
const BLADE = hex('#6d7a3c');
const STRAW = hex('#a8995c');
/** The material's mean albedo, for the far apron that carries no texture. */
const GRUS_MEAN = 0.74;

/** How far the apron reaches past the rock's outline, and how high it is banked, m. */
const REACH = 0.3;
const BANK = 0.075;

const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** Distance from the outline of an l × w ellipse to the apron's edge at bearing `a`, m. */
export function apronReach(rng: Rng): (a: number) => number {
  const lobe = [1, 2, 3, 5, 8].map((n) => ({ n, a: rng.range(0, 6.28), k: 0.34 / Math.sqrt(n) }));
  return (a) =>
    REACH *
    Math.max(
      0.3,
      lobe.reduce((s, l) => s + l.k * dmath.sin(l.n * a + l.a), 1),
    );
}

function apron(ctx: BuildContext, rng: Rng, l: number, w: number): Mesh {
  const reach = apronReach(rng.fork('edge'));
  const bump = valueNoise(rng.fork('bump'), { scale: 0.16, octaves: 2 });
  const seg = ctx.pick([44, 22, 12]);
  // From under the rock out to the edge, closer rows where the bank falls away. The disc is closed
  // under the rock: no rock fills its ellipse, and a ring showed the bare floor round its foot.
  const rows = ctx.pick([
    [-0.5, 0, 0.3, 0.6, 0.85, 1],
    [-0.5, 0.2, 1],
    [-0.5, 1],
  ]);
  const b = new MeshBuilder();
  const ids = rows.map((t) =>
    Array.from({ length: seg }, (_, k) => {
      const a = (k / seg) * Math.PI * 2;
      const r = reach(a) * t;
      const x = dmath.cos(a) * (l / 2 + r);
      const y = dmath.sin(a) * (w / 2 + r);
      const n = bump([x, y, 0]);
      const fall = Math.max(0, 1 - Math.max(0, t));
      const z = t === 1 ? 0.001 : BANK * fall * fall * (1 + 0.5 * n) + 0.012 * fall * (1 + n);
      const wet = Math.max(0, Math.min(1, 1.15 - 1.3 * Math.max(0, t) + 0.35 * n));
      const c = mix(DRY, DAMP, wet);
      const k1 = ctx.lod === 2 ? GRUS_MEAN : 1;
      return b.vertex({
        p: [x, y, z],
        n: [0, 0, 1],
        uv: [0, 0],
        color: [c[0] * k1, c[1] * k1, c[2] * k1],
      });
    }),
  );
  for (let j = 0; j + 1 < rows.length; j++)
    for (let i = 0; i < seg; i++) {
      const [p, q] = [ids[j] ?? [], ids[j + 1] ?? []];
      const i1 = (i + 1) % seg;
      b.quad(p[i] ?? 0, q[i] ?? 0, q[i1] ?? 0, p[i1] ?? 0);
    }
  const middle = b.vertex({ p: [0, 0, BANK], n: [0, 0, 1], uv: [0, 0], color: DAMP });
  const inner = ids[0] ?? [];
  for (let i = 0; i < seg; i++) b.tri(middle, inner[i] ?? 0, inner[(i + 1) % seg] ?? 0);
  const flat = smooth(b.build());
  // Far: one row of long triangles cannot carry the texture at its scale; flat colour instead.
  return ctx.lod === 2
    ? plain(flat)
    : projectStripUV(flat, GRUS, trueBand(ctx.pick([0.5, 1, 1])), ctx.pick([1, 2, 2]));
}

/** Area-weighted vertex normals. */
function smooth(m: Mesh): Mesh {
  const n = new Float32Array(m.normals.length);
  const P = m.positions;
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
    const [a, b, c] = [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0];
    const e = [0, 1, 2].map((k) => (P[b + k] ?? 0) - (P[a + k] ?? 0));
    const f = [0, 1, 2].map((k) => (P[c + k] ?? 0) - (P[a + k] ?? 0));
    for (const at of [a, b, c])
      for (let k = 0; k < 3; k++) {
        const [i, j] = [(k + 1) % 3, (k + 2) % 3];
        n[at + k] = (n[at + k] ?? 0) + (e[i] ?? 0) * (f[j] ?? 0) - (e[j] ?? 0) * (f[i] ?? 0);
      }
  }
  for (let i = 0; i < n.length; i += 3) {
    const len = dmath.hypot(n[i] ?? 0, n[i + 1] ?? 0, n[i + 2] ?? 0) || 1;
    for (let k = 0; k < 3; k++) n[i + k] = (n[i + k] ?? 0) / len;
  }
  return { ...m, normals: n };
}

function plain(m: Mesh): Mesh {
  const r = stripRect('plain');
  const uvs = new Float32Array(m.uvs.length);
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = r.u0 + 0.01;
    uvs[i + 1] = (r.v0 + r.v1) / 2;
  }
  return { ...m, uvs };
}

/** Stones settled in the apron, a third under it, and crumbs past its edge. */
function stones(ctx: BuildContext, rng: Rng, l: number, w: number): Mesh {
  const out: Mesh[] = [];
  const count = ctx.pick([9, 3, 0]);
  for (let k = 0; k < count; k++) {
    const a = rng.range(0, Math.PI * 2);
    const r = (k < 3 ? rng.range(0.05, 0.085) : rng.range(0.02, 0.045)) * Math.max(1, 0.7 * l);
    const far = rng.range(0.08, k < 3 ? 0.24 : 0.42);
    const at: Vec3 = [dmath.cos(a) * (l / 2 + far), dmath.sin(a) * (w / 2 + far), 0];
    const lump = valueNoise(rng.fork(`stone-${k}`), { scale: r * 0.9, octaves: 2 });
    const turn = rng.range(0, 3.14);
    const [cs, sn] = [dmath.cos(turn), dmath.sin(turn)];
    const body = sd.box([0, 0, r * 0.28], [r * rng.range(1.9, 2.7), r * 1.7, r * 1.15], r * 0.42);
    const field = (p: Vec3): number => {
      const [x, y] = [p[0] - at[0], p[1] - at[1]];
      const q: Vec3 = [x * cs + y * sn, y * cs - x * sn, p[2]];
      return Math.max(body(q) + 0.16 * r * lump(q), -p[2]);
    };
    const tone = STONES[(k * 3 + Math.floor(l * 7)) % STONES.length] ?? STONES[0];
    out.push(
      ribbonUV(
        sdf({
          field,
          bounds: [
            [at[0] - r * 1.8, at[1] - r * 1.8, 0],
            [at[0] + r * 1.8, at[1] + r * 1.8, r * 1.3],
          ],
          resolution: ctx.pick([r / 2.2, r / 1.5, r]),
          strip: GRANITE,
          color: (p) => mix(DAMP, tone, Math.min(1, 0.35 + p[2] / (r * 0.7))),
        }),
        GRANITE,
        trueBand(GRAIN),
        rng.fork(`grain-${k}`),
      ),
    );
  }
  return merge(out);
}

/** Tufts of grass at the rock's foot: bent, tapering blades. */
function tufts(ctx: BuildContext, rng: Rng, l: number, w: number): Mesh {
  const r = stripRect('plain');
  const b = new MeshBuilder();
  const uv: [number, number] = [r.u0 + 0.01, (r.v0 + r.v1) / 2];
  const count = ctx.pick([5, 3, 0]);
  for (let t = 0; t < count; t++) {
    const a = rng.range(0, Math.PI * 2);
    const far = rng.range(0.0, 0.1);
    const root = [dmath.cos(a) * (l / 2 + far), dmath.sin(a) * (w / 2 + far)] as const;
    const blades = ctx.pick([15, 6, 0]);
    for (let k = 0; k < blades; k++) {
      const yaw = rng.range(0, Math.PI * 2);
      const h = rng.range(0.14, 0.3);
      const lean = h * rng.range(0.25, 0.75);
      const wide = rng.range(0.006, 0.01) * (ctx.lod === 1 ? 2 : 1);
      const [dx, dy] = [dmath.cos(yaw), dmath.sin(yaw)];
      // From the floor up through the bank of soil: under it, the set would stand on its grass.
      const foot: Vec3 = [root[0] + dx * 0.025, root[1] + dy * 0.025, 0];
      const tone = mix(BLADE, STRAW, rng.next());
      // A blade is seen from either side, so it has a front and a back, each with its own normals.
      for (const face of [1, -1] as const) {
        const point = (s: number, side: number): number => {
          const out = lean * s * s;
          const half = wide * (1 - 0.75 * s) * side;
          const c = mix([tone[0] * 0.5, tone[1] * 0.5, tone[2] * 0.5], tone, s);
          // Square to the blade's bend: along (lean out, height) turned a quarter.
          const [ny, nz] = [-h * face, 2 * lean * s * face];
          const len = dmath.hypot(ny, nz) || 1;
          return b.vertex({
            p: [foot[0] + dx * out - dy * half, foot[1] + dy * out + dx * half, foot[2] + h * s],
            n: [(dx * ny) / len, (dy * ny) / len, nz / len],
            uv,
            color: c,
          });
        };
        const [p0, p1] = [point(0, -1), point(0, 1)];
        const [q0, q1] = [point(0.55, -1), point(0.55, 1)];
        const tip = point(1, 0);
        for (const [i, j, m] of [
          [p0, p1, q1],
          [p0, q1, q0],
          [q0, q1, tip],
        ] as const)
          b.tri(i, face === 1 ? m : j, face === 1 ? j : m);
      }
    }
  }
  return b.build();
}

/** Everything round a rock's foot, about the origin. */
export function footing(
  ctx: BuildContext,
  rng: Rng,
  size: Vec3,
): { readonly soil: Mesh; readonly stones: Mesh; readonly grass: Mesh } {
  const [l, w] = size;
  return {
    soil: apron(ctx, rng.fork('apron'), l, w),
    stones: stones(ctx, rng.fork('stones'), l, w),
    grass: tufts(ctx, rng.fork('grass'), l, w),
  };
}
