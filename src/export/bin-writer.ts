// Packs typed arrays into one 4-byte-aligned glTF buffer and records bufferViews + accessors.
// Float data must be finite: JSON writes NaN as null and engines read garbage.

import { Ts23dError } from '../core/index.ts';

export const ARRAY_BUFFER = 34962;
export const ELEMENT_ARRAY_BUFFER = 34963;
const FLOAT = 5126;
const UINT32 = 5125;
const UINT16 = 5123;

export interface Json {
  [key: string]: unknown;
}

export class BinWriter {
  private readonly chunks: Uint8Array[] = [];
  length = 0;
  readonly views: Json[] = [];
  readonly accessors: Json[] = [];

  /** A bare bufferView of `data` (sparse indices / values); no accessor. */
  view(data: Float32Array | Uint32Array | Uint16Array): number {
    return this.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }

  private push(bytes: Uint8Array, target?: number): number {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) {
      this.chunks.push(new Uint8Array(pad));
      this.length += pad;
    }
    this.views.push({
      buffer: 0,
      byteOffset: this.length,
      byteLength: bytes.byteLength,
      ...(target ? { target } : {}),
    });
    this.chunks.push(bytes);
    this.length += bytes.byteLength;
    return this.views.length - 1;
  }

  accessor(
    data: Float32Array | Uint32Array | Uint16Array,
    type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4',
    target?: number,
    bounds = false,
    /** Integer data read as 0..1 (vertex colour as normalised unsigned short). */
    normalized = false,
  ): number {
    if (data instanceof Float32Array) finite(data, type);
    const view = this.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), target);
    const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const acc: Json = {
      bufferView: view,
      componentType:
        data instanceof Uint32Array ? UINT32 : data instanceof Uint16Array ? UINT16 : FLOAT,
      count: data.length / width,
      type,
      ...(normalized ? { normalized: true } : {}),
    };
    if (bounds) {
      const min: number[] = [];
      const max: number[] = [];
      for (let k = 0; k < width; k++) {
        let [lo, hi] = [Infinity, -Infinity];
        for (let i = k; i < data.length; i += width) {
          const v = data[i] ?? 0;
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        min[k] = lo;
        max[k] = hi;
      }
      acc['min'] = min;
      acc['max'] = max;
    }
    this.accessors.push(acc);
    return this.accessors.length - 1;
  }

  bytes(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.length / 4) * 4);
    let o = 0;
    for (const c of this.chunks) {
      out.set(c, o);
      o += c.byteLength;
    }
    return out;
  }
}

function finite(data: Float32Array, type: string): void {
  for (let i = 0; i < data.length; i++)
    if (!Number.isFinite(data[i] ?? 0))
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `a ${type} accessor holds a non-finite value (${data[i]}) at element ${i}`,
        fix: 'run QA first (the non-finite gate names the part); look for a zero-length normalize or a divide by zero',
      });
}
