// Whether a URL is safe to send a credential to: https, or plain http only to this machine
// (localhost, 127.x, ::1: a local server, as the http and ComfyUI adapters use), and no user name
// or password in the URL (it would surface in errors). Shared by the key router client, the
// Kubeez and Meshy endpoints and `t3d doctor`, so all accept the same URLs. `serverUrl` checks the
// root of a server the user names (http, ComfyUI, OpenAI-compatible): it becomes the adapter's id,
// which every record.json repeats and git keeps, so nothing secret may be in it.

import { failed } from './wire-errors.ts';

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

/** Why `url` may not carry a credential, or undefined when it may. Never echoes the URL. */
export function credentialUrlProblem(url: string | undefined): string | undefined {
  let u: URL;
  try {
    u = new URL(url ?? '');
  } catch {
    return 'is not a URL';
  }
  if (u.username !== '' || u.password !== '')
    return 'carries a user name or password: put credentials in their own setting, not the URL';
  if (u.protocol === 'https:') return undefined;
  if (u.protocol === 'http:' && LOOPBACK.test(u.hostname)) return undefined;
  return 'is not https (plain http is accepted only for localhost, 127.0.0.1 or [::1])';
}

/** `given` without trailing slashes, refused unless it is a plain http(s) root. */
export function serverUrl(given: string | undefined, example: string): string {
  if (!given) return failed('no server URL is set', `pass the server root, e.g. ${example}`);
  let u: URL | undefined;
  try {
    u = new URL(given);
  } catch {
    u = undefined;
  }
  const hidden = given.replace(/\/\/[^/]*@/, '//…@').replace(/[?#].*$/s, '…');
  if (!u || !/^https?:$/.test(u.protocol) || u.hostname === '')
    return failed(`'${hidden}' is not an http(s) URL`, `pass the server root, e.g. ${example}`);
  if (u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '')
    return failed(
      `'${hidden}' carries a user name, a password or a query: the URL is written into record.json`,
      'pass the plain server root, and the secret in `headers` (an authorization header read from process.env)',
    );
  return given.replace(/\/+$/, '');
}
