// What the bust tests measure on a compiled head (not exported): the face's relief, paint noise,
// UV stretch and the far face's ink. bust.test.ts (goblin), bust-elf.test.ts and
// bust-human.test.ts read them: one head per file, so three heads build side by side.

import { expect } from 'bun:test';
import {
  type Asset,
  type CompiledAsset,
  compile,
  dmath,
  type Lod,
  type Mesh,
  type Vec3,
} from '@developerz.ai/ts23d';
import { skullLandmarks, skullOf } from '../face/skull.ts';
import type { BustRecipe } from './bust.ts';
import { farRidge } from './draped.ts';
import { farInk } from './face-forms.ts';

/** Time a suite's `beforeAll` may take to build, ms: heads take seconds, and a busy machine triples
 *  them. (Not built while suites are collected: naming or picking a test must not sculpt a head.) */
export const BUILD = 600_000;

/** `asset` at `lod` without its declared creases: only QA reads those, and deriving them from the
 *  LOD0 sculpt costs more than a far LOD does. */
export const built = (asset: Asset, lod: Lod): CompiledAsset =>
  compile({ ...asset, creases: [] }, { lod });

/** The skull landmarks of a bust that has a skull stage. */
export function skullMarks(b: BustRecipe): ReturnType<typeof skullLandmarks> {
  if (!b.skull) throw new Error('the fixture bust has no skull stage');
  return skullLandmarks(skullOf(b.skull, b.spec));
}

/** Front-most x of `m` on the line through (·, y, z) along x. */
export function front(m: Mesh, y: number, z: number): number {
  const P = m.positions;
  const T = m.indices;
  let best = Number.NEGATIVE_INFINITY;
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [(T[t] ?? 0) * 3, (T[t + 1] ?? 0) * 3, (T[t + 2] ?? 0) * 3];
    const [ay, az] = [(P[a + 1] ?? 0) - y, (P[a + 2] ?? 0) - z];
    const [by, bz] = [(P[b + 1] ?? 0) - y, (P[b + 2] ?? 0) - z];
    const [cy, cz] = [(P[c + 1] ?? 0) - y, (P[c + 2] ?? 0) - z];
    const w0 = by * cz - bz * cy;
    const w1 = cy * az - cz * ay;
    const w2 = ay * bz - az * by;
    const inside = (w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0);
    const s = w0 + w1 + w2;
    if (!inside || s === 0) continue;
    best = Math.max(best, (w0 * (P[a] ?? 0) + w1 * (P[b] ?? 0) + w2 * (P[c] ?? 0)) / s);
  }
  return best;
}

/** Relief of the face's three key features, metres: the brow over the eye (or the eyeball's
 *  front, where the lids leave it showing), the nose tip over the cheek beside it, the lips over
 *  the fold below them. */
export function features(m: Mesh, b: BustRecipe): { socket: number; nose: number; lips: number } {
  const k = skullMarks(b);
  const [ex, ey, ez] = b.eye.centre;
  const side = Math.abs(k.alare[1]) + 0.012;
  const z = k.pronasale[2];
  const sock = (s: number): number =>
    front(m, s * ey, k.brow[2]) - Math.max(front(m, s * ey, ez), ex + b.eye.r);
  const fold = front(m, 0, (k.labraleInf[2] + k.pogonion[2]) / 2);
  return {
    socket: (sock(1) + sock(-1)) / 2,
    nose: front(m, 0, z) - (front(m, side, z) + front(m, -side, z)) / 2,
    lips: Math.max(front(m, 0, k.labraleSup[2]), front(m, 0, k.labraleInf[2])) - fold,
  };
}

