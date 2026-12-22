// Whether a URL is safe to send a credential to: https, or plain http only to this machine
// (localhost, 127.x, ::1: a local server, as the http and ComfyUI adapters use), and no user name
// or password in the URL (it would surface in errors). Shared by the key router client, the
// Kubeez and Meshy endpoints and `t3d doctor`, so all accept the same URLs. `serverUrl` checks the
// root of a server the user names (http, ComfyUI, OpenAI-compatible): it becomes the adapter's id,
// which every record.json repeats and git keeps, so nothing secret may be in it. A refused URL is
// never echoed: where the password sits in one that does not parse cannot be told. `sentHeaders`
// takes the caller's headers once, so that the ones checked here are the ones sent.

import { holdsSecret, keepHeaders, keepUrl } from './secrets.ts';
import { failed } from './wire-errors.ts';

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

/** Why `url` may not carry a credential (that of `headers`, say), or undefined when it may. Never
 *  echoes the URL. */
export function credentialUrlProblem(
  url: string | undefined,
  headers: Readonly<Record<string, string>> = {},
): string | undefined {
  keepUrl(url ?? '');
  let u: URL;
  try {
    u = new URL(url ?? '');
  } catch {
    return 'is not a URL';
  }
  if (u.username !== '' || u.password !== '')
    return 'carries a user name or password: put credentials in their own setting, not the URL';
  keepHeaders(headers);
  if (Object.keys(headers).length > 0 && holdsSecret(u.host))
    return 'repeats a credential in its host name, which every error names';
  if (u.protocol === 'https:') return undefined;
  if (u.protocol === 'http:' && LOOPBACK.test(u.hostname)) return undefined;
  return 'is not https (plain http is accepted only for localhost, 127.0.0.1 or [::1])';
}

/** A copy of the caller's `given` headers as Fetch sends them (values trimmed), refused when Fetch
 *  would refuse them: its error quotes the value. Checked, sent and kept out of every text as one: a
 *  key put into the caller's object later goes nowhere. */
export function sentHeaders(
  given: Readonly<Record<string, string>> = {},
): Readonly<Record<string, string>> {
  const sent = Object.entries(given).map(([name, value]) => [name, value.trim()] as const);
  const bad = sent.find(([, v]) => !/^[\t\x20-\x7e\x80-\xff]*$/.test(v));
  if (bad)
    failed(
      `the value of header '${bad[0]}' holds a line break or another character that no header may hold`,
      'pass the key alone, on one line (a key read from a file often ends in a line break or a quote)',
    );
  const headers = Object.fromEntries(sent);
  keepHeaders(headers);
  return headers;
}

/** `given` without trailing slashes, refused unless it is a plain http(s) root, and one that may
 *  carry a credential when the adapter sends `headers` there. */
export function serverUrl(
  given: string | undefined,
  example: string,
  headers: Readonly<Record<string, string>> = {},
): string {
  if (!given) return failed('no server URL is set', `pass the server root, e.g. ${example}`);
  keepUrl(given);
  let u: URL | undefined;
  try {
    u = new URL(given);
  } catch {
    u = undefined;
  }
  if (!u || !/^https?:$/.test(u.protocol) || u.hostname === '')
    return failed('the server URL is not an http(s) URL', `pass the server root, e.g. ${example}`);
  // (`?` and `#` in the text: an empty query parses to '', yet swallows the paths added after it.)
  if (u.username !== '' || u.password !== '' || /[?#]/.test(given))
    return failed(
      'the server URL carries a user name, a password or a query, and it is written into record.json',
      'pass the plain server root, and the secret in `headers` (an authorization header read from process.env)',
    );
  const problem = Object.keys(headers).length > 0 ? credentialUrlProblem(given) : undefined;
  if (problem !== undefined)
    failed(
      `the server URL ${problem}, and \`headers\` would go there readable by anyone on the way`,
      'use https, or a tunnel to this machine (`ssh -L 8190:127.0.0.1:8190 <host>`, then http://127.0.0.1:8190), or drop `headers` if the server asks for none',
    );
  keepHeaders(headers);
  if (Object.keys(headers).length > 0 && holdsSecret(given))
    failed(
      'the server URL repeats a credential from `headers`, and it is written into record.json',
      'pass the plain server root, and the secret in `headers` alone',
    );
  return given.replace(/\/+$/, '');
}
