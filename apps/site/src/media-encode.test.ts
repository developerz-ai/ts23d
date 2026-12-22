import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encoder, pooled } from '../media-encode.ts';

const dir = mkdtempSync(join(tmpdir(), 'ts23d encode-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const png = join(dir, 'a.png');
writeFileSync(png, 'pixels');
const SIZE = { width: 8, height: 4 };

describe('encoder', () => {
  test('no image tool installed: null, and nothing is cached', async () => {
    const e = encoder(join(dir, 'none'), [(p) => ['ts23d-no-such-tool', [p]]]);
    expect(await e.webp(png, SIZE)).toBeNull();
    expect(readdirSync(dir)).not.toContain('none');
  });

  test('a tool that fails falls through to the next one', async () => {
    const e = encoder(join(dir, 'next'), [() => ['false', []], (p) => ['cat', [p]]]);
    expect(new TextDecoder().decode((await e.webp(png, SIZE)) ?? undefined)).toBe('pixels');
  });

  test('a second build reads the cache; a changed render is encoded again', async () => {
    const cache = join(dir, 'cache');
    const log = join(dir, 'runs');
    const e = encoder(cache, [
      (p, s) => ['sh', ['-c', 'echo run >> "$1"; cat "$0"', p, log, `${s.width}`]],
    ]);
    const runs = async (): Promise<number> =>
      (await Bun.file(log).text()).trim().split('\n').length;
    await e.webp(png, SIZE);
    await e.webp(png, SIZE);
    expect(await runs()).toBe(1);
    await e.webp(png, { width: 9, height: 4 });
    expect(await runs()).toBe(2);
    writeFileSync(png, 'other pixels');
    expect(new TextDecoder().decode((await e.webp(png, SIZE)) ?? undefined)).toBe('other pixels');
    expect(await runs()).toBe(3);
  });

  test('identical renders encoded at once each get the image, and leave only it behind', async () => {
    const cache = join(dir, 'twins');
    const e = encoder(cache, [(p) => ['cat', [p]]]);
    const twins = Array.from({ length: 16 }, (_, i) => join(dir, `twin-${i}.png`));
    for (const twin of twins) writeFileSync(twin, 'same pixels');
    const made = await Promise.all(twins.map((twin) => e.webp(twin, SIZE)));
    for (const image of made)
      expect(new TextDecoder().decode(image ?? undefined)).toBe('same pixels');
    expect(readdirSync(join(cache, 'ts23d-webp'))).toEqual([
      expect.stringMatching(/^[0-9a-f]{64}\.webp$/),
    ]);
  });
});

test('pooled keeps the order and never runs more than the limit at once', async () => {
  let now = 0;
  let most = 0;
  const out = await pooled([30, 1, 20, 2, 10], 2, async (ms) => {
    most = Math.max(most, ++now);
    await Bun.sleep(ms);
    now--;
    return ms * 2;
  });
  expect(out).toEqual([60, 2, 40, 4, 20]);
  expect(most).toBe(2);
});
