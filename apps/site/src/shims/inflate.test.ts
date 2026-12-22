import { describe, expect, it } from 'bun:test';
import { constants, deflateSync, inflateSync } from 'node:zlib';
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

const low = (v: number, n: number): string =>
  Array.from({ length: n }, (_, i) => (v >> i) & 1).join('');
/**
 * A zlib stream that holds nothing, in one dynamic block: `literal` and `distance` are the lengths of
 * its codes, `own` those of the codes that write them down (0, 1, 2 and `11 zeros and up`, two bits
 * each), `end` the code that ends the block.
 */
function block(
  literal: readonly number[],
  distance: readonly number[],
  end: string,
  own: Readonly<Record<number, number>> = { 0: 2, 1: 2, 2: 2, 18: 2 },
): Uint8Array {
  const order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  const all = [...literal, ...distance];
  let lengths = '';
  for (let i = 0; i < all.length; ) {
    let zeros = 0;
    while (all[i + zeros] === 0 && zeros < 138) zeros++;
    lengths += zeros > 10 ? `11${low(zeros - 11, 7)}` : (['00', '01', '10'][all[i] ?? 0] ?? '');
    i += zeros > 10 ? zeros : 1;
  }
  const counts = low(literal.length - 257, 5) + low(distance.length - 1, 5) + low(15, 4);
  const bits = `101${counts}${order.map((s) => low(own[s] ?? 0, 3)).join('')}${lengths}${end}`;
  const packed = (bits.match(/.{1,8}/g) ?? []).map((b) =>
    Number.parseInt([...b.padEnd(8, '0')].reverse().join(''), 2),
  );
  return new Uint8Array([0x78, 0x9c, ...packed, 0, 0, 0, 1]);
}

describe('inflate', () => {
  it('refuses a window that no zlib has, though the header adds up', () => {
    const z = new Uint8Array(deflateSync(bytes(100, 1, 50)));
    expect(((0x88 << 8) | 0x1c) % 31).toBe(0);
    for (const refuse of [inflate, inflateSync])
      expect(() => refuse(z.with(0, 0x88).with(1, 0x1c))).toThrow();
    expect(said(z.with(0, 0x88).with(1, 0x1c))).toContain('not a zlib stream');
  });

  it('takes and refuses the code trees that node:zlib does', () => {
    /** Lengths for `n` codes, all 0 but the one that ends the block. */
    const only = (length: number, n = 257): number[] => new Array(n).fill(0).with(256, length);
    const cases: readonly (readonly [string, Uint8Array, string])[] = [
      ['one literal code of one bit, no distances', block(only(1), [0], '0'), 'inflated'],
      ['one distance code of one bit', block(only(1), [1], '0'), 'inflated'],
      [
        '286 literal codes and 30 distances',
        block(only(1, 286), only(0).slice(0, 30), '0'),
        'inflated',
      ],
      ['one literal code of two bits', block(only(2), [0], '00'), 'fewer codes'],
      ['one distance code of two bits', block(only(1), [2], '0'), 'fewer codes'],
      ['a gap in the length codes', block(only(1), [0], '0', { 0: 2, 1: 2, 18: 2 }), 'fewer codes'],
      ['one length code', block(only(1), [0], '0', { 18: 1 }), 'fewer codes'],
      ['287 literal codes', block(only(1, 287), [0], '0'), 'more codes than there are symbols'],
      [
        '31 distances',
        block(only(1), only(0).slice(0, 31), '0'),
        'more codes than there are symbols',
      ],
    ];
    for (const [what, data, ours] of cases) {
      const zlib = (() => {
        try {
          return `${inflateSync(data).length} bytes`;
        } catch {
          return 'refused';
        }
      })();
      expect([what, zlib]).toEqual([what, ours === 'inflated' ? '0 bytes' : 'refused']);
      expect([what, said(data)]).toEqual([what, expect.stringContaining(ours)]);
    }
  });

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

  it('answers what node:zlib packed: every level from 0 to 9 and every strategy, stored, fixed and dynamic blocks', () => {
    const { Z_DEFAULT_STRATEGY, Z_FILTERED, Z_FIXED, Z_HUFFMAN_ONLY, Z_RLE } = constants;
    for (const [i, length] of [0, 1, 2, 258, 1024, 70_000, 200_000].entries())
      for (const mix of [0, 30, 95])
        for (const level of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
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
