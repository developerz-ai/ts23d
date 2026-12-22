// Pieces that must meet do meet. The connections gate passes a piece that something holds, whatever it
// was meant to be held by, and looks at LOD0 only: a wheel sunk in the chassis but short of its axle
// mount, a ram pin short of its claws and glass short of its frame all went through.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  connectionReport,
  depthView,
  dmath,
  type Mesh,
  merge,
  shellsOf,
  type Vec3,
} from '@developerz.ai/ts23d';
import { ballast } from './ballast.ts';
import { cabGlass, cabShell, door, doorGlass } from './cab.ts';
import { interior, SEAT } from './cab-seat.ts';
import { farSole } from './far.ts';
import { grapple } from './grapple.ts';
import { BALLAST, BRIDGE, FOOT, LEG, type Lod } from './plan.ts';
import { walker_mech } from './walker_mech.ts';

const corner = (m: Mesh, i: number): Vec3 => {
  const v = (m.indices[i] ?? 0) * 3;
  return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
};

/** Longest stretch between two points that runs through the box of no single piece, metres. */
function gap(m: Mesh, from: Vec3, to: Vec3): number {
  const boxes = shellsOf(m).map(({ triangles }) => {
    const all = triangles.flatMap((t) => [0, 1, 2].map((k) => corner(m, t * 3 + k)));
    return ([0, 1, 2] as const).map((k) => {
      const along = all.map((p) => p[k]);
      return [Math.min(...along), Math.max(...along)] as const;
    });
  });
  const long = dmath.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const n = Math.ceil(long / 0.0005);
  let [run, worst] = [0, 0];
  for (let i = 0; i <= n; i++) {
    const p = [0, 1, 2].map((k) => (from[k] ?? 0) + (((to[k] ?? 0) - (from[k] ?? 0)) * i) / n);
    const held = boxes.some((b) =>
      b.every(([lo, hi], k) => (p[k] ?? 0) >= lo - 1e-5 && (p[k] ?? 0) <= hi + 1e-5),
    );
    run = held ? 0 : run + 1;
    worst = Math.max(worst, run);
  }
  return worst * (long / n);
}

describe('walker_mech, piece by piece', () => {
  for (const lod of [0, 1] as const) {
    it(`LOD${lod}: every battery wheel reaches the mount that carries it`, () => {
      // On the hub, just under the chassis plate, which would bridge any gap higher up.
      const hub = BRIDGE.top + 0.062 - BALLAST.z + 0.04;
      for (const s of [1, -1])
        for (const y of [0.36, -0.36])
          expect(gap(ballast(lod), [s * 0.24, y, hub], [s * 0.3, y, hub])).toBe(0);
    });

    it(`LOD${lod}: the closing ram's pins go through every claw blade they turn in`, () => {
      const m = grapple(lod);
      expect(gap(m, [-0.08, 0.285, 1.775], [0.08, 0.285, 1.775])).toBe(0);
      expect(gap(m, [-0.01, -0.285, 1.775], [0.01, -0.285, 1.775])).toBe(0);
    });

    it(`LOD${lod}: windscreen, chin and rear glass run into the side walls or posts`, () => {
      const cab = merge([cabShell(lod), cabGlass(lod)]);
      for (const [x, z] of [
        [1.52, 2.77],
        [1.45, 2.07],
        [0.665, 2.8],
      ] as const)
        expect(gap(cab, [x, -0.49, z], [x, 0.49, z])).toBe(0);
    });

    it(`LOD${lod}: the seat stays inside the rear window and carries its headrest`, () => {
      const m = interior(lod);
      const back = Math.min(...Array.from(m.indices, (_, i) => corner(m, i)[0]));
      expect(back).toBeGreaterThan(0.669 + 0.005);
      const [x, y, z] = [SEAT[0] - 0.202, 0.07, SEAT[2]];
      expect(gap(m, [x, y, z + 0.5], [x, y, z + 0.7])).toBe(0);
    });

    it(`LOD${lod}: from the side the cab is wall or pane, never a slit to look through`, () => {
      const shut = merge([cabShell(lod), cabGlass(lod), door(lod), doorGlass(lod)]);
      const px = 0.002;
      const box = { min: [0.7, -1, 1.9] as Vec3, max: [1.56, 1, 3.22] as Vec3 };
      for (const side of [1, -1] as const) {
        const view = depthView([shut], box, 1, side, px);
        let open = 0;
        for (let row = 0; row < view.height; row++)
          for (let col = 0; col < view.width; col++) {
            const [x, z] = [box.min[0] + (col + 0.5) * px, box.min[2] + (row + 0.5) * px];
            // Inside the raked front edge and the chin.
            if (x > 1.6 - (z - 2.3) * 0.184 - 0.02 || x > 1.3 + (z - 1.8) * 0.64 - 0.02) continue;
            // Seen from y = ±1 the wall's inner face and the door's rubber lie at 0.527.
            if ((view.depth[row * view.width + col] ?? 9) > 0.54) open++;
          }
        expect(open).toBe(0);
      }
    });
  }

  it('LOD1: nothing hangs in the air that LOD0 has a bracket for', () => {
    const loose = connectionReport(compile(walker_mech, { lod: 1 })).issues.filter(
      (i) => i.code === 'T3D_CONNECT_ISLAND',
    );
    expect(loose.map((i) => i.message)).toEqual([]);
  });

  it('LOD2: both pads touch the frame that joins them', () => {
    for (const s of [1, -1]) {
      const x = s * (FOOT.front - 0.31);
      expect(gap(farSole(), [x, -0.28, -LEG.ankle], [x, -0.28, -LEG.ankle + 0.13])).toBe(0);
    }
  });

  for (const lod of [0, 1, 2] as const satisfies readonly Lod[])
    it(`LOD${lod}: the battery's hazard bars have no triangle without area`, () => {
      const m = ballast(lod);
      let flat = 0;
      for (let i = 0; i < m.indices.length; i += 3) {
        const [a, b, c] = [corner(m, i), corner(m, i + 1), corner(m, i + 2)];
        const [u, v] = [b, c].map((p) => p.map((q, k) => q - (a[k] ?? 0))) as [number[], number[]];
        const [ux = 0, uy = 0, uz = 0] = u;
        const [vx = 0, vy = 0, vz = 0] = v;
        if (dmath.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-9) flat++;
      }
      expect(flat).toBe(0);
    });
});
