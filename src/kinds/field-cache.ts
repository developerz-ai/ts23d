// A costly distance field behind a small table of its last answers. Meshing asks a field for the
// same point again and again: a mirrored sculpt for y and −y, a detail grid for the faces its
// blocks share, two hair masses and the skin for the scalp under them. A hit needs the very same
// three doubles, so the cached field returns the field's own bits and what was asked before can
// only change how long an answer takes, never the answer.

import { Ts23dError } from '../core/index.ts';
import type { Field } from '../primitives/index.ts';

const bits = new Float64Array(3);
const words = new Int32Array(bits.buffer);

const mix = (h: number, w: number): number => {
  const k = Math.imul(h ^ w, 0x9e3779b1);
  return k ^ (k >>> 15);
};

/**
 * `f` remembering its last answers in 2^`size` slots (default 4 096; each new point overwrites
 * whatever shared its slot). Worth it where one evaluation costs well over 50 ns and points
 * repeat; a mesher repeats them within one z layer, so size it to a layer's samples.
 */
export function cachedField(f: Field, size = 12): Field {
  if (!(Number.isInteger(size) && size >= 0 && size <= 24))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `cachedField size is ${size}`,
      fix: 'give the power of two of its slots, a whole number from 0 to 24 (12 = 4,096 slots)',
    });
  const mask = (1 << size) - 1;
  const at = new Float64Array(3 << size).fill(Number.NaN);
  const val = new Float64Array(1 << size);
  // The point's full hash: 0 and −0 compare equal but may not answer alike (atan2).
  const tag = new Int32Array(1 << size);
  return (p) => {
    const [x, y, z] = p;
    bits[0] = x;
    bits[1] = y;
    bits[2] = z;
    let h = 0;
    for (let i = 0; i < 6; i++) h = mix(h, words[i] ?? 0);
    const s = h & mask;
    const o = s * 3;
    if (tag[s] === h && at[o] === x && at[o + 1] === y && at[o + 2] === z) return val[s] ?? 0;
    const v = f(p);
    tag[s] = h;
    at[o] = x;
    at[o + 1] = y;
    at[o + 2] = z;
    val[s] = v;
    return v;
  };
}
