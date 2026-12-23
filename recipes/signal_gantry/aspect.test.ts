// What a driver reads in each lamp. Failure first: LOD2 left the red and the green glass out of the
// spectacles, and the bare lens behind them shone white at stop, which is another signal. The colour
// gates average over a picture in which a lamp is a pixel or two, so they could not see it.

import { describe, expect, it } from 'bun:test';
import { boundsOf, dmath, type Mesh, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { signal_gantry, signal_gantry_4 } from './signal_gantry.ts';

type Two = readonly [number, number];
type Three = readonly [number, number, number];
const three = (a: ArrayLike<number>, v: number): Three => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];

/** The foremost face of `m` at (y, z) as seen from +X, where the trains come from. */
function facing(m: Mesh, y: number, z: number): { x: number; color: Three } | undefined {
  let best: { x: number; color: Three } | undefined;
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0] as const;
    const [a, b, c] = ids.map((v) => three(m.positions, v)) as [Three, Three, Three];
    const area = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    if (area < 1e-9) continue; // edge on, or turned away
    const u = ((b[1] - y) * (c[2] - z) - (b[2] - z) * (c[1] - y)) / area;
    const v = ((c[1] - y) * (a[2] - z) - (c[2] - z) * (a[1] - y)) / area;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const x = u * a[0] + v * b[0] + (1 - u - v) * c[0];
    if (!best || x > best.x) best = { x, color: three(m.colors, ids[0]) };
  }
  return best;
}

/** Whether the way from `p` along `way` meets a face of `m`, from whichever side. */
function crosses(m: Mesh, p: Three, way: Three): boolean {
  /** Where the ray's plane coordinates put a point: across it, both ways. */
  const flat = (v: number): Two => {
    const [x, y, z] = three(m.positions, v);
    const t = (x - p[0]) / way[0];
    return [y - p[1] - way[1] * t, z - p[2] - way[2] * t];
  };
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    if (ids.some((v) => (m.positions[v * 3] ?? 0) <= p[0])) continue;
    const [a, b, c] = ids.map(flat) as [Two, Two, Two];
    const turn = (q: Two, r: Two): number => q[0] * r[1] - q[1] * r[0];
    const sides = [turn(a, b), turn(b, c), turn(c, a)];
    // On the line between two faces counts as well.
    if (sides.every((s) => s >= -1e-9) || sides.every((s) => s <= 1e-9)) return true;
  }
  return false;
}

const aspectOf = ([r, g, b]: Three): string =>
  r > 4 * Math.max(g, b) ? 'red' : g > 2 * Math.max(r, b) ? 'green' : 'white';

describe.each([signal_gantry, signal_gantry_4].map((a) => [a.name, a] as const))(
  '%s lamps',
  (_, asset) => {
    for (const lod of [0, 1, 2] as const)
      it(`LOD${lod}: red at stop, green with the arm 60 degrees down`, () => {
        const world = worldMeshes(compiled(asset, lod).parts);
        const lamps = [...world].filter(([name]) => /^lamp_.*_lens$/.test(name));
        expect(lamps.length).toBe(asset === signal_gantry ? 4 : 8);
        for (const [name, lens] of lamps) {
          const { min, max } = boundsOf(lens);
          const [ly, lz] = [(min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
          const seen = (y: number, z: number, pick: (part: string) => boolean): string => {
            const faces = [...world].flatMap(([part, m]) =>
              pick(part) ? (facing(m, y, z) ?? []) : [],
            );
            const front = faces.sort((p, q) => q.x - p.x)[0];
            return front ? aspectOf(front.color) : 'nothing';
          };
          const arm = name.replace(/^lamp_(.*)_lens$/, 'arm_$1_');
          expect([name, seen(ly, lz, () => true)]).toEqual([name, 'red']);
          // The pivot is 0.25 m up and to the left of the lamp; the green glass stands 60 degrees on.
          const [py, pz, far] = [ly + 0.25, lz + 0.25, 0.25 * Math.SQRT2];
          const turned = (-3 * Math.PI) / 4 + Math.PI / 3;
          const green = [py + far * dmath.cos(turned), pz + far * dmath.sin(turned)] as const;
          expect([name, seen(...green, (part) => part.startsWith(arm))]).toEqual([name, 'green']);
        }
      });

    // From below and beside it too: far off the glass stood 5 cm before the lens, and past its edge a sliver
    // of white showed beside the red.
    for (const lod of [0, 1, 2] as const)
      it(`LOD${lod}: no way within 40 degrees of its axis leads past the glass to the bare lens`, () => {
        const world = [...worldMeshes(compiled(asset, lod).parts)];
        const tilt = (40 * Math.PI) / 180;
        for (const [name, lens] of world.filter(([part]) => part.endsWith('_lens'))) {
          const arm = name.replace(/^lamp_(.*)_lens$/, 'arm_$1_');
          const glass = world.filter(([part]) => part.startsWith(arm)).map(([, m]) => m);
          const front = boundsOf(lens).max[0];
          const bare: string[] = [];
          for (let v = 0; v < lens.positions.length / 3; v++) {
            const p = three(lens.positions, v);
            if (p[0] < front - 1e-4) continue;
            for (let a = 0; a < 12; a++) {
              const round = (a * Math.PI) / 6;
              const way: Three = [
                dmath.cos(tilt),
                dmath.sin(tilt) * dmath.cos(round),
                dmath.sin(tilt) * dmath.sin(round),
              ];
              if (!glass.some((m) => crosses(m, p, way))) bare.push(`${v} at ${a * 30} degrees`);
            }
          }
          expect([name, bare]).toEqual([name, []]);
        }
      });
  },
);
