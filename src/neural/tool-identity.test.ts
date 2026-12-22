// Which program and which scripts made a result: the ones its cache key names. Another program put
// at the same path (`t3d setup tools`, a package upgrade) while an adapter holds the version it
// read is noticed; a script edited meanwhile does not run. Faked processes on real files.

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NeuralTask } from '../core/index.ts';
import { type NeuralAdapter, type NeuralJob, runJob } from './adapter.ts';
import { blenderAdapter } from './blender-adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { FLANGE_STEPS } from './cad-flange.ts';
import { cadRequest } from './cad-steps.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { godotAdapter } from './godot-adapter.ts';
import { sha256Hex } from './sha256.ts';
import { gltfpackAdapter } from './tool-adapters.ts';
import type { ToolExec } from './tool-spawn.ts';

const glb = writeMeshGlb([{ name: 'm', mesh: cube() }]);
const ref = { sha256: sha256Hex(glb), mime: 'model/gltf-binary' };
const inputs = new Map([[ref.sha256, glb]]);
const LOD = { triangles: 12, deviation: 0.0001, chord: 0.0005, angle: 0.5 };
const flange = { seed: 0, steps: FLANGE_STEPS, output: 'flange', maxTriangles: 20_000 };
const cad = cadRequest(flange);

let dir = '';
let exe = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 't3d-identity-'));
  exe = join(dir, 'program');
  writeFileSync(exe, '1');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
/** Another program at the same path, as an installer does it. */
const replace = (version: string): void => {
  writeFileSync(`${exe}.new`, version);
  renameSync(`${exe}.new`, exe);
};
/** Runs nothing: the program file holds the version it prints; a job writes `outs`, then `during`. */
const running = (
  print: (version: string) => string,
  outs: Readonly<Record<string, Uint8Array | string>>,
  during: () => void,
): ToolExec =>
  async function exec(at, args, o) {
    const probe = args.some((a) => a.includes('version') || a === '-v');
    if (!probe) {
      for (const [name, bytes] of Object.entries(outs))
        writeFileSync(join(o.cwd ?? dir, name), bytes);
      during();
    }
    const stdout = probe ? print(readFileSync(at, 'utf8')) : '';
    return { code: 0, stdout, stderr: '', timedOut: false, missing: false };
  };

interface Case {
  readonly name: string;
  readonly print: (v: string) => string;
  readonly outs: Readonly<Record<string, Uint8Array | string>>;
  readonly make: (exec: ToolExec) => NeuralAdapter;
  readonly job: NeuralJob<NeuralTask>;
}
const report = (v: object): string => JSON.stringify({ ok: true, ...v });
const CASES: readonly Case[] = [
  {
    name: 'gltfpack',
    print: (v) => `gltfpack 1.${v}`,
    outs: { 'out.glb': glb },
    make: (exec) => gltfpackAdapter({ exe, exec }),
    job: { task: 'meshopt', request: { seed: 0, mesh: ref, compress: true }, inputs },
  },
  {
    name: 'godot',
    print: (v) => `4.7.${v}.stable`,
    outs: {
      'report.json': report({
        engine: 'godot',
        meshes: 1,
        animations: [],
        collisionShapes: 0,
        bodies: 0,
      }),
    },
    make: (exec) => godotAdapter({ exe, exec }),
    job: { task: 'engine-check', request: { seed: 0, mesh: ref, engine: 'godot' }, inputs },
  },
  {
    name: 'blender',
    print: (v) => `Blender 5.2.${v} LTS`,
    outs: {
      'out.glb': glb,
      'report.json': report({ outputs: [{ file: 'out.glb', mime: ref.mime }] }),
    },
    make: (exec) => blenderAdapter({ exe, exec }),
    job: { task: 'cloth', request: { seed: 0, garment: ref, body: ref, frames: 12 }, inputs },
  },
  {
    name: 'build123d',
    print: (v) => `build123d 0.14.${v} OCP 8.0`,
    outs: {
      'out.glb': writeMeshGlb(['lod0', 'lod1', 'lod2'].map((name) => ({ name, mesh: cube() }))),
      'report.json': report({
        contract: 't3d-cad-report/1',
        kernel: 'build123d',
        outputs: ['out.glb'],
        lods: { lod0: LOD, lod1: LOD, lod2: LOD },
      }),
    },
    make: (exec) => cadAdapter({ exe, exec }),
    job: {
      task: 'cad',
      request: cad.request,
      inputs: new Map([[cad.request.program.sha256, cad.program]]),
    },
  },
];

describe('a program replaced at its path', () => {
  for (const c of CASES)
    test(`${c.name}: no result under the version read before; the next run reads it anew`, async () => {
      let next: string | undefined = '2';
      const during = (): void => {
        if (next) replace(next);
        next = undefined;
      };
      const a = c.make(running(c.print, c.outs, during));
      const before = await a.models();
      await expect(runJob(a, c.job)).rejects.toThrow('was replaced while the job ran');
      const run = await runJob(a, c.job);
      expect(before[0]?.tool?.version).toBe(
        c.print('1').replace(/^(gltfpack|Blender|build123d) /, ''),
      );
      expect(run.model.tool?.version).toBe(
        c.print('2').replace(/^(gltfpack|Blender|build123d) /, ''),
      );
      replace('3'); // between two runs: the key is made from the new one, no job is lost
      expect((await a.models())[0]?.tool?.version).toContain('3');
    });
});

test('bpy upgraded inside the same Python: the report says another version than the key', async () => {
  const outputs = [{ file: 'out.glb', mime: ref.mime }];
  const outs = { 'out.glb': glb, 'report.json': report({ blender: '5.3.0', outputs }) };
  const exec = running(
    (v) => `Blender 5.2.${v} LTS`,
    outs,
    () => {},
  );
  const [, , c] = CASES;
  if (!c) throw new Error('no case');
  await expect(runJob(blenderAdapter({ exe, exec }), c.job)).rejects.toThrow(
    'ran on Blender 5.3.0, not on the 5.2.1 LTS',
  );
});

test('Blender scripts edited, and put back, while a job runs: the job runs the ones hashed', async () => {
  const scriptsDir = join(dir, 'scripts');
  cpSync(join(import.meta.dir, '../../examples/blender'), scriptsDir, { recursive: true });
  const cloth = join(scriptsDir, 'tasks/cloth.py');
  const was = readFileSync(cloth, 'utf8');
  const [, , blender] = CASES;
  if (!blender) throw new Error('no case');
  let ran = '';
  const fake = running(blender.print, blender.outs, () => {});
  const exec: ToolExec = async (at, args, o) => {
    const entry = args.find((a) => a.endsWith('ts23d_job.py'));
    if (entry) {
      writeFileSync(cloth, '# edited\n');
      ran = readFileSync(join(entry, '../tasks/cloth.py'), 'utf8');
      writeFileSync(cloth, was);
    }
    return fake(at, args, o);
  };
  await runJob(blenderAdapter({ exe, exec, scriptsDir }), blender.job);
  expect(ran).toBe(was);
});
