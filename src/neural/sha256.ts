// SHA-256 (FIPS 180-4) in plain TypeScript: synchronous and identical in Bun and the browser, so
// an imported file's declared hash is checked inside a recipe build (no async WebCrypto, no Bun
// API in library code). A model-first asset hashes about 12 MB per build, so the round keeps to
// int32 locals and allocates nothing per block. Lower-case hex out.

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** One pass over the 64-byte blocks of `d` from 0 to `end`; `h` is the running state. */
function blocks(h: Int32Array, w: Int32Array, d: Uint8Array, end: number): void {
  for (let off = 0; off < end; off += 64) {
    for (let i = 0, p = off; i < 16; i++, p += 4)
      w[i] =
        ((d[p] as number) << 24) |
        ((d[p + 1] as number) << 16) |
        ((d[p + 2] as number) << 8) |
        (d[p + 3] as number);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15] as number;
      const y = w[i - 2] as number;
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = ((w[i - 16] as number) + s0 + (w[i - 7] as number) + s1) | 0;
    }
    let a = h[0] as number;
    let b = h[1] as number;
    let c = h[2] as number;
    let e = h[4] as number;
    let f = h[5] as number;
    let g = h[6] as number;
    let dd = h[3] as number;
    let hh = h[7] as number;
    for (let i = 0; i < 64; i++) {
      const big1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (hh + big1 + ((e & f) ^ (~e & g)) + (K[i] as number) + (w[i] as number)) | 0;
      const big0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (big0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g;
      g = f;
      f = e;
      e = (dd + t1) | 0;
      dd = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] = (h[0] as number) + a;
    h[1] = (h[1] as number) + b;
    h[2] = (h[2] as number) + c;
    h[3] = (h[3] as number) + dd;
    h[4] = (h[4] as number) + e;
    h[5] = (h[5] as number) + f;
    h[6] = (h[6] as number) + g;
    h[7] = (h[7] as number) + hh;
  }
}

const known = new WeakMap<Uint8Array, string>();

/** `sha256Hex`, and remembered for `sha256Of`: the check of bytes a caller hands in. */
export function sha256Now(data: Uint8Array): string {
  const sha = sha256Hex(data);
  known.set(data, sha);
  return sha;
}

/** The hash of an array hashed before, else computed now: only for bytes nobody writes to. */
export const sha256Of = (data: Uint8Array): string => known.get(data) ?? sha256Now(data);

export function sha256Hex(data: Uint8Array): string {
  const h = new Int32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Int32Array(64);
  const n = data.byteLength;
  const whole = n - (n % 64);
  blocks(h, w, data, whole);
  // The rest, the 0x80 end mark and the length in bits (big-endian, 64 bits).
  const tail = new Uint8Array(n - whole < 56 ? 64 : 128);
  tail.set(data.subarray(whole));
  tail[n - whole] = 0x80;
  const dv = new DataView(tail.buffer);
  dv.setUint32(tail.length - 8, Math.floor(n / 0x20000000), false);
  dv.setUint32(tail.length - 4, (n * 8) >>> 0, false);
  blocks(h, w, tail, tail.length);
  return Array.from(h, (v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
