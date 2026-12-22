// The script that makes the release's tarball, on a small repository of its own: the packed pages are
// mended, the working tree is not touched, and a failure leaves nothing that could be published.

import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { tarFiles } from './lib/tar.ts';
import { mendTarball, pack } from './pack.ts';

const PAGE = '# demo\n\n![hero](out/hero.png) [code](index.js)\n';
const work = await mkdtemp(join(tmpdir(), 'ts23d-pack-test-'));
afterAll(() => rm(work, { recursive: true, force: true }));
const root = join(work, 'repo');
const out = join(work, 'demo.tgz');

const write = async (path: string, text: string): Promise<void> => {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
};
const manifest = (more: object = {}): string =>
  JSON.stringify({
    name: 'demo',
    version: '1.2.3',
    repository: { type: 'git', url: 'git+https://github.com/o/r.git' },
    files: ['index.js', 'README.md'],
    ...more,
  });

beforeEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(out, { force: true });
  await write('package.json', manifest());
  await write('README.md', PAGE);
  await write('index.js', 'export {};\n');
  await write('out/hero.png', 'png');
  await write('.gitignore', 'secret/\n');
  Bun.spawnSync(['git', 'init', '--quiet'], { cwd: root });
});

/** Every file of the repository, git's own apart, with its text. */
async function tree(): Promise<Record<string, string>> {
  const files = (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
    .filter((f) => !f.includes('/.git/'));
  return Object.fromEntries(
    await Promise.all(files.map(async (f) => [f, await Bun.file(f).text()] as const)),
  );
}

const messageOf = (e: unknown): string =>
  e instanceof Error && 'fix' in e ? `${e.message}\n${e.fix}` : String(e);

for (const [why, spoil, says] of [
  [
    'a link that leads nowhere in the repository',
    () => write('README.md', `${PAGE}[gone](docs/gone.md)\n`),
    'neither the package nor the repository holds:\n  README.md:4  docs/gone.md → docs/gone.md',
  ],
  [
    'a link to a file git ignores',
    async () => {
      await write('secret/key.md', 'x');
      await write('README.md', `${PAGE}[key](secret/key.md)\n`);
    },
    'README.md:4  secret/key.md → secret/key.md',
  ],
  [
    'a manifest without a repository',
    () => write('package.json', manifest({ repository: undefined })),
    'no GitHub repository',
  ],
  [
    'a build that fails',
    () => write('package.json', manifest({ scripts: { prepack: 'echo no build >&2; exit 3' } })),
    'no build',
  ],
] as const)
  it(`stops on ${why}: says so, leaves no tarball to publish, touches no file`, async () => {
    await spoil();
    const before = await tree();
    await writeFile(out, 'the tarball of an earlier version');
    const said = await pack(out, root).then(() => 'packed', messageOf);
    expect(said).toContain('T3D_RELEASE');
    expect(said).toContain(says);
    expect(await Bun.file(out).exists()).toBe(false);
    expect(await tree()).toEqual(before);
  }, 60_000);

it('packs what bun pm pack packs, with the links mended at the version’s tag, and leaves the tree alone', async () => {
  const before = await tree();
  expect(await pack(out, root)).toEqual({ links: 1, pages: 1 });
  expect(await tree()).toEqual(before);
  const packed = Object.fromEntries(
    tarFiles(await Bun.file(out).bytes()).map((f) => [f.path, new TextDecoder().decode(f.bytes)]),
  );
  // (Bun lays package.json out anew when it packs.)
  expect(JSON.parse(packed['package.json'] ?? '')).toEqual(JSON.parse(manifest()));
  expect(packed).toEqual({
    'package.json': expect.any(String),
    'index.js': 'export {};\n',
    'README.md': PAGE.replace(
      'out/hero.png',
      'https://raw.githubusercontent.com/o/r/v1.2.3/out/hero.png',
    ),
  });
}, 60_000);

it('mending a mended tarball changes nothing', async () => {
  await pack(out, root);
  const once = await Bun.file(out).bytes();
  expect(mendTarball(once, []).links).toBe(0);
}, 60_000);

describe('release.yml', () => {
  type Step = Readonly<Record<'run' | 'uses' | 'if' | 'continue-on-error', unknown>> & {
    readonly env?: Readonly<Record<string, string>>;
    readonly with?: Readonly<Record<string, string>>;
  };
  const { jobs } = Bun.YAML.parse(
    readFileSync(join(import.meta.dir, '../.github/workflows/release.yml'), 'utf8'),
  ) as { jobs: Record<string, { needs?: string; outputs?: unknown; steps: Step[] }> };
  const step = (job: string, part: string): Step => {
    const found = jobs[job]?.steps.filter((s) => `${s.run ?? ''}${s.uses ?? ''}`.includes(part));
    if (found?.length !== 1 || !found[0]) throw new Error(`one ${job} step with ${part}`);
    // Neither may be skipped, or fail without ending the job.
    expect([found[0].if, found[0]['continue-on-error']]).toEqual([undefined, undefined]);
    return found[0];
  };
  /** The step's own script, on a runner whose temp folder is `work`. */
  const bash = (s: Step, env: Record<string, string>) =>
    Bun.spawnSync(['bash', '-c', String(s.run)], {
      env: { PATH: process.env['PATH'] ?? '', RUNNER_TEMP: work, ...env },
    });

  it('publishes the file the check job tested, by its digest, and runs no code of ours to do it', () => {
    const made = String(step('check', 'scripts/pack-smoke.ts').run);
    const file = /--keep "\$RUNNER_TEMP\/([^"]+)"/.exec(made)?.[1] ?? '';
    expect(file).not.toBe('');
    expect(jobs['check']?.outputs).toEqual({ sha256: `\${{ steps.package.outputs.sha256 }}` });
    const [up, down] = [step('check', 'upload-artifact@'), step('publish', 'download-artifact@')];
    expect(up.with?.['path']).toBe(`\${{ runner.temp }}/${file}`);
    expect(down.with?.['name']).toBe(up.with?.['name'] ?? '');
    expect(jobs['publish']?.needs).toBe('check');
    const steps = jobs['publish']?.steps ?? [];
    expect(steps.at(-1)?.run).toBe(
      `npm publish "$RUNNER_TEMP/package/${file}" --access public --provenance`,
    );
    expect(steps.indexOf(step('publish', 'sha256sum'))).toBeGreaterThan(steps.indexOf(down));
    for (const s of steps) expect(`${s.run ?? ''}${s.uses ?? ''}`).not.toMatch(/bun|checkout/);
  });

  it('refuses a file that is not the tested one, a missing one and a missing digest', async () => {
    const check = step('publish', 'sha256sum');
    expect(Object.keys(check.env ?? {})).toEqual(['SHA256']);
    const SHA256 = new Bun.CryptoHasher('sha256').update('tested').digest('hex');
    expect(bash(check, { SHA256 }).exitCode).toBe(1);
    await Bun.write(join(work, 'package/ts23d.tgz'), 'tested');
    expect(bash(check, { SHA256 }).exitCode).toBe(0);
    expect(bash(check, { SHA256: '' }).exitCode).toBe(1);
    await Bun.write(join(work, 'package/ts23d.tgz'), 'another');
    const refused = bash(check, { SHA256 });
    expect(refused.exitCode).toBe(1);
    expect(refused.stdout.toString()).toContain('nothing was published. fix:');
  });
});

it('npm publish of the folder is refused: its pages still have the dead links', async () => {
  const { scripts } = (await Bun.file(join(import.meta.dir, '../package.json')).json()) as {
    scripts: Record<string, string>;
  };
  const p = Bun.spawnSync(['sh', '-c', scripts['prepublishOnly'] ?? 'true']);
  expect(p.exitCode).toBe(1);
  expect(p.stderr.toString()).toContain('scripts/pack.ts --out');
});
