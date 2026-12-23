// The card's claim is "this drawing became that solid". Failure first: the head it used to carry
// was mostly hand sculpting over a boxy hull, so it showed what drawings are bad at.
import { describe, expect, it } from 'bun:test';
import {
  type Bounds,
  boundsOf,
  type Lod,
  type Mesh,
  svgShape,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import * as drawings from './drawings.ts';
import { CAR_FRONT, CAR_SIDE, CAR_TOP } from './drawings.ts';
import { inlays } from './plinth.ts';
import { AXLES, svg_showcase, toyCar, WHEEL_R } from './svg_showcase.ts';

/** How many times a line across the car (along Y) at (x, z) goes through its skin. */
function walls(m: Mesh, x: number, z: number): number {
  let n = 0;
  const p = (i: number): Vec3 => {
    const v = (m.indices[i] ?? 0) * 3;
    return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
  };
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [p(t), p(t + 1), p(t + 2)];
    const side = (q: Vec3, r: Vec3): boolean =>
      (r[0] - q[0]) * (z - q[2]) - (r[2] - q[2]) * (x - q[0]) > 0;
    const s = side(a, b);
    if (s === side(b, c) && s === side(c, a)) n++;
  }
  return n;
}

describe('the toy car', () => {
  const { body } = toyCar(0.0075, 0);

  it('has the silhouettes it was drawn with, to one mesh cell', () => {
    const b = boundsOf(body);
    const size = (svg: string): readonly [number, number] => {
      const s = svgShape(svg, { scale: 0.001 });
      return [s.max[0] - s.min[0], s.max[1] - s.min[1]];
    };
    const [front, side, top] = [size(CAR_FRONT), size(CAR_SIDE), size(CAR_TOP)];
    expect(Math.abs(b.max[0] - b.min[0] - side[0])).toBeLessThan(0.0075);
    expect(Math.abs(b.max[2] - b.min[2] - side[1])).toBeLessThan(0.0075);
    expect(Math.abs(b.max[1] - b.min[1] - Math.min(front[0], top[1]))).toBeLessThan(0.0075);
  });

  it('windows and wheel arches go clean through; the doors do not', () => {
    for (const [x, z] of [
      [-0.055, 0.112],
      [0.013, 0.112],
      [AXLES[0], WHEEL_R],
      [AXLES[1], WHEEL_R],
    ] as const)
      expect(walls(body, x + 1e-5, z + 1e-5)).toBe(0);
    expect(walls(body, 0.0101, 0.0601)).toBe(2);
  });

  it('keeps its skin whole over the wheel arches', () => {
    // The first drawing ran the bonnet 5 mm over the arch: the cell ate it and left a hole.
    const s = svgShape(CAR_SIDE, { scale: 0.001 });
    const inside = (x: number, z: number): boolean =>
      s.contours.reduce((odd, c) => {
        let cross = false;
        c.points.forEach((q, i) => {
          const r = c.points[(i + 1) % c.points.length] ?? q;
          if (q[1] > z !== r[1] > z && x < q[0] + ((r[0] - q[0]) * (z - q[1])) / (r[1] - q[1]))
            cross = !cross;
        });
        return cross ? !odd : odd;
      }, false);
    for (const x of AXLES) {
      const solid = Array.from({ length: 160 }, (_, k) => inside(x, k / 1000 + 0.0003));
      // More than one LOD1 cell (13 mm) of wood between the arch and the open air.
      expect(solid.filter(Boolean).length).toBeGreaterThan(13);
      expect(walls(body, x + 1e-5, 0.0885)).toBe(2);
      expect(walls(toyCar(0.013, 1).body, x + 1e-5, 0.0885)).toBe(2);
      expect(walls(toyCar(0, 2).body, x + 1e-5, 0.0885)).toBe(2);
    }
  });
});

describe('the drawings', () => {
  it('look the same in a browser, holes too: one path each, filled even-odd', () => {
    // Shapes drawn over one another only make holes here; a browser paints them solid.
    for (const svg of Object.values(drawings))
      if (typeof svg === 'string') {
        expect(svg.match(/<(path|circle|ellipse|rect|polygon|polyline)\b/g)).toEqual(['<path']);
        if (svgShape(svg, { scale: 1 }).contours.length > 1)
          expect(svg).toContain('fill-rule="evenodd"');
      }
    expect(svgShape(drawings.GEAR, { scale: 1 }).contours.length).toBe(6);
  });
});

