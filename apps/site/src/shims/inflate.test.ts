import { describe, expect, it } from 'bun:test';
import { constants, deflateSync } from 'node:zlib';
import { inflate } from './inflate.ts';

/** Bytes with runs, repeats and noise in the shares `mix` asks for. */
function bytes(length: number, seed: number, mix: number): Uint8Array {
  let s = seed;
  const next = (): number => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s >>> 16;
  };
  const out = new Uint8Array(length);
  for (let i = 0; i < length; ) {
    const back = 1 + (next() % Math.max(1, Math.min(i, 32768)));
    const run = i > 0 && next() % 100 < mix ? 3 + (next() % 300) : 1;
    for (let k = 0; k < run && i < length; k++, i++)
      out[i] = run > 1 ? (out[i - back] ?? 0) : next();
  }
  return out;
}
const said = (data: Uint8Array): string => {
  try {
    inflate(data);
    return 'inflated';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

describe('inflate', () => {
  it('refuses what is damaged, cut short or no zlib stream', () => {
    const z = new Uint8Array(deflateSync(bytes(5000, 1, 50)));
    expect(said(new Uint8Array())).toContain('not a zlib stream');
    expect(said(z.with(0, 0x79))).toContain('not a zlib stream');
    for (const end of [3, 40, z.length - 5, z.length - 1])
      expect(said(z.subarray(0, end))).not.toBe('inflated');
    expect(said(z.with(z.length - 1, (z.at(-1) ?? 0) ^ 1))).toContain('checksum');
    for (let at = 2; at < z.length; at += 97)
      expect(said(z.with(at, (z[at] ?? 0) ^ 0x10))).not.toBe('inflated');
  });

  it('answers what node:zlib packed: every level and strategy, stored, fixed and dynamic blocks', () => {
    const { Z_DEFAULT_STRATEGY, Z_FILTERED, Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE } = constants;
    for (const [i, length] of [0, 1, 2, 258, 1024, 70_000, 200_000].entries())
      for (const mix of [0, 30, 95])
        for (const level of [0, 1, 6, 9])
          for (const strategy of [Z_DEFAULT_STRATEGY, Z_FILTERED, Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE]) {
            const plain = bytes(length, i * 7 + mix, mix);
            const got = inflate(new Uint8Array(deflateSync(plain, { level, strategy })));
            if (Bun.hash(got) !== Bun.hash(plain) || got.length !== length)
              throw new Error(`differs: ${length} bytes, mix ${mix}, level ${level}, ${strategy}`);
          }
  });

  it('reads a stream that lies inside a larger buffer', () => {
    const plain = bytes(3000, 5, 60);
    const z = deflateSync(plain);
    const wide = new Uint8Array(z.length + 20).fill(7);
    wide.set(z, 9);
    expect(inflate(wide.subarray(9, 9 + z.length))).toEqual(new Uint8Array(plain));
  });
});
