// What a spawned tool may see of this process's environment: everything it needs to run (PATH,
// HOME, display, driver and locale settings) and no credential. A tool runs third-party code (a
// Blender add-on or `script` step, a CAD import, a GLB importer) next to MESHY_API_KEY, GH_TOKEN
// and the like, and prints into errors and logs. Withheld: names that say they hold a secret, and
// values that are URLs with a password. A tool that really needs one gets it through its own
// ToolExec (`env NAME=… tool`).

/** Anywhere in the name: AWS_SECRET_ACCESS_KEY, npm_config__authToken, OPENAI_APIKEY… */
const SAYS_SECRET = /TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|API_?KEY/i;
/** As a whole word between underscores: KEY_ROUTER_KEY, SSH_AUTH_SOCK, SENTRY_DSN. */
const SECRET_WORD = /(^|_)(KEY|KEYS|PASS|PAT|AUTH|COOKIE|DSN)(_|$)/i;
const URL_WITH_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/\s@]*:[^/\s@]*@/i;

export function toolEnv(env: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(env))
    if (
      value !== undefined &&
      !SAYS_SECRET.test(name) &&
      !SECRET_WORD.test(name) &&
      !URL_WITH_PASSWORD.test(value)
    )
      out[name] = value;
  return out;
}
