// What a spawned tool may see of this process's environment: everything it needs to run (PATH,
// HOME, display, driver and locale settings) and no credential. A tool runs third-party code (a
// Blender add-on or `script` step, a CAD import, a GLB importer) next to MESHY_API_KEY, GH_TOKEN
// and the like, and prints into errors and logs. Withheld: names that say they hold a secret, and
// values that show it: a URL with a password, a connection string with its key. A tool that really
// needs one gets it through its own ToolExec (`env NAME=… tool`). Not an allowlist: driver, GPU,
// locale and packaging variables (Nix, Snap, conda, WSL) differ per machine, and a tool that misses
// one fails, or computes on another device, without saying why. This is a second fence, not the
// boundary: a recipe is TypeScript that t3d itself runs with the whole environment.

/** Anywhere in the name: AWS_SECRET_ACCESS_KEY, npm_config__authToken, OPENAI_APIKEY… */
const SAYS_SECRET =
  /TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|API_?KEY|CONN(ECTION)?_?STR|WEBHOOK/i;
/** As a whole word between underscores: KEY_ROUTER_KEY, SSH_AUTH_SOCK, SENTRY_DSN. */
const SECRET_WORD = /(^|_)(KEY|KEYS|PASS|PAT|AUTH|COOKIE|DSN)(_|$)/i;
const URL_WITH_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/\s@]*:[^/\s@]*@/i;
/** `…;AccountKey=…`, `Server=db;Password=…`, a signed URL's `&sig=…`. */
const KEYED_VALUE =
  /(^|[;&?\s])(AccountKey|SharedAccessKey|SharedAccessSignature|password|pwd|sig)\s*=/i;

/** What only headers and URL parameters are called. */
const SENT_SECRET = /AUTHORI[SZ]ATION|SIGNATURE|SESSION|JWT|(^|_)(SIG|POLICY)(_|$)/i;

/** Whether a header or a URL parameter of this name carries a credential. */
export function saysSecret(name: string): boolean {
  const n = name.replaceAll('-', '_');
  return SAYS_SECRET.test(n) || SECRET_WORD.test(n) || SENT_SECRET.test(n);
}

export function toolEnv(env: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env))
    if (
      value !== undefined &&
      !SAYS_SECRET.test(name) &&
      !SECRET_WORD.test(name) &&
      !URL_WITH_PASSWORD.test(value) &&
      !KEYED_VALUE.test(value)
    )
      out[name] = value;
  return out;
}
