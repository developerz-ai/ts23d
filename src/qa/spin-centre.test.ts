import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
  merge,
  type Vec3,
  worldMeshes,
} from '../core/index.ts';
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

/** The mesh with the corners its triangles use, and no others. */
const used = (m: Mesh): Mesh => {
  const pick = (from: Float32Array, size: number): Float32Array =>
    Float32Array.from([...m.indices].flatMap((v) => [...from.slice(v * size, (v + 1) * size)]));
  return {
    positions: pick(m.positions, 3),
    normals: pick(m.normals, 3),
    uvs: pick(m.uvs, 2),
    colors: pick(m.colors, 3),
    indices: Uint32Array.from(m.indices, (_, i) => i),
  };
};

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

  it('finds a small wheel that wobbles beside a big one that does not', () => {
    const axle = (off: number, big = 0, own = false): CompiledAsset =>
      compile(
        defineAsset({
          name: 'pair',
          kind: 'prop',
          budget: { triangles: [999, 999, 999] },
          build: (ctx) => {
            ctx.group('axle', { at: [0, 0, 0.3], ...spin([0, 1, 0]) });
            ctx.part('big', disc([big, 0, 0]), { parent: 'axle' });
            const at: Vec3 = [off, 0.3, 0];
            const small = cylinder({
              radius: 0.2,
              length: 0.1,
              segments: 24,
              axis: 'y',
              at: own ? [0, 0, 0] : at,
              color: c,
            });
            ctx.part('small', small, {
              parent: 'axle',
              ...(own ? { at, ...spin([0, 1, 0]) } : {}),
            });
          },
        }),
      );
    const [f, ...more] = spinCentre(axle(0.01));
    expect(more).toEqual([]);
    expect(f?.part).toBe('small');
    expect(f?.message).toContain("'small' is round but spins about a line 1 cm beside its centre");
    expect(f?.fix).toContain("'small' by [-0.01, 0, 0] m");
    expect(spinCentre(axle(0))).toEqual([]);
    // Both off by the same: the axle is, and it is said once.
    expect(spinCentre(axle(0.01, 0.01))).toHaveLength(1);
    // A crank pin stands far off its shaft, and is meant to.
    expect(spinCentre(axle(0.1))).toEqual([]);
    // One that turns about its own centre too is judged there: a gear in a wobble drive.
    expect(spinCentre(axle(0.01, 0, true))).toEqual([]);
  });

  /** An axle with wheels on it: their radius, how far along and off it they stand, and the motion
   *  one may have of its own (its mesh then sits on its pivot). */
  const axleOf = (
    wheels: readonly { r: number; y: number; off: Vec3; own?: boolean }[],
    pivot: Vec3 = [0, 0, 0],
  ): CompiledAsset =>
    compile(
      defineAsset({
        name: 'axle',
        kind: 'prop',
        budget: { triangles: [999, 999, 999] },
        build: (ctx) => {
          ctx.group('axle', { at: [pivot[0], pivot[1], pivot[2] + 1], ...spin([0, 1, 0]) });
          wheels.forEach(({ r, y, off, own }, i) => {
            const at: Vec3 = [off[0] - pivot[0], y + off[1] - pivot[1], off[2] - pivot[2]];
            const mesh = cylinder({ radius: r, length: 0.1, segments: 24, axis: 'y', color: c });
            ctx.part(`w${i}`, mesh, { parent: 'axle', at, ...(own ? spin([0, 1, 0]) : {}) });
          });
        },
      }),
    );

  it('leaves a gear with a spin of its own out of the axle, also when it is the largest or alone', () => {
    const gear = { r: 0.3, y: 0.3, off: [0.02, 0, 0] as Vec3, own: true };
    expect(spinCentre(axleOf([gear]))).toEqual([]);
    expect(spinCentre(axleOf([{ r: 0.2, y: 0, off: [0, 0, 0] }, gear]))).toEqual([]);
  });

  it('names each wheel when they miss by different ways: moving the axle would throw one farther off', () => {
    const found = spinCentre(
      axleOf([
        { r: 0.3, y: 0, off: [-0.01, 0, 0] },
        { r: 0.2, y: 0.3, off: [0.01, 0, 0] },
        { r: 0.1, y: 0.6, off: [0, 0, 0] },
      ]),
    );
    expect(found.map((f) => [f.part, f.fix.split(' (')[0]])).toEqual([
      ['w0', "move 'w0' by [0.01, 0, 0] m"],
      ['w1', "move 'w1' by [-0.01, 0, 0] m"],
    ]);
  });

  it('finds a rim made of pieces that turns beside its hub: no piece of it is round alone', () => {
    const rim = (off: number, at: Vec3 = [0, 0, 0], hubbed = true, nut = false): CompiledAsset => {
      const whole = disc([off, 0, 0]);
      const x = (i: number): number => whole.positions[(whole.indices[i] ?? 0) * 3] ?? 0;
      const side = (right: boolean) =>
        whole.indices.filter((_, i) => {
          const t = i - (i % 3);
          return x(t) + x(t + 1) + x(t + 2) > 3 * off === right;
        });
      return compile(
        defineAsset({
          name: 'rim',
          kind: 'prop',
          budget: { triangles: [999, 999, 999] },
          build: (ctx) => {
            const hub = cylinder({ radius: 0.1, length: 0.2, segments: 24, axis: 'y', color: c });
            const place = { at: [0, 0, 1], ...spin([0, 1, 0]) } as const;
            if (hubbed) ctx.part('hub', hub, place);
            else ctx.group('hub', place);
            for (const right of [true, false])
              ctx.part(`side_${right}`, used({ ...whole, indices: side(right) }), {
                parent: 'hub',
                at,
              });
            if (nut) ctx.part('nut', hub, { parent: 'side_true' });
          },
        }),
      );
    };
    // The hub stands right: the pieces move to it. Followed, it is right.
    const [f, ...more] = spinCentre(rim(0.02));
    expect(more).toEqual([]);
    expect(f?.part).toBe('hub');
    expect(f?.fix).toContain("move 'side_true', 'side_false' by [-0.02, 0, 0] m");
    expect(spinCentre(rim(0.02, [-0.02, 0, 0]))).toEqual([]);
    expect(spinCentre(rim(0))).toEqual([]);
    // A nut in the middle that hangs on one of them stands right, and would go with the part.
    expect(spinCentre(rim(0.02, [0, 0, 0], false, true))[0]?.fix).toContain(
      "move the mesh of 'side_true', the mesh of 'side_false' by [-0.02, 0, 0] m",
    );
    // With no hub to say otherwise, the pivot does.
    expect(spinCentre(rim(0.02, [0, 0, 0], false))[0]?.fix).toContain("move the pivot of 'hub' by");
  });

  it('tells to move the pivot of a group and what hangs on it back: done, all stays in place', () => {
    const off: Vec3 = [0.015, 0, -0.01];
    const wheels = [0, 0.3].map((y) => ({ r: 0.3 - y / 3, y, off }));
    const [f, ...more] = spinCentre(axleOf(wheels));
    expect(more).toEqual([]);
    expect(f?.part).toBe('axle');
    expect(f?.fix).toContain("move the pivot of 'axle' by [0.015, 0, -0.01] m");
    expect(f?.fix).toContain('all that hangs on it back by as much');
    const moved = axleOf(wheels, off);
    expect(spinCentre(moved)).toEqual([]);
    const place = (a: CompiledAsset): number[] =>
      [...(worldMeshes(a.parts).get('w1')?.positions ?? [])].map((v) => +v.toFixed(5));
    expect(place(moved)).toEqual(place(axleOf(wheels)));
  });

  it('gives the way in the axes the wheel is placed in: those of its bracket', () => {
    const onBracket = (at: Vec3): CompiledAsset =>
      compile(
        defineAsset({
          name: 'bracket',
          kind: 'prop',
          budget: { triangles: [999, 999, 999] },
          build: (ctx) => {
            ctx.group('axle', { at: [0, 0, 1], yaw: 0, ...spin([0, 1, 0]) });
            ctx.part('hub', disc([0, 0, 0]), { parent: 'axle' });
            ctx.group('bracket', { parent: 'axle', yaw: Math.PI / 2 });
            const small = { radius: 0.2, length: 0.1, segments: 24, color: c };
            ctx.part('wheel', cylinder({ ...small, axis: 'x' }), { parent: 'bracket', at });
          },
        }),
      );
    const [f] = spinCentre(onBracket([0.3, 0.01, 0]));
    expect(f?.fix).toContain("move 'wheel' by [0, -0.01, 0] m (in the axes of 'bracket')");
    expect(spinCentre(onBracket([0.3, 0, 0]))).toEqual([]);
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
