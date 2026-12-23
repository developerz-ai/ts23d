// Prove recipe units: reuse each stored pass whose key still holds, run the rest side by side in
// child processes, keep the new passes. Children are packed by what they needed last time (peak
// memory, CPU seconds), longest first, so a 16-core box is not held to a few big slots.

import { availableParallelism } from 'node:os';
import { workers } from './budget.ts';
import { packPool } from './pool.ts';
import { browserGate, NO_NODE, nodePath } from './unit-browser.ts';
import { checkRenders } from './unit-renders.ts';
import { fresh, readUnit, saveUnit, type UnitRecord } from './unit-store.ts';
import { allUnits, type Unit, type UnitResult, unitKeys } from './units.ts';

/** What a child is assumed to need before it has run once here (measured peak, with headroom). */
export const UNIT_BYTES = 1.5 * 2 ** 30;

/** The line a gate child prints: its UnitResult as JSON. */
export const RESULT_MARK = 'T3D_UNIT_RESULT ';

export interface Proof {
  readonly unit: Unit;
  readonly result: UnitResult;
  /** Its key already passed, so nothing ran. */
  readonly reused: boolean;
  /** Wall seconds of this run (0 when reused). */
  readonly seconds: number;
}

interface Spent {
  cpu: number;
  rss: number;
}

/** Run a child, adding what it used to `spent`. */
async function child(
  cmd: readonly string[],
  spent: Spent,
): Promise<{ readonly code: number; readonly out: string; readonly err: string }> {
  const p = Bun.spawn([...cmd], { stdout: 'pipe', stderr: 'pipe', env: process.env });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  const use = p.resourceUsage();
  spent.cpu += Number(use?.cpuTime.total ?? 0) / 1e6;
  spent.rss = Math.max(spent.rss, use?.maxRSS ?? 0);
  return { code, out, err };
}

async function gate(u: Unit, spent: Spent, node: string | null): Promise<UnitResult> {
  const p = await child(['bun', 'run', 'scripts/units.ts', '--child', JSON.stringify(u)], spent);
  const line = p.out.split('\n').find((l) => l.startsWith(RESULT_MARK));
  if (p.code === 0 && line) {
    const result = JSON.parse(line.slice(RESULT_MARK.length)) as UnitResult;
    if (result.violations.length > 0) return result;
    const assets = result.rows.map((r) => r.asset);
    const browser = await browserGate(u, assets, node);
    spent.cpu += browser.cpu;
    spent.rss = Math.max(spent.rss, browser.rss);
    return { ...result, violations: browser.violations };
  }
  const message = `the process of ${u.id} died (exit ${p.code}):\n${`${p.err}${p.out}`.slice(-1500)}`;
  const fix = `bun run recipes ${u.id}  and fix the recipe (exit 137 is the OOM killer: free memory, or make the recipe smaller)`;
  return { violations: [{ file: u.file, line: 1, message, fix }], warnings: [], rows: [] };
}

async function renders(u: Unit, spent: Spent): Promise<UnitResult> {
  const violations = await checkRenders(u.dir, u.file, async (file, into) => {
    const p = await child(['bun', 'run', 'scripts/shots-folder.ts', file, into], spent);
    if (p.code !== 0) console.error(`${p.err}${p.out}`.slice(-3000));
    return p.code === 0;
  });
  return { violations, warnings: [], rows: [] };
}

const RUN = { gate, renders } as const;

/** Why the tree is no longer the one `key` describes; undefined when it is. */
export async function movedSince(
  u: Unit,
  key: string,
  list: () => Promise<Unit[]> = () => allUnits([u.kind]),
): Promise<string | undefined> {
  try {
    // Listed again: a test file added meanwhile was not run.
    const listed = (await list()).find((x) => x.id === u.id) ?? u;
    if ((await unitKeys()(listed)).key === key) return undefined;
    return 'its code or files were edited while it ran';
  } catch (e) {
    return `its files could not be read again after it ran (${e instanceof Error ? e.message : String(e)})`;
  }
}

/** The child may have read either version of a tree edited under it, so its verdict is about neither. */
const unproven = (u: Unit, found: UnitResult, why: string): UnitResult => ({
  ...found,
  violations: [
    ...found.violations,
    {
      file: u.file,
      line: 1,
      message: `${u.id}: ${why}, so nothing is proven`,
      fix: `bun run scripts/units.ts ${u.id}  once the edits are done`,
    },
  ],
});

export interface ProveOptions {
  /** Told about each unit that ran, as it finishes. */
  readonly onDone?: (p: Proof) => void;
  readonly onPlan?: (reused: number, run: number) => void;
  /** The Node that gates compile in as a browser would; null: there is none. Default: this machine's. */
  readonly node?: string | null;
}

export async function prove(units: readonly Unit[], o: ProveOptions = {}): Promise<Proof[]> {
  const keyOf = unitKeys();
  const { node = nodePath() } = o;
  /** A gate that passed without Node proves less: its pass counts only until there is one. */
  const provenBy = (unit: Unit, key: string): string =>
    node === null && unit.kind === 'gate' ? `${key} without Node` : key;
  const known = await Promise.all(
    units.map(async (unit) => {
      const [{ key }, last] = await Promise.all([keyOf(unit), readUnit(unit.id)]);
      const proofs = process.env['CI'] ? [key] : [key, provenBy(unit, key)]; // CI must have Node
      const hit = !fresh() && last !== undefined && proofs.includes(last.key);
      return { unit, key, last, hit };
    }),
  );
  const todo = known.filter((k) => !k.hit).sort((a, b) => (b.last?.cpu ?? 0) - (a.last?.cpu ?? 0));
  o.onPlan?.(known.length - todo.length, todo.length);
  if (node === null && todo.some((k) => k.unit.kind === 'gate')) console.error(`! ${NO_NODE}`);
  const ran = await packPool(
    todo,
    {
      slots: availableParallelism(),
      bytes: workers(UNIT_BYTES).bytes,
      bytesOf: (k) => k.last?.rss ?? UNIT_BYTES,
    },
    async ({ unit, key }): Promise<Proof> => {
      const spent: Spent = { cpu: 0, rss: 0 };
      const t0 = Bun.nanoseconds();
      const found = await RUN[unit.kind](unit, spent, node);
      const why = await movedSince(unit, key);
      const result = why === undefined ? found : unproven(unit, found, why);
      const seconds = (Bun.nanoseconds() - t0) / 1e9;
      const record: UnitRecord = {
        key: provenBy(unit, key),
        cpu: Math.round(spent.cpu * 10) / 10,
        wall: Math.round(seconds * 10) / 10,
        rss: spent.rss,
        result,
      };
      await saveUnit(unit.id, record);
      const proof = { unit, result, reused: false, seconds };
      o.onDone?.(proof);
      return proof;
    },
  );
  const done = new Map(ran.map((p) => [p.unit.id, p]));
  return known.map(
    ({ unit, last }) =>
      done.get(unit.id) ?? {
        unit,
        result: last?.result ?? { violations: [], warnings: [], rows: [] },
        reused: true,
        seconds: 0,
      },
  );
}
