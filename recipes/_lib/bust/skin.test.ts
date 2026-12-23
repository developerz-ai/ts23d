import { describe, expect, it } from 'bun:test';
import {
  createRng,
  dmath,
  type Field,
  type Mesh,
  type SculptEdit,
  sculptField,
  type Vec3,
} from '@developerz.ai/ts23d';
import { skinMesh } from './skin.ts';

const TONE = {
  skin: [0.66, 0.31, 0.16] as Vec3,
  warm: [0.75, 0.4, 0.22] as Vec3,
  cool: [0.4, 0.25, 0.2] as Vec3,
  cavity: [0.15, 0.04, 0.02] as Vec3,
};
const R = 0.1;
const CELL = 0.002;

/** A faceted sphere (600 tangent planes, ≈ 1 cm facets) sampled on a 2 mm lattice and blended
 *  trilinearly: the creases of a mesh-field sculpt built from a base mesh's triangles. */
const DIRS: Vec3[] = Array.from({ length: 600 }, (_, i) => {
  const z = 1 - (2 * (i + 0.5)) / 600;
  const r = Math.sqrt(1 - z * z);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return [r * dmath.cos(a), r * dmath.sin(a), z];
});
const facets = (x: number, y: number, z: number): number => {
  let d = -1;
  for (const n of DIRS) d = Math.max(d, n[0] * x + n[1] * y + n[2] * z - R);
  return d;
};
const memo = new Map<string, number>();
const lattice: Field = (p) => {
  const g = (i: number, j: number, k: number): number => {
    const key = `${i},${j},${k}`;
    let v = memo.get(key);
    if (v === undefined) {
      v = facets(i * CELL, j * CELL, k * CELL);
      memo.set(key, v);
    }
    return v;
  };
  const [x, y, z] = [p[0] / CELL, p[1] / CELL, p[2] / CELL];
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [x - i, y - j, z - k];
  let out = 0;
  for (let c = 0; c < 8; c++) {
    const a = c & 1;
    const b = (c >> 1) & 1;
    const d = (c >> 2) & 1;
    out += g(i + a, j + b, k + d) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
  }
  return out;
};
const box: [Vec3, Vec3] = [
  [-0.12, -0.12, -0.12],
  [0.12, 0.12, 0.12],
];
const lum = (m: Mesh, i: number): number =>
  0.2126 * (m.colors[i * 3] ?? 0) +
  0.7152 * (m.colors[i * 3 + 1] ?? 0) +
  0.0722 * (m.colors[i * 3 + 2] ?? 0);

/** Mean |Δ luminance| across mesh edges: paint noise between neighbouring vertices. */
function edgeNoise(m: Mesh): number {
  let sum = 0;
  let n = 0;
  for (let t = 0; t < m.indices.length; t += 3)
    for (let e = 0; e < 3; e++) {
      sum += Math.abs(lum(m, m.indices[t + e] ?? 0) - lum(m, m.indices[t + ((e + 1) % 3)] ?? 0));
      n++;
    }
  return sum / n;
}

