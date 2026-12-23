// Fresh clone → working tree, idempotent: check Bun, install, hooks, then take over what main has
// already proven, so the first `bun run verify` only proves what this clone changes. It does not run
// the gate: setup runs before every agent task, so a red gate here would hold the very task that
// fixes it.

import { command } from './lib/command.ts';

/** Every recipe unit that passed on main, published with the gallery by pages.yml. */
export const PROVEN = 'https://developerz-ai.github.io/ts23d/units.json';

const run = (...cmd: readonly string[]): number => {
  console.log(`▸ ${cmd.join(' ')}`);
  return Bun.spawnSync([...cmd], { stdout: 'inherit', stderr: 'inherit' }).exitCode ?? 1;
};

function install(): void {
  // Frozen, as CI installs: a plain install rewrites a lock file that Dependabot last wrote, and a fresh
  // clone would start with a change nobody made.
  if (run('bun', 'install', '--frozen-lockfile') !== 0) {
    console.log('! bun.lock does not match package.json, it is brought up to date');
    const code = run('bun', 'install');
    if (code !== 0) process.exit(code);
  }
  const code = run('node_modules/.bin/lefthook', 'install');
  if (code !== 0) process.exit(code);
}

/** Optional: offline, or before the first publish, the gate just proves everything itself. */
async function takeOver(): Promise<string> {
  const { allUnits } = await import('./lib/units.ts');
  const { importUnits } = await import('./lib/unit-store.ts');
  try {
    const r = await fetch(PROVEN, { signal: AbortSignal.timeout(5000) });
    if (!r.ok)
      return `no published recipe passes (HTTP ${r.status}); the first gate proves them all`;
    const added = await importUnits(await r.json(), await allUnits());
    return `${added} recipe passes taken over from main; the gate re-runs only what differs`;
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return `published recipe passes not reachable (${why}); the first gate proves them all`;
  }
}

if (import.meta.main) {
  await command(import.meta);
  const want = (await Bun.file('.bun-version').text()).trim();
  if (Bun.version !== want)
    console.warn(`! bun ${Bun.version} ≠ .bun-version ${want}: CI uses ${want} (bun upgrade)`);
  install();
  // CI carries its own passes between runs and must never read published ones.
  if (!process.env['CI']) console.log(`▸ ${await takeOver()}`);
  console.log(
    '✔ setup done. The gate: bun run verify · try: bun run t3d shot recipes/t34/t34.ts --out renders',
  );
}
