import { describe, expect, it } from 'bun:test';
import {
  type BakedMotion,
  type CompiledAsset,
  compile,
  defineAsset,
  type Vec3,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { clashes } from './clash.ts';
import { runQa } from './gates.ts';
import { strayVertices } from './stray.ts';

const color: Vec3 = [0.5, 0.5, 0.5];
const MOTIONS: readonly BakedMotion[] = [
  { kind: 'sway', axis: [0, 0, 1], degrees: 80, hz: 1, oneWay: true },
  { kind: 'spin', axis: [0, 1, 0], rps: 1 },
  { kind: 'slide', offset: [3, 0, 0], hz: 1 },
  { kind: 'orbit', axis: [0, 1, 0], arm: [0.5, 0, 0], hz: 1 },
  { kind: 'crank', axis: [0, 1, 0], centre: [4.5, 0, 0], pin: [6, 0, 0], line: [1, 0, 0], hz: 1 },
];
/** A leaf 2 m wide over a wall, vertex 3 of `part` thrown `far` along X, or another axis. */
const yard = (
  part: 'leaf' | 'wall',
  far: number,
  motion?: BakedMotion,
  axis = 0,
): CompiledAsset => {
  const a = compile(
    defineAsset({
      name: 'yard',
      kind: 'prop',
      budget: { triangles: [999, 999, 999] },
      build: (ctx) => {
        ctx.part('wall', box({ size: [9, 9, 1], at: [3, 3, 0], color }));
        ctx.part('leaf', box({ size: [2, 0.05, 2], at: [1, 0, 0], color }), {
          at: [0, 0, 0.99],
          ...(motion ? { motion } : {}),
        });
      },
    }),
  );
  const thrown = (p: Float32Array): Float32Array => p.map((v, i) => (i === 9 + axis ? far : v));
  return {
    ...a,
    parts: a.parts.map((p) =>
      p.name === part && p.mesh
        ? { ...p, mesh: { ...p.mesh, positions: thrown(p.mesh.positions) } }
        : p,
    ),
  };
};

describe('stray-vertex', () => {
  it('names the part and the vertex 100 km out, still or moving', () => {
    for (const motion of [undefined, ...MOTIONS]) {
      const [f, ...more] = strayVertices(yard('leaf', 1e5, motion));
      expect(more).toEqual([]);
      expect(f?.code).toBe('T3D_QA_STRAY_VERTEX');
      expect(f?.part).toBe('leaf');
      expect(f?.message).toContain("vertex 3 of 'leaf' lies at [100000, ");
    }
  });

  it('leaves a landscape alone, and asks more of what moves: a kilometre from its pivot', () => {
    expect(strayVertices(yard('wall', 12_000))).toEqual([]);
    expect(strayVertices(yard('wall', 20_000))).toHaveLength(1);
    expect(strayVertices(yard('leaf', 900, MOTIONS[0]))).toEqual([]);
    expect(strayVertices(yard('leaf', 1_100, MOTIONS[0]))).toHaveLength(1);
    expect(strayVertices(yard('leaf', 1_100))).toEqual([]);
    // What is no number is `non-finite`'s to report.
    for (const none of [Number.NaN, Infinity])
      for (const axis of [0, 1, 2])
        expect(strayVertices(yard('leaf', none, MOTIONS[0], axis))).toEqual([]);
  });

  it('ends the clash sweep at any distance, of the mover or of what it passes', () => {
    for (const far of [900, 12_000, 1e5, -1e9, 1e30, Number.NaN, Infinity])
      for (const motion of MOTIONS)
        for (const part of ['leaf', 'wall'] as const)
          expect(() => clashes(yard(part, far, motion))).not.toThrow();
  }, 120_000);

  it('sweeps nothing for a mover it names: what that would hit is noise', () => {
    for (const motion of MOTIONS) {
      expect(clashes(yard('leaf', 1e5, motion))).toEqual([]);
      expect(clashes(yard('leaf', Infinity, motion))).toEqual([]);
    }
  });

  it('ends for a leaf and a wall that are themselves most of a kilometre', () => {
    const huge = compile(
      defineAsset({
        name: 'huge',
        kind: 'prop',
        budget: { triangles: [999, 999, 999] },
        build: (ctx) => {
          const leaf = box({ size: [700, 0.5, 600], at: [350, 0, 0], color });
          ctx.part('leaf', leaf, MOTIONS[0] ? { motion: MOTIONS[0] } : {});
          ctx.part('wall', box({ size: [700, 0.5, 600], at: [350, 60, 0], color }));
          ctx.part('floor', box({ size: [900, 900, 1], at: [350, 450, 20], color }));
        },
      }),
    );
    expect(clashes(huge).map((f) => f.part)).toEqual(['wall', 'floor']);
  }, 120_000);

  it('is reported by the whole of QA, which ends too', () => {
    const codes = runQa(yard('leaf', 1e5, MOTIONS[0])).map((f) => f.code);
    expect(codes).toContain('T3D_QA_STRAY_VERTEX');
  }, 120_000);

  it('asks each part for its mover once, not once per part', () => {
    const reads = (n: number): number => {
      let count = 0;
      const a = compile(
        defineAsset({
          name: 'row',
          kind: 'prop',
          budget: { triangles: [9999, 9999, 9999] },
          build: (ctx) => {
            for (let i = 0; i < n; i++)
              ctx.part(`p${i}`, box({ size: [1, 1, 1], at: [i, 0, 0], color }));
          },
        }),
      );
      const parts = a.parts.map((p) =>
        Object.defineProperty({ ...p }, 'name', {
          get: () => {
            count++;
            return p.name;
          },
        }),
      );
      expect(strayVertices({ ...a, parts })).toEqual([]);
      return count;
    };
    expect(reads(80)).toBeLessThan(3 * reads(40));
  });

  it('says that a sweep is skipped only where it is', () => {
    const wheel = (at: Vec3, reach: number): CompiledAsset =>
      compile(
        defineAsset({
          name: 'far',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          build: (ctx) => {
            const mesh = box({ size: [2, 2, 2], at: [reach, 0, 0], color });
            ctx.part('wheel', mesh, { at, motion: { kind: 'spin', axis: [0, 0, 1], rps: 1 } });
          },
        }),
      );
    const skipped = 'clashes are not judged';
    expect(strayVertices(wheel([17_000, 0, 0], 0))[0]?.fix).not.toContain(skipped);
    expect(strayVertices(wheel([17_000, 0, 0], 1100))[0]?.fix).toContain(skipped);
    expect(strayVertices(wheel([0, 0, 0], 1100))[0]?.fix).toContain(skipped);
  });

  it('asks every motion that carries a part, as the clash sweep does', () => {
    /** Something 1,100 m off on a pivot of its own, carried by a turning arm, a slide or a belt. */
    const carried = (motion: BakedMotion, wall = false): CompiledAsset =>
      compile(
        defineAsset({
          name: 'line',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          build: (ctx) => {
            const cube = box({ size: [1, 1, 1], color: [0.5, 0.5, 0.5] });
            ctx.part('arm', cube, { motion });
            const own = { kind: 'spin', axis: [0, 0, 1], rps: 1 } as const;
            ctx.part('disc', cube, { parent: 'arm', at: [1100, 0, 0], motion: own });
            if (wall) ctx.part('wall', cube, { at: [0, 2, 0] });
          },
        }),
      );
    const [f, ...more] = strayVertices(carried({ kind: 'spin', axis: [0, 0, 1], rps: 1 }));
    expect(more).toEqual([]);
    expect(f?.message).toContain("1101 m from the pivot of 'arm'");
    expect(f?.fix).toContain('wants its pivot beside it');
    // What slides goes nowhere near its pivot: it is swept, and nothing is stray.
    const slide: BakedMotion = { kind: 'slide', offset: [0, 3, 0], hz: 1 };
    expect(strayVertices(carried(slide))).toEqual([]);
    expect(clashes(carried(slide, true)).map((x) => x.part)).toEqual(['wall']);
  });
});
