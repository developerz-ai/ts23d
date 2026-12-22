// The GLB container: 12-byte header, JSON chunk (space-padded), BIN chunk (zero-padded), every
// length a multiple of 4 [glTF 2.0 §glb-file-format-specification]. Every number in the JSON chunk
// (node transforms, accessor bounds, material factors, extras) is written at GLTF_ROUNDING: nine
// significant digits, which carry a float32 exactly and drop the float64 noise digits (`gltfText`).
// JSON has no NaN or Infinity (they print as `null`, which engines reject or read as 0), so one in
// a gain, an intensity or an `extras` value is refused here, whoever wrote it.

import { gltfText, Ts23dError } from '../core/index.ts';
import type { Json } from './bin-writer.ts';

function finiteJson(value: unknown, path: string): void {
  if (typeof value === 'number' && !Number.isFinite(value))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `the GLB's JSON would hold ${value} at ${path}, which JSON writes as null`,
      fix: 'pass a finite number where the recipe or the export options set that value (extras come from socket and emitter data)',
    });
  if (typeof value !== 'object' || value === null) return;
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'number' ? !Number.isFinite(v) : typeof v === 'object')
      finiteJson(v, Array.isArray(value) ? `${path}[${k}]` : path === '' ? k : `${path}.${k}`);
  }
}

export function packGlb(gltf: Json, body: Uint8Array): Uint8Array {
  finiteJson(gltf, '');
  let json = new TextEncoder().encode(gltfText(gltf));
  const jsonPad = (4 - (json.byteLength % 4)) % 4;
  if (jsonPad) {
    const padded = new Uint8Array(json.byteLength + jsonPad).fill(0x20);
    padded.set(json);
    json = padded;
  }
  const total = 12 + 8 + json.byteLength + 8 + body.byteLength;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, json.byteLength, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  const binAt = 20 + json.byteLength;
  dv.setUint32(binAt, body.byteLength, true);
  dv.setUint32(binAt + 4, 0x004e4942, true);
  out.set(body, binAt + 8);
  return out;
}

/** A JSON array of objects as read from a file: not an array → [], a non-object entry → {}. */
export const records = (v: unknown): Json[] =>
  Array.isArray(v) ? v.map((e) => (typeof e === 'object' && e !== null ? (e as Json) : {})) : [];

export function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a);
  out.set(b, a.byteLength);
  return out;
}