describe('the inlays', () => {
  it('draw the axis against the straight edge of the half profile that spins about it', () => {
    for (const lod of [0, 1] as const) {
      const { positions: p } = inlays(lod);
      const near: (readonly [number, number])[] = [];
      for (let i = 0; i < p.length; i += 3)
        if (Math.abs(p[i + 1] ?? 0) < 0.03 && (p[i + 2] ?? 0) > 0.05)
          near.push([p[i + 1] ?? 0, p[i + 2] ?? 0]);
      // The axis stands over the drawing and under it: its ends are the highest and lowest points.
      const [low, high] = [Math.min(...near.map((q) => q[1])), Math.max(...near.map((q) => q[1]))];
      const isAxis = (z: number): boolean => z < low + 1e-6 || z > high - 1e-6;
      const axis = Math.max(...near.filter((q) => isAxis(q[1])).map((q) => q[0]));
      const edge = Math.min(...near.filter((q) => !isAxis(q[1])).map((q) => q[0]));
      expect(axis).toBeCloseTo(edge, 5);
    }
  });
});

describe('the inlays far off', () => {
  it('stay on the front as flat shapes: they are the brightest thing on it', () => {
    const seen = (lod: Lod): Bounds => {
      const m = compiled(svg_showcase, lod).parts.find((p) => p.name === 'drawings')?.mesh;
      if (!m) throw new Error(`no drawings at LOD${lod}`);
      return boundsOf(m);
    };
    const [near, far] = [seen(1), seen(2)];
    for (const k of [1, 2] as const) {
      expect(Math.abs(far.min[k] - near.min[k])).toBeLessThan(0.002);
      expect(Math.abs(far.max[k] - near.max[k])).toBeLessThan(0.002);
    }
    // One sheet, clear of the veneer (0.2505 m) and facing out.
    expect(far.max[0] - far.min[0]).toBeLessThan(1e-6);
    expect(far.min[0]).toBeGreaterThan(0.252);
    // By the order of its corners, as an engine culls it.
    const m = compiled(svg_showcase, 2).parts.find((p) => p.name === 'drawings')?.mesh;
    const at = (i: number, k: 1 | 2): number => m?.positions[(m.indices[i] ?? 0) * 3 + k] ?? 0;
    let back = 0;
    for (let t = 0; t < (m?.indices.length ?? 0); t += 3) {
      const [y1, z1] = [at(t + 1, 1) - at(t, 1), at(t + 1, 2) - at(t, 2)];
      const [y2, z2] = [at(t + 2, 1) - at(t, 1), at(t + 2, 2) - at(t, 2)];
      if (y1 * z2 - z1 * y2 <= 0) back++;
    }
    expect(back).toBe(0);
  });
});

describe('the board', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: every exhibit stands inside the plinth's top, clear of its neighbours`, () => {
      // As placed: every part turned and moved to where it stands.
      const world = worldMeshes(compiled(svg_showcase, lod).parts);
      const box = (name: string): Bounds => {
        const m = world.get(name);
        if (!m) throw new Error(`no part '${name}'`);
        return boundsOf(m);
      };
      const top = box('plinth');
      const [gear, amphora] = [box('gear'), box('amphora')];
      const cars = [box('car_body'), box('car_wheels')];
      for (const stands of [gear, amphora, ...cars])
        for (const k of [0, 1] as const) {
          expect(stands.min[k]).toBeGreaterThan(top.min[k]);
          expect(stands.max[k]).toBeLessThan(top.max[k]);
        }
      expect(gear.max[1]).toBeLessThan(amphora.min[1]);
      expect(Math.abs(gear.min[2] - top.max[2])).toBeLessThan(0.004);
      for (const car of cars) expect(car.min[1]).toBeGreaterThan(amphora.max[1]);
      expect(Math.abs(box('car_wheels').min[2] - top.max[2])).toBeLessThan(0.004);
    });
});
