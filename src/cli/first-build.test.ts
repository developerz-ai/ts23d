// The first build in a new project: it paints and draws for seconds, so it says so before them.

import { expect, it } from 'bun:test';
import { readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { box, defineAsset } from '../index.ts';
import { parseArgs } from './args.ts';
import { startBuild } from './build-one.ts';
import { runSheets } from './run-sheets.ts';

const tin = defineAsset({
  name: 'tin',
  kind: 'prop',
  budget: { triangles: [12, 12, 12] },
  build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })),
});

it('says that a sheet is about to be painted once the recipe compiled, before the images', async () => {
  const out = await mkdtemp(join(tmpdir(), 't3d-soon-'));
  try {
    const args = parseArgs(['build', 'a.ts', '--out', out, '--size', '96x54']);
    const seen: string[][] = [];
    const sheets = () => ({
      ...runSheets({ ...args, sheetSize: 512 }),
      soon: () => void seen.push(readdirSync(out, { recursive: true }) as string[]),
    });
    await startBuild(tin, args, sheets());
    expect(seen).toEqual([['tin']]); // its folder is there, no image yet
    const broken = defineAsset({
      ...tin,
      name: 'broken',
      build: () => {
        throw new Error('no tin');
      },
    });
    await expect(startBuild(broken, args, sheets())).rejects.toThrow('no tin');
    expect(seen).toHaveLength(1);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}, 120_000);
