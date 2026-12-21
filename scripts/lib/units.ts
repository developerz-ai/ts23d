// The unit of recipe work: one folder's `gate` (compile, QA, determinism, committed outputs, its
// own tests) or its `renders` (committed images equal a fresh render). `bun run verify` runs every
// unit, CI spreads them over jobs, and a unit whose key already passed is not run again
// (unit-key.ts says why that is safe, unit-store.ts where passes are kept).

import { readdir } from 'node:fs/promises';
import { critiqueMode } from './critique.ts';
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
  gate: ['scripts/lib/recipe-gate.ts'],
  renders: ['scripts/shots-folder.ts', 'src/render/path/worker.ts'],
};
/** Repo files a kind reads outside the recipe folder. */
const FILES: Readonly<Record<Kind, readonly string[]>> = {
  gate: ['recipes/critique-baseline.json'],
  renders: [],
};
/** Fetched textures and imports (named by their sha256): a recipe may paint with them. */
const CACHES = ['textures', 'imports'].map((d) => `node_modules/.cache/ts23d/${d}`);

export async function allUnits(kinds: readonly Kind[] = KINDS): Promise<Unit[]> {
  const { folders } = await recipeFolders();
  const tests = (await tsFiles('recipes')).filter(
    (f) => f.endsWith('.test.ts') && f.split('/')[2] !== 'out',
  );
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

/**
 * The units a command line names: a kind (`gate`), a unit (`renders:wolf`) or a folder (`wolf`,
 * every kind asked for). Nothing named = all of `kinds`. An unknown name throws, listing it.
 */
export function pickUnits(all: readonly Unit[], words: readonly string[]): Unit[] {
  const kinds = words.filter((w): w is Kind => KINDS.some((k) => k === w));
  const names = words.filter((w) => !KINDS.some((k) => k === w));
  const pool = kinds.length > 0 ? all.filter((u) => kinds.includes(u.kind)) : all;
  if (names.length === 0) return [...pool];
  const hits = (u: Unit, n: string): boolean => u.id === n || u.dir === `recipes/${n}`;
  const unknown = names.filter((n) => !all.some((u) => hits(u, n)));
  if (unknown.length > 0)
    throw new Error(
      `no recipe unit ${unknown.map((n) => `'${n}'`).join(', ')}. fix: name folders as \`ls recipes\` lists them (wolf), or one kind of work on them (gate:wolf, renders:wolf)`,
    );
  // A full id wins over the kinds named beside it, so CI can pass a mixed list.
  return all.filter((u) => names.some((n) => u.id === n || (pool.includes(u) && hits(u, n))));
}

/** Computes unit keys; the drivers and shared inputs are hashed once per instance. */
export function unitKeys(): (u: Unit) => Promise<string> {
  const code = new Map<string, Promise<string>>();
  const hashOf = (entry: string): Promise<string> => {
    const known = code.get(entry) ?? codeHash(entry);
    code.set(entry, known);
    return known;
  };
  const caches = Promise.all(
    CACHES.map(async (d) => (await readdir(d).catch(() => [] as string[])).sort().join()),
  );
  return async (u) =>
    unitKey({
      code: await Promise.all([...DRIVERS[u.kind], u.file, ...u.tests].map(hashOf)),
      data: [...(await dataHashes(u.dir)), ...(await fileHashes(FILES[u.kind]))],
      // The critique phase-in turns warnings into failures on a date.
      extra: [u.kind, ...(await caches), ...(u.kind === 'gate' ? [critiqueMode()] : [])],
    });
}

const fileHashes = (files: readonly string[]): Promise<string[]> =>
  Promise.all(
    files.map(
      async (f) =>
        `${f} ${new Bun.CryptoHasher('sha256').update(await Bun.file(f).bytes()).digest('hex')}`,
    ),
  );
