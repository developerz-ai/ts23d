// zlib inflate (RFC 1950/1951: stored, fixed and dynamic Huffman blocks) in plain TypeScript, so
// textures inside imported GLBs decode identically in Bun and in the browser (the gallery has no
// node:zlib). Codes up to TABLE_BITS long, nearly all of them, are read by one table lookup; longer
// ones bit by bit. The output stops at `max` bytes: 12 MB of deflate can hold 12 GB of zeros, and
// the caller knows how many it needs. A bad stream throws T3D_IMPORT_UNSUPPORTED.

import { Ts23dError } from '../core/index.ts';

const fail = (cause: string): never => {
  throw new Ts23dError('T3D_IMPORT_UNSUPPORTED', {
    cause: `PNG data stream: ${cause}`,
    fix: 're-save the texture as a standard 8-bit RGBA PNG',
  });
};

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const TABLE_BITS = 10;
const TABLE_MASK = (1 << TABLE_BITS) - 1;

interface Huff {
  /** Next TABLE_BITS bits → `symbol << 4 | length`, 0 where the code is longer (or none). */
  readonly table: Uint16Array;
  /** Codes per length and symbols in code order, for the bit-by-bit walk. */
  readonly count: Uint16Array;
  readonly symbol: Uint16Array;
}

function huff(lengths: ArrayLike<number>): Huff {
  const count = new Uint16Array(16);
  for (let i = 0; i < lengths.length; i++) (count[lengths[i] as number] as number)++;
  count[0] = 0;
  const offs = new Uint16Array(16);
  const next = new Uint16Array(16);
  let code = 0;
  for (let l = 1; l < 16; l++) {
    offs[l] = (offs[l - 1] as number) + (count[l - 1] as number);
    code = (code + (count[l - 1] as number)) << 1;
    if (code + (count[l] as number) > 1 << l) fail('more Huffman codes than fit');
    next[l] = code;
  }
  const symbol = new Uint16Array(lengths.length);
  const table = new Uint16Array(1 << TABLE_BITS);
  for (let i = 0; i < lengths.length; i++) {
    const l = lengths[i] as number;
    if (l === 0) continue;
    symbol[(offs[l] as number)++] = i;
    let c = (next[l] as number)++;
    if (l > TABLE_BITS) continue;
    // Codes arrive most significant bit first, so the table is indexed by the reversed code.
    let r = 0;
    for (let k = 0; k < l; k++, c >>= 1) r = (r << 1) | (c & 1);
    for (let at = r; at < 1 << TABLE_BITS; at += 1 << l) table[at] = (i << 4) | l;
  }
  return { table, count, symbol };
}

const FIXED_LIT = huff(
  Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
);
const FIXED_DIST = huff(new Array<number>(30).fill(5));

/** The bits of `z` from byte 2 on, least significant first. */
class Bits {
  /** Bits read ahead (the low `have` of them) and the next byte to load. */
  hold = 0;
  have = 0;
  pos = 2;
  constructor(readonly z: Uint8Array) {}

  /** Load until 15 bits (the longest code) are ahead, or the stream ends. */
  fill(): void {
    const { z } = this;
    while (this.have < 15 && this.pos < z.length) {
      this.hold |= (z[this.pos++] as number) << this.have;
      this.have += 8;
    }
  }
  drop(n: number): void {
    if (n > this.have) fail('ends early');
    this.hold >>>= n;
    this.have -= n;
  }
  take(n: number): number {
    this.fill();
    const v = this.hold & ((1 << n) - 1);
    this.drop(n);
    return v;
  }
  symbol(h: Huff): number {
    this.fill();
    const hit = h.table[this.hold & TABLE_MASK] as number;
    if (hit) {
      this.drop(hit & 15);
      return hit >> 4;
    }
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= (this.hold >> (len - 1)) & 1;
      const c = h.count[len] as number;
      if (code - c < first) {
        this.drop(len);
        return h.symbol[index + (code - first)] as number;
      }
      index += c;
      first = (first + c) << 1;
      code <<= 1;
    }
    return fail(this.have < 15 ? 'ends early' : 'bad Huffman code');
  }
}

/** The two code tables a dynamic block starts with. */
function dynamic(b: Bits): [Huff, Huff] {
  const hlit = b.take(5) + 257;
  const hdist = b.take(5) + 1;
  const hclen = b.take(4) + 4;
  const cl = new Uint8Array(19);
  for (let i = 0; i < hclen; i++) cl[ORDER[i] as number] = b.take(3);
  const clh = huff(cl);
  const lens = new Uint8Array(hlit + hdist);
  for (let i = 0; i < lens.length; ) {
    const s = b.symbol(clh);
    if (s < 16) {
      lens[i++] = s;
      continue;
    }
    const rep = s === 16 ? 3 + b.take(2) : s === 17 ? 3 + b.take(3) : 11 + b.take(7);
    const val = s === 16 ? (lens[i - 1] ?? 0) : 0;
    for (let k = 0; k < rep; k++) lens[i++] = val;
  }
  return [huff(lens.subarray(0, hlit)), huff(lens.subarray(hlit))];
}

/** The inflated bytes of `z`, at most the first `max`. */
export function inflate(z: Uint8Array, max = Number.POSITIVE_INFINITY): Uint8Array {
  if (z.length < 2 || ((z[0] as number) & 15) !== 8) fail('not a zlib deflate stream');
  const b = new Bits(z);
  let out = new Uint8Array(Math.min(max, Math.max(1024, z.length * 4)));
  let n = 0;
  /** Room for `more` bytes, or as many as `max` leaves. */
  const room = (more: number): void => {
    if (n + more <= out.length || out.length >= max) return;
    const g = new Uint8Array(Math.min(max, Math.max(out.length * 2, n + more)));
    g.set(out);
    out = g;
  };
  for (let last = 0; !last && n < max; ) {
    last = b.take(1);
    const type = b.take(2);
    if (type === 3) fail('reserved block type');
    if (type === 0) {
      // Byte-aligned: give back the whole bytes read ahead.
      const at = b.pos - (b.have >> 3) + 4;
      const len = (z[at - 4] ?? 0) | ((z[at - 3] ?? 0) << 8);
      if (at + len > z.length) fail('stored block runs past the end');
      room(len);
      const some = Math.min(len, max - n);
      out.set(z.subarray(at, at + some), n);
      n += some;
      b.pos = at + len;
      b.hold = b.have = 0;
      continue;
    }
    const [lit, dist] = type === 2 ? dynamic(b) : [FIXED_LIT, FIXED_DIST];
    while (n < max) {
      const s = b.symbol(lit);
      if (s < 256) {
        if (n === out.length) room(1);
        out[n++] = s;
        continue;
      }
      if (s === 256) break;
      const base = LEN_BASE[s - 257] ?? fail('bad length code');
      const len = base + b.take(LEN_EXTRA[s - 257] as number);
      const ds = b.symbol(dist);
      const d = (DIST_BASE[ds] ?? fail('bad distance code')) + b.take(DIST_EXTRA[ds] as number);
      if (d > n) fail('distance before the start');
      room(len);
      const end = Math.min(n + len, max);
      while (n < end) {
        out[n] = out[n - d] as number;
        n++;
      }
    }
  }
  return out.subarray(0, n);
}
