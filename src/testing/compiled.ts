// Shared plumbing for the assertions: compile an asset at the LODs asked for, once, and turn QA
// findings into one thrown Ts23dError an agent can act on (code, every finding, the first fix).

import {
  type Asset,
  type CompiledAsset,
  compile,
  type Lod,
  neuralSourcesAt,
  Ts23dError,
} from '../core/index.ts';
import type { Finding } from '../qa/index.ts';

export interface LodOptions {
  /** LODs to check. Default all three. */
  readonly lods?: readonly Lod[];
  readonly seed?: number;
}

export const ALL_LODS: readonly Lod[] = [0, 1, 2];

interface Kept {
  readonly asset: Asset;
  readonly lod: Lod;
  readonly seed: number | undefined;
  readonly sources: number;
  readonly made: CompiledAsset;
}
/** Oldest use first. A handful: a sculpted asset is tens of megabytes, and one process may run the
 *  tests of a whole library. */
const kept: Kept[] = [];
const KEEP = 12;

/**
 * `asset` at `lod`, compiled once for all the tests that look at it: a recipe gives the same bytes every
 * time, and a sculpted one takes seconds. Read it, never write into its arrays: the next test gets the same.
 *   const rock = compiled(asteroid, 1).parts.find((p) => p.name === 'rock');
 */
export function compiled(asset: Asset, lod: Lod = 0, seed?: number): CompiledAsset {
  const sources = neuralSourcesAt();
  const at = kept.findIndex(
    (k) => k.asset === asset && k.lod === lod && k.seed === seed && k.sources === sources,
  );
  const [hit] = at < 0 ? [] : kept.splice(at, 1);
  const made = hit?.made ?? compile(asset, { lod, ...(seed !== undefined ? { seed } : {}) });
  kept.push({ asset, lod, seed, sources, made });
  if (kept.length > KEEP) kept.shift();
  return made;
}

/** The LODs asked for, shared as `compiled` shares them. */
export const compileLods = (asset: Asset, o: LodOptions = {}): CompiledAsset[] =>
  (o.lods ?? ALL_LODS).map((lod) => compiled(asset, lod, o.seed));

export const describeFinding = (f: Finding, lod?: Lod): string =>
  `${lod !== undefined ? `LOD${lod} ` : ''}${f.code} ${f.gate}${f.part ? ` [${f.part}]` : ''}: ${f.message}`;

/** Throw T3D_QA_FAILED listing every finding; no-op when there are none. */
export function failOn(what: string, found: ReadonlyArray<{ finding: Finding; lod?: Lod }>): void {
  if (found.length === 0) return;
  const lines = found.map(({ finding, lod }) => `  - ${describeFinding(finding, lod)}`);
  throw new Ts23dError('T3D_QA_FAILED', {
    cause: `${what}: ${found.length} finding(s)\n${lines.join('\n')}`,
    fix: found[0]?.finding.fix ?? 'read the findings above',
  });
}
