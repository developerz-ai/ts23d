// Arrays that worker threads can read without a copy: typed arrays over SharedArrayBuffers. What a
// render hands to the path tracer's workers (parallel.ts) is allocated here from the start when it
// is big (mip chains, film), so nothing is copied on the way. Where shared memory does not exist
// (a page that is not cross-origin isolated) the arrays are plain and rendering stays on one thread.

type Typed = Float32Array | Uint32Array | Uint8Array | Int32Array;

const HAS = typeof SharedArrayBuffer !== 'undefined';

export const sharedF32 = (length: number): Float32Array =>
  HAS ? new Float32Array(new SharedArrayBuffer(length * 4)) : new Float32Array(length);

export const sharedU8 = (length: number): Uint8Array =>
  HAS ? new Uint8Array(new SharedArrayBuffer(length)) : new Uint8Array(length);

/** `a` in shared memory: itself when it is there already, else a copy. */
export function share<T extends Typed>(a: T): T {
  if (!HAS || a.buffer instanceof SharedArrayBuffer) return a;
  const make = a.constructor as new (b: SharedArrayBuffer) => T;
  const out = new make(new SharedArrayBuffer(a.byteLength));
  out.set(a);
  return out;
}

/** `v` with every typed array in it, however deep in plain objects and lists, in shared memory. */
export function shareAll<T>(v: T): T {
  if (typeof v !== 'object' || v === null) return v;
  if (ArrayBuffer.isView(v))
    return v instanceof Float32Array ||
      v instanceof Uint32Array ||
      v instanceof Uint8Array ||
      v instanceof Int32Array
      ? (share(v) as T)
      : v;
  if (Array.isArray(v)) return v.map(shareAll) as T;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shareAll(x)])) as T;
}
