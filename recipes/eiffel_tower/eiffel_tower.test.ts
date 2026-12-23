// The far LOD stays a see-through lattice: the legs and shaft are cutout parts mapped onto the
// lattice strip, and the strip's painted coverage really has holes. Failure first: LOD2 drew the
// four legs as solid opaque frustums, a value and density pop at the switch.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { eiffel_tower } from './eiffel_tower.ts';
import { FAR_LATTICE, lattice, PANELS } from './far.ts';

describe('eiffel_tower far lattice', () => {
  const far = compiled(eiffel_tower, 2);
  const legs = far.parts.filter((p) => /^leg_\d$/.test(p.name));

  it('draws every far leg as a cutout part on the lattice strip', () => {
    expect(legs.length).toBe(4);
    const r = stripRect(FAR_LATTICE);
    for (const leg of legs) {
      expect(leg.surface).toBe('cutout');
      const uv = leg.mesh?.uvs ?? new Float32Array();
      for (let i = 1; i < uv.length; i += 2) {
        expect(uv[i] ?? 0).toBeGreaterThanOrEqual(r.v0);
        expect(uv[i] ?? 0).toBeLessThanOrEqual(r.v1);
      }
    }
  });

  it('stands on its stones, on bars no thicker than twice the posts up close', () => {
    expect(far.parts.filter((p) => /^pedestal_\d$/.test(p.name)).length).toBe(4);
    const leg = legs[0]?.mesh;
    const r = stripRect(FAR_LATTICE);
    if (!leg) throw new Error('no far leg');
    let post = 0;
    while (lattice(post / 1000, 0.3, 1e-3, 1e-3) > 0.5) post++;
    let thickest = 0;
    // Along the foot of each face: metres to a panel, times what the posts at its two sides take of it.
    for (let t = 0; t < leg.indices.length; t++) {
      const [a = 0, b = 0] = [t, t - (t % 3) + ((t + 1) % 3)].map((i) => leg.indices[i] ?? 0);
      const [p = [], q = []] = [a, b].map((v) => Array.from(leg.positions.slice(v * 3, v * 3 + 3)));
      if ((p[2] ?? 0) > 0.1 || (q[2] ?? 0) > 0.1) continue;
      const long = dmath.hypot((p[0] ?? 0) - (q[0] ?? 0), (p[1] ?? 0) - (q[1] ?? 0));
      const u = Math.abs((leg.uvs[a * 2] ?? 0) - (leg.uvs[b * 2] ?? 0)) / (r.u1 - r.u0);
      thickest = Math.max(thickest, ((long / (u * PANELS)) * 2 * post) / 1000);
    }
    expect(thickest).toBeGreaterThan(0.5);
    expect(thickest).toBeLessThan(2.8);
  });

  it('paints a lattice with holes: about half the panel open, its quarter points clear', () => {
    let on = 0;
    const n = 64;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) on += lattice((i + 0.5) / n, (j + 0.5) / n, 1 / n, 1 / n);
    const cover = on / (n * n);
    expect(cover).toBeGreaterThan(0.3);
    expect(cover).toBeLessThan(0.7);
    // Between the cross and the frame: open, so the sky shows through.
    expect(lattice(0.5, 0.2, 1 / n, 1 / n)).toBe(0);
    // On a corner post and on the cross: solid.
    expect(lattice(0.02, 0.5, 1 / n, 1 / n)).toBe(1);
    expect(lattice(0.5, 0.5, 1 / n, 1 / n)).toBe(1);
  });
});

/** Middles of the members at least `wide` both ways that `m` has at height `z`, where a plane cuts it. */
function cutAt(m: Mesh, z: number, wide: number): number[][] {
  const key = (p: readonly number[]): string => p.map((c) => Math.round(c * 1e3)).join(' ');
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let top = k;
    for (let up = root.get(top); up !== undefined && up !== top; up = root.get(top)) top = up;
    return top;
  };
  const points = new Map<string, readonly number[]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = (m.indices[t + k] ?? 0) * 3;
      return [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0] as const;
    });
    const cut: (readonly number[])[] = [];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [v[k], v[(k + 1) % 3]];
      if (!a || !b || a[2] < z === b[2] < z) continue;
      const s = (z - a[2]) / (b[2] - a[2]);
      cut.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]);
    }
    for (const p of cut) if (!root.has(key(p))) root.set(key(p), key(p));
    for (const p of cut) points.set(key(p), p);
    const [p, q] = cut;
    if (p && q) root.set(find(key(p)), find(key(q)));
  }
  const loops = new Map<string, (readonly number[])[]>();
  for (const [k, p] of points) loops.set(find(k), [...(loops.get(find(k)) ?? []), p]);
  return [...loops.values()].flatMap((loop) => {
    const [xs, ys] = [loop.map((p) => p[0] ?? 0), loop.map((p) => p[1] ?? 0)];
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    return Math.min(x1 - x0, y1 - y0) > wide ? [[(x0 + x1) / 2, (y0 + y1) / 2]] : [];
  });
}

