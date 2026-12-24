// What counts as a page that shows its model. The pages themselves are opened by the `open` step of the gate.
import { expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { recipeFolders } from './lib/files.ts';
import { PAGES, verdict } from './site-open.ts';
import { Cdp, chrome, chromeBin, freePort } from './site-shots-cdp.ts';

const seen = (live: boolean, ...said: string[]) => ({ live, sheet: true, moves: true, said });

it('a page that says why it shows nothing has failed, with those words', () => {
  const why = 'dragon_hybrid failed to compile: Buffer is not defined';
  expect(verdict(seen(false, '', why), [])).toBe(why);
  expect(verdict(seen(true, why), [])).toBe(why); // a poster that made way for a message
});

it('an exception or an error in the console fails a page that has its model', () => {
  const thrown = 'uncaught: TypeError: x is undefined';
  expect(verdict(seen(true), ['log: hello', thrown])).toBe(thrown);
  expect(verdict(seen(false), ['error: ts23d: no sheet'])).toBe('error: ts23d: no sheet');
});

it('a page at work is not done, whatever a recipe prints or a driver warns of', () => {
  expect(verdict(seen(false, 'Compiling oak at LOD 0…'), ['warning: GL Driver'])).toBeUndefined();
  expect(verdict(seen(true, 'Showing oak'), ['log: 1', 'warning: GL Driver'])).toBe('live');
});

it('D1310: a model without its texture is not what a visitor should see', () => {
  expect(verdict({ live: true, sheet: false, moves: true, said: [] }, [])).toMatch(
    /without its texture/,
  );
  expect(verdict({ live: false, sheet: false, moves: true, said: [] }, [])).toBeUndefined();
});

it('D1438: an asset with a clip that stands still passes for one without', () => {
  const still = { sheet: true, moves: false, said: [] };
  expect(verdict({ live: true, ...still }, [])).toMatch(/stands still/);
  expect(verdict({ live: false, ...still }, [])).toBeUndefined();
});

it('every page it opens belongs to a recipe that exists', async () => {
  const dirs = (await recipeFolders()).folders.map((f) => f.dir);
  expect(PAGES.filter((p) => !dirs.some((d) => d.split('/').at(-1) === p))).toEqual([]);
});

/** The processes that name this profile: Chrome's main one and its helpers. */
const running = (profile: string): number =>
  Bun.spawnSync(['ps', '-eo', 'args'])
    .stdout.toString()
    .split('\n')
    .filter((line) => line.includes(profile)).length;

it.skipIf(!chromeBin())(
  'D1313: Chrome takes its profile and its helpers away with it',
  async () => {
    const browser = await chrome();
    try {
      expect(existsSync(browser.profile)).toBe(true);
      expect(running(browser.profile)).toBeGreaterThan(1);
    } finally {
      await browser.stop();
    }
    // No helper is left to write the profile back.
    expect(running(browser.profile)).toBe(0);
    expect(existsSync(browser.profile)).toBe(false);
  },
);

it.skipIf(!chromeBin())('D1313: and when the script that opened it is broken off', async () => {
  const cdp = join(import.meta.dir, 'site-shots-cdp.ts');
  const script = `const { chrome } = await import(${JSON.stringify(cdp)});
    console.log((await chrome()).profile); setInterval(() => {}, 1000);`;
  const proc = Bun.spawn([process.execPath, '-e', script], { stdout: 'pipe', stderr: 'inherit' });
  const { value } = await proc.stdout.getReader().read();
  const profile = new TextDecoder().decode(value).trim();
  expect(profile).toContain('ts23d-shots-');
  expect(running(profile)).toBeGreaterThan(1);
  proc.kill('SIGINT');
  expect(await proc.exited).toBe(130);
  expect(running(profile)).toBe(0);
  expect(existsSync(profile)).toBe(false);
});

it('serves on a port of its own, not on one that a server of another build may hold', async () => {
  const other = Bun.serve({
    port: 0,
    hostname: 'localhost',
    fetch: () => new Response('old build'),
  });
  try {
    const ports = [freePort(), freePort()];
    expect(ports).not.toContain(other.port);
    for (const p of ports) expect(p).toBeGreaterThan(1023);
  } finally {
    await other.stop(true);
  }
});

it('a page that never answers is given up, not waited for', async () => {
  const mute = Bun.serve({
    port: 0,
    hostname: 'localhost',
    fetch: (req, server) => (server.upgrade(req) ? undefined : new Response('no socket')),
    websocket: { message() {} },
  });
  const cdp = await Cdp.open(`ws://localhost:${mute.port}/`, []);
  try {
    await expect(cdp.send('Runtime.evaluate', {}, undefined, 50)).rejects.toThrow(
      'Runtime.evaluate: no answer within 0.05 s',
    );
  } finally {
    cdp.close();
    await mute.stop(true);
  }
});
