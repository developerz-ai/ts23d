import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, compile, defineAsset, merge, type Vec3 } from '../core/index.ts';
import { box, cylinder } from '../primitives/index.ts';
import { build, c } from './finding-fixtures.ts';
import { spinCentre } from './spin-centre.ts';

const RADIUS = 0.3;
const disc = (at: Vec3, segments = 24, axis: 'x' | 'y' | 'z' = 'y') =>
  cylinder({ radius: RADIUS, length: 0.1, segments, axis, at: [...at], color: c });
const spin = (axis: Vec3) => ({ motion: { kind: 'spin' as const, axis, rps: 1 } });
/** A wheel at hub height whose mesh stands `off` its pivot. */
const wheel = (off: Vec3, segments?: number): CompiledAsset =>
  build([['wheel', disc(off, segments), { at: [2, 1, 0.3], ...spin([0, 1, 0]) }]]);

describe('spin-centre', () => {
  it('flags a wheel 1.5 cm off its pivot, with the way to move it', () => {
    const [f] = spinCentre(wheel([0.015, 0, 0]));
    expect(f?.message).toContain('1.5 cm beside its centre (5% of its radius)');
    expect(f?.fix).toContain('by [0.015, 0, 0] m');
  });

  it('flags it when the pivot is a yawed group and the wheel hangs below it, or turns about Z', () => {
    const under = (off: number): CompiledAsset =>
      compile(
        defineAsset({
          name: 'steered',
          kind: 'prop',
          budget: { triangles: [999, 999, 999] },
          build: (ctx) => {
            ctx.group('steer', { at: [1, 1, 0.3], yaw: 0.5 });
            ctx.group('axle', { parent: 'steer', ...spin([0, 2, 0]) });
            ctx.part('tyre', disc([0, 0, off]), { parent: 'axle' });
          },
        }),
      );
    expect(spinCentre(under(0.02)).map((f) => f.part)).toEqual(['axle']);
    expect(spinCentre(under(0))).toEqual([]);
    const fan = (off: number) =>
      build([['fan', disc([off, 0, 0], 32, 'z'), { at: [0, 0, 1], ...spin([0, 0, 1]) }]]);
    expect(spinCentre(fan(0.02))).toHaveLength(1);
    expect(spinCentre(fan(0))).toEqual([]);
  });

  it('says how far, however small the wheel: a watch gear 0.04 mm off', () => {
    const gear = cylinder({ radius: 0.0015, length: 0.0002, segments: 32, axis: 'z', color: c });
    const off = { ...gear, positions: gear.positions.map((v, i) => (i % 3 === 0 ? v + 4e-5 : v)) };
    const [f] = spinCentre(build([['gear', off, spin([0, 0, 1])]]));
    expect(f?.message).toContain('0.004 cm beside its centre (3% of its radius)');
    expect(f?.fix).toContain('by [0.00004, 0, 0] m');
  });

  it('says how to move it in the axes the recipe writes `at` in, under a turned parent too', () => {
    const steered = (at: Vec3, mesh: Vec3): CompiledAsset =>
      compile(
        defineAsset({
          name: 'steered',
          kind: 'prop',
          budget: { triangles: [999, 999, 999] },
          build: (ctx) => {
            ctx.group('steer', { at: [1, 1, 0.3], yaw: Math.PI / 2 });
            ctx.part('wheel', disc(mesh), { parent: 'steer', at, ...spin([0, 1, 0]) });
          },
        }),
      );
    const [f] = spinCentre(steered([0.5, 0, 0], [0.02, 0, 0.01]));
    expect(f?.fix).toContain('by [0.02, 0, 0.01] m');
    expect(spinCentre(steered([0.52, 0, 0.01], [0, 0, 0]))).toEqual([]);
  });

  it('passes a centred wheel, however it stands along its axle and however few its segments', () => {
    for (const n of [5, 6, 8, 12, 16, 24, 25, 64])
      expect(spinCentre(wheel([0, 0.4, 0], n))).toEqual([]);
  });

  it('judges no crank arm and no cam: they are off their shaft on purpose', () => {
    const arm = box({ size: [0.3, 0.05, 0.05], at: [0.1, 0, 0], color: c });
    expect(spinCentre(build([['arm', arm, spin([0, 1, 0])]]))).toEqual([]);
    expect(spinCentre(wheel([RADIUS / 3, 0, 0]))).toEqual([]);
    const pinned = merge([
      disc([0, 0, 0]),
      box({ size: [0.05, 0.3, 0.05], at: [0.2, 0, 0], color: c }),
    ]);
    expect(spinCentre(build([['crank', pinned, spin([0, 1, 0])]]))).toEqual([]);
  });
});
