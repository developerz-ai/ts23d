// The CAD job for real: the gated DN100 flange through build123d and through FreeCAD, when they are
// installed under $TS23D_HOME (`t3d setup tools`, examples/cad/README.md); skipped otherwise (CI
// has neither). Checks the triangles per LOD the research measured, a closed and consistently
// wound shell per LOD (welded at 10 µm), deviation near the declared chord, and two runs giving
// the same bytes.

import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Mesh } from '../core/index.ts';
import { type NeuralAdapter, runJob } from './adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { FLANGE_STEPS } from './cad-flange.ts';
import { cadRequest } from './cad-steps.ts';
import { freecadAdapter } from './freecad-adapter.ts';
import { readGlb } from './glb-read.ts';
import { scenePrimitives } from './glb-scene.ts';
import { cadOfReport } from './record.ts';
import { sha256Hex } from './sha256.ts';

const home = process.env['TS23D_HOME'] || join(homedir(), '.ts23d');
const python = join(home, 'cad', 'bin', 'python');
const freecadcmd = join(home, 'freecad', 'usr', 'bin', 'freecadcmd');
const imports = (exe: string, args: string[]): boolean =>
  existsSync(exe) && Bun.spawnSync([exe, ...args]).exitCode === 0;
const HAS_BUILD123D = imports(python, ['-I', '-c', 'import build123d']);
const HAS_FREECAD = imports(freecadcmd, ['-c', 'import Part, MeshPart']);

const { request, program } = cadRequest({
  seed: 0,
  steps: FLANGE_STEPS,
  output: 'flange',
  maxTriangles: 20_000,
});
const job = { task: 'cad' as const, request, inputs: new Map([[request.program.sha256, program]]) };

/** Directed-edge census welded at 10 µm: open (a→b without b→a) and repeated directed edges. */
function census(m: Mesh): { open: number; repeated: number } {
  const key = (i: number): string =>
    [0, 1, 2].map((k) => Math.round((m.positions[i * 3 + k] ?? 0) * 1e5)).join(',');
  const use = new Map<string, number>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const e = `${key(m.indices[t + j] ?? 0)}>${key(m.indices[t + ((j + 1) % 3)] ?? 0)}`;
      use.set(e, (use.get(e) ?? 0) + 1);
    }
  let open = 0;
  let repeated = 0;
  for (const [e, n] of use) {
    const [a, b] = e.split('>');
    if (!use.has(`${b}>${a}`)) open++;
    if (n > 1) repeated++;
  }
  return { open, repeated };
}

async function check(adapter: NeuralAdapter, tris: readonly number[]): Promise<void> {
  const a = await runJob(adapter, job);
  const b = await runJob(adapter, job);
  expect(sha256Hex(b.result.outputs[0]?.bytes ?? new Uint8Array())).toBe(
    sha256Hex(a.result.outputs[0]?.bytes ?? new Uint8Array()),
  );
  const report = cadOfReport(a.result.outputs[1]?.bytes);
  const prims = scenePrimitives(readGlb(a.result.outputs[0]?.bytes ?? new Uint8Array()));
  (['lod0', 'lod1', 'lod2'] as const).forEach((lod, n) => {
    const parts = prims.filter((p) => p.name === lod || p.name.startsWith(`${lod}_`));
    const count = parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
    const want = tris[n] ?? 0;
    expect([lod, count, report.lods[lod].triangles]).toEqual([lod, want, want]);
    for (const p of parts) expect(census(p.mesh)).toEqual({ open: 0, repeated: 0 });
    // OCCT bounds the chord on edges; doubly curved faces stand off a few per cent more.
    expect(report.lods[lod].deviation).toBeLessThan(report.lods[lod].chord * 1.1);
  });
}

describe('the CAD job, real kernels', () => {
  test.skipIf(!HAS_BUILD123D)(
    'build123d: the gated flange, 2076 / 804 / 156',
    async () => {
      await check(cadAdapter(), [2076, 804, 156]);
    },
    120_000,
  );

  test.skipIf(!HAS_FREECAD)(
    'FreeCAD: the same program, 2162 / 804 / 156',
    async () => {
      await check(freecadAdapter(), [2162, 804, 156]);
    },
    120_000,
  );
});
