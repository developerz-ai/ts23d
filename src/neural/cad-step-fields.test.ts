import { describe, expect, test } from 'bun:test';
import { CAD_OPS, normaliseCadStep } from './cad-step-fields.ts';

const refuses = (step: unknown, re: RegExp): void => {
  const e = (() => {
    try {
      normaliseCadStep(step, 2);
    } catch (x) {
      return x;
    }
  })();
  expect(String(e)).toContain('T3D_CAD_PROGRAM');
  expect(String(e)).toMatch(re);
  expect((e as { fix?: string }).fix).toBeTruthy();
};
const SQUARE = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

describe('normaliseCadStep: refusals first', () => {
  test('an unknown op names the step and the known ops', () => {
    refuses({ op: 'thread', id: 't' }, /cad step 2: unknown op 'thread'/);
    refuses({ id: 'x' }, /unknown op 'undefined'/);
  });

  test('Blender field checks come back as T3D_CAD_PROGRAM, never T3D_RECIPE_INVALID', () => {
    refuses({ op: 'box', id: 'b', size: [1, 0, 1] }, /cad step 2 \(box\)\.size\[1\]: 0 is outside/);
    refuses({ op: 'sphere', id: 's', r: 1, colour: 'red' }, /has unknown field 'colour'/);
    refuses({ op: 'cylinder', id: 'c', r: 1 }, /needs 'h'/);
    refuses({ op: 'fillet', id: 'f', of: 'b', edges: { by: 'all' }, size: -0.003 }, /\.size/);
  });

  test('ids and file names', () => {
    refuses({ op: 'box', id: 'Body', size: [1, 1, 1] }, /'Body' is not a solid id/);
    refuses({ op: 'import', id: 'i', file: 'mantlet.step' }, /is not a sha256/);
  });

  test('selectors are data: unknown kinds and kernel strings are refused', () => {
    const fillet = (edges: unknown) => ({ op: 'fillet', id: 'f', of: 'b', edges, size: 0.003 });
    refuses(fillet({ by: 'lambda e: e.radius > 1' }), /by 'lambda.*' is not 'all'/);
    refuses(fillet('>Z'), /by 'undefined'/);
    refuses(fillet({ by: 'circle' }), /needs 'radius'/);
    refuses(fillet({ by: 'near', point: [0, 0], radius: 1 }), /point/);
    const paint = (faces: unknown) => ({ op: 'paint', of: 'b', faces, strip: 'steel' });
    refuses(paint({ by: 'circle', radius: 1 }), /by 'circle' is not 'all', 'axis' or 'near'/);
    refuses(paint({ by: 'axis', axis: 'z', side: 'up' }), /'up' is not one of \+, -/);
  });

  test('profiles: too few points, a repeated point, no area, a revolve across its axis', () => {
    const extrude = (profile: unknown) => ({ op: 'extrude', id: 'e', profile, depth: 1 });
    refuses(
      extrude([
        [0, 0],
        [1, 0],
      ]),
      /needs 3\.\.4096 entries/,
    );
    refuses(
      extrude([
        [0, 0],
        [1, 0],
        [1, 0],
        [0, 1],
      ]),
      /profile\[1\]: repeats the next point/,
    );
    refuses(
      extrude([
        [0, 0],
        [1, 0],
        [2, 0],
      ]),
      /encloses no area/,
    );
    refuses(
      {
        op: 'revolve',
        id: 'r',
        profile: [
          [-0.1, 0],
          [1, 0],
          [1, 1],
        ],
      },
      /\.profile: crosses the axis/,
    );
    refuses({ op: 'extrude', id: 'e', profile: SQUARE, holes: [[[0, 0]]], depth: 1 }, /holes\[0\]/);
  });

  test('rules across fields', () => {
    refuses({ op: 'cone', id: 'c', r0: 0, r1: 0, h: 1 }, /two zero radii/);
    refuses({ op: 'torus', id: 't', major: 1, minor: 1 }, /minor radius reaches the axis/);
    const loft = (z0: number, z1: number) => ({
      op: 'loft',
      id: 'l',
      sections: [
        { profile: SQUARE, z: z0 },
        { profile: SQUARE, z: z1 },
      ],
    });
    refuses(loft(1, 1), /z \[1, 1\] does not rise/);
    refuses(
      {
        op: 'sweep',
        id: 's',
        profile: SQUARE,
        path: [
          [0, 0, 0],
          [0, 0, 0],
        ],
      },
      /path\[1\]/,
    );
    refuses({ op: 'pattern', id: 'p', of: 'b' }, /exactly one of polar, linear/);
    refuses(
      {
        op: 'pattern',
        id: 'p',
        of: 'b',
        polar: { count: 8 },
        linear: { count: 2, step: [1, 0, 0] },
      },
      /exactly one/,
    );
    refuses({ op: 'pattern', id: 'p', of: 'b', linear: { count: 2, step: [0, 0, 0] } }, /not move/);
    refuses({ op: 'pattern', id: 'p', of: 'b', polar: { count: 1 } }, /count: 1 is outside/);
  });
});

describe('normaliseCadStep: defaults', () => {
  test('fills every default the kernel reads', () => {
    expect(normaliseCadStep({ op: 'cylinder', id: 'c', r: 0.009, h: 0.1 }, 0)).toEqual({
      op: 'cylinder',
      id: 'c',
      r: 0.009,
      h: 0.1,
      axis: 'z',
      at: [0, 0, 0],
    });
    const rev = normaliseCadStep({ op: 'revolve', id: 'r', profile: SQUARE }, 0);
    expect([rev['axis'], rev['angle']]).toEqual(['z', 2 * Math.PI]);
    const pat = normaliseCadStep({ op: 'pattern', id: 'p', of: 'c', polar: { count: 8 } }, 0);
    expect(pat['polar']).toEqual({ count: 8, axis: 'z', start: 0 });
    const edges = { by: 'circle', radius: 0.07 };
    expect(normaliseCadStep({ op: 'fillet', id: 'f', of: 'c', edges, size: 0.003 }, 0)).toEqual({
      op: 'fillet',
      id: 'f',
      of: 'c',
      edges: { by: 'circle', radius: 0.07, axis: 'z' },
      size: 0.003,
    });
    const placed = normaliseCadStep({ op: 'place', id: 'p', of: 'c', at: [1, 0, 0] }, 0);
    expect(placed['rotate']).toEqual([0, 0, 0]);
  });

  test('every op has a table row', () => {
    expect(CAD_OPS).toContain('revolve');
    expect(CAD_OPS).toContain('paint');
    expect(CAD_OPS).not.toContain('thread');
  });
});