describe('bust skin painter', () => {
  it('paints a faceted mesh-field sphere without curvature streaks along its creases (D58)', () => {
    const m = skinMesh([{ field: lattice, bounds: box }], 0.006, {
      rng: createRng(3),
      tone: TONE,
      stencil: 0.004,
    });
    // A 4 mm Laplacian across the facet creases painted ≈ 0.027 per edge (streaks); the 10 mm
    // one leaves ≈ 0.007: the warm-top/cool-under gradient and the mottle.
    expect(edgeNoise(m)).toBeLessThan(0.01);
  }, 120_000);
  it('paints the scalp inside a hairline the hair colour, skin outside it (D57)', () => {
    const hair: Vec3 = [0.04, 0.02, 0.01];
    const m = skinMesh([{ field: lattice, bounds: box }], 0.008, {
      rng: createRng(3),
      tone: TONE,
      scalp: [{ line: (p) => 0.03 - p[2], color: hair }],
    });
    for (let i = 0; i * 3 < m.positions.length; i++) {
      const z = m.positions[i * 3 + 2] ?? 0;
      if (z > 0.04) expect(lum(m, i)).toBeLessThan(0.06);
      if (z < 0.02) expect(lum(m, i)).toBeGreaterThan(0.1);
    }
  });

  it('fails on bruised crevices (D512): a crease and an underside stay skin, a shade darker at most', () => {
    // The elf's palette: pale skin, a mauve `cool`, a red-brown cavity. Two overlapping balls
    // meet in a deep crease (an eye socket's lid fold, the under-eye), their undersides face down.
    const elf = {
      skin: [0.81, 0.55, 0.37] as Vec3,
      warm: [0.89, 0.63, 0.43] as Vec3,
      cool: [0.48, 0.35, 0.37] as Vec3,
      cavity: [0.19, 0.07, 0.06] as Vec3,
    };
    const ball =
      (c: Vec3, r: number): Field =>
      (p) =>
        dmath.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - r;
    const a = ball([0, 0, 0.03], 0.05);
    const b = ball([0, 0, -0.03], 0.05);
    const m = skinMesh(
      [
        {
          field: (p) => Math.min(a(p), b(p)),
          bounds: [
            [-0.06, -0.06, -0.09],
            [0.06, 0.06, 0.09],
          ],
        },
      ],
      0.004,
      { rng: createRng(5), tone: elf },
    );
    const L = 0.2126 * elf.skin[0] + 0.7152 * elf.skin[1] + 0.0722 * elf.skin[2];
    const violet = elf.skin[2] / elf.skin[0];
    let darkest = 1;
    let bluest = 0;
    for (let i = 0; i * 3 < m.positions.length; i++) {
      darkest = Math.min(darkest, lum(m, i) / L);
      bluest = Math.max(bluest, (m.colors[i * 3 + 2] ?? 0) / (m.colors[i * 3] ?? 1) / violet);
    }
    // The renderer shades the crease; the paint only deepens it (crevice colour a third of the
    // way at most). A bruise is darker than that, and bluer.
    expect(darkest).toBeGreaterThan(0.7);
    expect(bluest).toBeLessThan(1.12);
  });

  it('far: a vertex inside the scalp line keeps its own paint, the rest take their faces’ mean', () => {
    const line: Field = (p) => 0.03 - p[2];
    const ball = { shape: 'sphere' as const, at: [0, 0, 0] as Vec3, size: R };
    const build = (far: boolean): Mesh =>
      skinMesh([ball], 0.02, {
        rng: createRng(3),
        tone: TONE,
        bumps: 0.0005,
        speckle: 0.6,
        scalp: [{ line, color: [0.05, 0.03, 0.02] }],
        far,
      });
    const [near, far] = [build(false), build(true)];
    expect(far.positions).toEqual(near.positions);
    const at = (m: Mesh, v: number): number[] => [...m.colors.slice(v * 3, v * 3 + 3)];
    const same = { in: 0, out: 0 };
    const seen = { in: 0, out: 0 };
    for (let v = 0; v < near.positions.length / 3; v++) {
      const k = 0.03 - (near.positions[v * 3 + 2] ?? 0) < 0.004 ? 'in' : 'out';
      seen[k]++;
      if (at(far, v).join() === at(near, v).join()) same[k]++;
    }
    expect(seen.in).toBeGreaterThan(50);
    expect(seen.out).toBeGreaterThan(50);
    expect(same).toEqual({ in: seen.in, out: 0 });
  });

  it('far: that mean is the paint’s at the centres of the vertex’s faces', () => {
    // On a flat top nothing is shaded, and off the skin's own colour nothing is tinted: the paint
    // there is the sculpt's colour, which this test samples for itself.
    const edits: SculptEdit[] = [
      { shape: 'roundBox', at: [0, 0, 0], size: [0.3, 0.3, 0.1], color: [0.1, 0.5, 0.9] },
      {
        ...{ shape: 'sphere', at: [0.03, 0, 0.05], size: 0.03, op: 'paint', blend: 0.06 },
        color: [0.1, 0.9, 0.2],
      },
    ];
    const m = skinMesh(edits, 0.02, { rng: createRng(3), tone: TONE, far: true });
    const { colorAt } = sculptField(edits, { color: TONE.skin, mirror: 'y' });
    const at = (v: number): Vec3 => [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ];
    const sums = new Map<number, { r: number; g: number; b: number; n: number }>();
    for (let t = 0; t < m.indices.length; t += 3) {
      const tri = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      const [a, b, c] = tri.map(at) as [Vec3, Vec3, Vec3];
      const centre = [0, 1, 2].map((k) => ((a[k] ?? 0) + (b[k] ?? 0) + (c[k] ?? 0)) / 3);
      const paint = colorAt(centre as [number, number, number]);
      for (const v of tri) {
        const s = sums.get(v) ?? { r: 0, g: 0, b: 0, n: 0 };
        sums.set(v, { r: s.r + paint[0], g: s.g + paint[1], b: s.b + paint[2], n: s.n + 1 });
      }
    }
    let [flat, off, own] = [0, 0, 0];
    for (const [v, { r, g, b, n }] of sums) {
      const p = at(v);
      if (p[2] < 0.0499 || Math.max(Math.abs(p[0]), Math.abs(p[1])) > 0.1) continue;
      flat++;
      const mean = [r / n, g / n, b / n];
      const here = colorAt(p);
      for (const k of [0, 1, 2] as const) {
        off = Math.max(off, Math.abs((m.colors[v * 3 + k] ?? 0) - (mean[k] ?? 0)));
        own = Math.max(own, Math.abs(here[k] - (mean[k] ?? 0)));
      }
    }
    expect(flat).toBeGreaterThan(50);
    expect(off).toBeLessThan(1e-5);
    // (The vertex's own paint would not pass for the mean.)
    expect(own).toBeGreaterThan(0.01);
  });
});