// What the tower stands on and what holds what. Failure first: the inner uprights ended as blunt posts at
// panel 17 (the plate has them meet there and run on), the arches stood on the ground 3 m beside the stones, and so did the lift tracks.
describe('eiffel_tower bearings', () => {
  for (const lod of [0, 1] as const) {
    const near = new Map(compiled(eiffel_tower, lod).parts.map((p) => [p.name, p.mesh]));
    const mesh = (name: string): Mesh => {
      const m = near.get(name);
      if (!m) throw new Error(`no part '${name}'`);
      return m;
    };

    it(`LOD${lod}: the inner uprights meet in the middle of each face and run on as one`, () => {
      for (let q = 0; q < 4; q++) {
        // Three to a leg, the inner two nearer the middle the higher; then its corner and one middle.
        const inner = [120, 140, 165].map((z) => {
          const cut = cutAt(mesh(`leg_${q}`), z, 0.75);
          expect([q, z, cut.length]).toEqual([q, z, 3]);
          return Math.min(...cut.flat().map(Math.abs));
        });
        expect(inner).toEqual([...inner].sort((a, b) => b - a));
        for (const z of [180, 200, 220]) {
          const cut = cutAt(mesh(`leg_${q}`), z, 0.6);
          const middle = cut.filter((at) => at.some((c) => Math.abs(c) < 0.1));
          expect([q, z, cut.length, middle.length]).toEqual([q, z, 2, 1]);
        }
      }
    });

    it(`LOD${lod}: the bay between the inner uprights is braced to where they meet`, () => {
      // The last ten metres under panel 17 stood open: the bay is three metres wide at their foot.
      for (let q = 0; q < 4; q++) {
        const { positions: P, indices } = mesh(`leg_${q}`);
        // A brace crosses the middle of the face somewhere in that bay.
        const middle = Array.from({ length: indices.length / 3 }, (_, t) => t).filter((t) => {
          const at = (c: number): number[] =>
            [0, 1, 2].map((k) => P[(indices[t * 3 + k] ?? 0) * 3 + c] ?? 0);
          const across = (v: number[]): boolean => Math.min(...v) < -0.1 && Math.max(...v) > 0.1;
          return (
            Math.min(...at(2)) > 161 &&
            Math.min(...at(2)) < 166 &&
            Math.max(...at(2)) > 169 &&
            (across(at(0)) || across(at(1)))
          );
        });
        expect([q, middle.length > 0]).toEqual([q, true]);
      }
    });

    /** Every stone's top is one flat square: its two ends along X and along Y. */
    const stonesOf = (): number[][] =>
      [0, 1, 2, 3].flatMap((q) => {
        const m = mesh(`pedestal_${q}`);
        const tops: number[][] = [];
        for (let t = 0; t < m.indices.length; t += 3) {
          const ids = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
          if (!ids.every((i) => (m.normals[i + 2] ?? 0) > 0.9)) continue;
          const [xs, ys] = [0, 1].map((c) => ids.map((i) => m.positions[i + c] ?? 0));
          tops.push([
            Math.min(...(xs ?? [])),
            Math.max(...(xs ?? [])),
            Math.min(...(ys ?? [])),
            Math.max(...(ys ?? [])),
          ]);
        }
        return tops;
      });
    it(`LOD${lod}: every post goes into the middle of its stone, clear of the edges`, () => {
      const stones = stonesOf();
      for (let q = 0; q < 4; q++)
        for (const z of [0.1, 1.9]) {
          const posts = cutAt(mesh(`leg_${q}`), z, 1.2);
          expect(posts.length).toBeGreaterThanOrEqual(4);
          // A post is 1.4 m thick: half of that and a hand.
          for (const [x = 0, y = 0] of posts) {
            const on = stones.some(
              ([x0 = 0, x1 = 0, y0 = 0, y1 = 0]) => Math.min(x - x0, x1 - x, y - y0, y1 - y) > 0.8,
            );
            expect([q, z, x, y, on]).toEqual([q, z, x, y, true]);
          }
        }
    });

    it(`LOD${lod}: arches and lift tracks stand on stone`, () => {
      const stones = stonesOf();
      expect(stones.length).toBeGreaterThan(0);
      for (const name of ['arch_0', 'arch_1', 'arch_2', 'arch_3', 'lift_0', 'lift_2']) {
        const feet = cutAt(mesh(name), 1, 0.2);
        expect([name, feet.length > 0]).toEqual([name, true]);
        for (const [x = 0, y = 0] of feet) {
          const on = stones.some(
            ([x0 = 0, x1 = 0, y0 = 0, y1 = 0]) => x > x0 && x < x1 && y > y0 && y < y1,
          );
          expect([name, x, y, on]).toEqual([name, x, y, true]);
        }
      }
    });
  }
});
