// ci.yml spreads the test files over several jobs: together they must run every file.

import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';

type Job = {
  needs?: string | string[];
  strategy?: { matrix?: { shard?: number[] } };
  steps?: { run?: string }[];
};
const { jobs } = Bun.YAML.parse(readFileSync('.github/workflows/ci.yml', 'utf8')) as {
  jobs: Record<string, Job>;
};

it('the test jobs run all parts, split by one list of timings that the plan hands them', () => {
  const { plan, test } = jobs;
  const parts = test?.strategy?.matrix?.shard ?? [];
  expect(parts.length).toBeGreaterThan(1);
  expect(parts).toEqual(parts.map((_, i) => i + 1));
  expect((test?.steps ?? []).map((s) => s.run ?? '').join('\n')).toContain(
    `bun run verify --only test --shard \${{ matrix.shard }}/${parts.length}\n`,
  );
  // A list of its own, from a cache that another run may have written in between, would split the
  // files another way than the other job's: some would run in neither, and all would be green.
  expect(test?.needs).toBe('plan');
  const used = (job: Job | undefined): string => JSON.stringify(job?.steps);
  expect(used(test)).not.toContain('actions/cache/restore');
  expect(used(test)).toContain('actions/download-artifact');
  for (const n of parts) expect(used(plan)).toContain(`test-timings-${n}-`);
});
