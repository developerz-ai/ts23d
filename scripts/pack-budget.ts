// What the npm tarball may weigh and carry: a packed and unpacked size budget, a per-file limit, no
// `src/` (it runs from `dist/`) and no `recipes/*/neural/` model outputs (they stay in git; without them `ranger` and `human_head`
// build their CPU tier, and the model-first hybrids stop with T3D_NEURAL_MISSING). Used by
// scripts/pack-smoke.ts.

export interface TarEntry {
  /** Path inside the package, without the leading `package/`. */
  readonly path: string;
  readonly size: number;
}

export interface PackBudget {
  readonly packedBytes: number;
  readonly unpackedBytes: number;
  readonly fileBytes: number;
}

/**
 * Measured 2026-12-23 with 93 assets, and without the library's source, model outputs, finished plans,
 * old changelogs and the defect catalogue: 4.11 MB packed, 12.4 MB unpacked, largest file 0.62 MB (a
 * dist chunk). An asset packs to about 25 KB, so the limits leave room for some 25 more; raise them
 * only with a reason in the diff.
 */
export const PACK_BUDGET: PackBudget = {
  packedBytes: 4_800_000,
  unpackedBytes: 14_500_000,
  fileBytes: 1_000_000,
};

/** `exports` opens `dist/` alone, whose types carry the comments. */
const SOURCE = /^src\//;
const NEURAL = /^recipes\/[^/]+\/neural\//;
/** What Python leaves beside a script that ran: only the packer's own machine can use it. */
const PYCACHE = /(^|\/)__pycache__\//;

const mb = (n: number): string => `${(n / 1_000_000).toFixed(2)} MB`;

function largest(entries: readonly TarEntry[]): string {
  return [...entries]
    .sort((a, b) => b.size - a.size)
    .slice(0, 5)
    .map((e) => `${e.path} (${mb(e.size)})`)
    .join(', ');
}

/** What breaks the budget (empty = fine); each message names the offenders and the fix. */
export function budgetProblems(
  entries: readonly TarEntry[],
  packedBytes: number,
  budget: PackBudget = PACK_BUDGET,
): string[] {
  const problems: string[] = [];
  const fix =
    'exclude what a consumer does not need in package.json "files", or raise PACK_BUDGET in scripts/pack-budget.ts with a reason';
  if (packedBytes > budget.packedBytes)
    problems.push(
      `tarball is ${mb(packedBytes)} packed, budget ${mb(budget.packedBytes)}; largest: ${largest(entries)}; ${fix}`,
    );
  const unpacked = entries.reduce((s, e) => s + e.size, 0);
  if (unpacked > budget.unpackedBytes)
    problems.push(
      `tarball is ${mb(unpacked)} unpacked, budget ${mb(budget.unpackedBytes)}; largest: ${largest(entries)}; ${fix}`,
    );
  const source = entries.filter((e) => SOURCE.test(e.path));
  if (source.length > 0)
    problems.push(
      `ships the library source: ${source.length} file(s), ${source[0]?.path} first; no import reaches it, keep "src" out of package.json "files"`,
    );
  for (const e of entries) {
    if (NEURAL.test(e.path))
      problems.push(
        `ships a model output: ${e.path}; recipes/*/neural/ stays in git (keep "!recipes/*/neural" in package.json "files")`,
      );
    else if (PYCACHE.test(e.path))
      problems.push(
        `ships a Python cache: ${e.path}; keep "!**/__pycache__" in package.json "files"`,
      );
    else if (e.size > budget.fileBytes)
      problems.push(
        `ships a ${mb(e.size)} file (limit ${mb(budget.fileBytes)}): ${e.path}; exclude it in package.json "files"`,
      );
  }
  return problems;
}
