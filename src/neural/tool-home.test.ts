import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, relative } from 'node:path';
import type { NeuralAdapter, NeuralJob } from './adapter.ts';
import { blenderAdapter } from './blender-adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { godotAdapter } from './godot-adapter.ts';
import { sha256Hex } from './sha256.ts';
import { basisuAdapter, gltfpackAdapter } from './tool-adapters.ts';
import { resolveProgram } from './tool-home.ts';
import { nodeExec, type ToolExec } from './tool-spawn.ts';

/** `t3d setup tools` paths (examples/neural-server/profiles/install-tools.toml), what each prints
 *  for a version, and the adapter that must find it with no `exe` given. */
const INSTALLED: readonly [string, string, () => NeuralAdapter][] = [
  ['tools/bin/gltfpack', 'gltfpack 77.1', gltfpackAdapter],
  ['tools/bin/basisu', 'Basis Universal v77.1', basisuAdapter],
  ['tools/bin/godot', '77.1.stable', godotAdapter],
  ['cad/bin/python', 'build123d 77.1 OCP 1', cadAdapter],
  [
    'venv-bpy/.venv/bin/python',
    'Blender 77.1.0',
    () => blenderAdapter({ mode: 'bpy', allowVersions: ['77.1'] }),
  ],
];

let home = '';
const before = process.env['TS23D_HOME'];
const install = (rel: string, body: string): void => {
  const exe = join(home, rel);
  mkdirSync(join(exe, '..'), { recursive: true });
  writeFileSync(exe, `#!/bin/sh\n${body}\n`);
  chmodSync(exe, 0o755);
};

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 't3d-home-'));
  process.env['TS23D_HOME'] = home;
});
afterEach(() => {
  if (before === undefined) delete process.env['TS23D_HOME'];
  else process.env['TS23D_HOME'] = before;
  rmSync(home, { recursive: true, force: true });
});

describe('a tool named by no exe', () => {
  for (const [rel, prints, adapter] of INSTALLED)
    test(`is the one t3d setup tools put at ${rel}`, async () => {
      install(rel, `echo "${prints}"`);
      expect((await adapter().models())[0]?.tool?.version).toContain('77.1');
    });
});

describe('the program a name means is settled once, as spawn settles it', () => {
  const path = process.env['PATH'];
  afterEach(() => {
    process.env['PATH'] = path;
  });
  const put = (dir: string, version: string, mode = 0o755): string => {
    const exe = join(home, dir, 'gltfpack');
    mkdirSync(join(exe, '..'), { recursive: true });
    writeFileSync(exe, `#!/bin/sh\necho "gltfpack ${version}"\n`);
    chmodSync(exe, mode);
    return exe;
  };

  test('past a file earlier on PATH that cannot be executed: an upgrade of the real one is seen', async () => {
    put('first', '0.1', 0o644);
    mkdirSync(join(home, 'dir/gltfpack'), { recursive: true });
    const real = put('second', '1.1');
    process.env['PATH'] = ['first', 'dir', 'second'].map((d) => join(home, d)).join(delimiter);
    expect(await resolveProgram('gltfpack')).toBe(real);
    const a = gltfpackAdapter();
    expect((await a.models())[0]?.tool?.version).toBe('1.1');
    rmSync(real);
    put('second', '1.2');
    expect((await a.models())[0]?.tool?.version).toBe('1.2');
  });

  test('one that is installed but cannot be executed is passed over too', async () => {
    chmodSync(put('tools/bin', '0.1'), 0o644);
    put('path', '1.3');
    process.env['PATH'] = join(home, 'path');
    expect((await gltfpackAdapter().models())[0]?.tool?.version).toBe('1.3');
  });

  test('a path relative to here is absolute for the job, which runs elsewhere', async () => {
    const exe = put('mine', '1.4');
    const ran: string[] = [];
    const exec: ToolExec = async (at, args, o) => {
      ran.push(at);
      return nodeExec(at, args, o);
    };
    await gltfpackAdapter({ exe: relative(process.cwd(), exe), exec }).models();
    expect(ran.map((x) => [isAbsolute(x), realpathSync(x)])).toEqual([[true, realpathSync(exe)]]);
    // Beside what a link leads to, as the system reads `..`, not beside the link.
    put('else/bin', '6.6');
    put('else', '1.5');
    symlinkSync(join(home, 'else/bin'), join(home, 'link'));
    put('.', '7.7');
    const through = gltfpackAdapter({ exe: `${home}/link/../gltfpack` });
    expect((await through.models())[0]?.tool?.version).toBe('1.5');
    expect(await resolveProgram('./no/such')).toBe('./no/such');
  });
});

