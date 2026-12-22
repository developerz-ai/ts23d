// README's code runs as printed: the script under "Without the CLI" builds the recipe above it, every
// path into the package exists, and every `t3d` command it shows is one the CLI has.
// (scripts/readme-example.test.ts builds the recipe itself through the CLI.)

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { COMMANDS } from '../src/cli/help.ts';

const ROOT = resolve(import.meta.dir, '..');
const INSTALLED = 'node_modules/@developerz.ai/ts23d/';
const readme = await Bun.file(join(ROOT, 'README.md')).text();

let work = '';
beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 't3d-readme-api-'));
});
afterAll(() => rm(work, { recursive: true, force: true }));

/** The first ```ts block under `heading`, importing the library from this tree. */
function block(heading: string): string {
  const at = readme.indexOf(`\n## ${heading}\n`);
  const code = at < 0 ? undefined : /```ts\n([\s\S]*?)```/.exec(readme.slice(at))?.[1];
  if (!code) throw new Error(`README has no \`\`\`ts block under "## ${heading}"`);
  return code.replaceAll("'@developerz.ai/ts23d'", `'${join(ROOT, 'src/index.ts')}'`);
}

describe('README', () => {
  it('the script without the CLI builds the recipe above it', async () => {
    const saved = /Save this as `(assets\/[a-z_/]+\.ts)`/.exec(readme)?.[1] ?? '';
    await Bun.write(join(work, saved), block('A recipe'));
    await Bun.write(join(work, 'build.ts'), block('Without the CLI'));
    const p = Bun.spawnSync(['bun', 'build.ts'], { cwd: work, stdout: 'pipe', stderr: 'pipe' });
    expect(p.stderr.toString()).toBe('');
    expect(p.exitCode).toBe(0);
    for (const file of ['out/handcart.glb', 'out/handcart.png'])
      expect(Bun.file(join(work, file)).size).toBeGreaterThan(1000);
  }, 120_000);

  it('points only at package files that exist', async () => {
    const paths = [...readme.matchAll(/node_modules\/@developerz\.ai\/ts23d\/([\w./-]*[\w/])/g)];
    expect(paths.length).toBeGreaterThan(3);
    const missing: string[] = [];
    for (const [, path = ''] of paths) {
      const found = path.endsWith('/')
        ? new Bun.Glob('**/*').scanSync({ cwd: join(ROOT, path), dot: true }).next().done === false
        : await Bun.file(join(ROOT, path)).exists();
      if (!found) missing.push(`${INSTALLED}${path}`);
    }
    expect(missing).toEqual([]);
  });

  it('shows only commands the CLI has', () => {
    const shown = [...readme.matchAll(/bun run t3d ([a-z]+)/g)].map((m) => m[1] ?? '');
    expect(shown).toContain('build');
    expect(shown.filter((c) => !COMMANDS.includes(c))).toEqual([]);
  });
});
