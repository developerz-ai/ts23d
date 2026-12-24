// The dogwoods far off, as a passer-by sees them: only the opaque texels of the leaf cards count, from
// all round. Failure first: every card stood square to the bush's radius, so the ones that make its
// outline were edge-on: one side was a bare stem with specks of leaf and berry in the air.

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  DEFAULT_SHEET,
  dmath,
  type Mesh,
  type PaintedSheet,
  type StripId,
  sheetFor,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { add, cross, dot, mul, sub, unit } from './cards.ts';
import { bush_dogwood, bush_dogwood_fruiting } from './ground_cover.ts';
import { BERRY_HEAD } from './strips.ts';
import { TWIG } from './twig.ts';

const BUSHES = [bush_dogwood, bush_dogwood_fruiting] as const;
/** The shipped plant and other ones: the far cards are dealt by the seed. */
const SEEDS = [undefined, 1, 3, 5] as const;
const PIXEL = 0.01;

const leavesOf = (c: CompiledAsset): Mesh => {
  const m = c.parts.find((p) => p.name === 'leaves')?.mesh;
  if (!m) throw new Error('no leaves');
  return m;
};
const grown = (a: (typeof BUSHES)[number], lod: 0 | 2, seed?: number): CompiledAsset =>
  compile(a, seed === undefined ? { lod } : { lod, seed });
/** Both bushes' strips and cells; small, as a far plant is. */
const sheet: PaintedSheet = sheetFor(
  [grown(bush_dogwood_fruiting, 0), grown(bush_dogwood_fruiting, 2)],
  {
    ...DEFAULT_SHEET,
    size: 1024,
  },
);
const opaque = (u: number, v: number): boolean => {
  const at = (x: number): number =>
    Math.min(sheet.size - 1, Math.max(0, Math.floor(x * sheet.size)));
  return (sheet.albedo[(at(v) * sheet.size + at(u)) * 4 + 3] ?? 0) > 127;
};

interface Corner {
  readonly p: Vec3;
  readonly uv: readonly [number, number];
}
const cornersOf = (m: Mesh, t: number): Corner[] =>
  [0, 1, 2].map((k) => {
    const i = m.indices[t + k] ?? 0;
    return {
      p: [m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0, m.positions[i * 3 + 2] ?? 0],
      uv: [m.uvs[i * 2] ?? 0, m.uvs[i * 2 + 1] ?? 0],
    };
  });

/** Leaf seen on the outline, m², left and right of the middle: further out than `band` metres. */
function outline(m: Mesh, azimuth: number, elevation: number, band: number): [number, number] {
  const [a, e] = [(azimuth * Math.PI) / 180, (elevation * Math.PI) / 180];
  const right: Vec3 = [-dmath.sin(a), dmath.cos(a), 0];
  const up: Vec3 = [-dmath.cos(a) * dmath.sin(e), -dmath.sin(a) * dmath.sin(e), dmath.cos(e)];
  const seen = new Set<number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const c = cornersOf(m, t).map(({ p, uv }) => ({
      x: dot(p, right) / PIXEL,
      y: dot(p, up) / PIXEL,
      uv,
    }));
    const [p, q, r] = c;
    if (!p || !q || !r) continue;
    const area = (q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y);
    if (Math.abs(area) < 1e-9) continue;
    const xs = c.map((k) => k.x);
    if (Math.max(...xs) < band / PIXEL && Math.min(...xs) > -band / PIXEL) continue;
    const ys = c.map((k) => k.y);
    for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++)
      for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) {
        if (Math.abs(x * PIXEL) < band) continue;
        const u = ((q.x - x) * (r.y - y) - (r.x - x) * (q.y - y)) / area;
        const v = ((r.x - x) * (p.y - y) - (p.x - x) * (r.y - y)) / area;
        const w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const mix = (k: 0 | 1): number => u * p.uv[k] + v * q.uv[k] + w * r.uv[k];
        if (opaque(mix(0), mix(1))) seen.add((y + 1000) * 4096 + x + 2048);
      }
  }
  let left = 0;
  for (const k of seen) if (k % 4096 < 2048) left++;
  return [left * PIXEL * PIXEL, (seen.size - left) * PIXEL * PIXEL];
}

describe.each(BUSHES.map((a) => [a.name, a] as const))('%s far off', (_, a) => {
  it('is leafy to its outline on both sides, from wherever one looks', () => {
    const band = 0.55 * ((a.real?.width ?? 1) / 2);
    const views = [0, 25].flatMap((el) =>
      Array.from({ length: 12 }, (_, k) => [k * 30 + (el ? 15 : 0), el] as const),
    );
    for (const seed of SEEDS) {
      const [near, far] = [leavesOf(grown(a, 0, seed)), leavesOf(grown(a, 2, seed))];
      const sides = views.flatMap(([az, el]) => outline(near, az, el, band));
      const usual = sides.reduce((s, v) => s + v, 0) / sides.length;
      for (const [az, el] of views) {
        const [l, r] = outline(far, az, el, band);
        const at = `seed ${seed ?? 'shipped'}, ${az}°/${el}°`;
        expect(Math.min(l, r) / usual, `leaf on the thinner side, ${at}`).toBeGreaterThan(0.35);
        expect(
          Math.min(l, r) / Math.max(l, r),
          `one side against the other, ${at}`,
        ).toBeGreaterThan(0.35);
      }
    }
  }, 120_000);
});

