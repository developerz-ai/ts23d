// The drake's hide: scales with a drawn seam on every LOD, as wide along the limb as round it, and
// running on from one triangle to the next. Failure first: the sculpt's own flat projection.

import { describe, expect, it } from 'bun:test';
import {
  defineAsset,
  type Lod,
  type Mesh,
  type StripId,
  sdf,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { v3 } from '../_lib/creature/curve.ts';
import { bodyMesh } from './body.ts';
import { HALVES, HIDE, RANK, SCUTES, scaleAt, WIDTH } from './hide.ts';
import { tailMesh } from './tail.ts';
import { wingMeshes } from './wings.ts';

const SLOW = 180_000;
/** Height of the two strips, metres. */
const HIGH: Readonly<Record<string, number>> = { [HIDE]: 0.24, [SCUTES]: 0.3 };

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
  const mesh = compiled(asset, lod).parts[0]?.mesh;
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

/** Of the edges two hide triangles share, the part where both draw the same place on a scale all along
 *  it: a middle alone agrees between two triangles that run opposite ways. */
function unbroken(tris: readonly (readonly Corner[])[]): number {
  const edges = new Map<string, number[][]>();
  const key = (p: Vec3): string => p.map((v) => Math.round(v * 1e5)).join();
  for (const t of tris)
    for (let k = 0; k < 3; k++) {
      // Both triangles walk the edge from the same end.
      const ends = [t[k] as Corner, t[(k + 1) % 3] as Corner];
      const [a, b] = ends.sort((p, q) => (key(p.p) < key(q.p) ? -1 : 1)) as [Corner, Corner];
      const drawn = [0.2, 0.5, 0.8].flatMap((f) => {
        const on = scaleAt(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
        return [on.t, on.edge];
      });
      const id = `${key(a.p)}|${key(b.p)}`;
      edges.set(id, [...(edges.get(id) ?? []), drawn]);
    }
  const shared = [...edges.values()].filter((e) => e.length === 2);
  const same = shared.filter(([a = [], b = []]) =>
    a.every((v, i) => Math.abs(v - (b[i] ?? 0)) < 0.02),
  );
  return same.length / shared.length;
}

/** Of the skin on a strip where `seen` holds, the share whose UVs have no area: nothing to run a pattern
 *  or a tangent frame along. */
function collapsed(m: Mesh, strip: StripId, seen: (p: Vec3) => boolean = () => true): number {
  const r = stripRect(strip);
  // UV → metres of the strip.
  const [mu, mv] = [r.metres / (r.u1 - r.u0), (HIGH[strip] ?? 1) / (r.v1 - r.v0)];
  let [flat, all] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const i = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const uv = i.map((v): Vec3 => [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0, 0]);
    if (uv.some((q) => q[1] < r.v0 || q[1] > r.v1)) continue;
    const at = i.map((v): Vec3 => {
      const [x = 0, y = 0, z = 0] = m.positions.subarray(v * 3, v * 3 + 3);
      return [x, y, z];
    });
    if (!at.every(seen)) continue;
    const size = area(at);
    all += size;
    // A thousandth of the skin it covers is a line.
    if (area(uv.map(([u, v]): Vec3 => [u * mu, v * mv, 0])) < size * 1e-3) flat += size;
  }
  return all === 0 ? 1 : flat / all;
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

  for (const lod of [0, 1, 2] as const)
    it(
      `LOD${lod}: every patch of it has an area on the sheet: past a limb's end it was drawn out to a line`,
      () => {
        const [body, tail, arm] = [
          built(() => bodyMesh(lod).body, lod),
          built(() => tailMesh(lod), lod),
          built(() => wingMeshes(lod).arm, lod),
        ];
        // (Not the ends another part covers: the neck's in the head, the tail's in its stump.)
        const [neck, stump] = [(p: Vec3) => p[2] < 2.9, (p: Vec3) => p[0] < -0.1];
        const lost = {
          body: collapsed(body, HIDE),
          belly: collapsed(body, SCUTES, neck),
          tail: collapsed(tail, HIDE, stump),
          underTail: collapsed(tail, SCUTES, stump),
          arm: collapsed(arm, HIDE),
        };
        // What is left lies on the outside of bends. It was 8, 100, 31, 100 and 13 % at LOD0.
        for (const [where, share] of Object.entries(lost))
          expect([where, share < 0.03 || share]).toEqual([where, true]);
      },
      SLOW,
    );
});
