// install-tools.toml's build123d step: its `done` check pins what examples/cad/requirements.lock
// pins for build123d and the OCP (OCCT) wheels, so a venv holding another OCP is set up again.

import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const toml = readFileSync(join(import.meta.dir, 'install-tools.toml'), 'utf8');
const lock = readFileSync(join(import.meta.dir, '../../cad/requirements.lock'), 'utf8');
const step = toml.split('[[step]]').find((s) => /^id = "build123d"$/m.test(s)) ?? '';
const check = /^check = "(.*)"$/m.exec(step)?.[1] ?? '';
const pinned = (name: string): string | undefined =>
  new RegExp(`^${name}==(\\S+)`, 'm').exec(lock)?.[1];

describe('install-tools: the build123d step', () => {
  test('the check names build123d and every OCP distribution at the locked version', () => {
    expect(check).toContain(`build123d.__version__ == '${pinned('build123d')}'`);
    const ocp = [...lock.matchAll(/^(cadquery-ocp[\w-]*)==(\S+)/gm)];
    expect(ocp.length).toBeGreaterThan(0);
    for (const [, name, version] of ocp)
      expect([name, check]).toEqual([
        name,
        expect.stringContaining(`m.version('${name}') == '${version}'`),
      ]);
  });

  const python = join(
    process.env['TS23D_HOME'] || join(homedir(), '.ts23d'),
    'cad',
    'bin',
    'python',
  );
  test.skipIf(!existsSync(python))('the check passes in the installed venv', () => {
    const p = Bun.spawnSync([python, '-I', '-c', check]);
    expect([p.exitCode, p.stderr.toString()]).toEqual([0, '']);
  });
});
