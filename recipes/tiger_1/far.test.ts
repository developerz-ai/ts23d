// The Tiger's signature from far away: overlapping wheels filling a closed track. Failure first:
// LOD2 was a hoop of loose slabs with a few discs in it, and you saw the ground through it.

import { describe, expect, it } from 'bun:test';
import {
  backViews,
  boundsOf,
  depthView,
  dmath,
  type Mesh,
  merge,
  type Vec2,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { farBelt, farStations } from '../_lib/tracks/far-belt.ts';
import { tiger_1 } from './tiger_1.ts';

const PX = 0.01;
const WIDTH = 0.725;

const inside = (loop: readonly Vec2[], x: number, z: number): boolean => {
  let hit = false;
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length] ?? a;
    if (a[1] > z !== b[1] > z && x < a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]))
      hit = !hit;
  });
  return hit;
};

// Failure first: ahead of the hull one saw the back of the dark sheet between hull and far track,
// which an engine leaves out: the lawn shone through the running gear.
describe('tiger_1 as an engine draws it', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: no view shows more than half a percent of backs`, () => {
      for (const { view, share } of backViews(compiled(tiger_1, lod)))
        expect({ view, ok: share <= 0.005 }).toEqual({ view, ok: true });
    });
});

/**
 * Share of the way through a belt that is open: of the parallel rays, falling at `down` degrees
 * from +Y, that enter the loop at the belt's outboard edge and leave it at its inboard edge, how
 * many meet no mesh.
 */
function daylight(
  meshes: readonly Mesh[],
  path: readonly (readonly [number, number, number])[],
  down: number,
): number {
  const a = (down * Math.PI) / 180;
  const [c, s] = [dmath.cos(a), dmath.sin(a)];
  // Turn the world about X so that the rays run along Y.
  const y = (v: number, w: number): number => v * c + w * s;
  const z = (v: number, w: number): number => w * c - v * s;
  const all = merge(meshes);
  const positions = new Float32Array(all.positions);
  for (let i = 0; i < positions.length; i += 3) {
    const [v, w] = [all.positions[i + 1] ?? 0, all.positions[i + 2] ?? 0];
    positions[i + 1] = y(v, w);
    positions[i + 2] = z(v, w);
  }
  const turned: Mesh = { ...all, positions };
  const bounds = boundsOf(turned);
  const view = depthView([turned], bounds, 1, 1, PX);
  const [outer, inner] = [0.5, -0.5].map((k) =>
    path.map((p): Vec2 => [p[0], z(p[1] + k * WIDTH, p[2])]),
  ) as [Vec2[], Vec2[]];
  let through = 0;
  let open = 0;
  for (let row = 0; row < view.height; row++)
    for (let col = 0; col < view.width; col++) {
      const at: Vec2 = [bounds.min[0] + (col + 0.5) * PX, bounds.min[2] + (row + 0.5) * PX];
      if (!inside(outer, ...at) || !inside(inner, ...at)) continue;
      through++;
      if ((view.part[row * view.width + col] ?? -1) < 0) open++;
    }
  return open / through;
}

describe('tiger_1 from far away', () => {
  const built = compiled(tiger_1, 2);
  const belt = built.parts.find((p) => p.name === 'track_l');
  // The belt as drawn: chords between its 28 stations, not the smooth line they lie on.
  const y0 = belt?.motion?.kind === 'tread' ? (belt.motion.path[0]?.[1] ?? 0) : 0;
  const line =
    belt?.motion?.kind === 'tread' ? belt.motion.path.map((p): Vec2 => [p[0], p[2]]) : [];
  const path = farStations(line, 28).map(([x, z]) => [x, y0, z] as const);
  const world = [...worldMeshes(built.parts).values()];

  it('the measurement sees daylight through a belt with nothing in it', () => {
    const look = { width: WIDTH, thickness: 0.06, color: [0, 0, 0], strip: 'plain' } as const;
    const hoop = farBelt(line, 28, { y: y0, ...look });
    for (const down of [0, 18]) expect(daylight([hoop], path, down)).toBeGreaterThan(0.6);
  });

  for (const down of [0, 10, 18])
    it(`no daylight through the running gear, seen ${down}° from above`, () => {
      expect(daylight(world, path, down)).toBeLessThan(0.002);
    });

  it('every wheel overlaps the next, in two rows', () => {
    const wheels = built.parts
      .filter((p) => /^wheel_l_\d$/.test(p.name))
      .flatMap((p) => {
        const m = worldMeshes(built.parts).get(p.name);
        return m ? [boundsOf(m)] : [];
      })
      .sort((a, b) => a.min[0] - b.min[0]);
    expect(wheels.length).toBe(8);
    wheels.slice(1).forEach((w, i) => {
      const before = wheels[i];
      expect(w.min[0]).toBeLessThan((before?.max[0] ?? 0) - 0.1);
      expect(Math.abs(w.max[1] - (before?.max[1] ?? 0))).toBeGreaterThan(0.1);
    });
  });
});

describe('tiger_1 far wheels and gun', () => {
  const [near, far] = [compiled(tiger_1, 0), compiled(tiger_1, 2)];
  const mesh = (c: typeof near, name: string): Mesh => {
    const m = c.parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`no ${name}`);
    return m;
  };
  const light = (m: Mesh, v: number): number =>
    [0, 1, 2].reduce((s, k) => s + (m.colors[v * 3 + k] ?? 0), 0) / 3;

  // Failure first: eight-sided plates with a dark five-sided hole in the middle, like nuts.
  it('a front wheel is a round dish in a dark tyre: paint at the hub, mud at the rim', () => {
    for (const i of [0, 2, 4, 6]) {
      const m = mesh(far, `wheel_l_${i}`);
      const at = Array.from({ length: m.positions.length / 3 }, (_, v) => ({
        r: dmath.hypot(m.positions[v * 3] ?? 0, m.positions[v * 3 + 2] ?? 0),
        a: dmath.atan2(m.positions[v * 3 + 2] ?? 0, m.positions[v * 3] ?? 0),
        light: light(m, v),
      }));
      const ring = (lo: number, hi: number) => at.filter((p) => p.r > lo && p.r < hi);
      const mean = (ps: typeof at) => ps.reduce((s, p) => s + p.light, 0) / ps.length;
      const [hub, rim, tyre] = [ring(-1, 0.05), ring(0.3, 0.36), ring(0.38, 0.42)];
      for (const r of [rim, tyre])
        expect(new Set(r.map((p) => p.a.toFixed(3))).size).toBeGreaterThanOrEqual(12);
      expect(mean(hub)).toBeGreaterThan(1.2 * mean(rim));
      expect(mean(rim)).toBeGreaterThan(1.8 * mean(tyre));
    }
  });

  // Failure first: with corners at 0.6 and 3.6 m only, the olive and red-brown sleeves fell between them.
  it('the barrel wears its sleeves where the near one does', () => {
    /** The barrel's colour at `x`, m: the mean of its corners there, or between the rings before and after. */
    const along = (m: Mesh, x: number): number[] => {
      const rings = new Map<number, number[][]>();
      for (let v = 0; v < m.positions.length / 3; v++) {
        const k = Math.round((m.positions[v * 3] ?? 0) * 20) / 20;
        const c = [0, 1, 2].map((q) => m.colors[v * 3 + q] ?? 0);
        rings.set(k, [...(rings.get(k) ?? []), c]);
      }
      const at = [...rings].sort((a, b) => a[0] - b[0]);
      const i = Math.max(
        1,
        at.findIndex(([k]) => k >= x),
      );
      const [[x0, c0], [x1, c1]] = [at[i - 1] ?? [0, []], at[i] ?? [1, []]];
      const mean = (cs: number[][], q: number) =>
        cs.reduce((s, c) => s + (c[q] ?? 0), 0) / cs.length;
      const k = (x - x0) / (x1 - x0);
      return [0, 1, 2].map((q) => mean(c0, q) * (1 - k) + mean(c1, q) * k);
    };
    const [a, b] = [mesh(near, 'gun_barrel'), mesh(far, 'gun_barrel')];
    for (const x of [0.7, 1.2, 1.8, 2.2, 2.6, 3.2]) {
      const [n, f] = [along(a, x), along(b, x)];
      const apart = Math.max(...n.map((c, q) => Math.abs(c - (f[q] ?? 0))));
      expect({ x, ok: apart < 0.09 }).toEqual({ x, ok: true });
    }
  });
});
