// The packed files of an npm tarball, straight from its bytes (ustar, GNU long names, pax paths), so
// no `tar` flavour is needed: what is in it, and the same tarball with some files' text changed.
// Read by scripts/pack-budget.ts, scripts/pack-smoke.ts and scripts/pack.ts.

import { gunzipSync, gzipSync } from 'node:zlib';

const BLOCK = 512;
/** What npm unpacks every path from. */
const ROOT = /^package\//;
const decoder = new TextDecoder();
const encoder = new TextEncoder();

function field(b: Uint8Array, at: number, len: number): string {
  const s = b.subarray(at, at + len);
  const end = s.indexOf(0);
  return decoder.decode(end === -1 ? s : s.subarray(0, end));
}

const octal = (b: Uint8Array, at: number, len: number): number =>
  Number.parseInt(field(b, at, len).trim() || '0', 8);

function paxPath(data: Uint8Array): string | undefined {
  let path: string | undefined;
  // Records are "<bytes> key=value\n", in any order. A value may hold line ends: only the length counts.
  for (let at = 0; at < data.length; ) {
    const length = Number.parseInt(decoder.decode(data.subarray(at, at + 20)), 10);
    if (!(length > 0)) break; // the zeros after the last one
    const rec = decoder.decode(data.subarray(at, at + length - 1));
    at += length;
    const [key, value] = [rec.slice(rec.indexOf(' ') + 1, rec.indexOf('=')), rec.indexOf('=') + 1];
    // It would overrule the size in the header, also the one `withTexts` writes. npm and Bun write it
    // for files over 8 GB only.
    if (key === 'size') throw new RangeError('the tarball gives a size in a PAX record');
    if (key === 'path') path = rec.slice(value);
  }
  return path;
}

export interface TarFile {
  /** Path inside the package, without the leading `package/`. */
  readonly path: string;
  readonly bytes: Uint8Array;
  /** Where its header block starts in the unzipped tar. */
  readonly header: number;
}

function filesIn(tar: Uint8Array): TarFile[] {
  const out: TarFile[] = [];
  let next: string | undefined;
  for (let at = 0; at + BLOCK <= tar.length; ) {
    const h = tar.subarray(at, at + BLOCK);
    if (h.every((x) => x === 0)) break;
    const size = octal(h, 124, 12);
    const type = String.fromCharCode(h[156] ?? 0);
    const bytes = tar.subarray(at + BLOCK, at + BLOCK + size);
    const header = at;
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    if (type === 'L') next = field(bytes, 0, bytes.length);
    else if (type === 'x') next = paxPath(bytes) ?? next;
    else {
      const prefix = field(h, 257, 6) === 'ustar' ? field(h, 345, 155) : '';
      const path = next ?? (prefix ? `${prefix}/${field(h, 0, 100)}` : field(h, 0, 100));
      next = undefined;
      if (type === '0' || type === '\0') out.push({ path: path.replace(ROOT, ''), bytes, header });
    }
  }
  return out;
}

/** Every regular file in a .tgz. */
export const tarFiles = (tgz: Uint8Array): TarFile[] => filesIn(gunzipSync(tgz));

/** `header` for `size` bytes, with the mode npm packs (0644, 0755 for a program) and a new checksum. */
function headerFor(header: Uint8Array, size: number): Uint8Array {
  const h = header.slice();
  const put = (at: number, text: string): void => h.set(encoder.encode(text), at);
  const mode = (octal(h, 100, 8) | 0o644) & 0o755;
  put(100, `${mode.toString(8).padStart(7, '0')}\0`);
  put(124, `${size.toString(8).padStart(11, '0')}\0`);
  // The checksum is summed with its own field as eight spaces.
  put(148, ' '.repeat(8));
  const sum = h.reduce((s, x) => s + x, 0);
  put(148, `${sum.toString(8).padStart(6, '0')}\0 `);
  return h;
}

/**
 * The .tgz with the files of `texts` (path → new text) replaced; every other file's bytes, and the
 * order and names of all, are those of `tgz`. A path it does not hold throws.
 */
export function withTexts(tgz: Uint8Array, texts: ReadonlyMap<string, string>): Uint8Array {
  const tar = gunzipSync(tgz);
  const files = filesIn(tar);
  const left = new Set(texts.keys());
  const out: Uint8Array[] = [];
  let from = 0;
  for (const f of files) {
    const text = texts.get(f.path);
    left.delete(f.path);
    const bytes = text === undefined ? f.bytes : encoder.encode(text);
    out.push(tar.subarray(from, f.header)); // a long name's own block, copied
    out.push(headerFor(tar.subarray(f.header, f.header + BLOCK), bytes.length), bytes);
    out.push(new Uint8Array((BLOCK - (bytes.length % BLOCK)) % BLOCK));
    from = f.header + BLOCK + Math.ceil(f.bytes.length / BLOCK) * BLOCK;
  }
  if (left.size > 0) throw new RangeError(`not in the tarball: ${[...left].join(', ')}`);
  out.push(tar.subarray(from));
  return gzipSync(Buffer.concat(out), { level: 9 });
}
