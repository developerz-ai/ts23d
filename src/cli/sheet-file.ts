// The file of one kept trim sheet: a mark, a head that names and checks what follows, the three PNGs.
// It proves by itself who wrote it and whether it is still whole, so sheet-store.ts never has to
// guess from a name or an age what it may remove.

import { SHEET_MAPS, type SheetMap } from '../export/index.ts';

export type Pngs = Readonly<Record<SheetMap, Uint8Array>>;

export const SHEET_FILE = /^[0-9a-f]{32}-[0-9a-f]{32}\.sheet$/;
/** The first line of every file of the kind; the head follows on the second, then the three PNGs. */
const MARK = 'ts23d trim sheet 1\n';
/** More than mark and head take. */
export const HEAD_BYTES = 4096;

export const sha256 = (x: string | Uint8Array): string =>
  new Bun.CryptoHasher('sha256').update(x).digest('hex');

export interface Head {
  /** The name it was written for: a copy under another name is no entry. */
  readonly name: string;
  readonly base: string;
  /** In the order of `SHEET_MAPS`. */
  readonly bytes: readonly number[];
  readonly sha256: readonly string[];
}

export function pack(name: string, base: string, pngs: Pngs): Uint8Array {
  const maps = SHEET_MAPS.map((m) => pngs[m]);
  const head: Head = { name, base, bytes: maps.map((b) => b.length), sha256: maps.map(sha256) };
  return Buffer.concat([Buffer.from(`${MARK}${JSON.stringify(head)}\n`), ...maps]);
}

/** The head at the start of a file, and where the PNGs begin; undefined when this store wrote no such file. */
export function headIn(start: Uint8Array): { head: Head; at: number } | undefined {
  const text = new TextDecoder('latin1').decode(start.subarray(0, HEAD_BYTES));
  const end = text.indexOf('\n', MARK.length);
  if (!text.startsWith(MARK) || end < 0) return undefined;
  try {
    const head = JSON.parse(text.slice(MARK.length, end)) as Partial<Head> | null;
    const each = (list: readonly unknown[] | undefined, ok: (x: unknown) => boolean): boolean =>
      Array.isArray(list) && list.length === SHEET_MAPS.length && list.every(ok);
    const whole =
      SHEET_FILE.test(head?.name ?? '') &&
      typeof head?.base === 'string' &&
      each(head.bytes, (n) => Number.isSafeInteger(n) && (n as number) > 0) &&
      each(head.sha256, (s) => /^[0-9a-f]{64}$/.test(String(s)));
    return whole ? { head: head as Head, at: end + 1 } : undefined;
  } catch {
    return undefined;
  }
}

/** The PNGs of a file, when it is byte for byte the one written as `name`. */
export function unpack(file: Uint8Array, name: string): Pngs | undefined {
  const found = headIn(file);
  if (found?.head.name !== name) return undefined;
  let { at } = found;
  const maps = found.head.bytes.map((n) => {
    at += n;
    return file.subarray(at - n, at);
  });
  const [albedo, normal, orm] = maps;
  const same = at === file.length && maps.every((m, i) => sha256(m) === found.head.sha256[i]);
  return same && albedo && normal && orm ? { albedo, normal, orm } : undefined;
}
