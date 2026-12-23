// The starter must work as its README prints it: the lamp passes the build's QA, `assets` then
// `start` serve a page whose manifest leads to a GLB and its textures, and package.json carries the
// scripts `t3d init --engine three` writes and a dependency that is not an old release.

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertQaPass } from '@developerz.ai/ts23d/testing';
import { initProject } from '../../src/cli/init-cmd.ts';
import { desk_lamp } from './assets/desk_lamp/desk_lamp.ts';
import starter from './package.json';

const BIN = join(import.meta.dir, '../../src/cli/bin.ts');

let fresh = '';
beforeAll(async () => {
  fresh = await mkdtemp(join(tmpdir(), 't3d-starter-'));
});
afterAll(() => rm(fresh, { recursive: true, force: true }));

describe('game-starter', () => {
  it('ships an asset that passes QA, so the page has something to show', () => {
    assertQaPass(desk_lamp);
  });

  it('builds with the scripts t3d init writes for three.js', async () => {
    await initProject(['--dir', fresh, '--engine', 'three']);
    const written = (await Bun.file(join(fresh, 'package.json')).json()) as {
      scripts: Record<string, string>;
    };
    const { start: _start, ...scripts } = starter.scripts;
    for (const [name, command] of Object.entries(scripts))
      expect(written.scripts[name]).toBe(command);
    expect(Object.keys(scripts)).toContain('assets');
  });

  it('serves what `assets` built: the page, the manifest, the GLB and the textures it points at', async () => {
    const models = join(fresh, 'models');
    const env = { ...process.env, T3D_QUEUE: 'off' };
    const [cli, ...build] = starter.scripts.assets.replace('public/models', models).split(' ');
    expect(cli).toBe('t3d');
    const quick = ['--no-shot', '--sheet-size', '512']; // same files, less painting
    const built = Bun.spawnSync(['bun', BIN, ...build, ...quick], { cwd: import.meta.dir, env });
    expect(built.stderr.toString() + built.exitCode).toEndWith('0');

    const start = [...starter.scripts.start.split(' '), '--port', '0', '--models', models];
    const server = Bun.spawn(start, { cwd: import.meta.dir, env, stdout: 'pipe' });
    try {
      const first = await server.stdout.getReader().read();
      const url = /http:\/\/localhost:\d+/.exec(new TextDecoder().decode(first.value))?.[0];
      const get = async (path: string): Promise<Response> => {
        const got = await fetch(`${url}/${path}`);
        expect(`${path} ${got.status}`).toBe(`${path} 200`);
        return got;
      };
      expect(await (await get('')).text()).toContain('main.js');
      const manifest = (await (await get('models/desk_lamp/manifest.json')).json()) as {
        files: { single?: string; lods: string[] };
      };
      const file = `models/desk_lamp/${manifest.files.single ?? manifest.files.lods[0]}`;
      const glb = new Uint8Array(await (await get(file)).arrayBuffer());
      const length = new DataView(glb.buffer).getUint32(12, true);
      const { images } = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + length))) as {
        images: { uri: string }[];
      };
      expect(images.length).toBeGreaterThan(0);
      for (const { uri } of images) await get(`models/desk_lamp/${uri}`);
    } finally {
      server.kill();
    }
  }, 120_000);

  it('asks for the newest ts23d: a pinned 0.x range stays on that minor for ever', () => {
    expect(starter.devDependencies['@developerz.ai/ts23d']).toBe('latest');
  });
});
