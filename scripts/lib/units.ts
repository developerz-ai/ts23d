// The unit of recipe work: one folder's `gate` (compile, QA, determinism, committed outputs, its
// own tests, a compile as in a browser) or its `renders` (committed images equal a fresh render). `bun run verify` runs every
// unit, CI spreads them over jobs, and a unit whose key already passed is not run again
// (unit-key.ts says why that is safe, unit-store.ts where passes are kept).

import { readdirSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { recipeFolders, tsFiles, type Violation } from './files.ts';
import { codeHash, dataHashes, unitKey } from './unit-key.ts';

export const KINDS = ['gate', 'renders'] as const;
export type Kind = (typeof KINDS)[number];

export interface Unit {
  /** `gate:t34`: what the command line, CI's matrix and the store call it. */
  readonly id: string;
  readonly kind: Kind;
  readonly dir: string;
  readonly file: string;
  /** The folder's own test files (gate units). */
  readonly tests: readonly string[];
}

export interface UnitResult {
  readonly violations: readonly Violation[];
  /** Printed, never failing. */
  readonly warnings: readonly Violation[];
  readonly rows: readonly { readonly asset: string; readonly triangles: readonly number[] }[];
}

/** What a kind runs besides the recipe itself: its child's entry and scripts loaded by path. */
const DRIVERS: Readonly<Record<Kind, readonly string[]>> = {
  // The site's worker and its globs are not listed: a change there would prove every recipe again.
  // The site's own test (apps/site/src/browser-compile.test.ts) runs then, and finds a recipe that
  // the globs leave out; CI runs every unit on Sundays.
  gate: [
    'scripts/lib/recipe-gate.ts',
    'scripts/lib/unit-browser.ts',
    'apps/site/src/no-node-child.ts',
  ],
  renders: ['scripts/shots-folder.ts', 'src/render/path/worker.ts', 'scripts/lib/unit-renders.ts'],
};
/** Repo files a kind reads outside the recipe folder. */
const FILES: Readonly<Record<Kind, readonly string[]>> = {
  // `bun test` reads its config and preload for the folder's own tests.
  gate: ['recipes/critique-baseline.json', 'bunfig.toml', 'scripts/test-setup.ts'],
  renders: [],
};
/** Fetched textures and imports (named by their sha256): a recipe may paint with them. */
const CACHES = ['textures', 'imports'].map((d) => `node_modules/.cache/ts23d/${d}`);

/** The units of these folders; a gate unit owns the tests anywhere in its folder but out/. */
export function unitsOf(
  folders: readonly { readonly dir: string; readonly file: string }[],
  files: readonly string[],
  kinds: readonly Kind[] = KINDS,
): Unit[] {
  const tests = files.filter((f) => f.endsWith('.test.ts') && f.split('/')[2] !== 'out');
  return kinds.flatMap((kind) =>
    folders.map(({ dir, file }) => ({
      id: `${kind}:${dir.slice('recipes/'.length)}`,
      kind,
      dir,
      file,
      tests: kind === 'gate' ? tests.filter((t) => t.startsWith(`${dir}/`)) : [],
    })),
  );
}

export async function allUnits(kinds: readonly Kind[] = KINDS): Promise<Unit[]> {
  return unitsOf((await recipeFolders()).folders, await tsFiles('recipes'), kinds);
}

/**
 * The units a command line names: a kind (`gate`), a unit (`renders:wolf`), a folder (`wolf`) or one
 * of its assets (`face_elf` is in `face_demo`), every kind asked for, in the order named: CI names
 * the longest first. Nothing named = all of `kinds`. An unknown name throws, listing it.
 */
export function pickUnits(
  all: readonly Unit[],
  words: readonly string[],
  assetsIn: (dir: string) => readonly string[] = assetsOf,
): Unit[] {
  const kinds = words.filter((w): w is Kind => KINDS.some((k) => k === w));
  const names = words.filter((w) => !KINDS.some((k) => k === w));
  const pool = kinds.length > 0 ? all.filter((u) => kinds.includes(u.kind)) : all;
  if (names.length === 0) return [...pool];
  // What needs no look into any folder's renders: one of them may be broken.
  const plain = new Set(all.flatMap((u) => [u.id, u.dir.slice('recipes/'.length)]));
  const listed = new Map<string, readonly string[]>();
  const assets = (dir: string): readonly string[] => {
    const known = listed.get(dir) ?? assetsIn(dir);
    listed.set(dir, known);
    return known;
  };
  const hits = (u: Unit, n: string): boolean =>
    u.id === n || u.dir === `recipes/${n}` || (!plain.has(n) && assets(u.dir).includes(n));
  const unknown = names.filter((n) => !all.some((u) => hits(u, n)));
  if (unknown.length > 0)
    throw new Error(
      `no recipe unit ${unknown.map((n) => `'${n}'`).join(', ')}. fix: name a folder as \`ls recipes\` lists it (wolf), an asset with committed renders (face_elf), or one kind of work on a folder (gate:wolf, renders:wolf)`,
    );
  // A full id wins over the kinds named beside it, so CI can pass a mixed list.
  const named = (n: string): Unit[] =>
    all.filter((u) => u.id === n || (pool.includes(u) && hits(u, n)));
  return [...new Set(names.flatMap(named))];
}

/** The assets with committed renders in a folder, by the names of their folders. */
function assetsOf(dir: string): string[] {
  try {
    const found = readdirSync(`${dir}/out`, { withFileTypes: true });
    return found.flatMap((e) => (e.isDirectory() ? [e.name] : []));
  } catch (e) {
    // No renders yet, or something that is no folder: another recipe may have the asset.
    if (['ENOENT', 'ENOTDIR'].includes(String((e as { code?: unknown }).code))) return [];
    throw e;
  }
}

export interface Keys {
  /** Everything the unit's result depends on: equal keys, equal results. */
  readonly key: string;
  /** The same without what `shots` writes (out/, the README's preview): did the inputs hold still? */
  readonly inputs: string;
}

/** Runs one job per key, however many ask. */
function once<T>(run: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const seen = new Map<string, Promise<T>>();
  return (key) => {
    const known = seen.get(key) ?? run(key);
    seen.set(key, known);
    return known;
  };
}

/** Computes unit keys. Code and folders shared by units are read once, so use one per look at the tree. */
export function unitKeys(): (u: Unit) => Promise<Keys> {
  const code = once((entries) => codeHash(entries.split('\n')));
  const data = once(dataHashes);
  const caches = Promise.all(
    CACHES.map(async (d) => (await readdir(d).catch(() => [] as string[])).sort().join()),
  );
  return async (u) => {
    const parts = {
      code: await Promise.all([...DRIVERS[u.kind], [u.file, ...u.tests].join('\n')].map(code)),
      extra: [u.kind, ...(await caches), ...(await fileHashes(FILES[u.kind]))],
    };
    const files = await data(u.dir);
    const written = [`${u.dir}/out/`, `${u.dir}/README.md `];
    const inputs = files.filter((f) => !written.some((w) => f.startsWith(w)));
    return { key: unitKey({ ...parts, data: files }), inputs: unitKey({ ...parts, data: inputs }) };
  };
}

const fileHashes = (files: readonly string[]): Promise<string[]> =>
  Promise.all(
    files.map(
      async (f) =>
        `${f} ${new Bun.CryptoHasher('sha256').update(await Bun.file(f).bytes()).digest('hex')}`,
    ),
  );