export const part = (a: CompiledAsset, name: string): Mesh => {
  const m = a.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name} part`);
  return m;
};

export const lum = (m: Mesh, i: number): number =>
  0.2126 * (m.colors[i * 3] ?? 0) +
  0.7152 * (m.colors[i * 3 + 1] ?? 0) +
  0.0722 * (m.colors[i * 3 + 2] ?? 0);

/** Mean |Δ luminance| across mesh edges: paint noise between neighbouring vertices. */
export function edgeNoise(m: Mesh): number {
  let sum = 0;
  let n = 0;
  for (let t = 0; t < m.indices.length; t += 3)
    for (let e = 0; e < 3; e++) {
      sum += Math.abs(lum(m, m.indices[t + e] ?? 0) - lum(m, m.indices[t + ((e + 1) % 3)] ?? 0));
      n++;
    }
  return sum / n;
}

/** Share of `m`'s triangles whose UV edge per world metre runs over 4× the median: a triangle
 *  spanning two projection planes reads metres of strip across a centimetre of cloth. */
export function stretched(m: Mesh): number {
  const P = m.positions;
  const U = m.uvs;
  const T = m.indices;
  const rates: number[] = [];
  for (let t = 0; t < T.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = T[t + e] ?? 0;
      const b = T[t + ((e + 1) % 3)] ?? 0;
      const w = dmath.hypot(
        (P[b * 3] ?? 0) - (P[a * 3] ?? 0),
        (P[b * 3 + 1] ?? 0) - (P[a * 3 + 1] ?? 0),
        (P[b * 3 + 2] ?? 0) - (P[a * 3 + 2] ?? 0),
      );
      if (w < 1e-6) continue;
      const uv = dmath.hypot(
        (U[b * 2] ?? 0) - (U[a * 2] ?? 0),
        (U[b * 2 + 1] ?? 0) - (U[a * 2 + 1] ?? 0),
      );
      rates.push(uv / w);
    }
  const sorted = [...rates].sort((x, y) => x - y);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return rates.filter((r) => r > median * 4).length / Math.max(1, rates.length);
}

/** A far head's triangles by what the bust's ink names at their centre:
 *  [inked as named, all, their y, their corners]. */
export function inked(m: Mesh, b: BustRecipe, want: Vec3): [number, number, number[], number[][]] {
  const k = skullMarks(b);
  // (Marker colours: this only asks the ink where each shape lies.)
  const ink = farInk(k, b.spec.H, {
    lips: [1, 0, 0],
    dark: [0, 0, 1],
    brows: [0, 1, 0],
    ...farRidge(b),
  });
  let hit = 0;
  let all = 0;
  const ys: number[] = [];
  const corners: number[][] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const c: Vec3 = [0, 1, 2].map(
      (e) => v.reduce((s, i) => s + (m.positions[i * 3 + e] ?? 0), 0) / 3,
    ) as [number, number, number];
    const named = ink.colour(c);
    if (!named || named[0] !== want[0] || named[1] !== want[1]) continue;
    all++;
    ys.push(c[1]);
    corners.push(v);
    if (v.every((i) => lum(m, i) === lum(m, v[0] ?? 0))) hit++;
  }
  return [hit, all, ys, corners];
}

/** Every corner of these triangles carries `colour` (vertex colours are 32-bit floats). */
export const wears = (m: Mesh, triangles: readonly number[][], colour: Vec3): boolean =>
  triangles.every((v) =>
    v.every((i) =>
      colour.every((x, e) => Math.abs((m.colors[i * 3 + e] ?? Number.NaN) - x) < 1e-4),
    ),
  );

/** The colours a bust's far ink should paint: the lips part-way from skin, the brows its own. */
export function inkColours(b: BustRecipe): { lips: Vec3; brows: Vec3 } {
  const lips = b.zones?.lips ?? b.spec.lips;
  const brows = b.zones?.brows;
  if (!brows) throw new Error('the fixture bust has no brow colour');
  const mixed = [0, 1, 2].map((c) => {
    const skin = b.spec.skin[c as 0 | 1 | 2];
    return skin + (lips[c as 0 | 1 | 2] - skin) * 0.7;
  }) as [number, number, number];
  return { lips: mixed, brows };
}

/** D551: at the head's own 2.2 cm cell the goblin's sockets kept 0.23 of LOD1's depth, the elf's
 *  0.33, and the goblin's lips 0.6: an egg with eyeballs bulging out of it. */
export function expectFacePlanes(near: CompiledAsset, far: CompiledAsset, b: BustRecipe): void {
  const n = features(part(near, 'head'), b);
  const f = features(part(far, 'head'), b);
  expect(f.socket / n.socket).toBeGreaterThan(0.75);
  expect(f.nose / n.nose).toBeGreaterThan(0.75);
  expect(f.lips / n.lips).toBeGreaterThan(0.75);
}

/** D578: the mesher's per-vertex projection axes put 20 % of the goblin's cloth edges at 4×+ the
 *  strip's scale: a coarse mip, the sheet's rows bled into grey patches down the sleeves. */
export const expectTrueSleeves = (near: CompiledAsset): void =>
  expect(stretched(part(near, 'clothes'))).toBeLessThan(0.005);

/** D614: a mouth's line corner to corner, lips and brows, each inked in flat triangles. */
export function expectInkedFace(far: CompiledAsset, b: BustRecipe): void {
  const head = part(far, 'head');
  // The mouth's line: flat-coloured triangles of their own across 80 % of the mouth.
  const [flat, all, ys] = inked(head, b, [0.4, 0, 0.6]);
  expect(all).toBeGreaterThanOrEqual(6);
  expect(flat).toBe(all);
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(
    1.6 * 0.8 * Math.abs(skullMarks(b).cheilion[1]),
  );
  const [, lipCount, , lipTris] = inked(head, b, [1, 0, 0]);
  const [, browCount, , browTris] = inked(head, b, [0, 1, 0]);
  expect(lipCount).toBeGreaterThanOrEqual(6);
  expect(browCount).toBeGreaterThanOrEqual(6);
  const colours = inkColours(b);
  expect(wears(head, lipTris, colours.lips)).toBe(true);
  expect(wears(head, browTris, colours.brows)).toBe(true);
  // The same triangles without their tint fail: position alone proves nothing.
  const bare = { ...head, colors: new Float32Array(head.colors.length).fill(0.5) };
  expect(wears(bare, lipTris, colours.lips)).toBe(false);
  expect(wears(bare, browTris, colours.brows)).toBe(false);
}

/** D615: the darkest vertex within 3 mm of the mouth's line against the cheek beside the nose.
 *  Uninked, the mouth was the skin's own value: 0.9–1.0 of the cheek's. */
export function expectDarkMouth(far: CompiledAsset, b: BustRecipe): void {
  const head = part(far, 'head');
  const k = skullMarks(b);
  let line = 1;
  let cheek = 0;
  let n = 0;
  for (let i = 0; i < head.positions.length / 3; i++) {
    const [x, y, z] = [
      head.positions[i * 3] ?? 0,
      head.positions[i * 3 + 1] ?? 0,
      head.positions[i * 3 + 2] ?? 0,
    ];
    if (x < k.stomion[0] - 0.07 * b.spec.H) continue;
    if (Math.abs(y) < Math.abs(k.cheilion[1]) * 0.8 && Math.abs(z - k.stomion[2]) < 0.003)
      line = Math.min(line, lum(head, i));
    if (dmath.hypot(Math.abs(y) - Math.abs(k.cheek[1]), z - k.cheek[2]) < 0.012) {
      cheek += lum(head, i);
      n++;
    }
  }
  expect(line / (cheek / Math.max(1, n))).toBeLessThan(0.75);
}

/** Skin round the far eye at `e` that faces back into the head, m²: folded, torn lids. */
function tornLids(m: Mesh, e: Vec3): number {
  const at = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  let area = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => at(m.indices[t + k] ?? 0)) as [Vec3, Vec3, Vec3];
    const c = [0, 1, 2].map((k) => ((p[k] ?? 0) + (q[k] ?? 0) + (r[k] ?? 0)) / 3);
    if (dmath.hypot((c[0] ?? 0) - e[0], (c[1] ?? 0) - e[1], (c[2] ?? 0) - e[2]) > 0.03) continue;
    const u: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const w: Vec3 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n: Vec3 = [
      u[1] * w[2] - u[2] * w[1],
      u[2] * w[0] - u[0] * w[2],
      u[0] * w[1] - u[1] * w[0],
    ];
    const l = dmath.hypot(n[0], n[1], n[2]) || 1;
    if (n[0] / l < -0.1) area += l / 2;
  }
  return area;
}

/** The far lids are whole. With the eyeball's bore cut through a wall thinner than the far cell,
 *  8 cm² of the elf's and the goblin's skin stood folded inside out beside the eyes. */
export function expectWholeLids(far: CompiledAsset, b: BustRecipe): void {
  const head = part(far, 'head');
  const [x, y, z] = b.eye.centre;
  /** The head with the skin on one side turned inside out. */
  const torn = (side: number): Mesh => {
    const indices = head.indices.slice();
    for (let t = 0; t < indices.length; t += 3) {
      const [i = 0, j = 0, k = 0] = indices.subarray(t, t + 3);
      if ((head.positions[i * 3 + 1] ?? 0) * side > 0) indices.set([i, k, j], t);
    }
    return { ...head, indices };
  };
  for (const side of [y, -y]) {
    const [eye, other]: Vec3[] = [
      [x, side, z],
      [x, -side, z],
    ];
    if (!eye || !other) continue;
    expect(tornLids(head, eye) * 1e4).toBeLessThan(1);
    // (One eye's lids turned inside out are caught, at that eye.)
    expect(tornLids(torn(side), eye) * 1e4).toBeGreaterThan(8);
    expect(tornLids(torn(side), other) * 1e4).toBeLessThan(1);
  }
}
