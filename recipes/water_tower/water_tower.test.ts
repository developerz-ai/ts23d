// The far float gauge lies on the far hoop bands. Failure first: the board was squared to the
// gauge's bearing (−0.7 rad) while the band facet under it faces −0.589 rad, so one edge of the
// 26 cm board sank about 1 cm into the bands.
import { describe, expect, it } from 'bun:test';
import { backMap, dmath, type Mesh, massProperties } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rayHit } from '../_lib/finish/field.ts';
import { FAR_HOOP, farGauge, water_tower } from './water_tower.ts';

describe('water_tower tub', () => {
  // It was one open sheet: 0 kg, and from between the posts one looked through it at the roof.
  for (const lod of [0, 1, 2] as const) {
    const tower = compiled(water_tower, lod);
    it(`LOD${lod}: weighs its 3 in cypress, about 4.4 t`, () => {
      const tub = massProperties(tower).parts.find((p) => p.name === 'tank');
      expect(tub?.mass).toBeWithin(3900, 4700);
    });

    it(`LOD${lod}: has a floor on the joists that shows its front from below`, () => {
      const tub = { ...tower, parts: tower.parts.filter((p) => p.name === 'tank') };
      const up = backMap(tub, { label: 'from below', dir: [0, 0, 1], up: [1, 0, 0] }, { px: 0.05 });
      const floor = up.depth.filter((d) => d !== Infinity).length * 0.05 * 0.05;
      // A 22 ft disc; far, sixteen-sided.
      expect(floor).toBeWithin(33.5, 36);
      expect(up.share).toBe(0);
    });
  }

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: is one closed body`, () => {
      const tub = massProperties(compiled(water_tower, lod)).parts.find((p) => p.name === 'tank');
      expect([tub?.openShells, tub?.invertedShells]).toEqual([0, 0]);
    });
});

describe('water_tower housing and roof', () => {
  // Both close, so both weighed as solid timber: a 16 t core and, where the far shingles weld into
  // one pyramid, a 13 t roof (5 t up close, of loose courses).
  const kg = ([0, 1, 2] as const).map((lod) => {
    const { parts } = massProperties(compiled(water_tower, lod));
    return (name: string): number => parts.find((p) => p.name === name)?.mass ?? 0;
  });
  it('the housing weighs its two skins of 1 in boards, the roof its boards and shingles', () => {
    for (const of of kg) {
      expect(of('core')).toBeWithin(900, 1700);
      expect(of('roof')).toBeWithin(1800, 3600);
    }
  });

  it('no LOD weighs a fifth more than another', () => {
    for (const name of ['core', 'roof', 'tank']) {
      const all = kg.map((of) => of(name));
      expect([name, Math.max(...all) / Math.min(...all) < 1.2]).toEqual([name, true]);
    }
  });
});

// The ladder stood where a corner of the six-sided roof reaches out furthest, and ended under the eave.
describe('water_tower ladder', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: passes the eave with nothing over it and ends above the roof's edge`, () => {
      const mesh = (name: string): Mesh => {
        const m = compiled(water_tower, lod).parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no part '${name}'`);
        return m;
      };
      const [ladder, roof] = [mesh('ladder'), mesh('roof')];
      const eave = Math.min(...roof.positions.filter((_, i) => i % 3 === 2));
      let top = 0;
      for (let v = 0; v < ladder.positions.length; v += 3) {
        const [x = 0, y = 0, z = 0] = ladder.positions.slice(v, v + 3);
        top = Math.max(top, z);
        // A climber on the rungs, half a metre to a metre and a half below the eave.
        if (z > 1 && z < eave - 1.5 && dmath.hypot(x, y) > 3.7)
          expect([x, y, rayHit(roof, [x, y, z], [0, 0, 1])]).toEqual([x, y, null]);
      }
      expect(top - eave).toBeGreaterThan(0.8);
    });
});

describe('water_tower far gauge', () => {
  it('every corner is 2–6 mm outside the hoop facet under it, centred on the bearing', () => {
    const m = farGauge();
    const step = (Math.PI * 2) / FAR_HOOP.segments;
    // Lathe rings start at −90°, a whole number of steps here: vertices at multiples of a step.
    const k = Math.floor(FAR_HOOP.gauge / step);
    const c = (k + 0.5) * step;
    const apothem = FAR_HOOP.radius * dmath.cos(step / 2);
    const P = m.positions;
    let [sx, sy] = [0, 0];
    for (let i = 0; i < P.length / 3; i++) {
      const [x, y] = [P[i * 3] ?? 0, P[i * 3 + 1] ?? 0];
      const d = x * dmath.cos(c) + y * dmath.sin(c) - apothem;
      expect(d).toBeGreaterThan(0.002);
      expect(d).toBeLessThan(0.006);
      sx += x;
      sy += y;
    }
    expect(Math.abs(dmath.atan2(sy, sx) - FAR_HOOP.gauge)).toBeLessThan(0.003);
  });
});
