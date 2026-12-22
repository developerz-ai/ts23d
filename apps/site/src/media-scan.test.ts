import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { pngSize } from '../media-scan.ts';

test('a render removed since its folder was listed has no size, and does not stop the scan', () => {
  expect(pngSize(join(import.meta.dir, 'no-such.png'))).toBeNull();
});

test('a file that is no PNG has no size', () => {
  expect(pngSize(import.meta.path)).toBeNull();
});
