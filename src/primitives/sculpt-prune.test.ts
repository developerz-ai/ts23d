import { heapStats } from 'bun:jsc';
import { describe, expect, it } from 'bun:test';
import { createRng, type Rng, type Vec3 } from '../core/index.ts';
import { type SculptEdit, sculptField } from './sculpt.ts';
import { BUSY, LIMB, PUSHED, SKIN } from './sculpt-fixtures.ts';
import { type FoldList, fold, fullList } from './sculpt-fold.ts';
import { narrow, prunedFold } from './sculpt-prune.ts';
import { compile } from './sculpt-tree.ts';

type Kernel = 'quad' | 'cubic';
const BOX: [Vec3, Vec3] = [
  [-0.2, -0.2, -0.2],
  [1.4, 0.2, 0.3],
];
const list = (edits: SculptEdit[], kernel: Kernel = 'quad'): FoldList =>
  fullList(compile(edits, SKIN, true, 'sculpt', kernel), SKIN);

/** Points in clusters, as a mesher asks: a small walk from each of many random places. */
function* clusters(rng: Rng, [lo, hi]: readonly [Vec3, Vec3], places: number): Generator<Vec3> {
  for (let i = 0; i < places; i++) {
    const c: Vec3 = [rng.range(lo[0], hi[0]), rng.range(lo[1], hi[1]), rng.range(lo[2], hi[2])];
    const w = rng.pick([0.002, 0.01, 0.04]);
    for (let j = 0; j < 40; j++)
      yield [c[0] + rng.range(-w, w), c[1] + rng.range(-w, w), c[2] + rng.range(-w, w)];
  }
}

const bits = (xs: readonly number[]): BigUint64Array =>
  new BigUint64Array(Float64Array.from(xs).buffer);

