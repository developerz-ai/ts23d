// Bytes as base64 and back, for files inside JSON. No Node API: atob and btoa are everywhere.

import { invalid } from './wire-errors.ts';

export function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(s: string, what: string): Uint8Array {
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return invalid(`${what} is not base64`, 'encode output bytes as standard base64');
  }
}
