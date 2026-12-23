// The path sweep follows the real motion: a coupling rod resting at the top of a 0.3 m crank
// circle sweeps down to 0.6 m below its rest line, so a bar 0.45 m under it is hit and one 0.75 m
// under is not (a slide along X, the old approximation, would miss the first).
import { describe, expect, it } from 'bun:test';
import { type CompiledAsset, compile, defineAsset, dmath, type Vec3 } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { clashes } from './clash.ts';

const c: [number, number, number] = [1, 1, 1];
const rig = (barZ: number, kind: 'orbit' | 'crank') =>
  defineAsset({
    name: 'rig',
    kind: 'prop',
    budget: { triangles: [9999, 9999, 9999] },
    build(ctx) {
      ctx.part('rod', box({ size: [2, 0.05, 0.1], at: [-1, 0, 0], color: c }), {
        at: [0, 0, 1],
        motion:
          kind === 'orbit'
            ? { kind: 'orbit', axis: [0, 1, 0], arm: [0, 0, 0.3], hz: 1 }
            : {
                kind: 'crank',
                axis: [0, 1, 0],
                centre: [-2, 0, -0.3],
                pin: [-2, 0, 0],
                line: [1, 0, 0],
                hz: 1,
              },
      });
      ctx.part('bar', box({ size: [3, 0.3, 0.04], at: [-1, 0, 1 - barZ], color: c }));
    },
  });

describe('clashes on a path', () => {
  it('fails a bar inside the orbit band', () => {
    expect(clashes(compile(rig(0.45, 'orbit'))).map((f) => f.part)).toEqual(['bar']);
  });

  it('keeps to the circle by less than a thin body is thick', () => {
    // 0.2 mm on an orbit of 0.3 m: at 48 poses a chord runs 0.64 mm inside the circle.
    const [size, r]: [Vec3, number] = [[2e-4, 2e-4, 2e-4], 0.3];
    const speck = box({ size, at: [0, 0, -1e-4], color: c });
    const off = (inside: number): CompiledAsset =>
      compile(
        defineAsset({
          name: 'speck',
          kind: 'prop',
          budget: { triangles: [99, 99, 99] },
          build(ctx) {
            const motion = { kind: 'orbit', axis: [0, 1, 0], arm: [r, 0, 0], hz: 1 } as const;
            ctx.part('speck', speck, { at: [0, 0, 2], motion });
            // On the ray through the middle of the first chord, from the centre of the circle.
            const [a, d] = [Math.PI / 48, r - inside];
            const at: Vec3 = [-r + d * dmath.cos(a), 0, 2 - d * dmath.sin(a) - 1e-4];
            ctx.part('hit', box({ size, at, color: c }));
          },
        }),
      );
    expect(clashes(off(0)).map((f) => f.part)).toEqual(['hit']);
    expect(clashes(off(6.4e-4))).toEqual([]);
  });

  it('passes a bar below the orbit band', () => {
    expect(clashes(compile(rig(0.75, 'orbit')))).toEqual([]);
  });

  it('a connecting rod sweeps its tilting stroke: its big end dips 0.6 m', () => {
    expect(clashes(compile(rig(0.45, 'crank'))).map((f) => f.part)).toEqual(['bar']);
    expect(clashes(compile(rig(0.75, 'crank')))).toEqual([]);
  });
});
