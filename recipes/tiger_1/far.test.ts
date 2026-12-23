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
