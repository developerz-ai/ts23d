// The headless-Chrome side of site-shots.ts and site-open.ts: the built site served locally, Chrome
// (software GL, so it runs on CI runners without a GPU), a minimal DevTools-protocol client over its
// WebSocket, and one page in it.

import { rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type Json = Record<string, unknown>;

export class Cdp {
  private id = 0;
  private readonly waiting = new Map<number, (r: Json) => void>();
  /** The console of each page that asked for its own, by session. */
  readonly heard = new Map<string, string[]>();
  constructor(
    private readonly ws: WebSocket,
    readonly logs: string[],
  ) {
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(String(e.data)) as Json;
      const done = typeof msg['id'] === 'number' ? this.waiting.get(msg['id']) : undefined;
      if (done) done(msg);
      const say = (line: string): void => {
        logs.push(line);
        this.heard.get(String(msg['sessionId']))?.push(line);
      };
      if (msg['method'] === 'Runtime.exceptionThrown') {
        const { exceptionDetails: d } = msg['params'] as {
          exceptionDetails: { text: string; exception?: { description?: string } };
        };
        say(`uncaught: ${d.exception?.description ?? d.text}`);
      }
      if (msg['method'] === 'Runtime.consoleAPICalled') {
        const p = msg['params'] as {
          type: string;
          args: { value?: unknown; description?: string }[];
        };
        say(`${p.type}: ${p.args.map((a) => a.value ?? a.description).join(' ')}`);
      }
    });
  }

  static async open(url: string, logs: string[]): Promise<Cdp> {
    const ws = new WebSocket(url);
    await new Promise((ok, fail) => {
      ws.addEventListener('open', ok, { once: true });
      ws.addEventListener('error', fail, { once: true });
    });
    return new Cdp(ws, logs);
  }

  /** Rejects when no answer comes within `deadline` ms: a page in an endless loop never gives one. */
  send(method: string, params: Json = {}, sessionId?: string, deadline = 90_000): Promise<Json> {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    return new Promise((resolve, reject) => {
      const late = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`${method}: no answer within ${deadline / 1000} s`));
      }, deadline);
      this.waiting.set(id, (r) => {
        clearTimeout(late);
        this.waiting.delete(id);
        if (r['error']) reject(new Error(`${method}: ${JSON.stringify(r['error'])}`));
        else resolve((r['result'] as Json) ?? {});
      });
    });
  }

  close(): void {
    this.ws.close();
  }
}

/** The Chrome on this machine, if there is one. */
export const chromeBin = (): string | undefined =>
  ['google-chrome', 'chromium', 'chromium-browser'].find((b) => Bun.which(b));

/** Starts Chrome with a profile of its own; `stop` ends it with all its helpers and takes the profile away.
 *  (Helpers outlive the main process for a moment, and one that still wrote brought the deleted profile
 *  back. So Chrome runs in a process group, which ends as one.) */
export async function chrome(): Promise<{ ws: string; profile: string; stop(): Promise<void> }> {
  const bin = chromeBin();
  if (!bin) throw new Error('no Chrome/Chromium on PATH');
  const profile = await mkdtemp(join(tmpdir(), 'ts23d-shots-'));
  const proc = Bun.spawn(
    [
      bin,
      '--headless=new',
      '--no-sandbox',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--hide-scrollbars',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stderr: 'pipe', stdout: 'ignore', detached: true },
  );
  const end = (): void => {
    try {
      process.kill(-proc.pid, 'SIGKILL');
    } catch (err) {
      // (Gone by itself already.)
      if ((err as NodeJS.ErrnoException).code !== 'ESRCH') throw err;
    }
  };
  /** Without `stop`: the same, and at once. */
  const abandon = (): void => {
    end();
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  };
  // (A group of its own hears no Ctrl-C of ours: it is passed on.)
  const quit = (): never => {
    abandon();
    process.off('exit', abandon);
    process.exit(130);
  };
  process.once('exit', abandon);
  process.once('SIGINT', quit);
  process.once('SIGTERM', quit);
  const stop = async (): Promise<void> => {
    process.off('exit', abandon);
    process.off('SIGINT', quit);
    process.off('SIGTERM', quit);
    end();
    await proc.exited;
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  const reader = proc.stderr.getReader();
  let text = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      await stop();
      throw new Error(`chrome exited before DevTools came up:\n${text}`);
    }
    text += new TextDecoder().decode(value);
    const ws = /DevTools listening on (ws:\/\/\S+)/.exec(text)?.[1];
    if (ws) return { ws, profile, stop };
  }
}

/** One page in Chrome. */
export interface Tab {
  /** What this page wrote to its console, and what it threw. */
  readonly logs: readonly string[];
  send(method: string, params?: Json): Promise<Json>;
  /** The value of `expression` in the page. */
  read(expression: string): Promise<unknown>;
  close(): Promise<void>;
}

/** Opens `url` in a window of its own (a tab behind another draws no frames), with this viewport. */
export async function openTab(
  cdp: Cdp,
  url: string,
  view: { readonly width: number; readonly height: number },
): Promise<Tab> {
  const { targetId } = (await cdp.send('Target.createTarget', {
    url: 'about:blank',
    newWindow: true,
  })) as { targetId: string };
  const { sessionId } = (await cdp.send('Target.attachToTarget', { targetId, flatten: true })) as {
    sessionId: string;
  };
  const send = (method: string, params: Json = {}): Promise<Json> =>
    cdp.send(method, params, sessionId);
  const logs: string[] = [];
  cdp.heard.set(sessionId, logs);
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: view.width,
    height: view.height,
    deviceScaleFactor: 1,
    mobile: view.width < 600,
  });
  await send('Page.navigate', { url });
  return {
    logs,
    send,
    read: async (expression) => {
      const r = (await send('Runtime.evaluate', { expression, returnByValue: true })) as {
        result: { value?: unknown };
      };
      return r.result.value;
    },
    close: async () => {
      cdp.heard.delete(sessionId);
      await cdp.send('Target.closeTarget', { targetId });
    },
  };
}

/** A port nobody listens on. A fixed one may answer from a server left over from another build. */
export function freePort(): number {
  const probe = Bun.listen({ hostname: 'localhost', port: 0, socket: { data() {} } });
  probe.stop(true);
  return probe.port;
}

/** Serves apps/site/dist the way GitHub Pages does, below /ts23d/. */
export async function serve(port = freePort()): Promise<{ base: string; stop(): void }> {
  const proc = Bun.spawn(
    ['node_modules/.bin/vite', 'preview', '--port', String(port), '--strictPort'],
    { cwd: 'apps/site', stdout: 'ignore', stderr: 'inherit' },
  );
  const base = `http://localhost:${port}/ts23d/`;
  for (let i = 0; i < 100 && proc.exitCode === null; i++) {
    const up = await fetch(base).then(
      (r) => r.ok,
      () => false,
    );
    if (up) return { base, stop: () => proc.kill() };
    await Bun.sleep(100);
  }
  proc.kill();
  throw new Error('vite preview did not come up (run `bun run site:build` first)');
}
