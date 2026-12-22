// The drake's hide: scales with a drawn seam on every LOD, as wide along the limb as round it, and
// running on from one triangle to the next. Failure first: the sculpt's own flat projection.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  defineAsset,
  type Lod,
  type Mesh,
  type StripId,
  sdf,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { v3 } from '../_lib/creature/curve.ts';
import { bodyMesh } from './body.ts';
import { HALVES, HIDE, RANK, scaleAt, WIDTH } from './hide.ts';

const SLOW = 180_000;

interface Corner {
  readonly p: Vec3;
  /** Place on the hide in scale widths, along and round. */
  readonly x: number;
  readonly y: number;
}

/** A mesh made inside a build: made outside one, its custom strips count against every later asset of
 *  the process that holds the same rows. */
function built(make: () => Mesh, lod: Lod = 0): Mesh {
  const asset = defineAsset({
    name: 'hide_sample',
    kind: 'prop',
    budget: { triangles: [150_000, 30_000, 4_000] },
    build: (ctx) => {
      ctx.part('sample', make());
    },
  });
  const mesh = compile(asset, { lod }).parts[0]?.mesh;
  if (!mesh) throw new Error('the sample has no mesh');
  return mesh;
}

const area = (t: readonly Vec3[]): number =>
  v3.len(v3.cross(v3.sub(t[1] as Vec3, t[0] as Vec3), v3.sub(t[2] as Vec3, t[0] as Vec3))) / 2;

/** The triangles on the hide's strip, as corners, and the share of the skin they cover. */
function onHide(m: Mesh): { tris: [Corner, Corner, Corner][]; share: number } {
  const r = stripRect(HIDE);
  const corner = (i: number): Corner => ({
    p: [m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0, m.positions[i * 3 + 2] ?? 0],
    x: ((((m.uvs[i * 2] ?? 0) - r.u0) / (r.u1 - r.u0)) * r.metres) / WIDTH,
    y: ((((m.uvs[i * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0) - 0.01) / 0.98) * (HALVES / 2),
  });
  const tris: [Corner, Corner, Corner][] = [];
  let [on, all] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.indices[t + k] ?? 0) as [number, number, number];
    const v = [a, b, c].map((i) => m.uvs[i * 2 + 1] ?? 0);
    const tri: [Corner, Corner, Corner] = [corner(a), corner(b), corner(c)];
    const size = area(tri.map((q) => q.p));
    all += size;
    if (Math.min(...v) < r.v0 || Math.max(...v) > r.v1) continue;
    on += size;
    tris.push(tri);
  }
  return { tris, share: on / all };
}

/** Of the edges two hide triangles share, the part where both draw the same place on a scale. */
function unbroken(tris: readonly (readonly Corner[])[]): number {
  const edges = new Map<string, OnEdge[]>();
  type OnEdge = readonly [number, number];
  const key = (p: Vec3): string => p.map((v) => Math.round(v * 1e5)).join();
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [t[k] as Corner, t[(k + 1) % 3] as Corner];
      const mid = scaleAt((a.x + b.x) / 2, (a.y + b.y) / 2);
      const id = [key(a.p), key(b.p)].sort().join('|');
      edges.set(id, [...(edges.get(id) ?? []), [mid.t, mid.edge]]);
    }
  const shared = [...edges.values()].filter((e) => e.length === 2) as [OnEdge, OnEdge][];
  const same = shared.filter(
    ([a, b]) => Math.abs(a[0] - b[0]) < 0.02 && Math.abs(a[1] - b[1]) < 0.02,
  );
  return same.length / shared.length;
}

/** Share of the triangles whose scales are at most 2.5 × longer or wider than they should be. */
function fair(tris: readonly (readonly [Corner, Corner, Corner])[]): number {
  const skew = tris.flatMap(([a, b, c]) => {
    const [e, f] = [v3.sub(b.p, a.p), v3.sub(c.p, a.p)];
    const [x1, y1, x2, y2] = [b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y];
    const det = x1 * y2 - x2 * y1;
    if (Math.abs(det) < 1e-9) return [];
    // Metres of skin one scale width covers along the limb, and round it.
    const along = v3.len(v3.sub(v3.mul(e, y2 / det), v3.mul(f, y1 / det)));
    const round = v3.len(v3.sub(v3.mul(f, x1 / det), v3.mul(e, x2 / det)));
    return [along / round];
  });
  return skew.filter((s) => s > 0.4 && s < 2.5).length / tris.length;
}

describe('the scale pattern', () => {
  it('has a seam and a crown, and repeats under one rank along and half a width round', () => {
    let [seams, crown] = [0, 0];
    for (let i = 0; i < 400; i++) {
      const [x, y] = [(i % 20) * 0.056 + 3, Math.floor(i / 20) * 0.05];
      const [a, b] = [scaleAt(x, y), scaleAt(x + RANK, y + 0.5)];
      expect(b.t).toBeCloseTo(a.t, 6);
      expect(b.edge).toBeCloseTo(a.edge, 6);
      if (a.edge < 0.05) seams++;
      crown = Math.max(crown, a.edge);
    }
    expect(crown).toBeGreaterThan(0.2);
    expect(seams / 400).toBeGreaterThan(0.1);
    expect(seams / 400).toBeLessThan(0.4);
  });
});

describe('the hide on the body', () => {
  it('sees a bare sculpt, and scales laid on by its own flat projection', () => {
    const limb = (strip: StripId): Mesh =>
      sdf({
        field: (p) => {
          const t = Math.max(0, Math.min(1, (p[0] + p[2]) / 2));
          return v3.len(v3.sub(p, [t, 0, t])) - 0.25;
        },
        bounds: [
          [-0.4, -0.4, -0.4],
          [1.4, 0.4, 1.4],
        ],
        resolution: 0.1,
        color: [1, 1, 1],
        strip,
      });
    // The hide as it was: stamps in the mesh, and nothing on the sheet to draw a seam.
    expect(onHide(built(() => limb('plain'))).share).toBe(0);
    expect(fair(onHide(built(() => limb(HIDE))).tris)).toBeLessThan(0.8);
  });

  for (const lod of [0, 1, 2] as const)
    it(
      `LOD${lod}: scales cover the flanks and legs, unstretched, and run on across the triangles`,
      () => {
        const { tris, share } = onHide(built(() => bodyMesh(lod).body, lod));
        // The rest are belly plates, claws and spines.
        expect(share).toBeGreaterThan(0.65);
        expect(fair(tris)).toBeGreaterThan(lod === 2 ? 0.7 : 0.8);
        expect(unbroken(tris)).toBeGreaterThan(lod === 2 ? 0.75 : 0.9);
      },
      SLOW,
    );
});
