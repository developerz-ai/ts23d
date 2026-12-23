// The sliding door's stops: the same block at both ends of the track, clear of the door's travel.
// The wheels: flanges face outwards on both rails (the right ones were drawn from the inside).
import { describe, expect, test } from 'bun:test';
import { dmath, massProperties, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backOf, backsSeen } from '../_lib/backs.ts';
import { boxcar, boxcar_nw, DOOR_SLIDE, DOOR_STOPS } from './boxcar.ts';

const DOOR_W = 1.83;

describe('boxcar door stops', () => {
  test('both stops are the same 6 cm block', () => {
    for (const [x0, x1] of DOOR_STOPS) expect(x1 - x0).toBeCloseTo(0.06, 9);
  });

  test('each stop sits 4 cm beyond the door edge that meets it', () => {
    const [closed, open] = DOOR_STOPS;
    expect((closed?.[0] ?? 0) - DOOR_W / 2).toBeCloseTo(0.04, 9);
    expect(-(DOOR_W / 2 + DOOR_SLIDE) - (open?.[1] ?? 0)).toBeCloseTo(0.04, 9);
  });
});

describe('boxcar sides', () => {
  // Right of the door five metres of boards carried two chalk marks and nothing else.
  test.each([0, 1, 2] as const)('LOD%i: both halves of both sides are lettered', (lod) => {
    for (const car of [boxcar, boxcar_nw]) {
      const letters = compiled(car, lod).parts.find((p) => p.name === 'lettering')?.mesh;
      const quarters = new Set<string>();
      for (let i = 0; i < (letters?.positions.length ?? 0); i += 3)
        quarters.add(
          `${Math.sign(letters?.positions[i] ?? 0)}:${Math.sign(letters?.positions[i + 1] ?? 0)}`,
        );
      expect(quarters.size).toBe(4);
    }
  });
});

describe('boxcar wheels', () => {
  // The rail polishes the tread; the discs beside it stay dark. All of it was one dull brown.
  test.each([0, 1] as const)('LOD%i: every tread is bright, no disc is', (lod) => {
    const wheels = compiled(boxcar, lod).parts.filter((p) => /_wheel_[lr]$/.test(p.name));
    expect(wheels).toHaveLength(8);
    for (const { mesh } of wheels) {
      if (!mesh) throw new Error('wheel');
      const bright = stripRect('aluminium');
      let rolled = 0;
      for (let t = 0; t < mesh.indices.length; t += 3) {
        const ids = [0, 1, 2].map((k) => mesh.indices[t + k] ?? 0);
        const onRail = Math.abs(mesh.normals[(ids[0] ?? 0) * 3 + 1] ?? 0) < 0.5;
        const v = ids.reduce((sum, i) => sum + (mesh.uvs[i * 2 + 1] ?? 0), 0) / 3;
        expect(v > bright.v0 && v < bright.v1).toBe(onRail);
        if (onRail) rolled++;
      }
      expect(rolled).toBeGreaterThan(20);
    }
  });
});

describe('boxcar as an engine draws it', () => {
  // Both doors' boards, the flanges and the rivets of one side were built facing the car.
  test.each([
    [0, 0.015],
    [1, 0.015],
    [2, 0.1],
  ] as const)('LOD%i: no part shows the back of its faces', (lod, most) => {
    const shown = [...backsSeen(compiled(boxcar, lod), 0.02)].filter(([, m2]) => m2 > most);
    expect(shown).toEqual([]);
  });

  // Together the rivets of one side are a square decimetre: under the limit above.
  test('LOD0: the rivets on both sides dome outward', () => {
    const shown = backOf(compiled(boxcar, 0), 'body_framing', 0.01);
    expect(shown).toBeLessThan(0.003);
  });
});

describe('boxcar doors', () => {
  test('weigh their boards as wood and their irons as steel, which slide with them', () => {
    const car = compiled(boxcar, 0);
    const kg = (name: string): number =>
      massProperties(car).parts.find((p) => p.name === name)?.mass ?? 0;
    for (const door of ['door_l', 'door_r']) {
      expect(car.parts.find((p) => p.name === `${door}_irons`)?.parent).toBe(door);
      expect(kg(door)).toBeWithin(90, 140);
      expect(kg(`${door}_irons`)).toBeWithin(90, 140);
    }
  });
});

