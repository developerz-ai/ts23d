import { describe, expect, test } from 'bun:test';
import { jobKey, requestKey } from './adapter.ts';
import {
  CAD_STEPS_CONTRACT,
  CAD_TOLERANCE,
  type CadRequestOptions,
  type CadStep,
  cadProgram,
  cadRequest,
} from './cad-steps.ts';

// DN100 PN16 weld-neck flange, as the build123d spike built it (tmp/cad-spike/flange.py).
const RP = 0.057;
const RO = 0.11;
const T = 0.02;
const RN = RP + (RO - RP) * 0.3;
const flange = (fillet = 0.003): readonly CadStep[] => [
  {
    op: 'revolve',
    id: 'body',
    profile: [
      [RP * 0.86, 0],
      [RO, 0],
      [RO, T],
      [RN, T],
      [RP, 3 * T],
      [RP * 0.86, 3 * T],
    ],
  },
  { op: 'cylinder', id: 'bolt', r: 0.009, h: 0.1, at: [0.09, 0, T / 2] },
  { op: 'pattern', id: 'bolts', of: 'bolt', polar: { count: 8, start: Math.PI / 8 } },
  { op: 'subtract', id: 'drilled', a: 'body', b: 'bolts' },
  {
    op: 'fillet',
    id: 'hub',
    of: 'drilled',
    edges: { by: 'circle', radius: RN, at: T },
    size: fillet,
  },
  { op: 'chamfer', id: 'flange', of: 'hub', edges: { by: 'circle', radius: RO }, size: 0.001 },
  { op: 'paint', of: 'flange', faces: { by: 'all' }, strip: 'steel' },
];
const ASK: CadRequestOptions = { seed: 1, steps: flange(), output: 'flange', maxTriangles: 20_000 };
const MODEL = { id: 'build123d-0.14.0' };
const refuses = (o: Partial<CadRequestOptions>, re: RegExp): void => {
  const e = (() => {
    try {
      cadRequest({ ...ASK, ...o });
    } catch (x) {
      return x;
    }
  })();
  expect(String(e)).toContain('T3D_CAD_PROGRAM');
  expect(String(e)).toMatch(re);
  expect((e as { fix?: string }).fix).toBeTruthy();
};

describe('cadRequest: refusals first', () => {
  test('loft heights that round together when sent (1e-6) are refused as not rising', () => {
    const square: [number, number][] = [
      [0, 0],
      [0.1, 0],
      [0.1, 0.1],
      [0, 0.1],
    ];
    const loft = (z1: number): CadStep[] => [
      {
        op: 'loft',
        id: 'l',
        sections: [
          { profile: square, z: 0.1 },
          { profile: square, z: z1 },
        ],
      },
    ];
    refuses({ steps: loft(0.1000001), output: 'l' }, /z \[0\.1, 0\.1\] does not rise/);
    expect(() => cadRequest({ ...ASK, steps: loft(0.100001), output: 'l' })).not.toThrow();
  });

  test('a fillet of an unknown id names the step', () => {
    const steps = flange().map((s) => (s.op === 'fillet' ? { ...s, of: 'drill' } : s));
    refuses({ steps }, /cad step 4 \(fillet\)\.of: 'drill' is not made by an earlier step/);
  });

  test('an output the program does not make, and a solid nothing uses', () => {
    refuses({ output: 'flang' }, /output: 'flang' is not made by the program/);
    refuses({ output: 'hub' }, /solid 'flange': is made but never used/);
    const steps = [{ op: 'sphere', id: 'stray', r: 1 } as const, ...flange()];
    refuses({ steps }, /solid 'stray': is made but never used/);
  });

  test('paint on another solid than the output, an import without its file', () => {
    const steps = flange().map((s) => (s.op === 'paint' ? { ...s, of: 'hub' } : s));
    refuses({ steps }, /step 6 \(paint\)\.of: paints 'hub'/);
    const file = 'a'.repeat(64);
    refuses(
      { steps: [{ op: 'import', id: 'part', file }], output: 'part' },
      /step 0 \(import\)\.file: is not in files/,
    );
    expect(
      cadRequest({
        ...ASK,
        steps: [{ op: 'import', id: 'part', file }],
        output: 'part',
        files: [{ sha256: file, mime: 'model/step' }],
      }).request.files,
    ).toEqual([{ sha256: file, mime: 'model/step' }]);
  });

  test('tolerances: out of range, finer down the chain, all three the same; triangle cap', () => {
    const tol = (lod1: { chord: number; angle: number }) => ({ ...CAD_TOLERANCE, lod1 });
    refuses({ tolerance: tol({ chord: 0, angle: 0.5 }) }, /tolerance\.lod1\.chord: 0 is outside/);
    refuses({ tolerance: tol({ chord: 0.001, angle: 2 }) }, /lod1\.angle: 2 is outside/);
    refuses({ tolerance: tol({ chord: 0.00005, angle: 0.5 }) }, /lod1: is finer than the LOD/);
    const same = { chord: 0.001, angle: 0.5 };
    refuses({ tolerance: { lod0: same, lod1: same, lod2: same } }, /lod2 is as fine as lod0/);
    refuses({ maxTriangles: 0 }, /maxTriangles: 0 is not an integer/);
  });
});

