// Test fixture (not exported): the DN100 PN16 weld-neck flange as a CAD program, as the build123d
// spike built it (docs/research/cad-kernels.md), with the LOD gates the research recommends:
// fillet and chamfer at LOD0 only, the bolt holes up to LOD1.

import type { CadStep } from './cad-steps.ts';

const RP = 0.057;
const RO = 0.11;
const T = 0.02;
const RN = RP + (RO - RP) * 0.3;

export const FLANGE_STEPS: readonly CadStep[] = [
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
  { op: 'subtract', id: 'drilled', a: 'body', b: 'bolts', upTo: 1 },
  {
    op: 'fillet',
    id: 'hub',
    of: 'drilled',
    edges: { by: 'circle', radius: RN, at: T },
    size: 0.003,
    upTo: 0,
  },
  {
    op: 'chamfer',
    id: 'flange',
    of: 'hub',
    edges: { by: 'circle', radius: RO },
    size: 0.001,
    upTo: 0,
  },
  { op: 'paint', of: 'flange', faces: { by: 'all' }, strip: 'steel' },
];
