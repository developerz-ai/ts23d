// The parts that make a T-34 a T-34, measured. Failure first: the road wheel's ribs were pegs that
// stopped halfway to the rim with nothing between them, and the front mudguards were single sheets
// running out to a point.

import { describe, expect, it } from 'bun:test';
import {
  add,
  boundsOf,
  box,
  createRng,
  cross,
  depthView,
  dmath,
  hex,
  type Mesh,
  normalize,
  planar,
  shellsOf,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { chipFlecks } from '../_lib/finish/field.ts';
import { sideY, trackGuards } from './guards.ts';
import { fuelDrums, hullBody, hullPlates } from './hull.ts';
import { black, green, IDLER, PANNIER_Z, SPROCKET } from './plan.ts';
import { idlerWheel, roadWheel, sprocket } from './wheels.ts';

const R = 0.415;
const same = (m: Mesh, i: number, c: Vec3): boolean =>
  [0, 1, 2].every((k) => Math.abs((m.colors[i * 3 + k] ?? 0) - (c[k] ?? 0)) < 1e-4);
const only = (m: Mesh, keep: (i: number) => boolean): Mesh => ({
  ...m,
  indices: m.indices.filter((_, t) => keep(m.indices[t - (t % 3)] ?? 0)),
});

/** Separate dark holes met walking once round the wheel's face at radius `at`; only what lies at
 *  least `deep` behind the painted face beside it counts. */
function holesRound(wheel: Mesh, at: number, deep: number): number {
  const px = 0.002;
  const box = boundsOf(wheel);
  const view = depthView(
    [only(wheel, (i) => !same(wheel, i, black)), only(wheel, (i) => same(wheel, i, black))],
    box,
    1,
    1,
    px,
  );
  const walk = Array.from({ length: 720 }, (_, k) => {
    const a = (k / 720) * Math.PI * 2;
    const col = Math.floor((at * dmath.cos(a) - box.min[0]) / px);
    const row = Math.floor((at * dmath.sin(a) - box.min[2]) / px);
    const pixel = row * view.width + col;
    return { dark: view.part[pixel] === 1, depth: view.depth[pixel] ?? 0 };
  });
  return walk.filter((d, k) => {
    const before = walk[(k + 719) % 720];
    return d.dark && before && !before.dark && d.depth - before.depth >= deep;
  }).length;
}

/** Area (cm²) of the slits seen straight on where a pierced web meets the ring it is set in: both
 *  lie in the plane `y`, and their edge at radius `rim` must be the same one. */
function slitsAt(wheel: Mesh, rim: number, y: number): number {
  const px = 0.0005;
  const box = boundsOf(wheel);
  const view = depthView([wheel], box, 1, 1, px);
  let open = 0;
  for (let row = 0; row < view.height; row++)
    for (let col = 0; col < view.width; col++) {
      const rad = dmath.hypot(box.min[0] + (col + 0.5) * px, box.min[2] + (row + 0.5) * px);
      if (Math.abs(rad - rim) > 0.006) continue;
      if (box.max[1] - (view.depth[row * view.width + col] ?? Infinity) < y - 0.01) open++;
    }
  return open * px * px * 1e4;
}

/** Where the first rib stands, in sectors round the axle. */
const FIRST = { wheel: 1 / 3, idler: 1 / 2 } as const;

/** Height over the axle's middle of the face at every 3 mm along rib `k`, from hub to rim. */
function alongRib(wheel: Mesh, k: number): number[] {
  const px = 0.002;
  const box = boundsOf(wheel);
  const view = depthView([wheel], box, 1, 1, px);
  const a = ((k + FIRST.wheel) / 12) * Math.PI * 2;
  return Array.from({ length: 66 }, (_, i) => {
    const rad = 0.125 + i * 0.003;
    const col = Math.floor((rad * dmath.cos(a) - box.min[0]) / px);
    const row = Math.floor((rad * dmath.sin(a) - box.min[2]) / px);
    return box.max[1] - (view.depth[row * view.width + col] ?? 0);
  });
}

/** How the flanks of `n` ribs face: [away from the rib's middle, into it], in triangles. */
function flanks(
  wheel: Mesh,
  n: number,
  first: number,
  [r0, r1]: [number, number],
): [number, number] {
  const faces: [number, number] = [0, 0];
  const p = (i: number): Vec3 => [
    wheel.positions[i * 3] ?? 0,
    wheel.positions[i * 3 + 1] ?? 0,
    wheel.positions[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < wheel.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => p(wheel.indices[t + k] ?? 0)) as [Vec3, Vec3, Vec3];
    const mid = add(add(a, b), c).map((v) => v / 3) as unknown as Vec3;
    const rad = dmath.hypot(mid[0], mid[2]);
    // Between the web and the crown, clear of hub cap and rim.
    if (mid[1] < 0.161 || mid[1] > 0.189 || rad < r0 || rad > r1) continue;
    const out = normalize(cross(sub(b, a), sub(c, a)));
    const turn = (-mid[2] * out[0] + mid[0] * out[2]) / rad;
    if (Math.abs(turn) < 0.9) continue;
    const step = (dmath.atan2(mid[2], mid[0]) / (Math.PI * 2)) * n - first;
    const off = step - Math.round(step);
    faces[off * turn > 0 ? 0 : 1]++;
  }
  return faces;
}

describe('T-34 road wheel', () => {
  for (const lod of [0, 1] as const) {
    const wheel = roadWheel(lod, R, green);
    it(`LOD${lod}: twelve ribs run from the hub flange to the rim`, () => {
      // The web is at 0.16 m: every rib stands 18 mm or more on it from end to end.
      for (let k = 0; k < 12; k++)
        expect({ k, low: Math.min(...alongRib(wheel, k)) > 0.178 }).toEqual({ k, low: true });
    });
    it(`LOD${lod}: both flanks of every rib face outwards, on the wheel and on the idler`, () => {
      expect(flanks(wheel, 12, FIRST.wheel, [0.13, 0.32])).toEqual([48, 0]);
      expect(flanks(idlerWheel(lod, IDLER.r, green), 10, FIRST.idler, [0.1, 0.235])).toEqual([
        40, 0,
      ]);
    });
  }
  it('LOD0: a hole between every two ribs, twelve in all, dark 3 cm behind the web', () =>
    expect(holesRound(roadWheel(0, R, green), 0.236, 0.03)).toBe(12));
  it('LOD1: the same twelve as dark patches on the web', () =>
    expect(holesRound(roadWheel(1, R, green), 0.236, -0.004)).toBe(12));
  for (const lod of [0, 1] as const)
    for (const [name, wheel, y, rings] of [
      ['road wheel', roadWheel(lod, R, green), 0.16, [R - 0.088, 0.115]],
      ['idler', idlerWheel(lod, IDLER.r, green), 0.16, [IDLER.r - 0.053, 0.089]],
      ['sprocket', sprocket(lod, SPROCKET.r, green), 0.13, [SPROCKET.r - 0.02, 0.115]],
    ] as const)
      it(`LOD${lod}: no slit round the ${name}'s web, at the rim or at the hub`, () => {
        for (const ring of rings) expect(slitsAt(wheel, ring, y)).toBeLessThan(0.05);
      });
  it('counts no hole where a patch is only painted on', () =>
    expect(holesRound(roadWheel(1, R, green), 0.236, 0.03)).toBe(0));
  it('counts none on a plain disc', () =>
    expect(
      holesRound(
        box({ size: [0.83, 0.17, 0.83], at: [0, 0, -0.415], color: hex('#4e5a2c') }),
        0.236,
        -0.004,
      ),
    ).toBe(0));
});

describe('T-34 front mudguard', () => {
  /** Heights (lowest, highest) of the vertices in the last `depth` metres before the front edge. */
  const edge = (m: Mesh, depth: number): [number, number] => {
    const front = boundsOf(m).max[0];
    const z = Array.from({ length: m.positions.length / 3 }, (_, i) => i * 3)
      .filter((i) => (m.positions[i] ?? 0) > front - depth)
      .map((i) => m.positions[i + 2] ?? 0);
    return [Math.min(...z), Math.max(...z)];
  };
  /** Highest and lowest point of the shelf's top on side `s`, from the glacis to the hinge. */
  const shelf = (m: Mesh, s: 1 | -1): [number, number] => {
    const px = 0.005;
    const box = boundsOf(m);
    const view = depthView([m], box, 2, 1, px);
    const row = Math.floor((s * 1.2 - box.min[1]) / px);
    const tops = Array.from({ length: 80 }, (_, i) => {
      const col = Math.floor((2.6 + i * 0.005 - box.min[0]) / px);
      return box.max[2] - (view.depth[row * view.width + col] ?? Infinity);
    });
    return [Math.max(...tops), Math.min(...tops)];
  };
  for (const lod of [0, 1, 2] as const)
    for (const s of [1, -1] as const)
      it(`LOD${lod}, side ${s}: a shelf to the hinge, a flap hanging two hands deep, never a point`, () => {
        const both = trackGuards(lod, green);
        const guard = only(both, (i) => (both.positions[i * 3 + 1] ?? 0) * s > 0);
        const [foot, hinge] = edge(guard, 0.07);
        expect(hinge - foot).toBeGreaterThan(0.2);
        expect(PANNIER_Z - hinge).toBeLessThan(0.06);
        const [high, low] = shelf(guard, s);
        expect(high).toBeLessThan(PANNIER_Z + 0.01);
        expect(low).toBeGreaterThan(PANNIER_Z - 0.05);
      });
  it('fails a plate that only hangs there', () => {
    const plate = box({ size: [0.01, 0.6, 0.25], at: [3, 1.2, 0.75], color: green });
    expect(shelf(plate, 1)[1]).toBe(-Infinity);
  });
  it('fails the single sheet it replaced', () => {
    const sheet = planar({
      points: [
        [2.58, 0.9, 1],
        [2.58, 1.5, 1],
        [3, 1.5, 0.93],
        [3, 0.9, 0.93],
      ],
      color: green,
    });
    const [foot, hinge] = edge(sheet, 0.07);
    expect(hinge - foot).toBeLessThan(0.01);
  });
});

describe('T-34 hull', () => {
  it('chips the edges of the rear plate as well as the glacis and the sides', () => {
    const rear = hullPlates().filter((plate) => plate.every((p) => p[0] < -2.4));
    expect(rear).toHaveLength(1);
    const hull = hullBody(20, green);
    const flecks = chipFlecks(createRng(1), rear, [0, 0, 1.1], 40, hull);
    expect(flecks.indices.length).toBeGreaterThan(40 * 3);
  });
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: every fuel drum lies in two brackets that stand on the side plate`, () => {
      const m = fuelDrums(lod, 14, green);
      const shells = shellsOf(m).map(({ triangles }) => {
        const ps = triangles.flatMap((t) =>
          [0, 1, 2].map((k) => {
            const i = (m.indices[t * 3 + k] ?? 0) * 3;
            return [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0] as Vec3;
          }),
        );
        const span = [0, 1, 2].map((k): [number, number] => {
          const v = ps.map((p) => p[k] ?? 0);
          return [Math.min(...v), Math.max(...v)];
        }) as [[number, number], [number, number], [number, number]];
        return { ps, span, long: span[0][1] - span[0][0] };
      });
      const drums = shells.filter(({ long }) => long > 0.5);
      expect(drums).toHaveLength(4);
      const brackets = shells.filter(({ ps, long }) => {
        // Out from the plate: its foot is in it, its arm reaches a hand's width under the drum.
        const off = ps.map((p) => Math.abs(p[1]) - sideY(p[2]));
        return long < 0.03 && Math.min(...off) < 0 && Math.max(...off) > 0.1;
      });
      expect(brackets).toHaveLength(8);
      for (const { span } of drums) {
        const [y, z] = [(span[1][0] + span[1][1]) / 2, (span[2][0] + span[2][1]) / 2];
        // To the middle of a facet: the coarse drum has fourteen.
        const r = ((span[2][1] - span[2][0]) / 2) * dmath.cos(Math.PI / 14);
        const holding = brackets.filter((b) => {
          if (b.span[0][0] < span[0][0] || b.span[0][1] > span[0][1]) return false;
          // Along every edge of the bracket, not at its corners alone.
          return b.ps.some((p, i) => {
            const q = b.ps[i % 3 === 2 ? i - 2 : i + 1] ?? p;
            return [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].some(
              (f) => dmath.hypot(p[1] + (q[1] - p[1]) * f - y, p[2] + (q[2] - p[2]) * f - z) < r,
            );
          });
        });
        // One to either side of the drum's middle.
        const mid = (span[0][0] + span[0][1]) / 2;
        expect(
          holding.map((b) => Math.sign((b.span[0][0] + b.span[0][1]) / 2 - mid)).sort(),
        ).toEqual([-1, 1]);
      }
    });
});