describe('cadRequest: the flange', () => {
  test('a stable key: the program is named by the sha256 of its canonical bytes', () => {
    const a = cadRequest(ASK);
    const b = cadRequest(ASK);
    expect(a.request).toEqual(b.request);
    expect(a.request.program.mime).toBe('application/json');
    expect(a.request.tolerance).toEqual(CAD_TOLERANCE);
    expect(jobKey('cad', a.request, MODEL)).toBe(jobKey('cad', b.request, MODEL));
    expect(requestKey('cad', a.request)).toMatch(/^[0-9a-f]{64}$/);
    const doc = JSON.parse(new TextDecoder().decode(a.program));
    expect(doc.contract).toBe(CAD_STEPS_CONTRACT);
    expect(doc.steps).toHaveLength(7);
  });

  test('cadProgram bytes are identical for key-reordered input', () => {
    const reordered = flange().map(
      (s) => Object.fromEntries(Object.entries(s).reverse()) as unknown as CadStep,
    );
    expect(cadProgram(reordered)).toEqual(cadProgram(flange()));
  });

  test('the key changes when a fillet size changes by 1e-5 m', () => {
    const a = cadRequest(ASK).request;
    const b = cadRequest({ ...ASK, steps: flange(0.00301) }).request;
    expect(a.program.sha256).not.toBe(b.program.sha256);
    expect(jobKey('cad', a, MODEL)).not.toBe(jobKey('cad', b, MODEL));
  });
});

describe('cadRequest: upTo gates features per LOD', () => {
  const gate = (s: CadStep): CadStep =>
    s.op === 'fillet' || s.op === 'chamfer'
      ? { ...s, upTo: 0 }
      : s.op === 'subtract'
        ? { ...s, upTo: 1 }
        : s;

  test('a step still built at a LOD may not use a solid dropped there', () => {
    const steps = flange().map((s) => (s.op === 'pattern' ? { ...s, upTo: 1 as const } : s));
    refuses({ steps }, /step 3 \(subtract\)\.b: uses 'bolts', which is not built at LOD2 \(step 2/);
  });

  test('a boolean whose two solids become one at a LOD (a dropped fillet passed on) is refused', () => {
    const steps: CadStep[] = [
      { op: 'box', id: 'block', size: [0.2, 0.1, 0.05] },
      { op: 'fillet', id: 'soft', of: 'block', edges: { by: 'all' }, size: 0.005, upTo: 0 },
      { op: 'subtract', id: 'rim', a: 'block', b: 'soft' },
    ];
    refuses(
      { steps, output: 'rim' },
      /step 2 \(subtract\): takes 'block' twice at LOD1: 'block' and 'soft' are both 'block'/,
    );
    // Gated with the fillet, the subtract passes 'block' on at LOD1 instead.
    expect(() =>
      cadRequest({
        ...ASK,
        steps: steps.map((s) => (s.op === 'subtract' ? { ...s, upTo: 0 as const } : s)),
        output: 'rim',
      }),
    ).not.toThrow();
  });

  test('an output that is a dropped maker is refused; upTo is 0, 1 or 2', () => {
    refuses(
      { steps: [{ op: 'box', id: 'b', size: [1, 1, 1], upTo: 1 }], output: 'b' },
      /output: 'b' is not built at LOD2 \(step 0/,
    );
    const steps = flange().map((s) => (s.op === 'fillet' ? { ...s, upTo: 3 as 2 } : s));
    refuses({ steps }, /step 4 \(fillet\)\.upTo/);
  });

  test('fillet and chamfer to LOD0, holes to LOD1: each passes its solid on', () => {
    const { program } = cadRequest({ ...ASK, steps: flange().map(gate) });
    const doc = JSON.parse(new TextDecoder().decode(program));
    expect(doc.steps.map((s: { upTo?: number }) => s.upTo ?? null)).toEqual([
      null,
      null,
      null,
      1,
      0,
      0,
      null,
    ]);
    expect(cadProgram(flange().map(gate))).not.toEqual(cadProgram(flange()));
  });
});
