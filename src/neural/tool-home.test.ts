import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NeuralAdapter } from './adapter.ts';
import { blenderAdapter } from './blender-adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { godotAdapter } from './godot-adapter.ts';
import { basisuAdapter, gltfpackAdapter } from './tool-adapters.ts';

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
