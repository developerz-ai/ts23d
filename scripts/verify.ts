// THE gate. `bun run verify` locally ≡ CI: the same steps, green here means green there
// (scripts/ci-parity.test.ts holds the two together).
//   bun run verify                 every step; the quick checks run side by side and all report,
//                                  then the heavy steps in order, stopping at the first red one
//   bun run verify --only a,b      a subset (the inner loop). A name that is not a step, or --only
//                                  with no names, exits 2: a typo never goes green
//   bun run verify --changed       the inner loop on a branch: `test` runs only the test files whose
//                                  imports differ from main; every other step is as usual
//   bun run verify --fresh         forget every stored recipe pass (scripts/lib/unit-store.ts)
//   … --shard 1/2                  only that part of `test`: how CI spreads it over jobs
//   … --json                       one JSON object, for agents

import { existsSync } from 'node:fs';
import { command } from './lib/command.ts';
import { keepingTimings } from './lib/shard-timings.ts';

/** `quick` steps are seconds each and share nothing, so they run at once. */
export const STEPS = [
  // Warnings do not fail it, and would bury what does.
  { name: 'lint', quick: true, cmd: ['bun', 'run', 'lint', '--diagnostic-level=error'] },
  { name: 'typecheck', quick: true, cmd: ['bun', 'run', 'typecheck'] },
  { name: 'boundaries', quick: true, cmd: ['bun', 'run', 'scripts/boundaries.ts'] },
  { name: 'determinism', quick: true, cmd: ['bun', 'run', 'scripts/determinism.ts'] },
  { name: 'filesize', quick: true, cmd: ['bun', 'run', 'scripts/filesize.ts'] },
  { name: 'placeholders', quick: true, cmd: ['bun', 'run', 'scripts/placeholders.ts'] },
  { name: 'conventions', quick: true, cmd: ['bun', 'run', 'scripts/conventions.ts'] },
  { name: 'docs', quick: true, cmd: ['bun', 'run', 'scripts/docs-refs.ts'] },
  { name: 'site', quick: true, cmd: ['bun', 'run', 'site:build'] },
  // What the site step built, in a real Chrome (none on this machine: it says so and passes).
  { name: 'open', quick: false, cmd: ['bun', 'run', 'site:open'] },
  // The args, and the one per-test timeout, live in package.json's `test` script.
  { name: 'test', quick: false, cmd: ['bun', 'run', 'test'] },
  { name: 'recipes', quick: false, cmd: ['bun', 'run', 'recipes'] },
  { name: 'renders', quick: false, cmd: ['bun', 'run', 'renders'] },
  // Builds dist/ (npm's `prepack`), then installs and uses the tarball as a consumer would.
  { name: 'pack', quick: false, cmd: ['bun', 'run', 'scripts/pack-smoke.ts'] },
] as const;

export type Step = (typeof STEPS)[number];
export type StepName = Step['name'];

/** The steps to run, or a usage error naming the valid steps. Never an empty list. */
export function selectSteps(argv: readonly string[]): { steps: Step[] } | { error: string } {
  const valid = STEPS.map((s) => s.name).join(',');
  const at = argv.indexOf('--only');
  if (at === -1) return { steps: [...STEPS] };
  const raw = argv[at + 1];
  if (raw === undefined || raw.startsWith('--'))
    return { error: `--only needs step names. fix: bun run verify --only lint (steps: ${valid})` };
  const names = raw.split(',');
  const unknown = names.filter((n) => !STEPS.some((s) => s.name === n));
  if (unknown.length > 0)
    return {
      error: `unknown step(s) ${unknown.map((n) => `'${n}'`).join(', ')}. fix: pick from ${valid}`,
    };
  return { steps: STEPS.filter((s) => names.includes(s.name)) };
}

/** What narrows the `test` step; recipes and renders narrow themselves. */
export interface Part {
  readonly changed: boolean;
  /** `1/2`: the first of two parts. */
  readonly shard?: string | undefined;
}

/** The command a step runs. */
export const commandOf = (step: Step, part: Part): string[] =>
  step.name !== 'test'
    ? [...step.cmd]
    : [
        ...step.cmd,
        ...(part.changed ? ['--changed=main'] : []),
        ...(part.shard ? [`--shard=${part.shard}`] : []),
      ];

/** The part `--shard` asks for, or a usage error: Bun takes 0/2 or 3/2 for no tests at all. */
export function shardOf(argv: readonly string[]): { shard?: string } | { error: string } {
  const at = argv.indexOf('--shard');
  if (at === -1) return {};
  const shard = argv[at + 1] ?? '';
  const [, k, n] = /^([1-9]\d*)\/([1-9]\d*)$/.exec(shard) ?? [];
  if (k === undefined || Number(k) > Number(n))
    return { error: '--shard needs a part. fix: bun run verify --only test --shard 1/2' };
  return { shard };
}

interface Flags extends Part {
  readonly fresh: boolean;
  readonly json: boolean;
}

/** What to run after a red gate. The re-run has the same flags, or `--fresh` finds what a stored pass
 *  hides; but for `--shard`: another machine splits the files by other timings. */
