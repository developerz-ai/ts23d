// Whether a URL is safe to send a credential to: https, or plain http only to this machine
// (localhost, 127.x, ::1: a local server, as the http and ComfyUI adapters use), and no user name
// or password in the URL (it would surface in errors). Shared by the key router client, the
// leased Kubeez endpoint and `t3d doctor`, so all three accept the same URLs.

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
