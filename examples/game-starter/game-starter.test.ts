// The starter must work as its README prints it: the lamp passes the build's QA, and package.json
// carries the scripts `t3d init --engine three` writes and a dependency that is not an old release.

import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertQaPass } from '@developerz.ai/ts23d/testing';
import { initProject } from '../../src/cli/init-cmd.ts';
import { desk_lamp } from './assets/desk_lamp/desk_lamp.ts';
import starter from './package.json';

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

  it('asks for the newest ts23d: a pinned 0.x range stays on that minor for ever', () => {
    expect(starter.devDependencies['@developerz.ai/ts23d']).toBe('latest');
  });
});
