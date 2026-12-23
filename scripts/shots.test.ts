import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { compileOnce } from '../src/cli/compile-cache.ts';
import { box, defineAsset } from '../src/index.ts';
import { digest, type Runner, refresh } from './shots.ts';
import {
  type Cli,
  dropShared,
  HERO_FLAGS,
  knownOnly,
  renderArgv,
  renderFolder,
} from './shots-folder.ts';

const root = join(import.meta.dir, '../tmp/shots-test');
afterAll(() => rm(root, { recursive: true, force: true }));

/** A fake renderer: writes <tmp>/a/{shot,hero,blueprint}.png + manifest, or fails half-way. */
const fake =
  (fail = false): Runner =>
  async (_file, tmp) => {
    await Bun.write(join(tmp, 'a', 'shot.png'), 'x');
    if (fail) return false;
    for (const f of ['hero', 'blueprint']) await Bun.write(join(tmp, 'a', `${f}.png`), 'x');
    await Bun.write(join(tmp, 'a', 'manifest.json'), '{"sheet":"sheet.png"}');
    return true;
  };

describe('shots refresh', () => {
  it('keeps the old out/ and drops the temp dir when a step fails', async () => {
    const dir = join(root, 'keep');
    await mkdir(join(dir, 'out', 'a'), { recursive: true });
    await Bun.write(join(dir, 'out', 'a', 'old.png'), 'old');
    expect(await refresh(dir, 'x.ts', fake(true))).toBeUndefined();
    expect(await Bun.file(join(dir, 'out', 'a', 'old.png')).exists()).toBe(true);
    expect(await readdir(dir)).toEqual(['out']);
  });

  it('replaces out/ wholesale on success', async () => {
    const dir = join(root, 'swap');
    await mkdir(join(dir, 'out', 'gone'), { recursive: true });
    const installed = await refresh(dir, 'x.ts', fake());
    expect(installed).toBe(await digest(join(dir, 'out')));
    for (const f of ['shot', 'hero', 'blueprint'])
      expect(await Bun.file(join(dir, 'out', 'a', `${f}.png`)).exists()).toBe(true);
    expect(existsSync(join(dir, 'out', 'gone'))).toBe(false);
    // Manifest paths are relative to the asset folder, so the swap moves them untouched.
    expect(await Bun.file(join(dir, 'out', 'a', 'manifest.json')).text()).toBe(
      '{"sheet":"sheet.png"}',
    );
    expect(await readdir(dir)).toEqual(['out']);
    // What `shots` compares before it records a pass: any later write to out/ shows.
    await Bun.write(join(dir, 'out', 'a', 'hero.png'), 'someone else');
    expect(await digest(join(dir, 'out'))).not.toBe(installed);
  });

  it('drops the files the commands share, keeping only the asset folders', async () => {
    const dir = join(root, 'shared');
    for (const f of ['index.json', 'trim_sheet_albedo.png', 'a/hero.png'])
      await Bun.write(join(dir, f), 'x');
    await dropShared(dir);
    expect(await readdir(dir)).toEqual(['a']);
  });

  it('path traces the committed hero at the measured CI size and sample count', () => {
    expect(HERO_FLAGS).toEqual(['--quality', 'path', '--size', '960x540', '--spp', '16']);
  });
});

