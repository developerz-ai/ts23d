// Makes the tarball npm serves. `bun pm pack` decides what goes in (`files` in package.json; its
// `prepack` builds dist/), then, in the packed bytes, every link to a file the package leaves out
// becomes GitHub's address of it at this version's tag (scripts/pack-links.ts). The pages in the
// working tree are only read, so there is nothing to put back when this fails.
// scripts/pack-smoke.ts installs and uses this very output, in the gate and before a release, and
// release.yml publishes the file it kept: npm runs no script for a tarball and sends its bytes as they
// are. `--out` names a file that is not there: nothing is deleted or written over, and it is written
// last, so a failure leaves none.
//   bun run scripts/pack.ts --out ts23d.tgz

import { lstat, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { writeNew } from '../src/cli/write-file.ts';
import { isTs23dError, Ts23dError } from '../src/core/index.ts';
import { command } from './lib/command.ts';
import type { DocPage } from './lib/docs-markdown.ts';
import { type TarFile, tarFiles, withTexts } from './lib/tar.ts';
import { deadLinks, isPage, mendLinks, type PageLink, places } from './pack-links.ts';

const ROOT = resolve(import.meta.dir, '..');

const fail = (cause: string, fix: string): never => {
  throw new Ts23dError('T3D_RELEASE', { cause: `pack: ${cause}`, fix });
};

const listed = (links: readonly PageLink[]): string =>
  links.map((l) => `  ${l.file}:${l.line}  ${l.target} → ${l.to}`).join('\n');

/** The pages of a tarball, and all it holds. */
export function pagesIn(files: readonly TarFile[]): {
  readonly pages: DocPage[];
  readonly shipped: ReadonlySet<string>;
} {
  const text = new TextDecoder();
  return {
    pages: files
      .filter((f) => isPage(f.path))
      .map((f) => ({ file: f.path, text: text.decode(f.bytes) })),
    shipped: places(files.map((f) => f.path)),
  };
}

/** `tgz` with no dead link on its pages; `tracked`: the files of the repository it was packed from. */
export function mendTarball(
  tgz: Uint8Array,
  tracked: Iterable<string>,
): { readonly tgz: Uint8Array; readonly links: number; readonly pages: number } {
  const files = tarFiles(tgz);
  const { pages, shipped } = pagesIn(files);
  const manifest = files.find((f) => f.path === 'package.json')?.bytes;
  const pkg = JSON.parse(new TextDecoder().decode(manifest)) as {
    version?: string;
    repository?: { url?: string };
  };
  const repo = /github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(pkg.repository?.url ?? '')?.[1];
  if (!repo || !pkg.version)
    return fail(
      'package.json names no GitHub repository or no version, so a link has nowhere to point',
      'set "version" and "repository": { "type": "git", "url": "git+https://github.com/<owner>/<name>.git" }',
    );
  const source = { repo, tag: `v${pkg.version}` };
  const known = places(tracked);
  const dead = deadLinks(pages, shipped);
  const mended = pages.map((p) => ({ page: p, ...mendLinks(p, shipped, known, source) }));
  const lost = mended.flatMap((m) => m.lost);
  if (lost.length > 0)
    fail(
      `${lost.length} link(s) lead to files that neither the package nor the repository holds:\n${listed(lost)}`,
      'point each at a file git tracks, or drop it (bun run scripts/docs-refs.ts finds the page); nothing was written',
    );
  const texts = new Map(
    mended.filter((m) => m.text !== m.page.text).map((m) => [m.page.file, m.text] as const),
  );
  const out = withTexts(tgz, texts);
  const again = pagesIn(tarFiles(out));
  const left = deadLinks(again.pages, again.shipped);
  if (left.length > 0)
    fail(
      `${left.length} dead link(s) after the rewrite:\n${listed(left)}`,
      'scripts/pack-links.ts left them; add the case to scripts/pack-links.test.ts',
    );
  return { tgz: out, links: dead.length, pages: texts.size };
}

function run(cmd: string[], cwd: string): string {
  const p = Bun.spawnSync(cmd, { cwd, stdout: 'pipe', stderr: 'pipe' });
  if (p.exitCode === 0) return p.stdout.toString();
  return fail(
    `\`${cmd.join(' ')}\` exited ${p.exitCode}\n${`${p.stdout}${p.stderr}`.trim()}`,
    `run it in ${cwd} and fix what it prints`,
  );
}

const taken = (out: string): never =>
  fail(
    `${out} is there already, and may be anybody's; it was left as it is`,
    'name a file that is not there, or delete that one yourself',
  );

/** Stops when there is anything at `out`: before the work that would go there. */
export async function mustBeNew(out: string): Promise<void> {
  if (await lstat(out).catch(() => undefined)) taken(out);
}

/** Writes `out` whole, never over a file that appeared meanwhile. */
export async function saveNew(out: string, bytes: Uint8Array): Promise<void> {
  if (!(await writeNew(out, bytes))) taken(out);
}

/** Pack the repository at `root` into the file `out`, which must not exist yet. */
export async function pack(
  out: string,
  root = ROOT,
): Promise<{ readonly links: number; readonly pages: number }> {
  await mustBeNew(out);
  const work = await mkdtemp(join(tmpdir(), 'ts23d-pack-'));
  try {
    const printed = run(['bun', 'pm', 'pack', '--destination', work, '--quiet'], root);
    const name = printed.trim().split('\n').at(-1) ?? '';
    if (!name.endsWith('.tgz')) fail('bun pm pack printed no .tgz path', 'run it and read why');
    // What is not committed yet counts (the gate runs before the commit); what git ignores does not.
    // Nor does what is deleted: git lists it until the deletion is committed.
    const list = (...which: string[]): string[] =>
      run(['git', 'ls-files', '-z', ...which], root)
        .split('\0')
        .filter((f) => f !== '');
    const gone = new Set(list('-d'));
    const { tgz, ...told } = mendTarball(
      await Bun.file(resolve(work, name)).bytes(),
      list('-co', '--exclude-standard').filter((f) => !gone.has(f)),
    );
    await saveNew(out, tgz);
    return told;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  await command(import.meta, ['--out']);
  const [flag, out, ...more] = process.argv.slice(2);
  if (flag !== '--out' || !out || out.startsWith('-') || more.length > 0) {
    console.error(
      '✗ pack: it takes --out and one file\n  fix: bun run scripts/pack.ts --out ts23d.tgz',
    );
    process.exit(2);
  }
  try {
    const { links, pages } = await pack(resolve(out));
    console.log(`✔ pack: ${out} (${links} links on ${pages} pages now point at GitHub)`);
  } catch (e) {
    if (!isTs23dError(e)) throw e;
    console.error(`✗ ${e.message}\n  fix: ${e.fix}`);
    process.exit(1);
  }
}