/** How far each card on `strip` lies from upright: 0, its face looks sideways, to 1, it lies flat. */
function flatness(m: Mesh, strip: StripId, from = 0): number[] {
  const r = stripRect(strip);
  return Array.from({ length: m.indices.length / 6 }, (_, q) => {
    const [a, b, c] = cornersOf(m, q * 6);
    if (!a || !b || !c || a.uv[1] < r.v0 || a.uv[1] > r.v1) return [];
    if ((a.p[2] + b.p[2] + c.p[2]) / 3 < from) return [];
    return [Math.abs(unit(cross(sub(b.p, a.p), sub(c.p, a.p)))[2])];
  }).flat();
}

describe.each(BUSHES.map((a) => [a.name, a] as const))('the top of %s', (_, a) => {
  // Failure first (D1427): the top boughs lay almost flat (0.78), a grey lid that threw back the sky, and
  // at LOD1 the top sprays and the berry heads were lines in the air for whoever stood beside the bush.
  it('does not lie flat far off', () => {
    for (const seed of SEEDS) {
      const at = `seed ${seed ?? 'shipped'}`;
      expect(Math.max(...flatness(leavesOf(grown(a, 2, seed)), TWIG)), at).toBeLessThan(0.65);
      const mid = leavesOf(compile(a, seed === undefined ? { lod: 1 } : { lod: 1, seed }));
      const top = flatness(mid, TWIG, 0.8 * (a.real?.height ?? 1));
      expect(top.reduce((s, z) => s + z, 0) / top.length, at).toBeLessThan(0.785);
      const heads = flatness(mid, BERRY_HEAD);
      expect(heads.length, at).toBe(a === bush_dogwood_fruiting ? 22 : 0);
      // Two cards to a head, crossed: it shows from the side by one of them.
      for (let k = 0; k < heads.length; k += 2)
        expect(Math.min(heads[k] ?? 1, heads[k + 1] ?? 1), at).toBeLessThan(0.9);
    }
  });
});

describe('the far berry heads', () => {
  it('sit on leaves: hardly any of one hangs over the gaps or off the bush', () => {
    const rect = stripRect(BERRY_HEAD);
    const isHead = (c: readonly Corner[]): boolean =>
      c.every(({ uv }) => uv[1] > rect.v0 && uv[1] < rect.v1);
    for (const seed of SEEDS) {
      const m = leavesOf(grown(bush_dogwood_fruiting, 2, seed));
      const all = Array.from({ length: m.indices.length / 3 }, (_, t) => cornersOf(m, t * 3));
      const cards = all.filter((c) => !isHead(c));
      const heads = all.filter(isHead);
      expect(heads.length).toBe(12);
      for (let h = 0; h < heads.length; h += 2) {
        const pts = [...(heads[h] ?? []), ...(heads[h + 1] ?? [])].map((c) => c.p);
        const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k] ?? 0)));
        const hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k] ?? 0)));
        const heart = lo.map((v, k) => (v + (hi[k] ?? 0)) / 2) as unknown as Vec3;
        // Share of a head's disc with leaf right behind it, on the card it stands off by 3 cm.
        let backed = 0;
        const spots = 24;
        for (let s = 0; s < spots; s++) {
          const r = 0.045 * Math.sqrt((s + 0.5) / spots);
          const hit = cards.some(([p, q, k]) => {
            if (!p || !q || !k) return false;
            const n = unit(cross(sub(q.p, p.p), sub(k.p, p.p)));
            const off = dot(sub(heart, p.p), n);
            if (Math.abs(off) > 0.035) return false;
            const e = unit(cross(n, [0, 0, 1]));
            const f = cross(n, e);
            const turn = s * 2.399963;
            const x = add(
              add(add(heart, n, -off), mul(e, r * dmath.cos(turn))),
              mul(f, r * dmath.sin(turn)),
            );
            const area = dot(cross(sub(q.p, p.p), sub(k.p, p.p)), n);
            const [u, v] = [
              dot(cross(sub(q.p, x), sub(k.p, x)), n) / area,
              dot(cross(sub(k.p, x), sub(p.p, x)), n) / area,
            ];
            const w = 1 - u - v;
            if (u < 0 || v < 0 || w < 0) return false;
            return opaque(
              u * p.uv[0] + v * q.uv[0] + w * k.uv[0],
              u * p.uv[1] + v * q.uv[1] + w * k.uv[1],
            );
          });
          if (hit) backed++;
        }
        expect(backed / spots, `seed ${seed ?? 'shipped'}, head ${h / 2}`).toBeGreaterThan(0.85);
      }
    }
  });
});
