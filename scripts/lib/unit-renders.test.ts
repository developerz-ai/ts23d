// The committed-renders check: any byte that moved is reported, with the fresh file and a diff image
// left to look at; attestations beside the renders are not renders.

import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { encodePng } from '../../src/core/index.ts';
import { imageOf } from '../../src/testing/image-png.ts';
import { checkRenders, diffImage, movedFiles, renderViolations, tempOut } from './unit-renders.ts';

const root = 'tmp/unit-renders-test';
const dir = join(root, 'crate');
const made = join(root, 'made');
const stale = join(root, 'stale');
const png = (v: number): Uint8Array =>
  encodePng(2, 1, Uint8Array.from([v, v, v, 255, 9, 9, 9, 255]));

afterAll(() => rm(root, { recursive: true, force: true }));
beforeEach(async () => {
  await rm(root, { recursive: true, force: true });
  for (const d of [join(dir, 'out'), made]) {
    await Bun.write(join(d, 'crate/hero.png'), png(1));
    await Bun.write(join(d, 'crate/manifest.json'), '{}');
  }
  await Bun.write(join(dir, 'out/crate/critique.json'), '{"score":9}');
});

describe('renderViolations', () => {
  it('names a changed render and leaves the fresh file and a diff image', async () => {
    await Bun.write(join(made, 'crate/hero.png'), png(2));
    const [v] = await renderViolations(dir, 'crate.ts', made, stale);
    expect(v?.message).toContain('crate/hero.png (50.00% of pixels moved');
    expect(v?.fix).toContain('bun run shots crate');
    const left = await Bun.file(join(stale, dir, 'out/crate/hero.png')).bytes();
    expect(Buffer.from(left).equals(png(2))).toBe(true);
    expect(imageOf(await Bun.file(join(stale, 'diff/crate/hero.png')).bytes()).width).toBe(6);
  });

  it('reports a file that is not committed and one that is no longer rendered', async () => {
    await Bun.write(join(made, 'crate/icon.png'), png(1));
    await Bun.write(join(dir, 'out/crate/old.png'), png(1));
    expect(await movedFiles(join(dir, 'out'), made)).toEqual([
      { file: 'crate/icon.png', how: 'missing' },
      { file: 'crate/old.png', how: 'extra' },
    ]);
    const [v] = await renderViolations(dir, 'crate.ts', made, stale);
    expect(v?.fix).toContain(`delete ${join(dir, 'out/crate/old.png')}`);
  });

  it('is silent when only a critique sits beside equal renders', async () => {
    expect(await renderViolations(dir, 'crate.ts', made, stale)).toEqual([]);
    expect(existsSync(stale)).toBe(false);
  });
});

it('a failed render is a finding, and the temp dir is gone either way', async () => {
  const v = await checkRenders(dir, 'crate.ts', async (_f, into) => {
    await Bun.write(join(into, 'half.png'), 'x');
    return false;
  });
  expect(v[0]?.message).toContain('the render failed');
  expect(existsSync(tempOut(dir))).toBe(false);
});

it('diffImage handles a size change', () => {
  const small = { width: 1, height: 1, data: Uint8Array.from([1, 2, 3, 255]) };
  const big = { width: 2, height: 1, data: Uint8Array.from([1, 2, 3, 255, 4, 5, 6, 255]) };
  expect(diffImage(small, big).share).toBe(0.5);
});
