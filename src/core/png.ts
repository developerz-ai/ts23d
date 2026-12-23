// RGBA → PNG bytes: contact sheets, painted trim sheets, embedded GLB textures. Zero dependencies:
// the pixel data is compressed by the repo's own `deflate`, never `node:zlib`, whose output differs
// between Bun and Node. Same pixels = same PNG bytes on every runtime, and in the browser.

import { deflate } from './deflate.ts';
import { Ts23dError } from './errors.ts';

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  // By index: `for…of` over megabytes of a typed array costs six times as much.
  for (let i = 0; i < bytes.length; i++) c = (CRC[(c ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** RGBA8 pixels, row 0 = top, as an 8-bit RGBA PNG: `rgba` holds width × height × 4 bytes. */
export function encodePng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const sized = Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0;
  if (!sized || rgba.length !== width * height * 4)
    throw new Ts23dError('T3D_TEXTURE_INVALID', {
      cause: `encodePng got ${rgba.length} bytes for a ${width} × ${height} image`,
      fix: 'pass whole pixel sizes and 4 bytes per pixel (add alpha 255 to RGB data)',
    });
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let y = 0; y < height; y++)
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflate(raw)),
    chunk('IEND', new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
