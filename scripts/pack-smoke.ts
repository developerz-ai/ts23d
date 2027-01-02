// Installs the packed tarball into an empty project and uses it as a consumer would, so what npm
// serves is what the gate tested: (1) `bunx t3d build` a two-box recipe to QA PASS; (2) import
// every `exports` subpath under Bun and under Node (skipped with a notice when `node` is not on
// PATH); (3) `tsc` a file importing every subpath with `skipLibCheck: false` and no DOM lib;
// (4) the tarball ships no tests, maps, demo PNGs or recipes/*/neural/ model outputs and no page with
// a dead relative link, stays inside PACK_BUDGET (scripts/pack-budget.ts: packed, unpacked and
// per-file bytes), ships CLAUDE.md, NOTICE, every exports target and the files code loads by path at
// run time (the CLI bin, the path-tracer worker); (5) `t3d hero
// --quality path` traces on worker threads from the installed package; (6) `t3d build --watch`
// does its first rebuild through the installed CLI entry (then is killed); (7) a PNG and a contact
// sheet hash the same under Bun and Node (skipped without `node`); (8) installed Hydra passes QA
// and binds its trim-sheet PNGs in default external and explicit embedded builds.
// AGENTS.md is a symlink to CLAUDE.md, and npm and bun pack both skip symlinks: CLAUDE.md is the copy
// agents in a consumer project read.
// `--keep <file>` writes the tarball there once all of it has passed: release.yml publishes that file.
// Offline-safe: the package has no runtime dependencies, so `bun add <tarball>` fetches nothing.
// Run: bun run scripts/pack-smoke.ts   (any failure is T3D_RELEASE with the failing step in fix)

import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isTs23dError, Ts23dError } from '../src/core/index.ts';
import { command } from './lib/command.ts';
import { packHydra } from './lib/pack-hydra.ts';
import { type TarFile, tarFiles } from './lib/tar.ts';
import { TIERS } from './lib/tiers.ts';
import { mustBeNew, pack, pagesIn, saveNew } from './pack.ts';
import { budgetProblems, PACK_BUDGET } from './pack-budget.ts';
import { deadLinks } from './pack-links.ts';

const NAME = '@developerz.ai/ts23d';
const ROOT = resolve(import.meta.dir, '..');

/** The `exports` keys the package must advertise: the root, one per public module, package.json. */
export function expectedExports(): string[] {
  const modules = Object.keys(TIERS).filter((m) => m !== 'cli');
  return ['.', ...modules.map((m) => `./${m}`), './package.json'];
}

