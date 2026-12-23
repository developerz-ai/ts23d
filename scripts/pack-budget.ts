// What the npm tarball may weigh and carry: a packed and unpacked size budget, a per-file limit and
// no `recipes/*/neural/` model outputs (they stay in git; without them `ranger` and `human_head`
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
 * Measured 2026-12-22 with 93 assets, and without model outputs, finished plans, old changelogs and
 * the defect catalogue: 5.68 MB packed, 17.3 MB unpacked, largest file 0.59 MB (a dist chunk).
 * Limits sit 6 % above for the whole; raise them only with a reason in the diff.
 */
export const PACK_BUDGET: PackBudget = {
  packedBytes: 6_000_000,
  unpackedBytes: 18_500_000,
  fileBytes: 1_000_000,
};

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
