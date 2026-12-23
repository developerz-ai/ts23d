// `t3d build` and `t3d shot` over every recipe on the line. Assets start one after another, in order
// (which rows of the shared trim sheet an asset gets depends on the ones before it), and finish on
// other cores when the machine has some free (helpers.ts); results are reported in line order.

import { join } from 'node:path';
import { DEFAULT_SHEET } from '../material/index.ts';
import type { Args } from './args.ts';
import { startBuild } from './build-one.ts';
import { entriesOf } from './entries.ts';
import { type Helpers, withHelpers } from './helpers.ts';
import { writeIndex } from './index-json.ts';
import type { AssetManifest } from './manifest.ts';
import { gateShown, nextAfter } from './next.ts';
import { prepare } from './prepare.ts';
import { type Failed, finish, printFailed, printManifest, qaFailed } from './report.ts';
import { type RunSheets, runSheets } from './run-sheets.ts';
import { sheetStore } from './sheet-store.ts';
import { failedAsset, walk } from './walk.ts';

interface Built {
  readonly m: AssetManifest;
  readonly file: string;
  readonly seconds: number;
}

/** Build every asset; `built` in line order. */
export async function buildEach(
  args: Args,
  sheets?: RunSheets,
  helpers?: Helpers,
): Promise<{ built: Built[]; failed: Failed[] }> {
  const done: (Built | Failed)[] = [];
  let count = 0;
  const failed = await walk(args, async (asset, file) => {
    const at = count++;
    const start = performance.now();
    const ahead = helpers?.ahead(file, asset);
    const rest = await startBuild(asset, args, sheets, ahead).catch((e: unknown) => {
      ahead?.stop();
      throw e;
    });
    const build = async (): Promise<void> => {
      done[at] = { m: await rest(), file, seconds: (performance.now() - start) / 1000 };
    };
    if (!helpers) return build();
    // The next asset compiles while the helpers finish this one.
    return helpers.keep(
      build().catch((e: unknown) => {
        done[at] = failedAsset(e, file, asset.name);
      }),
    );
  });
  await helpers?.idle();
  const all = done.filter(() => true); // an asset that failed at once left a hole
  return {
    built: all.filter((x): x is Built => 'm' in x),
    failed: [...failed, ...all.filter((x): x is Failed => 'error' in x)],
  };
}

export async function buildAll(args: Args, argv: readonly string[]): Promise<number> {
  const sheeted = args.cmd === 'build' && args.sheet !== 'none';
  // `shot` paints no full sheet, but its sheet.png reads the 512² preview sheet (D297).
  await prepare(sheeted || args.cmd === 'shot');
  // Each asset is painted its own sheet after it compiles (its materials are known then: D299).
  const kept = sheeted ? await sheetStore({ ...DEFAULT_SHEET, size: args.sheetSize }) : undefined;
  let said = false;
  const say = (): void => {
    if (!said && !args.json)
      console.error(
        `painting the ${args.sheetSize}² trim sheet for these materials (seconds; kept for later builds)`,
      );
    said = true;
  };
  const paints = sheeted && (await kept?.base()) === undefined;
  const sheets = sheeted
    ? { ...runSheets(args, kept, say), ...(paints ? { soon: say } : {}) }
    : undefined;
  const files = entriesOf(args.files).length;
  const { built, failed } = await withHelpers(args, argv, { files, paints }, (helpers) =>
    buildEach(args, sheets, helpers),
  );
  if (!args.json) failed.forEach(printFailed);
  if (built.length)
    await writeIndex(
      args.out,
      built.map((b) => b.m),
    );
  const red = built.filter((b) => !b.m.qa.pass);
  const why = qaFailed(
    red.reduce((n, b) => n + b.m.qa.findings.length, 0),
    red.map((b) => b.m.name),
    'data[].qa.findings',
  );
  const secondsOf = new Map(built.map((b) => [b.m.name, b.seconds]));
  // `files` stay relative (manifest.json's own form); `dir` is the folder they are in.
  const code = finish(
    args.json,
    failed,
    built.map(({ m }) => ({ ...m, dir: join(args.out, m.name) })),
    (m) => printManifest(m, m.dir, secondsOf.get(m.name)),
    red.length ? why : undefined,
  );
  nextAfter(
    args,
    argv,
    failed,
    red.map((b) => ({ file: b.file, asset: b.m.name, gate: gateShown(b.m.qa.findings[0]) })),
  );
  return code;
}
