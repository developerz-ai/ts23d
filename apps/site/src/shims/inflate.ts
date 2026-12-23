// RFC 1950/1951 in plain TypeScript: what `node:zlib`'s `inflateSync` answers, where there is no
// Node. A browser's own `DecompressionStream` is async, and recipes decode PNGs while they compile.
// Codes up to FAST bits are read from a table, longer ones a bit at a time by their canonical order.

const FAST = 10;
const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LENGTH_BITS = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
/** The order in which a block lists the lengths of its length codes. */
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const bad = (why: string): never => {
  throw new Error(`inflate: ${why}`);
};

interface Codes {
  /** By the next FAST bits: symbol × 16 + length; 0 when the code is longer or unused. */
  readonly fast: Uint16Array;
  /** How many codes have each length, and the symbols in canonical order. */
  readonly count: Uint16Array;
  readonly symbols: Uint16Array;
}

/** `lone`: a single code of one bit may stand alone, as it does among literals and distances. */
function codesOf(lengths: Uint8Array, lone = true): Codes {
  const count = new Uint16Array(16);
  for (const l of lengths) if (l > 0) count[l] = (count[l] ?? 0) + 1;
  const start = new Uint16Array(17);
  const first = new Uint16Array(17);
  let code = 0;
  for (let l = 1; l <= 15; l++) {
    const n = count[l] ?? 0;
    if (code + n > 1 << l) bad('more codes than bits allow');
    first[l] = code;
    start[l + 1] = (start[l] ?? 0) + n;
    code = (code + n) << 1;
  }
  const used = start[16] ?? 0;
  if (used > 0 && code < 1 << 16 && !(lone && used === 1 && count[1] === 1))
    bad('fewer codes than its bits allow');
  const symbols = new Uint16Array(lengths.length);
  const fast = new Uint16Array(1 << FAST);
  const next = start.slice();
  lengths.forEach((l, symbol) => {
    if (l === 0) return;
    const at = next[l] ?? 0;
    next[l] = at + 1;
    symbols[at] = symbol;
    if (l > FAST) return;
    // Codes arrive highest bit first, all else lowest first: the table is read by reversed codes.
    let rest = (first[l] ?? 0) + at - (start[l] ?? 0);
    let index = 0;
    for (let b = 0; b < l; b++, rest >>= 1) index = (index << 1) | (rest & 1);
    for (; index < fast.length; index += 1 << l) fast[index] = symbol * 16 + l;
  });
  return { fast, count, symbols };
}

const FIXED = [
  codesOf(
    Uint8Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)),
  ),
  codesOf(new Uint8Array(32).fill(5)),
] as const;

/** The bytes a zlib stream holds. Throws on a damaged or cut-short one, as `inflateSync` does. */
export function inflate(data: Uint8Array): Uint8Array<ArrayBuffer> {
  if (
    data.length < 6 ||
    ((data[0] ?? 0) & 15) !== 8 ||
    (data[0] ?? 0) >> 4 > 7 ||
    (((data[0] ?? 0) << 8) | (data[1] ?? 0)) % 31
  )
    bad('not a zlib stream');
  if ((data[1] ?? 0) & 32) bad('it needs a preset dictionary');
  let at = 2;
  let hold = 0;
  let held = 0;
  let out = new Uint8Array(Math.max(1024, data.length * 4));
  let size = 0;

  const bits = (n: number): number => {
    while (held < n) {
      if (at >= data.length) bad('it ends too early');
      hold |= (data[at++] ?? 0) << held;
      held += 8;
    }
    const v = hold & ((1 << n) - 1);
    hold >>>= n;
    held -= n;
    return v;
  };
  const symbol = (c: Codes): number => {
    while (held < 15 && at < data.length) {
      hold |= (data[at++] ?? 0) << held;
      held += 8;
    }
    const hit = c.fast[hold & ((1 << FAST) - 1)] ?? 0;
    if (hit > 0 && (hit & 15) <= held) {
      hold >>>= hit & 15;
      held -= hit & 15;
      return hit >> 4;
    }
    let code = 0;
    let first = 0;
    let index = 0;
    for (let l = 1; l <= 15; l++) {
      code |= bits(1);
      const n = c.count[l] ?? 0;
      if (code - n < first) return c.symbols[index + code - first] ?? 0;
      index += n;
      first = (first + n) << 1;
      code <<= 1;
    }
    return bad('a code that no table has');
  };
  const room = (n: number): void => {
    if (size + n <= out.length) return;
    const more = new Uint8Array(Math.max(out.length * 2, size + n));
    more.set(out.subarray(0, size));
    out = more;
  };
  const dynamic = (): readonly [Codes, Codes] => {
    const literals = bits(5) + 257;
    const distances = bits(5) + 1;
    if (literals > 286 || distances > 30) bad('more codes than there are symbols');
    const listed = bits(4) + 4;
    const own = new Uint8Array(19);
    for (let i = 0; i < listed; i++) own[ORDER[i] ?? 0] = bits(3);
    const codes = codesOf(own, false);
    const lengths = new Uint8Array(literals + distances);
    for (let i = 0; i < lengths.length; ) {
      const s = symbol(codes);
      if (s < 16) lengths[i++] = s;
      else {
        if (s === 16 && i === 0) bad('it repeats a length before the first');
        const value = s === 16 ? (lengths[i - 1] ?? 0) : 0;
        const times = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
        if (i + times > lengths.length) bad('too many lengths');
        lengths.fill(value, i, i + times);
        i += times;
      }
    }
    return [codesOf(lengths.subarray(0, literals)), codesOf(lengths.subarray(literals))];
  };
  const stored = (): void => {
    // Whole bytes from here on: give back what was read ahead.
    at -= held >> 3;
    hold = 0;
    held = 0;
    const n = (data[at] ?? 0) | ((data[at + 1] ?? 0) << 8);
    const inverse = (data[at + 2] ?? 0) | ((data[at + 3] ?? 0) << 8);
    at += 4;
    if ((n ^ inverse) !== 0xffff || at + n > data.length) bad('a stored block is damaged');
    room(n);
    out.set(data.subarray(at, at + n), size);
    at += n;
    size += n;
  };

  for (let last = 0; last === 0; ) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      stored();
      continue;
    }
    if (type === 3) bad('an unknown kind of block');
    const [literal, distance] = type === 1 ? FIXED : dynamic();
    for (let s = symbol(literal); s !== 256; s = symbol(literal)) {
      if (s < 256) {
        if (size === out.length) room(1);
        out[size++] = s;
        continue;
      }
      if (s > 285) bad('a length that does not exist');
      const n = (LENGTH_BASE[s - 257] ?? 0) + bits(LENGTH_BITS[s - 257] ?? 0);
      const d = symbol(distance);
      if (d > 29) bad('a distance that does not exist');
      const back = (DIST_BASE[d] ?? 0) + bits(d < 4 ? 0 : (d >> 1) - 1);
      if (back > size) bad('it copies from before its start');
      room(n);
      for (let i = 0; i < n; i++, size++) out[size] = out[size - back] ?? 0;
    }
  }
  at -= held >> 3;
  let a = 1;
  let b = 0;
  for (let i = 0; i < size; ) {
    for (const end = Math.min(i + 3800, size); i < end; i++) {
      a += out[i] ?? 0;
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  const sum = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (at + 4 > data.length) bad('it ends too early');
  if (sum.getUint32(at) !== b * 65536 + a) bad('its checksum does not match');
  return out.slice(0, size);
}
