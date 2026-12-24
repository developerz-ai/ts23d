// Opens pages of the built gallery in headless Chrome, as a visitor does, and fails when a model does
// not appear or the page throws. The browser gate (`bun run recipes`) runs only the compile worker;
// this runs what is around it: the page, the viewer, WebGL, the ready-made views.
//
//   bun run site:open                    the pages in PAGES, from apps/site/dist (`bun run site:build`)
//   bun run site:open wolf t34           these assets
//   … --base https://developerz-ai.github.io/ts23d/    the published site
//
// Without a Chrome it says so and passes, except in CI.

import { command } from './lib/command.ts';
import { Cdp, chrome, chromeBin, openTab, serve } from './site-shots-cdp.ts';

/** One page for each way to a model on screen. */
export const PAGES: readonly string[] = [
  'oak', // code, compiled by the page: leaves cut out by a mask, a clip
  'dragon', // a model-made body: GLB import and a texture set of its own
  'orc_head', // opens on LOD1; hair materials the library defines
];
/** A page to open as on a phone too, where the viewer takes its low quality tier. */
const ON_PHONE = 'oak';
/** A page whose visitor picks LOD1 while LOD0 is still on its way: the poster has to go all the same. */
const IN_A_HURRY = 'oak';
/** Small: software GL pays for each pixel. Not below 600, where the viewer takes a phone's quality. */
const DESKTOP = { width: 820, height: 640 };
const PHONE = { width: 390, height: 844 };
/** How long a page may take: software GL on a two-core runner. */
const PATIENCE = 90_000;

/** What the page shows by now. */
export interface Seen {
  /** The poster has made way for the model. */
  readonly live: boolean;
  /** The model wears its trim sheet, or needs none (the switch is disabled then). */
  readonly sheet: boolean;
  /** Its clip plays, or it has none (Play is disabled then). */
  readonly moves: boolean;
  /** What the page says in its status lines. */
  readonly said: readonly string[];
}

/** Whether the page is done, and how: `undefined` while it still works. */
export function verdict(seen: Seen, logs: readonly string[]): string | undefined {
  const failed = seen.said.find((s) => /failed to|WebGL/i.test(s));
  if (failed) return failed;
  const thrown = logs.find((l) => /^(uncaught|error):/.test(l));
  if (thrown) return thrown;
  if (seen.live && !seen.sheet) return 'the model shows without its texture';
  if (seen.live && !seen.moves) return 'the model has a clip and stands still';
  return seen.live ? 'live' : undefined;
}

const LOOK = `({
  live: document.querySelector('[data-viewer-poster]')?.hidden === true,
  sheet: ((t) => t?.checked === true || t?.disabled === true)(document.querySelector('[data-textures]')),
  moves: ((p) => p?.disabled === true || p?.getAttribute('aria-pressed') === 'true')(document.querySelector('[data-play]')),
  said: [...document.querySelectorAll('[role=status],[role=alert]')].map((e) => e.textContent ?? ''),
})`;

/** Picks LOD1 once the first model is under way; true when it did. */
const PICK_LOD1 = `(() => {
  const busy = [...document.querySelectorAll('[role=status]')].some((e) => /LOD ?0/.test(e.textContent ?? ''));
  if (busy) document.querySelector('input[name=lod][value="1"]')?.click();
  return busy;
})()`;

interface Visit {
  /** What the report calls it. */
  readonly name: string;
  readonly page: string;
  readonly view: typeof DESKTOP;
  readonly hurry?: boolean;
}

async function visit(cdp: Cdp, base: string, { page, view, hurry }: Visit): Promise<string> {
  const tab = await openTab(cdp, `${base}${page}/`, view);
  const until = Date.now() + PATIENCE;
  let waiting = hurry ?? false;
  try {
    while (Date.now() < until) {
      const now = verdict((await tab.read(LOOK)) as Seen, tab.logs);
      if (now)
        return waiting && now === 'live' ? 'the model came before LOD1 could be picked' : now;
      if (waiting) waiting = !(await tab.read(PICK_LOD1));
      await Bun.sleep(200);
    }
    return `no model after ${PATIENCE / 1000} s`;
  } catch (e) {
    return `the page does not answer (${e instanceof Error ? e.message : String(e)})`;
  } finally {
    await tab.close();
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const at = argv.indexOf('--base');
  const given = at < 0 ? undefined : argv[at + 1];
  if (at >= 0 && !given) {
    console.error('✗ site:open: --base has no value\n  fix: --base <url>');
    return 2;
  }
  const names = argv.filter((_, i) => at < 0 || (i !== at && i !== at + 1));
  if (!chromeBin()) {
    const missing = 'no Chrome or Chromium on PATH';
    if (process.env['CI']) {
      console.error(`✗ site:open: ${missing}\n  fix: install one in this job`);
      return 1;
    }
    console.log(`! site:open: ${missing}, no page was opened (CI opens them)`);
    return 0;
  }
  const server = given ? undefined : await serve();
  const base = (given ?? server?.base ?? '').replace(/\/*$/, '/');
  let failed = 0;
  try {
    const browser = await chrome();
    try {
      const cdp = await Cdp.open(browser.ws, []);
      const opened: Visit[] = (names.length > 0 ? names : PAGES).map((page) => ({
        name: page,
        page,
        view: DESKTOP,
      }));
      if (names.length === 0)
        opened.push(
          { name: `${ON_PHONE} on a phone`, page: ON_PHONE, view: PHONE },
          {
            name: `${IN_A_HURRY}, LOD1 picked early`,
            page: IN_A_HURRY,
            view: DESKTOP,
            hurry: true,
          },
        );
      // One after another: they would share the one software GL, and all come close to the limit.
      for (const one of opened) {
        const t0 = Date.now();
        const how = await visit(cdp, base, one);
        const { name, page } = one;
        const took = `${((Date.now() - t0) / 1000).toFixed(1)} s`;
        if (how === 'live') console.log(`✔ ${name}: its model is on screen after ${took}`);
        else {
          failed++;
          console.error(
            `✗ ${name}: ${how}\n  fix: bun run site:dev, open /ts23d/${page}/ and read its console`,
          );
        }
      }
      cdp.close();
    } finally {
      await browser.stop();
    }
  } finally {
    server?.stop();
  }
  return failed ? 1 : 0;
}

if (import.meta.main) {
  await command(import.meta, ['--base']);
  process.exit(await main(process.argv.slice(2)));
}
