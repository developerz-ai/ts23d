// Gear lies on the body with every edge closed into it. Failure first: a rim sunk by a fixed 6 mm
// ends in the air over the flats of a coarse limb, an edge wound by a zero vector faces the plate,
// and a band at the very start of a body has no direction for its first lip.

import { describe, expect, it } from 'bun:test';
import { dmath, insideSolid, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { assertManifold } from '@developerz.ai/ts23d/testing';
import { flatOf, limb, type Station, type Surface, st } from './limb.ts';
import { hoop, type PanelOptions, panel } from './panel.ts';
import { CLOTH } from './style.ts';

const points = (m: Mesh): Vec3[] =>
  Array.from(
    { length: m.positions.length / 3 },
    (_, i): Vec3 => [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ],
  );
const out = (p: Vec3): number => dmath.hypot(p[0], p[1]);

/** A straight round post of radius `r`, 1 m tall. */
const post = (r: number): Station[] => [st([0, 0, 0], r, r, r), st([0, 0, 1], r, r, r)];
const on = (r: number, sides = 8): Surface => ({
  stations: post(r),
  outside: [0, 1, 0],
  flat: flatOf(sides),
});
const plate = (r: number, o: Partial<PanelOptions> = {}): Mesh =>
  panel({
    lod: 0,
    on: on(r),
    from: 0.3,
    to: 0.6,
    half: [0.6, 0.6],
    lift: 0.02,
    rows: 1,
    cols: 2,
    color: CLOTH,
    ...o,
  });

describe('panel', () => {
  /** Corners of the edge's foot of a plate on a post of `sides`, and those of them left in the air. */
  const foot = (r: number, sides: number, laid = sides): { all: number; bare: number } => {
    const body = limb({
      lod: 0,
      stations: post(r),
      segments: sides,
      color: CLOTH,
      capStart: true,
      capEnd: true,
    });
    const all = points(plate(r, { cols: 16, on: on(r, laid) })).filter((p) => out(p) < r);
    return { all: all.length, bare: all.filter((p) => !insideSolid(p, body)).length };
  };

  it('sinks its edge into the limb as it is drawn, flats and all', () => {
    for (const r of [0.05, 0.1, 0.2])
      for (const sides of [4, 6, 8, 12, 20]) {
        const { all, bare } = foot(r, sides);
        expect(all).toBeGreaterThan(30);
        expect([r, sides, bare]).toEqual([r, sides, 0]);
      }
  });

  it('would leave it in the air over six sides, sunk as deep as eight need', () => {
    expect(foot(0.2, 6, 8).bare).toBeGreaterThan(10);
  });

  it('turns every edge away from the plate, whatever its rows and columns', () => {
    for (const rows of [1, 2, 3])
      for (const cols of [1, 2, 3, 6]) assertManifold(plate(0.1, { rows, cols }));
  });
});

describe('hoop', () => {
  it('stands round the body at its very start and end as it does in the middle', () => {
    for (const [from, to] of [
      [0.4, 0.45],
      [0, 0.05],
      [0.95, 1],
    ] as const) {
      const band = hoop({
        lod: 0,
        on: on(0.1),
        from,
        to,
        lift: [0.01, 0.01],
        segments: 12,
        color: CLOTH,
      });
      const reach = points(band).map(out);
      expect(Math.min(...reach)).toBeGreaterThan(0.09);
      expect(Math.max(...reach)).toBeLessThan(0.115);
    }
  });
});