/** Every file path an `exports` map points at (conditions flattened), without the leading `./`. */
export function exportTargets(exportsMap: Record<string, unknown>): string[] {
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.push(v.replace(/^\.\//, ''));
    else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  walk(exportsMap);
  return [...new Set(out)].sort();
}

/** Files loaded by path, not through `exports`: `t3d` itself and the path tracer's worker script. */
export const RUNTIME_FILES = ['dist/cli/bin.js', 'dist/render/path/worker.js'] as const;

/** What is wrong with a tarball listing (paths relative to the package root); empty = fine. */
export function tarballProblems(files: readonly string[], targets: readonly string[]): string[] {
  const set = new Set(files);
  const problems: string[] = [];
  for (const f of files) {
    if (f.endsWith('.test.ts')) problems.push(`ships a test file: ${f}`);
    else if (f.startsWith('recipes/') && f.endsWith('.png'))
      problems.push(`ships a demo PNG: ${f}`);
    else if (f.startsWith('dist/') && f.endsWith('.map')) problems.push(`ships a source map: ${f}`);
  }
  if (!set.has('CLAUDE.md'))
    problems.push('CLAUDE.md (the agent brain AGENTS.md links to) is missing');
  if (!set.has('NOTICE')) problems.push('NOTICE (third-party acknowledgements) is missing');
  for (const t of targets) if (!set.has(t)) problems.push(`exports target missing: ${t}`);
  for (const r of RUNTIME_FILES) if (!set.has(r)) problems.push(`runtime file missing: ${r}`);
  return problems;
}

/** Everything wrong with a packed tarball: its listing, its weight, its pages' links; empty = fine. */
export function packageProblems(
  files: readonly TarFile[],
  packedBytes: number,
  targets: readonly string[],
): string[] {
  const entries = files.map((f) => ({ path: f.path, size: f.bytes.length }));
  const { pages, shipped } = pagesIn(files);
  return [
    ...tarballProblems(
      entries.map((e) => e.path),
      targets,
    ),
    ...budgetProblems(entries, packedBytes),
    ...deadLinks(pages, shipped).map(
      (l) => `dead link: ${l.file}:${l.line} ${l.target} (the package has no ${l.to})`,
    ),
  ];
}

/** Its own material too: the CLI and the recipe must share one library copy, hence one registry (D633). */
const RECIPE = `import { box, defineAsset, defineMaterial } from '${NAME}';
defineMaterial({ id: 'smoke_paint', roughness: 0.4 });
export const stack = defineAsset({
  name: 'stack',
  kind: 'prop',
  budget: { triangles: [24, 24, 24] },
  build: (ctx) => {
    ctx.part('base', box({ size: [1, 1, 0.5], color: [0.5, 0.4, 0.3], strip: 'smoke_paint' }));
    ctx.part('top', box({ size: [0.6, 0.6, 0.4], at: [0, 0, 0.5], color: [0.3, 0.4, 0.5] }));
  },
});
`;

/** (7) Bytes that must not depend on the runtime: a PNG and a contact sheet of a two-box asset. */
const PNG_HASHES = `import { createHash } from 'node:crypto';
import { box, compile, contactSheet, defineAsset, encodePng } from '${NAME}';
const asset = defineAsset({
  name: 'stack',
  kind: 'prop',
  budget: { triangles: [24, 24, 24] },
  build: (ctx) => {
    ctx.part('base', box({ size: [1, 1, 0.5], color: [0.5, 0.4, 0.3] }));
    ctx.part('top', box({ size: [0.6, 0.6, 0.4], at: [0, 0, 0.5], color: [0.3, 0.4, 0.5] }));
  },
});
const pixels = Uint8Array.from({ length: 64 * 48 * 4 }, (_, i) => (i * 7 + (i >> 5)) & 255);
const outputs = [encodePng(64, 48, pixels), contactSheet(compile(asset, { lod: 0 }))];
console.log(outputs.map((b) => createHash('sha256').update(b).digest('hex')).join(' '));
`;

function fail(step: string, cause: string): never {
  throw new Ts23dError('T3D_RELEASE', {
    cause: `pack smoke failed: ${cause}`,
    fix: `step ${step}: reproduce with \`bun run scripts/pack-smoke.ts\` and fix what it printed`,
  });
}

function sh(step: string, cmd: string[], cwd: string): string {
  const p = Bun.spawnSync(cmd, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const out = `${p.stdout.toString()}${p.stderr.toString()}`;
  if (p.exitCode !== 0) fail(step, `\`${cmd.join(' ')}\` exited ${p.exitCode}\n${out.trim()}`);
  return out;
}

function importScript(specifiers: readonly string[]): string {
  return `const failed = [];
for (const s of ${JSON.stringify(specifiers)}) {
  try {
    await (s.endsWith('package.json') ? import(s, { with: { type: 'json' } }) : import(s));
  } catch (e) {
    failed.push(s + ': ' + (e instanceof Error ? e.message : String(e)));
  }
}
if (failed.length > 0) { console.error(failed.join('\\n')); process.exit(1); }
`;
}

const TSCONFIG = {
  compilerOptions: {
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    module: 'nodenext',
    moduleResolution: 'nodenext',
    target: 'es2023',
    lib: ['es2023'],
    types: [],
  },
  files: ['types.ts'],
};

/** (5) The path tracer on worker threads, from the installed bin (the worker ships in dist/). */
function pathHero(app: string): void {
  const out = sh(
    '5 hero --quality path',
    [
      'bun',
      'x',
      't3d',
      'hero',
      'stack.ts',
      '--out',
      'path',
      '--quality',
      'path',
      '--spp',
      '2',
      '--size',
      '96x54',
    ],
    app,
  );
  if (/worker failed|ModuleNotFound|Cannot find module/i.test(out))
    fail('5 hero --quality path', `the path-tracer worker did not load:\n${out}`);
  console.log('✔ (5) t3d hero --quality path: traced on workers');
}

/** (6) `t3d build --watch`: its first build (a child of the installed CLI entry) writes the GLB. */
async function watchOnce(app: string): Promise<void> {
  const glb = join(app, 'watched', 'stack', 'lod0.glb');
  const p = Bun.spawn(
    ['bun', 'x', 't3d', 'build', '--watch', 'stack.ts', '--out', 'watched', '--sheet-size', '512'],
    { cwd: app, stdout: 'pipe', stderr: 'pipe' },
  );
  const deadline = performance.now() + 120_000;
  let built = false;
  while (!built && p.exitCode === null && performance.now() < deadline) {
    await Bun.sleep(250);
    built = await Bun.file(glb).exists();
  }
  p.kill();
  await p.exited;
  const err = await new Response(p.stderr).text();
  if (!built) fail('6 build --watch', `no ${glb} from the first watch build:\n${err.trim()}`);
  console.log('✔ (6) t3d build --watch: first build through the installed CLI entry');
}

/** `keep`: where the tarball goes once all of this has passed. */
async function smoke(keep?: string): Promise<void> {
  const t0 = performance.now();
  const work = await mkdtemp(join(tmpdir(), 'ts23d-pack-'));
  try {
    const app = join(work, 'app');
    await mkdir(app);
    // Its `prepack` (= bun run build) makes dist/ fresh from this tree.
    const tarball = join(work, 'ts23d.tgz');
    const { links, pages } = await pack(tarball, ROOT);

    const pkg = (await Bun.file(join(ROOT, 'package.json')).json()) as {
      exports: Record<string, unknown>;
    };
    const keys = Object.keys(pkg.exports);
    if (keys.join() !== expectedExports().join())
      fail('4 tarball', `exports keys ${keys.join(', ')} ≠ ${expectedExports().join(', ')}`);
    const bytes = await Bun.file(tarball).bytes();
    const files = tarFiles(bytes);
    const problems = packageProblems(files, bytes.length, exportTargets(pkg.exports));
    if (problems.length > 0) fail('4 tarball', problems.join('\n'));
    const unpacked = files.reduce((s, f) => s + f.bytes.length, 0);
    console.log(
      `✔ (4) tarball: ${files.length} files, ${(bytes.length / 1e6).toFixed(2)} MB packed / ${(unpacked / 1e6).toFixed(2)} MB unpacked (budget ${PACK_BUDGET.packedBytes / 1e6} / ${PACK_BUDGET.unpackedBytes / 1e6} MB), no neural outputs/tests/maps/demo PNGs, 0 dead links (${links} on ${pages} pages point at GitHub), CLAUDE.md, NOTICE, bin + worker`,
    );

    await Bun.write(
      join(app, 'package.json'),
      '{ "name": "smoke", "private": true, "type": "module" }\n',
    );
    sh('1 install', ['bun', 'add', tarball], app);
    await Bun.write(join(app, 'stack.ts'), RECIPE);
    const built = sh(
      '1 t3d build',
      'bun x t3d build stack.ts --out out --size 160x90 --sheet-size 512'.split(' '),
      app,
    );
    if (!built.includes('QA PASS')) fail('1 t3d build', `no QA PASS in:\n${built}`);
    console.log('✔ (1) bunx t3d build: QA PASS');
    pathHero(app);
    await watchOnce(app);
    await packHydra(app, fail);

    const specifiers = expectedExports().map((k) => (k === '.' ? NAME : `${NAME}/${k.slice(2)}`));
    await Bun.write(join(app, 'imports.mjs'), importScript(specifiers));
    sh('2 bun imports', ['bun', 'imports.mjs'], app);
    if (Bun.which('node')) {
      sh('2 node imports', ['node', 'imports.mjs'], app);
      await Bun.write(join(app, 'png-hashes.mjs'), PNG_HASHES);
      const underBun = sh('7 png bytes (bun)', ['bun', 'png-hashes.mjs'], app).trim();
      const underNode = sh('7 png bytes (node)', ['node', 'png-hashes.mjs'], app).trim();
      if (underBun !== underNode)
        fail('7 png bytes', `PNG bytes differ by runtime:\nbun  ${underBun}\nnode ${underNode}`);
      console.log('✔ (7) PNG and contact-sheet bytes: identical under bun and node');
      console.log(`✔ (2) ${specifiers.length} subpaths import under bun and node`);
    } else {
      console.log(
        `✔ (2) ${specifiers.length} subpaths import under bun; notice: node not on PATH, Node import skipped`,
      );
    }

    const ts = specifiers
      .filter((s) => !s.endsWith('package.json'))
      .map((s, i) => `import * as m${i} from '${s}';\nexport const x${i} = m${i};`)
      .join('\n');
    await Bun.write(join(app, 'types.ts'), `${ts}\n`);
    await Bun.write(join(app, 'tsconfig.json'), JSON.stringify(TSCONFIG, null, 2));
    sh('3 tsc', [join(ROOT, 'node_modules/.bin/tsc'), '-p', 'tsconfig.json'], app);
    console.log('✔ (3) tsc: published types check with skipLibCheck false, no DOM lib');
    if (keep) await saveNew(keep, bytes);
    console.log(`✔ pack smoke: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  await command(import.meta, ['--keep']);
  const [flag, keep, ...more] = process.argv.slice(2);
  try {
    if (flag !== undefined && (flag !== '--keep' || !keep || /^-/.test(keep) || more.length > 0))
      fail('0 arguments', '--keep needs one file, and nothing else is read: --keep ts23d.tgz');
    if (keep) await mustBeNew(resolve(keep));
    await smoke(keep && resolve(keep));
  } catch (e) {
    if (!isTs23dError(e)) throw e;
    console.error(`${e.message}\n  fix: ${e.fix}`);
    process.exit(1);
  }
}
