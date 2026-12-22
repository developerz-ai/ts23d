// PNG → RGBA8 for imported textures, on the pure-TS inflate (same result in Bun and the browser):
// 8-bit grey, grey+alpha, RGB, RGBA and palette (+tRNS), non-interlaced — what DCC exporters
// write. Anything else is T3D_IMPORT_UNSUPPORTED with the re-save to make.

import { Ts23dError } from '../core/index.ts';
import type { Rgba } from '../material/index.ts';
import { inflate } from './inflate.ts';

/** Largest texture side an engine takes (D3D12, Vulkan and Metal limits). */
const MAX_SIDE = 16384;

const CH: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export function readPng(bytes: Uint8Array, name: string): Rgba {
  const bad = (cause: string): never => {
    throw new Ts23dError('T3D_IMPORT_UNSUPPORTED', {
      cause: `'${name}' baseColor PNG: ${cause}`,
      fix: 're-save the texture as an 8-bit, non-interlaced RGBA PNG',
    });
  };
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || sig.some((s, i) => bytes[i] !== s)) bad('not a PNG');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let [w, h, type, depth, lace] = [0, 0, -1, 0, 0];
  let pal: Uint8Array = new Uint8Array();
  let trns: Uint8Array = new Uint8Array();
  const idat: Uint8Array[] = [];
  for (let o = 8; o + 8 <= bytes.length; ) {
    const len = dv.getUint32(o);
    const tag = String.fromCharCode(...bytes.subarray(o + 4, o + 8));
    const body = bytes.subarray(o + 8, o + 8 + len);
    if (tag === 'IHDR') {
      if (body.length < 13) bad('its header is cut short');
      [w, h, depth, type, lace] = [
        dv.getUint32(o + 8),
        dv.getUint32(o + 12),
        body[8] ?? 0,
        body[9] ?? 0,
        body[12] ?? 0,
      ];
    } else if (tag === 'PLTE') pal = body;
    else if (tag === 'tRNS') trns = body;
    else if (tag === 'IDAT') idat.push(body);
    else if (tag === 'IEND') break;
    o += 12 + len;
  }
  const ch = CH[type];
  if (!ch || depth !== 8 || lace)
    bad(`colour type ${type}, ${depth}-bit${lace ? ', interlaced' : ''}`);
  // The size comes from the file: it bounds what a small stream may unpack to.
  if (w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE)
    bad(`is ${w}×${h} pixels, 1 to ${MAX_SIDE} a side are read`);
  const z = new Uint8Array(idat.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const part of idat) {
    z.set(part, at);
    at += part.length;
  }
  const c = ch ?? 4;
  const stride = w * c;
  const size = h * (stride + 1);
  const raw = inflate(z, size);
  if (raw.length < size) bad('pixel data is short');
  const px = unfilter(raw, h, stride, c);
  if (type === 6) return { width: w, height: h, data: px };
  const data = new Uint8Array(w * h * 4);
  for (let s = 0, o = 0; s < px.length; s += c, o += 4) {
    const k = px[s] as number;
    if (type === 3) {
      data[o] = pal[k * 3] ?? 0;
      data[o + 1] = pal[k * 3 + 1] ?? 0;
      data[o + 2] = pal[k * 3 + 2] ?? 0;
      data[o + 3] = trns[k] ?? 255;
      continue;
    }
    data[o] = k;
    data[o + 1] = type === 2 ? (px[s + 1] as number) : k;
    data[o + 2] = type === 2 ? (px[s + 2] as number) : k;
    data[o + 3] = type === 4 ? (px[s + 1] as number) : 255;
  }
  return { width: w, height: h, data };
}

/** Undo the per-row filters (PNG §9): `raw` is a filter byte then `stride` bytes per row, and `c`
 *  bytes per pixel. Every filter adds what it predicts from the left, upper and upper-left bytes. */
function unfilter(raw: Uint8Array, h: number, stride: number, c: number): Uint8Array {
  const px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const from = y * (stride + 1);
    const f = raw[from] as number;
    const row = y * stride;
    px.set(raw.subarray(from + 1, from + 1 + stride), row);
    if (f === 0) continue;
    for (let i = row, x = 0; x < stride; x++, i++) {
      const a = x >= c ? (px[i - c] as number) : 0;
      const b = y > 0 ? (px[i - stride] as number) : 0;
      let add = 0;
      if (f === 1) add = a;
      else if (f === 2) add = b;
      else if (f === 3) add = (a + b) >> 1;
      else if (f === 4) {
        const d = y > 0 && x >= c ? (px[i - stride - c] as number) : 0;
        const toA = Math.abs(b - d);
        const toB = Math.abs(a - d);
        const toD = Math.abs(a + b - d - d);
        add = toA <= toB && toA <= toD ? a : toB <= toD ? b : d;
      }
      px[i] = (px[i] as number) + add;
    }
  }
  return px;
}
