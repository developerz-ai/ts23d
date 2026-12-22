// Pieces that must meet do meet. The connections gate passes a piece that something holds, whatever it
// was meant to be held by, and looks at LOD0 only: a wheel sunk in the chassis but short of its axle
// mount, a ram pin short of its claws and glass short of its frame all went through.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  connectionReport,
  cross,
  depthView,
  dmath,
  dot,
  type Mesh,
  merge,
  shellsOf,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { ballast } from './ballast.ts';
import { cabGlass, cabShell, door, doorGlass } from './cab.ts';
import { interior, SEAT } from './cab-seat.ts';
import { farSole } from './far.ts';
import { grapple } from './grapple.ts';
import { KNEEL } from './motion.ts';
import { BALLAST, BRIDGE, FOOT, HIP, LEG, type Lod, RAMS, SIDES, tag } from './plan.ts';
import { corners, meshOf, moved, posed } from './posed.ts';
import { EYE } from './ram.ts';
import { walker_mech } from './walker_mech.ts';

const corner = (m: Mesh, i: number): Vec3 => {
  const v = (m.indices[i] ?? 0) * 3;
  return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
};

/** Where the line from `from` to `to` runs inside a piece, by its triangles: [in, out] in metres. */
function runs(m: Mesh, from: Vec3, to: Vec3): (readonly [number, number])[] {
  const long = dmath.hypot(...sub(to, from));
  const way = sub(to, from).map((v) => v / long) as unknown as Vec3;
  return shellsOf(m).flatMap(({ triangles }) => {
    const hits = triangles.flatMap((t) => {
      const [a, b, c] = [corner(m, t * 3), corner(m, t * 3 + 1), corner(m, t * 3 + 2)];
      const [u, v, w] = [sub(b, a), sub(c, a), sub(from, a)];
      const facing = dot(cross(u, v), way);
      if (Math.abs(facing) < 1e-12) return [];
      const [p, q] = [dot(cross(v, w), way) / -facing, dot(cross(w, u), way) / -facing];
      if (p < 0 || q < 0 || p + q > 1) return [];
      return [{ at: -dot(cross(u, v), w) / facing, enters: facing < 0 }];
    });
    hits.sort((g, h) => g.at - h.at);
    // An edge two triangles share is hit twice.
    const once = hits.filter((h, i) => {
      const last = hits[i - 1];
      return !last || last.enters !== h.enters || h.at - last.at > 1e-6;
    });
    if (once.some((h, i) => h.enters !== (i % 2 === 0)) || once.length % 2 === 1)
      throw new Error('the probe runs through a hole or along an edge: move it a little');
    return once.flatMap((h, i) => (h.enters ? [[h.at, once[i + 1]?.at ?? h.at] as const] : []));
  });
}

/** Longest stretch between two points that no piece fills, metres. */
function gap(m: Mesh, from: Vec3, to: Vec3): number {
  const long = dmath.hypot(...sub(to, from));
  let [reached, worst] = [0, 0];
  for (const [start, end] of runs(m, from, to).sort((a, b) => a[0] - b[0])) {
    if (end < 0 || start > long) continue;
    worst = Math.max(worst, start - reached);
    reached = Math.max(reached, end);
  }
  worst = Math.max(worst, long - reached);
  // Faces that lie on each other touch: less than a micrometre is rounding.
  return worst < 1e-6 ? 0 : worst;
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
      for (const [x, y] of [
        [0.075, 0.287],
        [-0.075, 0.287],
        [0, -0.287],
      ] as const) {
        // Through the whole thickness of a blade there are two pieces: the blade and its pin.
        const both = runs(m, [x - 0.0105, y, 1.777], [x + 0.0105, y, 1.777]).filter(
          ([start, end]) => start <= 0 && end >= 0.021,
        );
        expect(both.length).toBe(2);
      }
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

  it('has a steel pin in the bone at both ends of every ram, where the motion thinks it is', () => {
    const near = compile(walker_mech, { lod: 1 });
    const rest = posed(near, 'stand', KNEEL.seconds);
    for (const r of RAMS)
      for (const s of SIDES)
        for (const [bone, [x, z]] of [
          [r.on, r.from],
          [r.pushes, r.to],
        ] as const) {
          const mesh = { hull: 'bridge', thigh: 'thigh_box', shin: 'shin_box', foot: 'ankle' }[
            bone
          ];
          const part = bone === 'hull' ? mesh : `${mesh}_${tag(s)}`;
          // Nothing but the pin itself comes this close to its middle line.
          const node = rest.get(part);
          if (!node) throw new Error(`no node '${part}'`);
          const steel = moved(meshOf(near, part), node);
          const round = corners(steel).filter(
            (p) => p[1] * s > 0 && dmath.hypot(p[0] - x, p[2] - z) < 0.04,
          );
          expect(round.length).toBeGreaterThan(8);
          for (const [k, c] of [[0, x] as const, [2, z] as const]) {
            const along = round.map((p) => p[k]);
            expect(Math.abs((Math.min(...along) + Math.max(...along)) / 2 - c)).toBeLessThan(0.001);
          }
          // And it fills the eye that turns on it, from side to side.
          const [px, pz, y] = [x + 0.003, z + 0.002, s * HIP.y];
          expect(gap(steel, [px, y - EYE, pz], [px, y + EYE, pz])).toBe(0);
        }
  });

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