describe('a tool installed while t3d runs', () => {
  const path = process.env['PATH'];
  afterEach(() => {
    process.env['PATH'] = path;
  });

  // `exec` stands for the name on PATH: it answers until the tier's own tool is there.
  const TOOLS: readonly [string, string, (o: { exec: ToolExec }) => NeuralAdapter][] = [
    ['tools/bin/gltfpack', 'gltfpack 1.3', gltfpackAdapter],
    ['tools/bin/godot', '4.7.2.stable', godotAdapter],
    [
      'venv-bpy/.venv/bin/python',
      'Blender 5.2.4',
      (o) => blenderAdapter({ ...o, mode: 'bpy', scriptsDir: 'examples/blender' }),
    ],
  ];
  for (const [rel, prints, adapter] of TOOLS)
    test(`${rel}: a job runs on the executable whose version is in its key`, async () => {
      const ran: string[] = [];
      const exec: ToolExec = async (exe) => {
        ran.push(exe);
        return { code: 0, stdout: prints, stderr: '', timedOut: false, missing: false };
      };
      const a = adapter({ exec });
      await a.models();
      install(rel, 'exit 0');
      const bytes = writeMeshGlb([{ name: 'm', mesh: cube() }]);
      const mesh = { sha256: sha256Hex(bytes), mime: 'model/gltf-binary' };
      const request = { seed: 0, mesh, engine: 'godot', program: mesh, maxTriangles: 9 };
      const task = a.tasks.at(-1) ?? 'meshopt';
      // The fake writes no output, so the job fails: which executable it called is the point.
      const inputs = new Map([[mesh.sha256, bytes]]);
      await a.run({ task, request, inputs } as NeuralJob).catch(() => {});
      expect(ran.length).toBeGreaterThan(1);
      expect(new Set(ran).size).toBe(1);
    });

  test('after a failed probe it is found: nothing was keyed yet', async () => {
    const ran: string[] = [];
    process.env['PATH'] = home; // whether this machine has one does not matter
    const a = gltfpackAdapter({
      exec: async (exe) => {
        ran.push(exe);
        const missing = exe === 'gltfpack';
        return { code: 0, stdout: 'gltfpack 1.3', stderr: '', timedOut: false, missing };
      },
    });
    await expect(a.models()).rejects.toThrow('not found');
    install('tools/bin/gltfpack', 'exit 0');
    await a.models();
    expect(ran).toEqual(['gltfpack', join(home, 'tools/bin/gltfpack')]);
  });
});

describe('a Python without the kernel module', () => {
  const none = (m: string): string =>
    `echo "ModuleNotFoundError: No module named '${m}'" >&2; exit 1`;

  test('says the module is missing and names t3d setup tools', async () => {
    for (const [rel, module, adapter] of [
      ['cad/bin/python', 'build123d', cadAdapter()],
      ['venv-bpy/.venv/bin/python', 'bpy', blenderAdapter({ mode: 'bpy' })],
    ] as const) {
      install(rel, none(module));
      const e = await adapter.models().catch((x: unknown) => x as Error & { fix: string });
      expect(String(e)).toContain(`has no Python module '${module}'`);
      expect((e as { fix: string }).fix).toContain('t3d setup tools');
    }
  });
});