describe('pruned fold', () => {
  it('is the full fold bit for bit: distance and colour, every edit kind, both kernels', () => {
    const rng = createRng(4);
    const a = new Float64Array(3);
    const b = new Float64Array(3);
    for (const edits of [BUSY, PUSHED, LIMB])
      for (const kernel of ['quad', 'cubic'] as const) {
        const full = list(edits, kernel);
        const pruned = prunedFold(full, BOX);
        const got: number[] = [];
        const want: number[] = [];
        for (const p of clusters(rng, BOX, 150)) {
          got.push(pruned(p, null), pruned(p, a), ...a);
          want.push(fold(full, p, 0, null), fold(full, p, 0, b), ...b);
        }
        expect(bits(got)).toEqual(bits(want));
      }
  });

  it('a field steeper than anything guessed costs a fuller list, never a wrong value', () => {
    // Values climb 30 m per metre here, so what a cube's centre promises about its corners is
    // wrong: each guard has to notice, over the running value, under it, and at a dropped start.
    const cliff: SculptEdit = {
      field: (p) => 30 * p[0],
      bounds: [
        [-0.2, -0.2, -0.2],
        [0.2, 0.2, 0.2],
      ],
    };
    const bite: SculptEdit = { shape: 'sphere', at: [0.05, 0, 0], size: 0.03, op: 'subtract' };
    const rng = createRng(8);
    const near: [Vec3, Vec3] = [
      [-0.06, -0.1, -0.1],
      [0.1, 0.1, 0.1],
    ];
    for (const edits of [
      [cliff, ...LIMB],
      [cliff, bite],
      [...LIMB, cliff],
    ]) {
      const full = list(edits);
      const pruned = prunedFold(full, BOX);
      let refused = 0;
      for (const p of clusters(rng, near, 150)) {
        const want = fold(full, p, 0, null);
        expect(pruned(p, null)).toBe(want);
        const c: Vec3 = [p[0] + rng.range(-0.01, 0.01), p[1], p[2]];
        const got = fold(narrow(full, c, 0.012), p, Math.abs(p[0] - c[0]), null);
        if (Number.isNaN(got)) refused++;
        else expect(got).toBe(want);
      }
      expect(refused).toBeGreaterThan(20);
    }
  });

  it('the floor of a cube holds: no point of it folds lower, pushes and blends included', () => {
    const rng = createRng(17);
    for (const edits of [BUSY, PUSHED, LIMB])
      for (let n = 1; n <= edits.length; n += 2) {
        const full = list(edits.slice(0, n), n % 4 === 1 ? 'quad' : 'cubic');
        for (let i = 0; i < 60; i++) {
          // Every other cube on the strokes' path, where they push hardest.
          const w = i % 2 === 0 ? 0.2 : 0.01;
          const x = i % 2 === 0 ? 0 : 0.1;
          const c: Vec3 = [x + rng.range(-w, w), rng.range(-w, w), rng.range(-w, w)];
          const a = rng.pick([0.002, 0.01, 0.04]);
          const cube = narrow(full, c, a);
          for (let j = 0; j < 20; j++) {
            const u: Vec3 = [rng.range(-a, a), rng.range(-a, a), rng.range(-a, a)];
            const v = fold(full, [c[0] + u[0], c[1] + u[1], c[2] + u[2]], 0, null);
            const t = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
            expect(v).toBeGreaterThanOrEqual(cube.lo);
            expect(v).toBeGreaterThanOrEqual(cube.near - cube.slope * t);
          }
        }
      }
  });

  it('a cube keeps what it can see: the far end of a limb is not in its list', () => {
    const full = list(LIMB);
    const c: Vec3 = [0.3, 0.01, 0.03];
    const short = narrow(full, c, 0.005);
    expect(full.nodes.length).toBe(LIMB.length);
    expect(short.nodes.length).toBeLessThan(9);
    expect(short.start).toBeLessThan(Number.POSITIVE_INFINITY);
    expect(fold(short, c, 0, null)).toBe(fold(full, c, 0, null));
  });

  it('an edit whose value overflows at the centre of a cube is still asked elsewhere in it', () => {
    const ball: SculptEdit = { shape: 'sphere', at: [2, 0, 0], size: 0.1 };
    const slab: SculptEdit = {
      shape: 'superellipsoid',
      at: [0, 0, 0],
      size: [1, 1, 1],
      power: 2048,
    };
    const full = fullList(compile([ball, ball, slab], SKIN, false), SKIN);
    const pruned = prunedFold(full, [
      [-1.8, -1.8, -1.8],
      [2.1, 1.8, 1.8],
    ]);
    const p: Vec3 = [0.75, 0, 0];
    expect(fold(full, p, 0, null)).toBeLessThan(0);
    for (let i = 0; i < 40; i++) expect(pruned(p, null)).toBe(fold(full, p, 0, null));
  });

  it('counts what its lists hold, not only its cubes: edits on one spot stay in every list', () => {
    const heap = Array.from({ length: 1500 }, (_, i): SculptEdit => {
      return { shape: 'sphere', at: [0, 0, 0], size: 0.5 + i * 1e-6 };
    });
    const full = fullList(compile(heap, SKIN, false), SKIN);
    const box: [Vec3, Vec3] = [
      [-0.5, -0.5, -0.5],
      [0.5, 0.5, 0.5],
    ];
    const pruned = prunedFold(full, box);
    Bun.gc(true);
    const before = heapStats().heapSize + heapStats().extraMemorySize;
    for (const p of clusters(createRng(4), box, 250)) pruned(p, null);
    Bun.gc(true);
    const after = heapStats().heapSize + heapStats().extraMemorySize;
    pruned([0, 0, 0], null); // still alive when it was measured
    expect((after - before) / 1_048_576).toBeLessThan(40);
  }, 120_000);

  it('holds no more cubes than it may keep, and gives the same bits after dropping them', () => {
    const full = list(LIMB);
    const points = [...clusters(createRng(33), BOX, 600)];
    const want = points.map((p) => fold(full, p, 0, null));
    const held = (kept?: number): number => {
      const pruned = prunedFold(full, BOX, kept);
      Bun.gc(true);
      const before = heapStats().objectCount;
      expect(bits(points.map((p) => pruned(p, null)))).toEqual(bits(want));
      Bun.gc(true);
      const after = heapStats().objectCount;
      pruned([0, 0, 0], null); // still alive when it was measured
      return after - before;
    };
    expect(held()).toBeGreaterThan(10_000);
    expect(held(64)).toBeLessThan(4_000);
  });

  it('gives the bits it always gave: fingerprints of 20,000 points per sculpt', () => {
    const got = [BUSY, PUSHED, LIMB].map((edits) => {
      const f = sculptField(edits, { color: SKIN, mirror: 'y' });
      let h = 0x811c9dc5;
      for (const p of clusters(createRng(21), BOX, 500))
        for (const word of new Uint32Array(Float64Array.of(f.field(p), ...f.colorAt(p)).buffer))
          h = Math.imul(h ^ word, 0x01000193);
      return (h >>> 0).toString(16);
    });
    expect(got).toEqual(['ae2abd82', '5c819306', 'b697b48b']);
  });
});