describe('shots in one process per folder', () => {
  it('renders shot, path-traced hero, blueprint and icon from one recipe file, in order', () => {
    expect(renderArgv('r/x.ts', 'r/.out-tmp')).toEqual([
      ['shot', 'r/x.ts', '--out', 'r/.out-tmp'],
      ['hero', 'r/x.ts', '--out', 'r/.out-tmp', ...HERO_FLAGS],
      ['blueprint', 'r/x.ts', '--out', 'r/.out-tmp'],
      ['icon', 'r/x.ts', '--out', 'r/.out-tmp'],
    ]);
  });

  it('stops at the first failing render and returns its exit code', async () => {
    const seen: string[] = [];
    const cli: Cli = async ([cmd]) => {
      seen.push(cmd ?? '');
      return cmd === 'hero' ? 1 : 0;
    };
    expect(await renderFolder('x.ts', 'o', cli)).toBe(1);
    expect(seen).toEqual(['shot', 'hero']);
    expect(await renderFolder('x.ts', 'o', async () => 0)).toBe(0);
  });

  it('goes on past a failed QA only when the ratchet lists every finding', async () => {
    const out = join(root, 'known');
    const finding = { code: 'T3D_CONNECT_FAR', part: 'globe' };
    const listed = { lamp: [{ ...finding, next: 'raise the globe' }] };
    const manifest = async (name: string, findings: readonly object[]): Promise<void> => {
      await mkdir(join(out, name), { recursive: true });
      const qa = { pass: findings.length === 0, findings };
      await Bun.write(join(out, name, 'manifest.json'), JSON.stringify({ name, qa }));
    };
    await manifest('post', []);
    // Nothing failed QA: the exit code meant something else.
    expect(await knownOnly(out, listed)).toBe(false);
    await manifest('lamp', [finding]);
    expect(await knownOnly(out, listed)).toBe(true);
    expect(await knownOnly(out, {})).toBe(false);
    await manifest('post', [{ ...finding, part: 'foot' }]);
    expect(await knownOnly(out, listed)).toBe(false);
  });

  it('a shot that fails QA goes on to the hero for a listed finding alone, else its exit code stands', async () => {
    const out = join(root, 'after-shot');
    const finding = { code: 'T3D_CONNECT_FAR', part: 'globe' };
    const listed = { lamp: [{ ...finding, next: 'raise the globe' }] };
    const manifest = (part: string): string =>
      JSON.stringify({ name: 'lamp', qa: { pass: false, findings: [{ ...finding, part }] } });
    const after = async (text: string | undefined, exit = 1): Promise<unknown> => {
      const ran: string[] = [];
      await rm(out, { recursive: true, force: true });
      const cli: Cli = async ([cmd = '']) => {
        ran.push(cmd);
        if (cmd !== 'shot') return 0;
        if (text !== undefined) await Bun.write(join(out, 'lamp', 'manifest.json'), text);
        return exit;
      };
      return [await renderFolder('x.ts', out, cli, async () => {}, listed), ...ran];
    };
    expect(await after(manifest('globe'))).toEqual([0, 'shot', 'hero', 'blueprint', 'icon']);
    // 1 is what a QA finding exits with; any other code is another failure, whatever the manifest says.
    expect(await after(manifest('globe'), 3)).toEqual([3, 'shot']);
    // Another finding; a manifest cut short, or none that says anything; no manifest; no folder.
    for (const text of [
      manifest('foot'),
      manifest('globe').slice(0, 40),
      'null',
      '{"name":"lamp"}',
      '{"name":"lamp","qa":{"pass":false,"findings":[null]}}',
    ])
      expect(await after(text)).toEqual([1, 'shot']);
    expect(await after(undefined)).toEqual([1, 'shot']);
    // Beside a lamp that is known, a second asset whose manifest was not finished, or not begun.
    await Bun.write(join(out, 'lamp', 'manifest.json'), manifest('globe'));
    expect(await knownOnly(out, listed)).toBe(true);
    await Bun.write(join(out, 'post', 'manifest.json'), '{"name":"po');
    expect(await knownOnly(out, listed)).toBe(false);
    await rm(join(out, 'post', 'manifest.json'));
    await Bun.write(join(out, 'post', 'hero.png'), '');
    expect(await knownOnly(out, listed)).toBe(false);
  });

  it('draws blueprint and icon while the hero is on its workers, never before', async () => {
    const log: string[] = [];
    let iconDone = (): void => {};
    let onWorkers = (): void => {};
    const drawn = new Promise<void>((r) => {
      iconDone = r;
    });
    const busy = () =>
      new Promise<void>((r) => {
        onWorkers = r;
      });
    const cli: Cli = async ([cmd = '']) => {
      log.push(cmd);
      if (cmd === 'hero') {
        await Bun.sleep(5); // still building its scene: this thread is not free yet
        log.push('traced on workers');
        onWorkers();
        await drawn; // it would wait for ever if the others waited for it
        log.push('hero done');
      }
      if (cmd === 'icon') iconDone();
      return 0;
    };
    expect(await renderFolder('x.ts', 'o', cli, busy)).toBe(0);
    expect(log).toEqual(['shot', 'hero', 'traced on workers', 'blueprint', 'icon', 'hero done']);
  });

  it('starts no other render once the hero has failed on its workers', async () => {
    const log: string[] = [];
    // The hero fails while the blueprint is drawn, whatever the machine is busy with.
    const [drawn, failed] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    const cli: Cli = async ([cmd = '']) => {
      log.push(cmd);
      if (cmd === 'blueprint') {
        drawn.resolve();
        await failed.promise;
        await setImmediate();
      }
      if (cmd !== 'hero') return 0;
      await drawn.promise;
      failed.resolve();
      return 1;
    };
    expect(await renderFolder('x.ts', 'o', cli, async () => {})).toBe(1);
    expect(log).toEqual(['shot', 'hero', 'blueprint']);
  });

  it('starts nothing when the hero fails as its workers take over, by its exit code or a throw', async () => {
    for (const fails of [async () => 1, () => Promise.reject(new Error('no scene'))]) {
      const log: string[] = [];
      const cli: Cli = async ([cmd = '']) => {
        log.push(cmd);
        return cmd === 'hero' ? fails() : 0;
      };
      const code = await renderFolder('x.ts', 'o', cli, async () => {}).catch(
        (e: Error) => e.message,
      );
      expect(['no scene', 1]).toContain(code);
      // The others would start from a `setImmediate` made before these two: not later than here.
      await setImmediate();
      await setImmediate();
      expect(log).toEqual(['shot', 'hero']);
    }
  });

  it('a hero that fails on its workers is the exit code, whatever the others did', async () => {
    const cli: Cli = async ([cmd]) => {
      if (cmd === 'hero') await Bun.sleep(5);
      return cmd === 'hero' ? 1 : cmd === 'blueprint' ? 2 : 0;
    };
    expect(await renderFolder('x.ts', 'o', cli, async () => {})).toBe(1);
  });

  it('shares one compile between the renders, and none once the folder is done', async () => {
    let builds = 0;
    const asset = defineAsset({
      name: 'shared_by_shots',
      kind: 'prop',
      budget: { triangles: [100, 100, 100], draws: 1 },
      build(ctx) {
        builds++;
        ctx.part('b', box({ size: [1, 1, 1], color: [1, 1, 1] }));
      },
    });
    const cli: Cli = async ([cmd]) => {
      compileOnce(asset, { lod: 0 });
      return cmd === 'blueprint' ? 1 : 0;
    };
    expect(await renderFolder('x.ts', 'o', cli)).toBe(1);
    expect(builds).toBe(1);
    // Off again, also after a failed render: every call compiles.
    compileOnce(asset, { lod: 0 });
    compileOnce(asset, { lod: 0 });
    expect(builds).toBe(3);
  });
});
