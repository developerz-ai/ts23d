// Every credential this process sends, and the one filter that keeps them out of what it prints,
// throws or records. A server may repeat a key in any field or header it returns, so nobody decides
// message by message: what goes out as a credential is registered (`keepHeaders`, `keepUrl`), and
// all neural text leaves through `clean`: every error (`fault` in wire-errors.ts), every wait
// message, every model listing and every record (`runJob`). It blanks a credential of eight
// characters or more wherever it stands. A shorter one is a part of our own words too, so where a
// server is quoted (`said`) its whole text is withheld instead. An id is refused, not blanked
// (`plainId`): a blanked one would name something else. echo.test.ts drives both through every
// adapter.

import { saysSecret } from './tool-env.ts';

/** From this length on a value is blanked where it stands. */
const LONG = 8;
const WITHHELD = "(the server's message is withheld: it holds a credential too short to blank)";
const SCHEME = /^(bearer|basic|token|digest|key|apikey)\s+(.+)$/i;
/** Headers that hold no credential. Any other one a caller sets may, whatever its name: a value of
 *  eight characters or more counts as one, a shorter one where the name or the scheme says so (the
 *  `demo` of an `x-title` is a word of many texts and ids). */
const HARMLESS = new Set([
  'accept',
  'accept-charset',
  'accept-encoding',
  'accept-language',
  'cache-control',
  'connection',
  'content-length',
  'content-type',
  'origin',
  'pragma',
  'user-agent',
]);

const long = new Set<string>();
const short = new Set<string>();
const patterns = new Map<ReadonlySet<string>, RegExp>();

const encoded = (s: string): string => {
  try {
    return encodeURIComponent(s);
  } catch {
    return s; // half a surrogate pair
  }
};
const escaped = (s: string): string => JSON.stringify(s).slice(1, -1);

/** Any of `set`, in any case (a host name, for one, comes back in lower case). */
function anyOf(set: ReadonlySet<string>): RegExp | undefined {
  if (set.size === 0) return undefined;
  let any = patterns.get(set);
  if (!any) {
    // Longest first, so a short value does not cut a longer one into pieces that stay.
    const each = [...set].sort((a, b) => b.length - a.length);
    const text = each.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    any = new RegExp(set === long ? text : `(?<![a-z0-9])(?:${text})(?![a-z0-9])`, 'gi');
    patterns.set(set, any);
  }
  return any;
}

function add(set: Set<string>, values: readonly string[]): void {
  const before = set.size;
  for (const v of values) set.add(v);
  if (set.size > before) patterns.delete(set);
}

/** Never let `value` out again, as it is, URL-encoded or escaped in JSON. */
export function keepSecret(value: string): void {
  const v = value.trim();
  if (v !== '') add(v.length < LONG ? short : long, [v, encoded(v), escaped(v)]);
}

/** `Basic dXNlcjpwdw==` → `user:pw`; '' when it is no base64. */
function decoded(base64: string): string {
  try {
    return atob(base64);
  } catch {
    return '';
  }
}

/** The credentials in `headers`: each value as it is sent, the key without its scheme, and the parts
 *  of a compound one (a cookie, a signature). */
export function keepHeaders(headers: Readonly<Record<string, string>>): void {
  for (const [name, given] of Object.entries(headers)) {
    if (HARMLESS.has(name.toLowerCase())) continue;
    const value = given.trim();
    const cookie = /cookie/i.test(name);
    const [, scheme = '', key = ''] = SCHEME.exec(value) ?? [];
    if (value.length >= LONG || cookie || scheme || saysSecret(name)) keepSecret(value);
    keepSecret(key);
    if (/^basic$/i.test(scheme)) {
      const user = decoded(key);
      keepSecret(user);
      keepSecret(user.slice(user.indexOf(':') + 1));
    }
    for (const part of (key || value).split(/[\s;,]+/)) {
      const at = part.indexOf('=');
      for (const p of [part, part.slice(at + 1)])
        if (p.length >= LONG || (cookie && at > 0 && p !== part)) keepSecret(p);
    }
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
    const [name = '', value = ''] = pair.split(/=(.*)/s);
    // A signature is long, and no query is ever shown: `sig=1` need not withhold what a server says.
    if (value.length >= LONG && saysSecret(decodedUri(name))) found.push(value);
  }
  for (const s of found) for (const form of [s, decodedUri(s)]) keepSecret(form);
}

/** What a server said, as it may be quoted: all of it, or, with a credential in it that is too short
 *  to blank, a word that says so. (As a word of its own: nobody can tell the key `a` in `failed`
 *  from the letter.) */
export function said(v: unknown): string {
  const text = String(v);
  const any = anyOf(short);
  return any && clean(text).search(any) >= 0 ? WITHHELD : text;
}

/** `shown`, how an error names the address `url` a server answered, or that it is withheld. */
export const saidAddress = (url: string, shown: string): string =>
  said(decodedUri(url)) === WITHHELD ? WITHHELD : shown;

/** `text` as it may be shown or kept: no credential, no control character that a terminal obeys. */
export function clean(text: string): string {
  const out = text.replace(/(?![\n\t])\p{Cc}/gu, '');
  const all = anyOf(long);
  return all ? out.replace(all, '…') : out;
}

/** A server's words on one line, cut to `max` characters: cleaned first, or half a key would stay. */
export function quote(text: string, max: number): string {
  const line = clean(said(text)).replace(/\s+/g, ' ').trim();
  return line.length > max && line !== WITHHELD ? `${line.slice(0, max)}…` : line;
}

/** What a server said as data, with every string in it safe to show, names of fields too. */
export function cleanDeep<T>(v: T): T {
  const go = (x: unknown): unknown => {
    if (typeof x === 'string') return clean(said(x));
    if (Array.isArray(x)) return x.map(go);
    if (typeof x !== 'object' || x === null) return x;
    return Object.fromEntries(Object.entries(x).map(([k, y]) => [clean(said(k)), go(y)]));
  };
  return go(v) as T;
}

/** The fields of `v` cleaned, their names as they are (a record of ours that a server filled in). */
export const cleanValues = <T extends object>(v: T): T =>
  Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cleanDeep(x)])) as T;

/** Whether an id repeats a credential: one of any length as a word, a long one anywhere. (`dev`, the
 *  key of many a local server, is also a part of many ids.) */
export function holdsSecret(id: string): boolean {
  const low = id.toLowerCase();
  return (
    [...short].some((s) => low.split(/\s+/).includes(s.toLowerCase())) ||
    [...long].some((s) => low.includes(s.toLowerCase()))
  );
}

/** Whether a file made elsewhere holds a credential as plain text (in its metadata, say). Not asked
 *  of a short one: its few letters are in any file. */
export function bytesHoldSecret(b: Uint8Array): boolean {
  for (const s of long) {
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
