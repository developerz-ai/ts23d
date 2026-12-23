// Runs with a TS23D_HOME each on one recipe's `neural/`: they take turns there, and what one of them
// may have paid for is not bought by the other.

import { afterAll, describe, expect, it } from 'bun:test';
import { readdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { mockAdapter, neuralCache } from '../neural/index.ts';
import { coin as coinIn, paid } from './fixture-paid.ts';
import { waiting } from './fixture-stopped.ts';
import { neuralRun } from './neural-cmd.ts';
import { saveNeuralEntry } from './neural-store.ts';

const dir = join(import.meta.dir, '../../tmp/cli-neural-home-test');
afterAll(() => rm(dir, { recursive: true, force: true }));
const coin = (folder: string, name: string) => coinIn(dir, folder, name);

describe('two homes, one neural/ folder', () => {
  /** Another t3d, with a home of its own, inside `body` with `neural/` of the recipe at `dir`. */
  const other = async (neural: string, body: string) => {
    const lib = (f: string) => JSON.stringify(join(import.meta.dir, f));
    const p = Bun.spawn(
      [
        process.execPath,
        '-e',
        `import { withCacheLock } from ${lib('neural-lock.ts')};
import { neuralRun } from ${lib('neural-cmd.ts')};
import { paid } from ${lib('fixture-paid.ts')};
const dir = ${JSON.stringify(neural)};
let told = false; // the first time only: afterwards it goes on
const held = async () => {
  if (told) return;
  told = true;
  console.log('held');
  for await (const _ of Bun.stdin.stream()) break;
};
${body}`,
      ],
      {
        stdio: ['pipe', 'pipe', 'inherit'],
        env: { ...process.env, TS23D_HOME: join(dir, 'other-home') },
      },
    );
    const { value } = await p.stdout.getReader().read();
    expect(new TextDecoder().decode(value)).toContain('held');
    return {
      go: () => {
        p.stdin.write('go');
        p.stdin.end();
        return p.exited;
      },
      [Symbol.asyncDispose]: async () => {
        p.kill('SIGKILL');
        await p.exited;
      },
    };
  };

  it('saving waits for a writer with another TS23D_HOME: the cap and a recovery are one step', async () => {
    const c = await coin('other-home', 'lira');
    const { entry } = await neuralCache({ recipe: 'lira' }).fill(mockAdapter(), {
      task: 'image',
      request: { seed: 1, prompt: 'x', width: 4, height: 4 },
    });
    await using o = await other(c.neural, 'await withCacheLock(dir, held);');
    let done = false;
    const mine = await waiting(() =>
      saveNeuralEntry(c.neural, entry).then(() => {
        done = true;
      }),
    );
    expect(done).toBe(false);
    expect(await o.go()).toBe(0);
    await mine.end;
    expect(await readdir(c.neural)).toEqual([entry.record.key]);
  }, 120_000);

  it('two runs with a TS23D_HOME each buy an output once', async () => {
    const c = await coin('two-homes', 'rial');
    await using o = await other(
      c.neural,
      `const p = paid(5, dir, held);
await neuralRun(${JSON.stringify(c.file)}, p.config, false);`,
    );
    const p = paid(5, c.neural);
    const mine = await waiting(() => neuralRun(c.file, p.config, false));
    expect(p.bought).toEqual([]); // the other one is buying `heads`
    expect(await o.go()).toBe(0);
    const r = await mine.end;
    expect(p.bought).not.toContain('heads');
    expect(r.missing).toEqual([]);
    expect(await readdir(c.neural)).toHaveLength(2);
  }, 120_000);

  it('a paid output that was not saved: another TS23D_HOME is refused, the one that paid goes on', async () => {
    const c = await coin('owed', 'dinar');
    const before = process.env['TS23D_HOME'];
    const p = paid(5, c.neural, async () => {
      if (p.bought.length === 1) throw new Error('timed out after the request was accepted');
    });
    const run = (home: string) => {
      process.env['TS23D_HOME'] = join(dir, home);
      return neuralRun(c.file, p.config, false);
    };
    try {
      await expect(run('payer')).rejects.toThrow('timed out');
      await expect(run('second')).rejects.toThrow(
        /T3D_NEURAL_FAILED: dinar image: a run with another TS23D_HOME \(.*payer on /,
      );
      expect(p.bought).toEqual(['heads']);
      // The same home, spelled through a link.
      await symlink('payer', join(dir, 'link'));
      expect((await run('link')).missing).toEqual([]);
      expect(p.bought).toEqual(['heads', 'heads', 'tails']);
      expect((await run('second')).filled.map((f) => f.cached)).toEqual([true, true]);
    } finally {
      if (before === undefined) delete process.env['TS23D_HOME'];
      else process.env['TS23D_HOME'] = before;
    }
    expect((await readdir(c.neural)).filter((f) => f.startsWith('.'))).toEqual([]);
  }, 120_000);
});
