// The path tracer's BVH against brute force: misses are misses, the closest hit wins, filters drop
// hits, shadow rays stop at the first kept hit.

import { describe, expect, it } from 'bun:test';
import { dmath } from '../../core/index.ts';
import { newHit, PathBvh } from './bvh.ts';
import { buildBvh } from './bvh-build.ts';

/** A deterministic soup of n small triangles in the unit cube (LCG, no Math.random). */
function soup(n: number): { p: Float32Array; i: Uint32Array } {
  let s = 12345;
  const r = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const p = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) {
    const c = [r(), r(), r()];
    for (let v = 0; v < 3; v++)
      for (let k = 0; k < 3; k++) p[t * 9 + v * 3 + k] = (c[k] ?? 0) + (r() - 0.5) * 0.1;
  }
  return { p, i: new Uint32Array(n * 3).map((_, j) => j) };
}

/** Brute-force closest t over every triangle (Möller–Trumbore). */
function brute(p: Float32Array, o: number[], d: number[]): number {
  let best = Infinity;
  for (let t = 0; t < p.length / 9; t++) {
    const v = (j: number, k: number): number => p[t * 9 + j * 3 + k] ?? 0;
    const e1 = [0, 1, 2].map((k) => v(1, k) - v(0, k));
    const e2 = [0, 1, 2].map((k) => v(2, k) - v(0, k));
    const cr = (a: number[], b: number[]) => [
      (a[1] ?? 0) * (b[2] ?? 0) - (a[2] ?? 0) * (b[1] ?? 0),
      (a[2] ?? 0) * (b[0] ?? 0) - (a[0] ?? 0) * (b[2] ?? 0),
      (a[0] ?? 0) * (b[1] ?? 0) - (a[1] ?? 0) * (b[0] ?? 0),
    ];
    const dt = (a: number[], b: number[]) =>
      (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
    const pv = cr(d, e2);
    const det = dt(e1, pv);
    if (Math.abs(det) < 1e-18) continue;
    const s = [0, 1, 2].map((k) => (o[k] ?? 0) - v(0, k));
    const u = dt(s, pv) / det;
    const q = cr(s, e1);
    const w = dt(d, q) / det;
    const tt = dt(e2, q) / det;
    if (u >= 0 && w >= 0 && u + w <= 1 && tt > 0 && tt < best) best = tt;
  }
  return best;
}

describe('PathBvh', () => {
  const { p, i } = soup(2000);
  const bvh = new PathBvh(buildBvh(p, i));

  it('reports a miss for a ray that passes every triangle', () => {
    const h = newHit();
    expect(bvh.closest([5, 5, 5], [1, 0, 0], Infinity, h)).toBe(false);
    expect(h.tri).toBe(-1);
    expect(bvh.occluded([5, 5, 5], [0, 1, 0], Infinity)).toBe(false);
  });

  it('finds the same closest hit as brute force', () => {
    const h = newHit();
    for (let k = 0; k < 200; k++) {
      const o = [-1, (k % 20) / 20 + 0.02, Math.floor(k / 20) / 10 + 0.03];
      const d = [1, 0.05 * dmath.sin(k), 0.05 * dmath.cos(k)];
      const l = dmath.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0);
      const dn = d.map((x) => x / l);
      const want = brute(p, o, dn);
      const got = bvh.closest(o, dn, Infinity, h) ? h.t : Infinity;
      if (want === Infinity) expect(got).toBe(Infinity);
      else expect(Math.abs(got - want)).toBeLessThan(1e-9);
    }
  });

  it('skips hits the filter rejects and respects tmax', () => {
    const tri = new Float32Array([0, -1, -1, 0, 1, -1, 0, 0, 1, 1, -1, -1, 1, 1, -1, 1, 0, 1]);
    const two = new PathBvh(buildBvh(tri, new Uint32Array([0, 1, 2, 3, 4, 5])));
    const h = newHit();
    expect(two.closest([-1, 0, 0], [1, 0, 0], Infinity, h)).toBe(true);
    expect(h.tri).toBe(0);
    expect(h.t).toBeCloseTo(1, 12);
    expect(two.closest([-1, 0, 0], [1, 0, 0], Infinity, h, (t) => t !== 0)).toBe(true);
    expect(h.tri).toBe(1);
    expect(two.closest([-1, 0, 0], [1, 0, 0], 0.5, h)).toBe(false);
    expect(two.occluded([-1, 0, 0], [1, 0, 0], Infinity, () => false)).toBe(false);
    expect(two.occluded([-1, 0, 0], [1, 0, 0], 1.5)).toBe(true);
  });

  it('hits an edge that lies in the face of its own box, along the ray (0 ÷ 0 in the slab test)', () => {
    const tri = new Float32Array([0, -1, 0, 0, 1, 0, 1, 0, 0]);
    const one = new PathBvh(buildBvh(tri, new Uint32Array([0, 1, 2])));
    const h = newHit();
    expect(one.closest([0, 0, 1], [0, 0, -1], Infinity, h)).toBe(true);
    expect(h.t).toBe(1);
    expect(one.occluded([0, 0, 1], [0, 0, -1], Infinity)).toBe(true);
  });

  it('answers a tie with the first triangle in tree order, from either side', () => {
    // Every triangle twice, at the same place: whichever child is nearer, slot order decides.
    const { p: q } = soup(400);
    const both = new Float32Array(q.length * 2);
    both.set(q);
    both.set(q, q.length);
    const data = buildBvh(
      both,
      new Uint32Array(both.length / 3).map((_, j) => j),
    );
    const slotOf = new Map(Array.from(data.id, (t, slot) => [t, slot]));
    const twice = new PathBvh(data);
    const h = newHit();
    let hits = 0;
    for (let k = 0; k < 400; k++) {
      const way = k % 2 ? 1 : -1;
      const o = [0.5 - 2 * way, (k % 20) / 20 + 0.02, Math.floor(k / 20) / 20 + 0.02];
      if (!twice.closest(o, [way, 0, 0], Infinity, h)) continue;
      hits++;
      const twin = (h.tri + 400) % 800;
      expect(slotOf.get(h.tri) ?? Infinity).toBeLessThan(slotOf.get(twin) ?? -1);
    }
    expect(hits).toBeGreaterThan(100);
  });

  // A face that lies in the studio floor: `tmax` is the distance to the floor's plane, a rounding
  // before or after the start of the face's flat box. Past `tmax` there is nothing, however close.
  it('never opens a box that starts past tmax, once or with a twin that ties', () => {
    const face = [-3, -3, 0.7, 3, -3, 0.7, 0, 4, 0.7];
    for (const copies of [1, 2]) {
      const p = new Float32Array(Array.from({ length: copies }, () => face).flat());
      const flat = new PathBvh(
        buildBvh(
          p,
          new Uint32Array(copies * 3).map((_, j) => j),
        ),
      );
      const plane = p[2] ?? 0;
      let past = 0;
      let kept = 0;
      for (let k = 0; k < 500; k++) {
        const o = [(k % 23) / 23, (k % 19) / 19, 1.1 + k * 0.0137];
        const d = [0.013 * (k % 7), 0.017 * (k % 5), -1 + 0.0009 * k];
        const tmax = (plane - (o[2] ?? 0)) / (d[2] ?? 0);
        const start = (plane - (o[2] ?? 0)) * (1 / (d[2] ?? 0));
        const h = newHit();
        const found = flat.closest(o, d, tmax, h);
        if (start > tmax) {
          past++;
          expect([k, found, flat.occluded(o, d, tmax)]).toEqual([k, false, false]);
        } else if (found) {
          kept++;
          expect(h.t).toBeLessThan(tmax);
        }
      }
      expect(past).toBeGreaterThan(20);
      expect(kept).toBeGreaterThan(20);
    }
  });

  it('builds over an empty scene', () => {
    const empty = new PathBvh(buildBvh(new Float32Array(0), new Uint32Array(0)));
    expect(empty.closest([0, 0, 0], [1, 0, 0], Infinity, newHit())).toBe(false);
  });

  it('shows the front of a sheet with two sides, in either order and from either side', () => {
    const one = [0, -1, -1, 0, 1, -1, 0, 0, 1];
    const two = [0, -1, -1, 0, 0, 1, 0, 1, -1]; // the same three corners, turned
    const h = newHit();
    for (const [first, second, front] of [
      [one, two, 0],
      [two, one, 1],
    ] as const) {
      const sheet = new PathBvh(
        buildBvh(new Float32Array([...first, ...second]), new Uint32Array([0, 1, 2, 3, 4, 5])),
      );
      expect(sheet.closest([1, 0.1, 0.2], [-1, 0, 0], Infinity, h)).toBe(true);
      expect(h.tri).toBe(front);
      expect(sheet.closest([-1, 0.1, 0.2], [1, 0, 0], Infinity, h)).toBe(true);
      expect(h.tri).toBe(1 - front);
      // The front taken away by the filter leaves the back.
      expect(sheet.closest([1, 0.1, 0.2], [-1, 0, 0], Infinity, h, (t) => t !== front)).toBe(true);
      expect(h.tri).toBe(1 - front);
    }
  });

  it('finds the front of a sheet though an unrelated front lies at the very same distance', () => {
    const own = [0, -1, -1, 0, 1, -1, 0, 0, 1];
    const back = [0, -1, -1, 0, 0, 1, 0, 1, -1];
    const other = [-1, -1, -1, 1, 1, -1, 0, 0, 1]; // the plane x = y, which meets the ray there too
    const h = newHit();
    for (const [order, seen] of [
      [[back, other, own], own],
      [[back, own, other], own],
      [[own, back, other], own],
      [[other, back, own], other], // no back comes first: the first of equals stays
    ] as const) {
      const bvh = new PathBvh(
        buildBvh(
          new Float32Array(order.flat()),
          Uint32Array.from({ length: 9 }, (_, i) => i),
        ),
      );
      expect(bvh.closest([1, 0, 0], [-1, 0, 0], Infinity, h)).toBe(true);
      expect([h.t, order[h.tri]]).toEqual([1, [...seen]]);
    }
  });

  it('keeps a back that is nearer by a hair, unless the front behind it is its own other side', () => {
    const back = [0, -1, -1, 0, 0, 1, 0, 1, -1];
    // x = y − 0.1, which meets the sheet where the ray does, and its corners round behind it.
    const slant = [-1.1, -1, -1, 0.9, 1, -1, -0.1, 0, 1];
    const pair = new PathBvh(
      buildBvh(new Float32Array([...back, ...slant]), new Uint32Array([0, 1, 2, 3, 4, 5])),
    );
    const h = newHit();
    expect(pair.closest([1, 0.1, 0.2], [-1, 0, 0], Infinity, h)).toBe(true);
    expect(h.tri).toBe(0);
  });
});
