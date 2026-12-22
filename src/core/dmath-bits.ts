// Bit access for the deterministic maths (dmath): the two 32-bit words of a double and exact
// scaling by a power of two. Only typed-array reads and IEEE-754 multiplications, so every CPU,
// libm and engine gives the same result.

// One double and its two words over the same bytes (a DataView per access is about 10× slower).
const DOUBLE = new Float64Array(1);
const WORDS = new Int32Array(DOUBLE.buffer);
// Where the high word lies depends on the byte order: 1.0 is 0x3ff00000 00000000.
DOUBLE[0] = 1;
const HI = WORDS[1] === 0x3ff00000 ? 1 : 0;
const LO = 1 - HI;

/** The high 32 bits of `x` (sign, exponent, top 20 mantissa bits) as a signed integer. */
export function hiWord(x: number): number {
  DOUBLE[0] = x;
  return WORDS[HI] as number;
}

/** `x` with its high word replaced by `hi`. */
export function withHiWord(x: number, hi: number): number {
  DOUBLE[0] = x;
  WORDS[HI] = hi;
  return DOUBLE[0] as number;
}

/** `x` with its low 32 mantissa bits cleared: a 21-bit head whose products stay exact. */
export function zeroLow(x: number): number {
  DOUBLE[0] = x;
  WORDS[LO] = 0;
  return DOUBLE[0] as number;
}

/** The double with high word `hi` and a zero low word. */
export function fromHiWord(hi: number): number {
  WORDS[HI] = hi;
  WORDS[LO] = 0;
  return DOUBLE[0] as number;
}

const MIN_EXP = -1074;
/** 2^k for k in -1074..1023, built by exact halvings and doublings. */
const POW2 = ((): Float64Array => {
  const t = new Float64Array(1023 - MIN_EXP + 1);
  let up = 1;
  for (let k = 0; k <= 1023; k++) {
    t[k - MIN_EXP] = up;
    up *= 2;
  }
  let down = 1;
  for (let k = 0; k >= MIN_EXP; k--) {
    t[k - MIN_EXP] = down;
    down *= 0.5;
  }
  return t;
})();

const TWO_1023 = POW2[1023 - MIN_EXP] ?? Infinity;

/**
 * `y * 2^k` for `y` near 1 and k in -1080..1030, rounded once (a subnormal result is not rounded
 * twice): what exp and pow need to put the exponent back.
 */
export function scalb(y: number, k: number): number {
  if (k > 1023) return y * TWO_1023 * (POW2[k - 1023 - MIN_EXP] ?? Infinity);
  if (k < MIN_EXP) return y * 0.015625 * (POW2[k + 6 - MIN_EXP] ?? 0);
  return y * (POW2[k - MIN_EXP] ?? 0);
}
