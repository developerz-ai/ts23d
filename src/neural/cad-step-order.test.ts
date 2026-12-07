import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normaliseCadStep } from './cad-step-fields.ts';
import { CAD_PASS_THROUGH, checkCadOrder } from './cad-step-order.ts';

const check = (steps: readonly unknown[]): void =>
  checkCadOrder(steps.map((s, i) => normaliseCadStep(s, i)));
const refuses = (steps: readonly unknown[], re: RegExp): void => {
  const e = (() => {
    try {
      check(steps);
    } catch (x) {
      return x;
    }
  })();
  expect(String(e)).toContain('T3D_CAD_PROGRAM');
  expect(String(e)).toMatch(re);
  expect((e as { fix?: string }).fix).toBeTruthy();
};
const BOX = { op: 'box', id: 'block', size: [0.6, 0.3, 0.4] };
const PORT = { op: 'cylinder', id: 'port', r: 0.05, h: 1, axis: 'x' };

describe('checkCadOrder: refusals first', () => {
  test('a fillet of an unknown id names the step and field', () => {
    refuses(
      [BOX, { op: 'fillet', id: 'f', of: 'blok', edges: { by: 'all' }, size: 0.01 }],
      /cad step 1 \(fillet\)\.of: 'blok' is not made by an earlier step/,
    );
  });

  test('a program starting with union is refused, as is an empty one', () => {
    refuses([{ op: 'union', id: 'u', a: 'x', b: 'y' }], /step 0 \(union\): starts with 'union'/);
    refuses([{ op: 'paint', of: 'x', faces: { by: 'all' }, strip: 'steel' }], /starts with/);
    refuses([], /program: has no steps/);
  });

  test('duplicate ids are refused', () => {
    refuses([BOX, { ...PORT, id: 'block' }], /step 1 \(cylinder\)\.id: 'block' is already made/);
  });

  test('a reference to a later solid, and a boolean of one solid with itself', () => {
    refuses(
      [BOX, { op: 'subtract', id: 's', a: 'block', b: 'port' }, PORT],
      /step 1 \(subtract\)\.b: 'port' is not made by an earlier step/,
    );
    refuses([BOX, { op: 'union', id: 'u', a: 'block', b: 'block' }], /takes 'block' twice/);
  });
});

describe('checkCadOrder: accepts', () => {
  test('the Tiger I mantlet: a filleted cast block minus gun, coax and sight ports', () => {
    expect(() =>
      check([
        BOX,
        { op: 'fillet', id: 'cast', of: 'block', edges: { by: 'all' }, size: 0.04 },
        { ...PORT, id: 'gun', at: [0, 0, 0] },
        { ...PORT, id: 'coax', r: 0.02, at: [0, 0.2, -0.02] },
        { ...PORT, id: 'sight', r: 0.025, at: [0, -0.2, 0.05] },
        { op: 'subtract', id: 'm1', a: 'cast', b: 'gun' },
        { op: 'subtract', id: 'm2', a: 'm1', b: 'coax' },
        { op: 'subtract', id: 'mantlet', a: 'm2', b: 'sight' },
        { op: 'paint', of: 'mantlet', faces: { by: 'all' }, strip: 'armour' },
      ]),
    ).not.toThrow();
  });

  test('a solid may be used more than once (solids are values)', () => {
    expect(() =>
      check([
        PORT,
        { op: 'place', id: 'port_l', of: 'port', at: [0, 0.3, 0] },
        { op: 'union', id: 'pair', a: 'port', b: 'port_l' },
      ]),
    ).not.toThrow();
  });
});

describe('CAD_PASS_THROUGH: one list in TypeScript and in the job', () => {
  // A pass-through TypeScript accepts but examples/cad/program.py drops (or the reverse) would
  // let a program through that the kernel cannot build at some LOD.
  const py = readFileSync(join(import.meta.dir, '../../examples/cad/program.py'), 'utf8');
  const set = (src: string): string[] => {
    const m = /^PASS_THROUGH = \{([^}]*)\}/m.exec(src);
    return [...(m?.[1] ?? '').matchAll(/"([a-z]+)"/g)].map((x) => x[1] ?? '').sort();
  };

  test('a program.py list that differs is caught', () => {
    const edited = py.replace(/^PASS_THROUGH = \{[^}]*\}/m, 'PASS_THROUGH = {"fillet", "shell"}');
    expect(set(edited)).not.toEqual([...CAD_PASS_THROUGH].sort());
  });

  test('program.py PASS_THROUGH equals CAD_PASS_THROUGH', () => {
    expect(set(py)).toEqual([...CAD_PASS_THROUGH].sort());
  });
});