export const wayOut = (names: readonly string[], f: Pick<Flags, 'changed' | 'fresh'>): string =>
  `${names.includes('lint') ? 'most of lint: bun run lint:fix; ' : ''}re-run just that: bun run verify --only ${names.join(',')}${f.changed ? ' --changed' : ''}${f.fresh ? ' --fresh' : ''}`;

interface Done {
  readonly step: StepName;
  readonly ok: boolean;
  readonly ms: number;
  readonly output: string;
}

async function runStep(step: Step, part: Part, capture: boolean): Promise<Done> {
  const t0 = Bun.nanoseconds();
  const io = capture ? 'pipe' : 'inherit';
  const p = Bun.spawn(commandOf(step, part), {
    stdout: io,
    stderr: io,
    env: process.env, // explicit: the queue grant was added after start-up
  });
  const text = (s: typeof p.stdout): Promise<string> =>
    s ? new Response(s).text() : Promise.resolve('');
  const [out, err, code] = await Promise.all([text(p.stdout), text(p.stderr), p.exited]);
  const ms = Math.round((Bun.nanoseconds() - t0) / 1e6);
  return { step: step.name, ok: code === 0, ms, output: `${out}${err}` };
}

/** What a green step still wants read: its `! …` lines (over-budget assets, for one). */
export const notesIn = (output: string): string =>
  output
    .split('\n')
    .filter((l) => l.startsWith('! '))
    .join('\n');

/** Quick steps at once, then the rest one by one; stops after the first group with a red step. */
async function runSteps(steps: readonly Step[], flags: Flags): Promise<number> {
  const { json } = flags;
  const quick = steps.filter((s) => s.quick);
  const groups = [quick, ...steps.filter((s) => !s.quick).map((s) => [s])];
  const results: Done[] = [];
  for (const group of groups.filter((g) => g.length > 0)) {
    // Side by side, output would interleave: hold it, and print each step's as it ends.
    const capture = json || group.length > 1;
    const done = await Promise.all(
      group.map(async (s) => {
        const run = (): Promise<Done> => runStep(s, flags, capture);
        const part = s.name === 'test' ? flags.shard : undefined;
        const d = await (part ? keepingTimings(part, run) : run());
        const say = d.ok ? notesIn(d.output) : d.output.trimEnd();
        if (!json && capture && say) console.error(say);
        return d;
      }),
    );
    results.push(...done);
    const red = done.filter((d) => !d.ok);
    if (red.length === 0) continue;
    const names = red.map((d) => d.step);
    if (json)
      console.log(
        JSON.stringify({
          ok: false,
          failed: names[0],
          results: results.map(({ output: _, ...r }) => r),
          output: red.map((d) => d.output.slice(-4000)).join('\n'),
          fix: wayOut(names, flags),
        }),
      );
    else
      console.error(
        `\n✗ verify failed at ${names.map((n) => `'${n}'`).join(', ')}\n  fix: ${wayOut(names, flags)}`,
      );
    return 1;
  }
  if (json)
    console.log(JSON.stringify({ ok: true, results: results.map(({ output: _, ...r }) => r) }));
  else console.log(`\n✔ verify: ${results.map((r) => `${r.step} ${r.ms}ms`).join(' · ')}`);
  return 0;
}

async function main(argv: readonly string[]): Promise<number> {
  const json = argv.includes('--json');
  const refuse = (error: string, code: number): number => {
    if (json) console.log(JSON.stringify({ ok: false, error }));
    else console.error(`✗ verify: ${error}`);
    return code;
  };
  const picked = selectSteps(argv);
  if ('error' in picked) return refuse(picked.error, 2);
  const part = shardOf(argv);
  if ('error' in part) return refuse(part.error, 2);
  // Without this, `bunx` would fetch look-alike packages from npm and report on them.
  if (!existsSync('node_modules/.bin/biome'))
    return refuse('dependencies are not installed. fix: bun run setup', 2);
  const changed = argv.includes('--changed');
  const flags = { changed, fresh: argv.includes('--fresh'), json, ...part };
  if (flags.fresh) process.env['T3D_FRESH'] = '1';
  const run = (): Promise<number> => runSteps(picked.steps, flags);
  // The queue is the tree's own code: when that does not load, the gate must still run and say why.
  const queue = await import('../src/cli/queue/index.ts').catch(() => undefined);
  if (!queue) return run();
  // One place in the machine's queue for the whole gate (off in CI): several agents' gates take
  // turns instead of oversubscribing the cores. Steps inherit the grant through the environment.
  try {
    const { weights } = await queue.loadConfig(process.env);
    return await queue.withQueue('cpu', weights.verify, run, { cmd: 'bun run verify' });
  } catch (e) {
    // A full queue under T3D_QUEUE=fail, a wait past its limit, a bad queue.json.
    const fix = e instanceof Error && 'fix' in e ? ` fix: ${e.fix}` : '';
    return refuse(`${e instanceof Error ? e.message : String(e)}${fix}`, 1);
  }
}

if (import.meta.main) {
  await command(import.meta, ['--only', '--changed', '--fresh', '--shard', '--json']);
  process.exit(await main(process.argv.slice(2)));
}