describe('boxcar wheelsets', () => {
  test('no flange faces its axle, on either rail', () => {
    const set = compiled(boxcar, 1).parts.find((p) => p.name === 'axle_a_0_set')?.mesh;
    if (!set) throw new Error('no axle_a_0_set at LOD1');
    const { positions: P, normals: N } = set;
    const rims = [0, 0];
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
      const r = Math.sqrt(x * x + z * z);
      if (r < 0.43 || Math.abs(N[i + 1] ?? 0) > 0.9) continue;
      const side = y > 0 ? 0 : 1;
      rims[side] = (rims[side] ?? 0) + 1;
      expect(((N[i] ?? 0) * x + (N[i + 2] ?? 0) * z) / r).toBeGreaterThan(0);
    }
    expect(Math.min(...rims)).toBeGreaterThan(8);
  });
});

describe('boxcar brake rigging', () => {
  // The hand-brake rod from the B-end staff ran 1.7 cm deep through the turning flange.
  test.each([
    ['boxcar', boxcar],
    ['boxcar_nw', boxcar_nw],
  ] as const)('%s: every rod passes the flanges with 1 cm to spare', (_, car) => {
    const m = compiled(car, 0).parts.find((p) => p.name === 'air_brake')?.mesh;
    if (!m) throw new Error('no air_brake');
    /** 33 in wheel and its 1 in flange, on axles 5 ft 6 in apart under trucks 9.37 m apart. */
    const [axleZ, flange] = [0.419, 0.419 + 0.025];
    const axles = [-1, 1].flatMap((t) => [-1, 1].map((a) => (t * 9.37 + a * 1.676) / 2));
    let nearest = Infinity;
    for (let t = 0; t < m.indices.length; t++) {
      const [a = 0, b = 0] = [m.indices[t], m.indices[t % 3 === 2 ? t - 2 : t + 1]];
      for (let s = 0; s <= 400; s++) {
        const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => {
          const [p = 0, q = 0] = [m.positions[a * 3 + k], m.positions[b * 3 + k]];
          return p + ((q - p) * s) / 400;
        });
        if (Math.abs(y) < 0.65 || Math.abs(y) > 0.83) continue;
        for (const axle of axles) nearest = Math.min(nearest, dmath.hypot(x - axle, z - axleZ));
      }
    }
    // A rod does run beside the flanges: with none there, nothing was measured.
    expect(nearest).toBeLessThan(1);
    expect(nearest).toBeGreaterThan(flange + 0.01);
  });
});

// Failure first: the far cars had 1,040 and 1,056 triangles, a third above the class band, in post
// backs against the boards, hubs inside the side frames and stencils cut letter by letter.
describe('the far boxcar', () => {
  test.each([
    ['boxcar', boxcar],
    ['boxcar_nw', boxcar_nw],
  ] as const)(
    '%s keeps to the 800 triangles of a wagon, with both ends of every wheel',
    (_, car) => {
      const far = compiled(car, 2).parts;
      const count = far.reduce((n, p) => n + (p.mesh?.indices.length ?? 0) / 3, 0);
      expect(count).toBeLessThanOrEqual(800);
      const wheels = far.filter((p) => /_wheel_[lr]$/.test(p.name));
      expect(wheels.length).toBe(8);
      for (const { mesh } of wheels) {
        const faces = [...(mesh?.normals ?? [])].filter((_n, i) => i % 3 === 1);
        expect([Math.min(...faces), Math.max(...faces)]).toEqual([-1, 1]);
        // The discs and the tread are one octagon: turned against each other they were a star, and
        // with six sides the car stood on nuts.
        const corners = new Set<string>();
        for (let i = 0; i < (mesh?.positions.length ?? 0); i += 3)
          corners.add([0, 2].map((k) => ((mesh?.positions[i + k] ?? 0) + 1).toFixed(3)).join());
        expect(corners.size).toBe(8);
      }
    },
  );
});
