// The hair's mass as combed hair. The cap under the cards was one plain colour, so wherever the locks
// part (the parting, the crown at LOD1) a smooth brown plate showed. Here it wears a strip painted as
// strands lying side by side. They have to run on from triangle to triangle: laid on each by itself, the
// cap came out as a mosaic. So the strip's long way goes across the hair, and one coordinate is solved
// over the whole mesh that stands still along the comb and grows by a metre a metre across it.

import {
  defineMaterial,
  dmath,
  type Field,
  type MaterialPainter,
  type Mesh,
  mappedOnto,
  merge,
  type StripId,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { add, cross, dot, mul, norm, sub } from '../bust/kit.ts';

/** World metres of hair side by side the strip holds, and how far along a strand its row reaches. */
const WIDE = 1;
const LONG = 0.04;
/** One strand and one lock, metres. */
const STRAND = 0.0014;
const LOCK = 0.0052;
/** Mean of the painted tone: the mesh's colour is divided by it, so the cap keeps the colour it had. */
const MEAN = 0.62;
/** The solve goes on until no vertex moves by more than this, metres (a cap unfinished is marbled), each
 *  step this much longer than its own: a fine cap is forty edges across. */
const STILL = 2e-6;
const STRIDE = 1.85;
const PASSES = 3000;

/** 0 … 1 out of a whole number, the same on any machine. */
function hash(i: number, salt: number): number {
  let h = Math.imul(i + 1013 * salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** The tone at `x`, counted in strands or locks of which `n` lie side by side before they repeat: each has
 *  its own, and it is dark where two meet. */
function side(x: number, n: number, salt: number, gap: number): number {
  const i = Math.floor(x);
  const f = x - i;
  return hash(((i % n) + n) % n, salt) * (1 - gap * dmath.pow(Math.abs(2 * f - 1), 4));
}

const paint: MaterialPainter = (s) => {
  const [strands, locks] = [Math.round(WIDE / STRAND), Math.round(WIDE / LOCK)];
  const tone = new Float32Array(s.w * s.h);
  let sum = 0;
  for (let y = 0; y < s.h; y++) {
    // (Locks lean a little along their way, or they are the bars of a grid.)
    const lean = 0.35 * dmath.sin((Math.PI * y) / s.h);
    for (let x = 0; x < s.w; x++) {
      const u = (x + 0.5) / s.w;
      const wander = 0.5 * dmath.sin(2 * Math.PI * u * 37);
      const strand = side(u * strands + lean, strands, 1, 0.7);
      const lock = side(u * locks + lean + wander, locks, 2, 0.9);
      const t = 0.3 + 0.32 * strand + 0.5 * lock;
      tone[y * s.w + x] = t;
      sum += t;
    }
  }
  const mean = sum / tone.length;
  const rgba = new Uint8Array(tone.length * 4);
  for (const [i, t] of tone.entries()) {
    const v = Math.min(1, (t * MEAN) / mean);
    const g = Math.round(255 * dmath.pow(v, 1 / 2.2));
    rgba.set([g, g, g, 255], i * 4);
    s.height[i] = 0.0004 * v;
    s.rough[i] = 0.62 - 0.1 * v;
  }
  s.rgba = rgba;
};

const strip = (id: string, row: number): StripId =>
  defineMaterial({
    id,
    row,
    kind: 'flat',
    scaleMetres: LONG,
    spanMetres: WIDE,
    roughness: 0.55,
    paint,
    description:
      'Combed hair: strands side by side in locks half a centimetre wide; dyed by vertex colour.',
  });
/** Row 1: free on every bust whose cards wear `hair_locks`. */
export const COMBED = strip('combed_hair', 1);
/** The same for a bust whose cards wear `hair_clumps` (row 1), in the row of the silk it has none of. */
export const COMBED_BESIDE_CLUMPS = strip('combed_hair_11', 11);

/** One number per vertex whose slope is `way` (a unit direction in the surface at each vertex) as nearly
 *  as a surface allows: least squares over the mesh's edges. */
function solved(m: Mesh, way: readonly Vec3[]): Float64Array {
  const p = way.map(
    (_, i): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ],
  );
  const beside = way.map(() => new Map<number, number>());
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [0, 1, 2]) {
      const [i, j] = [m.indices[t + k] ?? 0, m.indices[t + ((k + 1) % 3)] ?? 0];
      const [a, b] = [p[i], p[j]];
      if (!a || !b) continue;
      const rise = dot(mul(add(way[i] ?? a, way[j] ?? a), 0.5), sub(b, a));
      beside[i]?.set(j, rise);
      beside[j]?.set(i, -rise);
    }
  const x = Float64Array.from(p, (q, i) => dot(q, way[i] ?? q));
  let moved = Number.POSITIVE_INFINITY;
  for (let pass = 0; pass < PASSES && moved > STILL; pass++) {
    moved = 0;
    for (const [i, near] of beside.entries()) {
      if (near.size === 0) continue;
      let sum = 0;
      for (const [j, rise] of near) sum += (x[j] ?? 0) - rise;
      const step = STRIDE * (sum / near.size - (x[i] ?? 0));
      x[i] = (x[i] ?? 0) + step;
      moved = Math.max(moved, Math.abs(step));
    }
  }
  return x;
}

/** The way hair lies at a point of a surface. */
export type Comb = (p: Vec3, n: Vec3) => Vec3;

/** `m` on the combed strip, its strands along `comb`; the colour it had is kept. */
export function combed(m: Mesh, comb: Comb, scale = 1, strip: StripId = COMBED): Mesh {
  const r = stripRect(strip);
  const count = m.positions.length / 3;
  const at = (a: ArrayLike<number>, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  const along: Vec3[] = [];
  const over: Vec3[] = [];
  for (let i = 0; i < count; i++) {
    const n = norm(at(m.normals, i));
    const d = comb(at(m.positions, i), n);
    const s = norm(sub(d, mul(n, dot(d, n))));
    along.push(s);
    over.push(norm(cross(n, s)));
  }
  const [x, y] = [solved(m, over), solved(m, along)];
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    uvs[i * 2] = r.u0 + ((x[i] ?? 0) / scale / WIDE) * (r.u1 - r.u0);
    // (There and back along the row: the strands hardly change on their way.)
    const k = (y[i] ?? 0) / scale / LONG;
    const f = k - 2 * Math.floor(k / 2);
    uvs[i * 2 + 1] = r.v0 + (0.1 + 0.8 * (f > 1 ? 2 - f : f)) * (r.v1 - r.v0);
  }
  return mappedOnto({ ...m, uvs, colors: m.colors.map((c) => c / MEAN) }, strip);
}

/** `m` with each vertex once: a mesh on a fine strip has one for every band it borders. */
function welded(m: Mesh, triangles: readonly number[]): Mesh {
  const first = new Map<string, number>();
  const from: number[] = [];
  const indices = Uint32Array.from(triangles, (i) => {
    const key = [0, 1, 2].map((k) => Math.round((m.positions[i * 3 + k] ?? 0) * 1e6)).join();
    const seen = first.get(key) ?? from.length;
    if (seen === from.length) {
      first.set(key, seen);
      from.push(i);
    }
    return seen;
  });
  const take = (a: Float32Array, n: number): Float32Array =>
    Float32Array.from(
      { length: from.length * n },
      (_, i) => a[(from[Math.floor(i / n)] ?? 0) * n + (i % n)] ?? 0,
    );
  return {
    positions: take(m.positions, 3),
    normals: take(m.normals, 3),
    colors: take(m.colors, 3),
    uvs: take(m.uvs, 2),
    indices,
  };
}

/** A head sculpted with its hair in one mesh: the triangles inside `region` (≤ 0) combed, the rest as they
 *  were. */
export function combedWhere(
  m: Mesh,
  o: {
    readonly region: Field;
    readonly comb: Comb;
    readonly strip?: StripId;
    /** The hair's colour, all of it: a vertex on the hairline is part skin, and its triangles pink. */
    readonly color?: Vec3;
  },
): Mesh {
  const [hair, skin]: [number[], number[]] = [[], []];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const inside = v.every(
      (i) =>
        o.region([
          m.positions[i * 3] ?? 0,
          m.positions[i * 3 + 1] ?? 0,
          m.positions[i * 3 + 2] ?? 0,
        ]) < 0,
    );
    (inside ? hair : skin).push(...v);
  }
  if (hair.length === 0) return m;
  const mass = welded(m, hair);
  const { color } = o;
  const dyed = color ? { ...mass, colors: mass.colors.map((_, i) => color[i % 3] ?? 0) } : mass;
  return merge([{ ...m, indices: Uint32Array.from(skin) }, combed(dyed, o.comb, 1, o.strip)]);
}
