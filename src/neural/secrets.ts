// Every credential this process sends, and the one filter that keeps them out of what it prints,
// throws or records. A server may repeat a key in any field or header it returns, so nobody decides
// message by message: what goes out as a credential is registered (`keepHeaders`, `keepUrl`), and
// all neural text leaves through `clean`: every error (`fault` in wire-errors.ts), every wait
// message, every model listing and every record (`runJob`). An id is refused rather than blanked
// (`plainId`): a blanked one would name something else.

import { saysSecret } from './tool-env.ts';

/** From this length on a value is blanked wherever it stands, a shorter one only as a word of its
 *  own: a three-letter password must not be cut out of ordinary text. */
const LONG = 8;
const SHORTEST = 3;
const SCHEME = /^(bearer|basic|token|digest|key|apikey)\s+(.+)$/i;

const known = new Set<string>();
let pattern: RegExp | undefined;

const encoded = (s: string): string => {
  try {
    return encodeURIComponent(s);
  } catch {
    return s; // half a surrogate pair
  }
};

/** Never let `value` out again, as it is, URL-encoded or escaped in JSON. */
export function keepSecret(value: string): void {
  const v = value.trim();
  if (v.length < SHORTEST || known.has(v)) return;
  for (const form of [v, encoded(v), JSON.stringify(v).slice(1, -1)]) known.add(form);
  pattern = undefined;
}

/** `Basic dXNlcjpwdw==` → `user:pw`; '' when it is no base64. */
function decoded(base64: string): string {
  try {
    return atob(base64);
  } catch {
    return '';
  }
}

/** A header whose name says that it holds a credential, or whose value looks like one. */
const isCredential = (name: string, value: string): boolean =>
  saysSecret(name) ||
  SCHEME.test(value) ||
  (/^\S{20,}$/.test(value) && /\d/.test(value) && /[a-z]/i.test(value) && !value.includes('://'));

/** The credentials in `headers`: the value as it is sent, the key without its scheme, and the parts
 *  of a compound one (a cookie, a signature). */
export function keepHeaders(headers: Readonly<Record<string, string>>): void {
  for (const [name, given] of Object.entries(headers)) {
    const value = given.trim();
    if (!isCredential(name, value)) continue;
    keepSecret(value);
    const [, scheme = '', key] = SCHEME.exec(value) ?? [];
    if (key !== undefined) keepSecret(key);
    if (/^basic$/i.test(scheme)) {
      const user = decoded(key ?? '');
      keepSecret(user);
      keepSecret(user.slice(user.indexOf(':') + 1));
    }
    for (const part of value.split(/[\s;,]+/))
      for (const p of [part, part.slice(part.indexOf('=') + 1)])
        if (p.length >= LONG) keepSecret(p);
  }
}

const decodedUri = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The credentials in a URL: its password (or the user name alone), and the query values whose name
 *  says so (a signed download). Read from the text: a URL that does not parse may hold one too. */
export function keepUrl(url: string): void {
  const [address = '', query = ''] = (url.split('#')[0] ?? '').split(/\?(.*)/s);
  const user = /^\s*[a-z][a-z0-9+.-]*:\/*([^/]*)@/i.exec(address)?.[1];
  const found = user === undefined ? [] : [user.slice(user.indexOf(':') + 1)];
  for (const pair of query.split('&')) {
    const at = pair.indexOf('=');
    if (at > 0 && saysSecret(decodedUri(pair.slice(0, at)))) found.push(pair.slice(at + 1));
  }
  for (const s of found) for (const form of [s, decodedUri(s)]) keepSecret(form);
}

function secrets(): RegExp | undefined {
  if (known.size === 0) return undefined;
  if (!pattern) {
    // Longest first, so a short value does not cut a longer one into pieces that stay. In any case:
    // a host name, for one, comes back in lower case.
    const each = [...known]
      .sort((a, b) => b.length - a.length)
      .map((s) => {
        const text = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return s.length >= LONG ? text : `(?<![a-z0-9])${text}(?![a-z0-9])`;
      });
    pattern = new RegExp(each.join('|'), 'gi');
  }
  return pattern;
}

/** `text` as it may be shown or kept: no credential, no control character that a terminal obeys. */
export function clean(text: string): string {
  const printable = text.replace(/(?![\n\t])\p{Cc}/gu, '');
  const all = secrets();
  return all ? printable.replace(all, '…') : printable;
}

/** `clean`, on one line and cut to `max` characters: in this order, or half a key would stay. */
export function quote(text: string, max: number): string {
  const line = clean(text).replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/** `v` with every string in it cleaned, names of fields too. */
export function cleanDeep<T>(v: T): T {
  const go = (x: unknown): unknown => {
    if (typeof x === 'string') return clean(x);
    if (Array.isArray(x)) return x.map(go);
    if (typeof x !== 'object' || x === null) return x;
    return Object.fromEntries(Object.entries(x).map(([k, y]) => [clean(k), go(y)]));
  };
  return go(v) as T;
}

/** Whether an id repeats a credential. Not asked of a short one: `dev` or `test`, the placeholders
 *  that local servers are given, are words of many ids. */
export function holdsSecret(text: string): boolean {
  const low = text.toLowerCase();
  return [...known].some((s) => s.length >= LONG && low.includes(s.toLowerCase()));
}

/** Whether a file made elsewhere holds a credential as plain text (in its metadata, say). */
export function bytesHoldSecret(b: Uint8Array): boolean {
  for (const s of known) {
    if (s.length < LONG) continue;
    const want = new TextEncoder().encode(s);
    const first = want[0] ?? 0;
    for (let at = b.indexOf(first); at >= 0; at = b.indexOf(first, at + 1))
      if (want.every((x, i) => b[at + i] === x)) return true;
  }
  return false;
}

/** An id a server made, safe to print, to store and to put into a path; undefined for any other
 *  value (`..` would leave the path, a repeated key would be printed with it). */
export const plainId = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length <= 200 && /^[\w-][\w.-]*$/.test(v) && !holdsSecret(v)
    ? v
    : undefined;
