// Reading a reply's body without trusting its size: chunks are counted as they arrive, so a server
// that streams without end (or a small gzip that is not small) stops at the cap instead of filling
// memory. `serverSaid` turns a refusal's JSON body into one short line for the error, with every
// credential the request carried blanked out (`withoutKeys`): some services quote the key they
// refuse.

import type { WireReply } from './wire.ts';

/** What `readBody` needs of a reply: a transport may have no headers or no stream to show. */
interface BodyOf {
  readonly headers?: WireReply['headers'] | undefined;
  readonly body?: WireReply['body'] | undefined;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** The body, or undefined when it is, or says it is, over `cap` bytes. */
export async function readBody(r: BodyOf, cap: number): Promise<Uint8Array | undefined> {
  if (Number(r.headers?.get('content-length') ?? 0) > cap) return undefined;
  const reader = r.body?.getReader();
  if (!reader) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    return bytes.length > cap ? undefined : bytes;
  }
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    n += value.length;
    if (n > cap) {
      // The rest is dropped with the connection; that it could not be cancelled changes nothing.
      reader.cancel().catch(() => {});
      return undefined;
    }
    parts.push(value);
  }
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Largest error body read, bytes, and the characters of it that are quoted. */
const ERROR_MAX_BYTES = 64 * 1024;
const QUOTED = 300;

/** `{ error }`, `{ error: { message } }`, `{ message }` or `{ detail }` as text. */
function reasonOf(v: unknown): string | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const o = v as Readonly<Record<string, unknown>>;
  const nested = (o['error'] as { message?: unknown } | null | undefined)?.message;
  return [o['error'], nested, o['message'], o['detail']].find((x) => typeof x === 'string');
}

/** `text` with every value of the request's `headers` blanked, `Bearer <key>` whole or the key
 *  alone, as it was sent: Fetch trims a value. However short: a garbled quote is better than a key
 *  in a log. For anything a server says before it is logged, thrown or recorded. */
export function withoutKeys(text: string, headers: Readonly<Record<string, string>>): string {
  const keys = Object.values(headers).flatMap((h) => [h.trim(), ...h.trim().split(/\s+/).slice(1)]);
  // Longest first, so a short value does not cut a longer one into pieces that stay.
  return keys
    .filter((k) => k !== '')
    .sort((a, b) => b.length - a.length)
    .reduce((t, k) => t.replaceAll(k, '…'), text);
}

/** ` (<what the server said>)`, or '' when the body says nothing readable. */
export async function serverSaid(
  r: WireReply,
  headers: Readonly<Record<string, string>>,
): Promise<string> {
  let said: string | undefined;
  try {
    const bytes = await readBody(r, ERROR_MAX_BYTES);
    said = bytes && reasonOf(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return ''; // no JSON, or the connection dropped: the status is the error either way
  }
  const line = said && withoutKeys(said, headers).replace(/\s+/g, ' ').trim();
  return line ? ` (${line.length > QUOTED ? `${line.slice(0, QUOTED)}…` : line})` : '';
}
